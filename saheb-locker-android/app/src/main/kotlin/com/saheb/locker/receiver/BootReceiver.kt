package com.saheb.locker.receiver

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import androidx.core.content.ContextCompat
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import com.saheb.locker.device.DevicePolicyController
import com.saheb.locker.device.LockStateEnforcer
import com.saheb.locker.device.OfflineLockEngine
import com.saheb.locker.service.CommandWorker
import com.saheb.locker.service.HeartbeatService
import com.saheb.locker.ui.LockedScreenActivity
import dagger.hilt.android.AndroidEntryPoint
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import timber.log.Timber
import java.util.concurrent.TimeUnit
import javax.inject.Inject

/**
 * Boots the locker back into a known-good state after a power cycle.
 *
 * Manifest registration (kept here as a checklist  -  the receiver itself is
 * not exported and listens only for protected system broadcasts):
 *
 *   <receiver
 *       android:name=".receiver.BootReceiver"
 *       android:exported="false"
 *       android:directBootAware="true"
 *       android:enabled="true">
 *       <intent-filter>
 *           <action android:name="android.intent.action.BOOT_COMPLETED" />
 *           <action android:name="android.intent.action.LOCKED_BOOT_COMPLETED" />
 *       </intent-filter>
 *   </receiver>
 *
 * Two-phase boot rationale:
 *   - LOCKED_BOOT_COMPLETED fires before the user has decrypted credential
 *     storage. EncryptedSharedPreferences (and therefore SecurePreferenceStore)
 *     are unreadable in this phase. We can still query DevicePolicyManager  - 
 *     so we re-assert the system-level lock posture and stop there.
 *   - BOOT_COMPLETED fires post-unlock with credential storage available.
 *     We then read persisted lock state, run the offline-lock evaluation,
 *     start the foreground heartbeat service, and reschedule CommandWorker.
 *
 * Fail-secure: any uncaught failure leaves the device locked.
 */
@AndroidEntryPoint
class BootReceiver : BroadcastReceiver() {

    @Inject lateinit var devicePolicyController: DevicePolicyController
    @Inject lateinit var offlineLockEngine: OfflineLockEngine
    @Inject lateinit var lockStateEnforcer: LockStateEnforcer

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)

    override fun onReceive(context: Context, intent: Intent) {
        val action = intent.action ?: return
        if (action != Intent.ACTION_BOOT_COMPLETED &&
            action != Intent.ACTION_LOCKED_BOOT_COMPLETED
        ) {
            return
        }

        val appContext = context.applicationContext
        val pending = runCatching { goAsync() }.getOrNull()
        scope.launch {
            try {
                // Receivers have ~10s before the system kills them. Cap our work
                // well below that so a stuck DPM call can't stall the boot path.
                withTimeoutOrNull(BOOT_HANDLER_TIMEOUT_MS) {
                    handleBoot(appContext, action)
                } ?: Timber.w("BootReceiver: handler timed out for %s", action)
            } catch (t: Throwable) {
                Timber.e(t, "BootReceiver: unhandled error for %s  -  fail-secure", action)
                runCatching {
                    lockStateEnforcer.lock(
                        context = appContext,
                        reason = "boot_handler_failure",
                        lockedBy = LOCKED_BY,
                        revision = 0L
                    )
                }
            } finally {
                pending?.finish()
            }
        }
    }

    private fun handleBoot(context: Context, action: String) {
        if (!devicePolicyController.isDeviceOwner()) {
            Timber.w("BootReceiver: not Device Owner on %s  -  nothing to enforce", action)
            return
        }

        when (action) {
            Intent.ACTION_LOCKED_BOOT_COMPLETED -> {
                // Direct-boot phase: no access to encrypted prefs. Apply the
                // system-level lock posture so the device cannot be used while
                // we wait for the user to unlock credential storage.
                Timber.i("BootReceiver: LOCKED_BOOT_COMPLETED  -  applying fail-secure lock")
                devicePolicyController.setScreenLockPermanently()
                    .onFailure { Timber.e(it, "setScreenLockPermanently failed in direct boot") }
            }

            Intent.ACTION_BOOT_COMPLETED -> {
                Timber.i("BootReceiver: BOOT_COMPLETED  -  running boot recovery")
                val state = devicePolicyController.getCurrentLockState()
                if (!state.isLocked) {
                    devicePolicyController.enforceCompliance()
                }
                lockStateEnforcer.enforce(context)
                offlineLockEngine.evaluateAndEnforce()
                startHeartbeatService(context)
                rescheduleCommandWorker(context)
            }
        }
    }

    private fun startHeartbeatService(context: Context) {
        runCatching {
            val intent = Intent(context, HeartbeatService::class.java)
            ContextCompat.startForegroundService(context, intent)
            Timber.i("HeartbeatService start requested")
        }.onFailure { Timber.e(it, "Failed to start HeartbeatService") }
    }

    private fun rescheduleCommandWorker(context: Context) {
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

            WorkManager.getInstance(context).enqueueUniquePeriodicWork(
                COMMAND_WORKER_NAME,
                ExistingPeriodicWorkPolicy.KEEP,
                request,
            )
            Timber.i("CommandWorker rescheduled (every %d min)", COMMAND_WORKER_INTERVAL_MINUTES)
        }.onFailure { Timber.e(it, "Failed to reschedule CommandWorker") }
    }

    private companion object {
        const val BOOT_HANDLER_TIMEOUT_MS = 8_000L
        const val COMMAND_WORKER_NAME = "saheb_locker_command_worker"
        const val COMMAND_WORKER_INTERVAL_MINUTES = 15L
        const val LOCKED_BY = "boot_receiver"
    }
}
