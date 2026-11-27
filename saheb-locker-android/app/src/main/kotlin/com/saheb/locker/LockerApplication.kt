package com.saheb.locker

import android.app.Application
import android.content.Intent
import androidx.core.content.ContextCompat
import androidx.hilt.work.HiltWorkerFactory
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import com.saheb.locker.device.DevicePolicyController
import com.saheb.locker.device.LockStateEnforcer
import com.saheb.locker.device.OfflineLockEngine
import com.saheb.locker.device.TamperDetector
import com.saheb.locker.service.CommandWorker
import com.saheb.locker.service.HeartbeatService
import com.saheb.locker.ui.LockedScreenActivity
import dagger.hilt.android.HiltAndroidApp
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import timber.log.Timber
import java.util.concurrent.TimeUnit
import javax.inject.Inject

/**
 * Application entry point.
 *
 * Boot orchestration (strict order  -  each step depends on the previous):
 *
 *   1. TamperDetector
 *        Cheapest and most damaging signals first. If we detect we are no
 *        longer DO, that a debugger is attached, or that we are on an
 *        emulator, the device is locked immediately and we skip every later
 *        step  -  there is no value bootstrapping services on a compromised
 *        runtime.
 *
 *   2. OfflineLockEngine
 *        Decides whether the heartbeat gap is wide enough to lock. Must run
 *        before HeartbeatService so a freshly-killed device that exceeded
 *        the 24h offline window comes back locked rather than racing the
 *        next heartbeat tick.
 *
 *   3. Start HeartbeatService + schedule CommandWorker
 *        Only meaningful once tamper + offline checks have cleared.
 *
 * Bootstrap runs on Dispatchers.Default because every step is CPU-bound
 * (DPM reflection, prefs read)  -  no network IO happens here.
 */
@HiltAndroidApp
class LockerApplication : Application(), androidx.work.Configuration.Provider {

    @Inject lateinit var workerFactory: HiltWorkerFactory
    @Inject lateinit var tamperDetector: TamperDetector
    @Inject lateinit var offlineLockEngine: OfflineLockEngine
    @Inject lateinit var devicePolicyController: DevicePolicyController
    @Inject lateinit var lockStateEnforcer: LockStateEnforcer

    private val bootScope = CoroutineScope(SupervisorJob() + Dispatchers.Default)

    override fun onCreate() {
        android.util.Log.i(
            "SAHEB_PROV",
            "APP_ON_CREATE_START"
        )

        try {
            super.onCreate()

            if (BuildConfig.DEBUG) {
                Timber.plant(Timber.DebugTree())
            }

            bootScope.launch {
                bootstrapServices()
            }

            android.util.Log.i(
                "SAHEB_PROV",
                "APP_ON_CREATE_OK"
            )

            com.saheb.locker.device.ProvisioningDiagnosticReporter.report(
                applicationContext,
                "APP_ON_CREATE"
            )
        } catch (t: Throwable) {
            val appStack = t.stackTrace
                .filter { it.className.startsWith("com.saheb.locker") }
                .take(5)
                .joinToString("\n")
            android.util.Log.e(
                "SAHEB_PROV",
                "APP_ON_CREATE_EXCEPTION type=${t.javaClass.name} message=[redacted] stack=$appStack"
            )
            throw t
        }

        installDiagnosticUncaughtExceptionHandler()
    }

    private fun installDiagnosticUncaughtExceptionHandler() {
        val defaultHandler = Thread.getDefaultUncaughtExceptionHandler()
        Thread.setDefaultUncaughtExceptionHandler { thread, throwable ->
            try {
                val topStack = throwable.stackTrace
                    .filter { it.className.startsWith("com.saheb.locker") }
                    .take(5)
                    .joinToString("\n")
                val sanitizedMessage = throwable.message?.let {
                    if (it.contains("http") || it.contains("token") || it.contains("key") || it.contains("secret")) {
                        "[redacted potential sensitive data]"
                    } else {
                        it
                    }
                } ?: "null"
                android.util.Log.e(
                    "SAHEB_PROV",
                    "UNCAUGHT_EXCEPTION\nthread=${thread.name}\ntype=${throwable.javaClass.name}\nmessage=$sanitizedMessage\ntop_stack=$topStack"
                )
            } catch (e: Throwable) {
                // Safeguard against logging failures
            } finally {
                defaultHandler?.uncaughtException(thread, throwable)
            }
        }
    }

    override val workManagerConfiguration: androidx.work.Configuration
        get() = androidx.work.Configuration.Builder()
            .setWorkerFactory(workerFactory)
            .build()

    private fun bootstrapServices() {
        if (!devicePolicyController.isDeviceOwner()) {
            Timber.w("LockerApplication: not Device Owner  -  skipping service bootstrap")
            return
        }

        val tampered = try {
            tamperDetector.run()
        } catch (t: Throwable) {
            Timber.e(t, "LockerApplication: TamperDetector threw  -  fail-secure lock")
            lockStateEnforcer.lock(this, reason = "tamper_unhandled", lockedBy = LOCKED_BY, revision = 0L)
            true
        }
        if (tampered) {
            Timber.w("LockerApplication: tamper detected  -  aborting service bootstrap")
            return
        }

        try {
            offlineLockEngine.evaluateAndEnforce()
        } catch (t: Throwable) {
            Timber.e(t, "LockerApplication: OfflineLockEngine threw  -  fail-secure lock")
            lockStateEnforcer.lock(this, reason = "offline_eval_unhandled", lockedBy = LOCKED_BY, revision = 0L)
            return
        }

        // Re-enforce kiosk UI if the persisted lock state survived the reboot.
        // DPM-level policies (force-lock, LockTask whitelist) already persist,
        // but LockedScreenActivity must be explicitly re-launched.
        try {
            lockStateEnforcer.enforce(this)
        } catch (t: Throwable) {
            Timber.e(t, "LockerApplication: boot lock re-enforcement failed")
        }

        startHeartbeatService()
        scheduleCommandWorker()
    }

    private fun startHeartbeatService() {
        runCatching {
            val intent = Intent(this, HeartbeatService::class.java)
            ContextCompat.startForegroundService(this, intent)
            Timber.i("LockerApplication: HeartbeatService start requested")
        }.onFailure { Timber.e(it, "LockerApplication: HeartbeatService start failed") }
    }

    private fun scheduleCommandWorker() {
        runCatching {
            val constraints = Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build()
            val request = PeriodicWorkRequestBuilder<CommandWorker>(
                COMMAND_WORKER_INTERVAL_MINUTES,
                TimeUnit.MINUTES,
            )
                .setConstraints(constraints)
                .build()
            WorkManager.getInstance(this).enqueueUniquePeriodicWork(
                COMMAND_WORKER_NAME,
                ExistingPeriodicWorkPolicy.KEEP,
                request,
            )
            Timber.i("LockerApplication: CommandWorker scheduled")
        }.onFailure { Timber.e(it, "LockerApplication: CommandWorker schedule failed") }
    }

    // endregion

    private companion object {
        const val COMMAND_WORKER_NAME = "saheb_locker_command_worker"
        const val COMMAND_WORKER_INTERVAL_MINUTES = 15L
        const val LOCKED_BY = "boot_orchestrator"
    }
}
