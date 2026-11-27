package com.saheb.locker.data.repository

import com.saheb.locker.data.api.ApiException
import com.saheb.locker.data.api.DeviceCommandParser
import com.saheb.locker.data.api.LockerApi
import com.saheb.locker.data.api.dto.EnrollmentRequest
import com.saheb.locker.data.api.dto.HeartbeatRequest
import com.saheb.locker.data.api.unwrap
import com.saheb.locker.data.local.SecurePreferenceStore
import com.saheb.locker.domain.model.DeviceCommand
import com.saheb.locker.domain.model.HeartbeatResult
import retrofit2.HttpException
import timber.log.Timber
import java.io.IOException
import javax.inject.Inject
import javax.inject.Singleton

/**
 * The only class outside `data/api` that knows about Retrofit. Workers and
 * receivers call this; everything below is implementation detail.
 *
 * Responsibilities:
 *   - HTTP exception → ApiException translation (so callers catch ONE type).
 *   - Envelope unwrapping (success=false ⇒ throw).
 *   - Token persistence on enroll().
 *   - Command JWT verification on heartbeat()/poll(), via DeviceCommandParser.
 *
 * What it does NOT do:
 *   - Apply policy (DevicePolicyController is the authority).
 *   - Schedule retries (WorkManager owns retry policy in Step 4).
 *   - Cache command state (the command is one-shot; ack-or-replay).
 */
@Singleton
class DeviceRepository @Inject constructor(
    private val api: LockerApi,
    private val prefs: SecurePreferenceStore,
    private val commandParser: DeviceCommandParser,
) {

    /**
     * Exchange the provisioning enrollment token for a long-lived JWT and a
     * device id. On success, persists every credential in EncryptedSharedPrefs.
     */
    suspend fun enroll(request: EnrollmentRequest): Result<Unit> = runApi {
        val data = api.enroll(request).unwrap()
        prefs.deviceId = data.deviceId
        prefs.jwtAccessToken = data.accessToken
        prefs.jwtRefreshToken = data.refreshToken
        // rawSecret is never persisted long-term  -  only used by the
        // (future) HMAC transport interceptor if backend prefers HMAC over
        // bearer JWT. Drop it after first use.
        Timber.i("Enrolled successfully, deviceId=%s", data.deviceId)
    }

    /**
     * Self-enroll the device without requiring user JWT auth.
     * Called on first app launch when no deviceId is stored.
     * Persists deviceId and the raw device secret for subsequent auth.
     */
    suspend fun selfEnroll(
        manufacturer: String,
        model: String,
        androidVersion: String,
    ): Result<Unit> = runApi {
        val request = EnrollmentRequest(
            enrollmentToken = "self-enroll",
            tenantId = "default",
            imei = null,
            deviceModel = model,
            androidVersion = androidVersion,
            manufacturer = manufacturer,
        )
        val data = api.selfEnroll(request).unwrap()
        prefs.deviceId = data.deviceId
        prefs.jwtAccessToken = data.accessToken  // stores raw secret for Device auth
        prefs.jwtRefreshToken = data.refreshToken
        Timber.i("Self-enrolled successfully, deviceId=%s", data.deviceId)
    }

    /**
     * Send a heartbeat. Returns a [HeartbeatResult] that carries BOTH:
     *   - [HeartbeatResult.backendLockStatus]: the backend's authoritative
     *     lock state ("locked" or "unlocked"). Used for reconciliation.
     *   - [HeartbeatResult.command]: a verified [DeviceCommand] when the
     *     server piggy-backed one, null otherwise.
     *
     * Verification failure (signature, deviceId mismatch, expired) returns
     * Result.success with command=null  -  the heartbeat itself succeeded;
     * the command was rejected silently and will be retried by the backend.
     * The lockStatus is still valid and reconciliation still applies.
     */
    suspend fun sendHeartbeat(deviceId: String, request: HeartbeatRequest): Result<HeartbeatResult> = runApi {
        val data = api.heartbeat(deviceId, request).unwrap()
        prefs.lastCommandTimestamp = System.currentTimeMillis()
        data.offlineLockThresholdDays?.let { days ->
            prefs.offlineLockThresholdDays = days
        }
        val parsedCommand = data.command?.let { envelope -> commandParser.parse(envelope) }
        HeartbeatResult(
            backendLockStatus = data.lockStatus,
            command = parsedCommand,
        )
    }

    /**
     * Out-of-band command and status poll. Used by CommandWorker (Step 5)
     * and BootReceiver to fetch lock status + any pending command without
     * paying the heartbeat payload cost. Returns a [HeartbeatResult] with
     * both the backend's authoritative lockStatus and any pending command.
     */
    suspend fun pollPendingCommand(deviceId: String): Result<HeartbeatResult> = runApi {
        val data = api.status(deviceId).unwrap()
        val parsedCommand = data.command?.let(commandParser::parse)
        HeartbeatResult(
            backendLockStatus = data.lockStatus,
            command = parsedCommand,
        )
    }

    /**
     * Acknowledge that a command was applied. The backend uses this to mark
     * the command as completed and stop reissuing it on subsequent heartbeats.
     * Failure here is non-fatal  -  the next heartbeat will surface the same
     * command, the policy will be re-applied (idempotent), and ack will be
     * retried.
     */
    suspend fun acknowledgeCommand(deviceId: String, commandId: String): Result<Unit> = runApi {
        api.acknowledgeCommand(deviceId, commandId).unwrap()
        Unit
    }

    /**
     * Wraps a Retrofit suspend call so callers get a uniform failure mode.
     */
    private inline fun <T> runApi(block: () -> T): Result<T> = try {
        Result.success(block())
    } catch (e: ApiException) {
        if (e.isAuthFailure) {
            // Auth gone bad  -  caller may decide to wipe tokens / re-enroll.
            Timber.w("API auth failure: %s", e.message)
        } else {
            Timber.w(e, "API call failed (envelope error)")
        }
        Result.failure(e)
    } catch (e: HttpException) {
        // 4xx/5xx that didn't go through our envelope unwrap (e.g., server
        // returned a non-JSON body). Promote to ApiException for a uniform
        // catch surface.
        val translated = ApiException(
            httpStatus = e.code(),
            errorCode = null,
            message = "HTTP ${e.code()}  -  ${e.message()}",
            cause = e,
        )
        Timber.w(translated, "HTTP error")
        Result.failure(translated)
    } catch (e: IOException) {
        Timber.w(e, "Network IO error")
        Result.failure(
            ApiException(
                httpStatus = null,
                errorCode = "NETWORK_IO",
                message = e.message ?: "Network failure",
                cause = e,
            ),
        )
    } catch (t: Throwable) {
        Timber.e(t, "Unexpected error in repository")
        Result.failure(t)
    }
}
