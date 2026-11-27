package com.saheb.locker.service

import android.content.Context
import android.content.Intent
import android.os.Build
import android.telephony.TelephonyManager
import androidx.core.content.ContextCompat
import androidx.hilt.work.HiltWorker
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import com.saheb.locker.data.local.SecurePreferenceStore
import com.saheb.locker.data.repository.DeviceRepository
import com.saheb.locker.provisioning.OwnerStateProvider
import com.saheb.locker.data.api.ApiException
import dagger.assisted.Assisted
import dagger.assisted.AssistedInject
import timber.log.Timber
import java.util.concurrent.TimeUnit

@HiltWorker
class BootstrapWorker @AssistedInject constructor(
    @Assisted private val context: Context,
    @Assisted params: WorkerParameters,
    private val prefs: SecurePreferenceStore,
    private val ownerStateProvider: OwnerStateProvider,
    private val repository: DeviceRepository
) : CoroutineWorker(context, params) {

    override suspend fun doWork(): Result {
        Timber.i("BootstrapWorker: running background bootstrap task")

        // 1. Confirm device-owner or profile-owner status
        val isDO = ownerStateProvider.isDeviceOwner()
        val isPO = ownerStateProvider.isProfileOwner()
        if (!isDO && !isPO) {
            Timber.e("BootstrapWorker failure: application is neither Device Owner nor Profile Owner")
            return Result.failure()
        }

        // 2. Confirm stored backend URL and token
        val serverUrl = prefs.backendBaseUrl
        if (serverUrl.isNullOrBlank()) {
            Timber.e("BootstrapWorker failure: backendBaseUrl is empty")
            return Result.failure()
        }

        // 3. Confirm enrollment token or existing authenticated device identity
        val deviceId = prefs.deviceId
        val enrollToken = prefs.enrollmentToken

        if (deviceId.isNullOrBlank() && enrollToken.isNullOrBlank()) {
            Timber.e("BootstrapWorker failure: both deviceId and enrollmentToken are missing")
            return Result.failure()
        }

        // 4. Use existing enrollment repository when enrollment is required
        if (deviceId.isNullOrBlank()) {
            Timber.i("BootstrapWorker: device not enrolled yet, attempting enrollment")
            
            // Build EnrollmentRequest (safely get IMEI, no logging of credentials)
            val tm = context.getSystemService(Context.TELEPHONY_SERVICE) as? TelephonyManager
            @Suppress("DEPRECATION", "MissingPermission")
            val deviceImei = try { tm?.deviceId } catch (t: Throwable) { null }
            val finalImei = if (!deviceImei.isNullOrBlank() && deviceImei.length == 15 && deviceImei.all { it.isDigit() }) {
                deviceImei
            } else {
                "999" + System.currentTimeMillis().toString().takeLast(12)
            }

            val request = com.saheb.locker.data.api.dto.EnrollmentRequest(
                enrollmentToken = enrollToken!!,
                tenantId = prefs.tenantId ?: "default",
                imei = finalImei,
                deviceModel = Build.MODEL,
                androidVersion = Build.VERSION.RELEASE,
                manufacturer = Build.MANUFACTURER
            )

            val outcome = repository.enroll(request)
            var returnResult: Result? = null
            outcome.fold(
                onSuccess = {
                    Timber.i("BootstrapWorker: enrollment successful, deviceId generated")
                },
                onFailure = { t ->
                    if (t is ApiException) {
                        val code = t.httpStatus
                        Timber.w("BootstrapWorker: enrollment API exception with status %s", code)
                        if (code in listOf(400, 401, 403)) {
                            // Permanent error: token invalid, expired, or consumed
                            returnResult = Result.failure()
                        }
                    }
                    if (returnResult == null) {
                        // Transient network or server error
                        returnResult = Result.retry()
                    }
                }
            )

            if (returnResult != null) {
                return returnResult!!
            }
        }

        // Double check authentication prerequisites exist
        if (prefs.deviceId.isNullOrBlank()) {
            Timber.e("BootstrapWorker failure: enrollment completed but deviceId is still empty")
            return Result.retry()
        }

        // 5. Start HeartbeatService as foreground service with proper error handling
        try {
            val serviceIntent = Intent(context, HeartbeatService::class.java)
            ContextCompat.startForegroundService(context, serviceIntent)
            Timber.i("BootstrapWorker: HeartbeatService started successfully")
        } catch (e: SecurityException) {
            Timber.e(e, "BootstrapWorker: SecurityException starting HeartbeatService")
            return Result.retry()
        } catch (t: Throwable) {
            // Android 12+ ForegroundServiceStartNotAllowedException or other launch restriction exception
            Timber.e(t, "BootstrapWorker: Failed to start HeartbeatService")
            return Result.retry()
        }

        // 6. Schedule periodic CommandWorker watchdog task
        try {
            val request = PeriodicWorkRequestBuilder<CommandWorker>(15, TimeUnit.MINUTES).build()
            WorkManager.getInstance(context).enqueueUniquePeriodicWork(
                "saheb_locker_command_work",
                ExistingPeriodicWorkPolicy.KEEP,
                request
            )
            Timber.i("BootstrapWorker: CommandWorker watchdog task enqueued successfully")
        } catch (t: Throwable) {
            Timber.e(t, "BootstrapWorker: Failed to schedule CommandWorker watchdog")
        }

        return Result.success()
    }
}
