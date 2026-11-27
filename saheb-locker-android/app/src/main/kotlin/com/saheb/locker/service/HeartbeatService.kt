package com.saheb.locker.service

import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.os.BatteryManager
import android.os.Build
import android.os.IBinder
import android.telephony.SubscriptionManager
import android.telephony.TelephonyManager
import androidx.core.content.ContextCompat
import com.saheb.locker.BuildConfig
import com.saheb.locker.data.api.dto.HeartbeatLockState
import com.saheb.locker.data.api.dto.HeartbeatRequest
import com.saheb.locker.data.local.SecurePreferenceStore
import com.saheb.locker.data.repository.DeviceRepository
import com.saheb.locker.device.DevicePolicyController
import com.saheb.locker.device.LockStateEnforcer
import com.saheb.locker.device.FrpManager
import com.saheb.locker.device.OfflineLockEngine
import com.saheb.locker.domain.model.DeviceCommand
import com.saheb.locker.domain.model.HeartbeatResult
import com.saheb.locker.domain.model.PendingAck
import com.saheb.locker.location.LocationReporter
import com.saheb.locker.receiver.SimChangeReceiver
import com.saheb.locker.ui.LockedScreenActivity
import dagger.hilt.android.AndroidEntryPoint
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import timber.log.Timber
import java.security.MessageDigest
import javax.inject.Inject

/**
 * Long-lived foreground service that owns the device's "stay current with the
 * backend" loop.
 *
 * Cadence: configured via BuildConfig.HEARTBEAT_INTERVAL_MS (1 min debug,
 * 5 min release). WorkManager (CommandWorker) runs at a slower cadence as a
 * watchdog  -  they intentionally overlap so a process kill is recovered by
 * the next worker tick.
 *
 * Flow per tick:
 *   1. Build a HeartbeatRequest with current telemetry (battery, lock state,
 *      admin status, client version).
 *   2. POST to /devices/{deviceId}/heartbeat.
 *   3. **RECONCILIATION**  -  compare backend lockStatus against local state.
 *      If they diverge, apply backend truth immediately. This handles:
 *        - App data cleared / SharedPreferences lost
 *        - Reinstall over existing Device Owner
 *        - pendingCommand already consumed by a previous instance
 *   4. If response contains a signed CommandEnvelope, verify RS256 and execute.
 *   5. Acknowledge the command via /devices/{deviceId}/commands/{commandId}/ack.
 *   6. On network failure, delegate to OfflineLockEngine.
 *
 * Reconciliation precedes command processing. This is critical because:
 *   - A command may duplicate what reconciliation already did (backend says
 *     "locked" AND sends a LOCK command). Running reconciliation first is
 *     idempotent  -  the command then becomes a no-op.
 *   - A command may contradict reconciliation (unlikely  -  would require
 *     a race between a portal operator and the heartbeat). The command
 *     wins because it's fresher (signed with a timestamp).
 *
 * Failure modes:
 *   - Network failure (offline, DNS, 5xx): hand off to OfflineLockEngine,
 *     which decides whether the heartbeat gap has exceeded the 24h grace
 *     window and locks if so.
 *   - Auth failure: surfaced by the repository as ApiException.isAuthFailure.
 *     We let the OfflineLockEngine handle it the same way as a network
 *     failure  -  the device cannot be considered "in contact" without auth.
 *   - Process death: START_STICKY + onTaskRemoved() restart keep us alive
 *     across user-initiated swipe-aways and OOM kills.
 */
@AndroidEntryPoint
open class HeartbeatService : Service() {

    @Inject lateinit var repository: DeviceRepository
    @Inject lateinit var policyController: DevicePolicyController
    @Inject lateinit var offlineLockEngine: OfflineLockEngine
    @Inject lateinit var prefs: SecurePreferenceStore
    @Inject lateinit var locationReporter: LocationReporter
    @Inject lateinit var frpManager: FrpManager
    @Inject lateinit var lockStateEnforcer: LockStateEnforcer
    @Inject lateinit var lockReconciliationUseCase: LockReconciliationUseCase

    private val serviceScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private var simChangeReceiver: SimChangeReceiver? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        Timber.i("HeartbeatService onCreate")

        NotificationHelper.createChannel(this)
        startInForeground()

        // Restart Resilience: If already locked locally, relaunch overlay immediately on service start
        restoreOverlayIfLocked()

        // Compliance: If already enrolled, enforce compliance restrictions
        if (!prefs.deviceId.isNullOrBlank()) {
            policyController.enforceCompliance()
        }

        // Initial fallback SIM check on service startup
        if (!prefs.deviceId.isNullOrBlank()) {
            try {
                performFallbackSimCheck()
            } catch (t: Throwable) {
                Timber.e(t, "Failed to execute initial fallback SIM check")
            }
        }

        try {
            val receiver = SimChangeReceiver()
            val filter = IntentFilter().apply {
                addAction("android.intent.action.SIM_STATE_CHANGED")
                addAction("android.telephony.action.SIM_CARD_STATE_CHANGED")
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                registerReceiver(receiver, filter, Context.RECEIVER_NOT_EXPORTED)
            } else {
                registerReceiver(receiver, filter)
            }
            simChangeReceiver = receiver
            Timber.i("SimChangeReceiver dynamically registered")
        } catch (t: Throwable) {
            Timber.e(t, "Failed to register SimChangeReceiver dynamically")
        }

        serviceScope.launch {
            while (isActive) {
                runOneTick()
                delay(BuildConfig.HEARTBEAT_INTERVAL_MS)
            }
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == "com.saheb.locker.TRIGGER_ENROLLMENT") {
            serviceScope.launch {
                Timber.i("Manual trigger: initiating enrollment")
                attemptEnrollment()
            }
        }
        return START_STICKY
    }

    override fun onTaskRemoved(rootIntent: Intent?) {
        super.onTaskRemoved(rootIntent)
        // Swipe-away from recents removes our task but the service stays.
        // Re-queue ourselves explicitly so devices that aggressively kill
        // detached services bring us back.
        Timber.w("HeartbeatService onTaskRemoved  -  re-requesting start")
        val restart = Intent(applicationContext, HeartbeatService::class.java)
        applicationContext.startForegroundService(restart)
    }

    override fun onDestroy() {
        Timber.i("HeartbeatService onDestroy")
        serviceScope.cancel()
        simChangeReceiver?.let {
            try {
                unregisterReceiver(it)
                Timber.i("SimChangeReceiver unregistered successfully")
            } catch (t: Throwable) {
                Timber.e(t, "Failed to unregister SimChangeReceiver")
            }
        }
        super.onDestroy()
    }

    // region -------- internals --------

    open fun startInForeground() {
        val notification = NotificationHelper.buildForegroundNotification(this)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            // API 34+: foreground service type must match a declared
            // FOREGROUND_SERVICE_* permission. Heartbeats are data sync.
            startForeground(
                NotificationHelper.FOREGROUND_NOTIFICATION_ID,
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC,
            )
        } else {
            startForeground(NotificationHelper.FOREGROUND_NOTIFICATION_ID, notification)
        }
    }

    private suspend fun runOneTick() {
        var deviceId = prefs.deviceId
        if (deviceId.isNullOrBlank()) {
            Timber.d("HeartbeatService tick  -  no deviceId yet, attempting enrollment")
            attemptEnrollment()
            deviceId = prefs.deviceId
            if (deviceId.isNullOrBlank()) {
                return
            }
            Timber.i("HeartbeatService: proceeding with immediate first heartbeat post-enrollment success")
        }

        // Perform fallback SIM check on every tick
        try {
            performFallbackSimCheck()
        } catch (t: Throwable) {
            Timber.e(t, "Error during tick fallback SIM check")
        }

        val request = buildHeartbeatRequest(deviceId)
        val result = repository.sendHeartbeat(deviceId, request)
        result.fold(
            onSuccess = { heartbeatResult ->
                offlineLockEngine.recordHeartbeat()
                Timber.i("HeartbeatService: heartbeat sent successfully")

                // Step A: Reconcile backend lockStatus vs local state.
                // This MUST run before command processing so that a device
                // with lost local state re-locks immediately, even if no
                // pendingCommand exists.
                reconcileLockState(heartbeatResult.backendLockStatus)

                // Step B: Process any signed command (LOCK/UNLOCK/WIPE).
                // Commands are fresher than the reconciliation baseline  - 
                // if they conflict, the command wins (it was issued after
                // the lockStatus snapshot in the heartbeat response).
                handleCommand(heartbeatResult.command, deviceId)

                // Step C: Drain any pending ACKs
                drainPendingAcks(deviceId)
            },
            onFailure = { t ->
                Timber.w(t, "HeartbeatService heartbeat failed  -  evaluating offline lock")
                offlineLockEngine.evaluateAndEnforce()
            },
        )
    }

    /**
     * Attempt device self-enrollment if no deviceId is stored yet.
     * After successful enrollment, enable FRP protection.
     */
    private suspend fun attemptEnrollment() {
        var token = prefs.enrollmentToken
        if (token.isNullOrBlank()) {
            Timber.w("HeartbeatService: enrollment token is missing, checking config fallback inline")
            fetchFallbackConfigInline()
            token = prefs.enrollmentToken
        }
        if (token.isNullOrBlank()) {
            Timber.w("HeartbeatService: enrollment blocked. No enrollment token is set.")
            return
        }

        Timber.i("HeartbeatService: initiating standard token-based enrollment")
        val tm = getSystemService(Context.TELEPHONY_SERVICE) as? TelephonyManager
        @Suppress("DEPRECATION", "MissingPermission")
        val deviceImei = try { tm?.deviceId } catch (t: Throwable) { null }
        val finalImei = if (!deviceImei.isNullOrBlank() && deviceImei.length == 15 && deviceImei.all { it.isDigit() }) {
            deviceImei
        } else {
            "999" + System.currentTimeMillis().toString().takeLast(12)
        }

        val result = repository.enroll(
            com.saheb.locker.data.api.dto.EnrollmentRequest(
                enrollmentToken = token,
                tenantId = prefs.tenantId ?: "default",
                imei = finalImei,
                deviceModel = Build.MODEL,
                androidVersion = Build.VERSION.RELEASE,
                manufacturer = Build.MANUFACTURER,
            )
        )
        result.fold(
            onSuccess = {
                Timber.i("HeartbeatService: enrollment succeeded, deviceId=%s", prefs.deviceId)
                prefs.setString("last_enroll_error", null)
                prefs.setInt("last_http_code", 200)
                // Enforce compliance restrictions immediately post-enrollment
                policyController.enforceCompliance()
                // Enable FRP after successful enrollment
                frpManager.enableFrpProtection()
                    .onSuccess { Timber.i("HeartbeatService: FRP enabled after enrollment") }
                    .onFailure { Timber.w(it, "HeartbeatService: FRP enable failed (non-fatal)") }
            },
            onFailure = { t ->
                Timber.w(t, "HeartbeatService: enrollment failed (will retry next tick)")
                prefs.setString("last_enroll_error", t.message ?: t.toString())
                val httpStatus = if (t is com.saheb.locker.data.api.ApiException) t.httpStatus ?: -1 else -2
                prefs.setInt("last_http_code", httpStatus)
                // On 400/401 failures, refresh token from fallback config
                if (httpStatus in listOf(400, 401)) {
                    Timber.i("HeartbeatService: enrollment rejected (%d), refreshing fallback config", httpStatus)
                    fetchFallbackConfigInline()
                }
            },
        )
    }

    private suspend fun fetchFallbackConfigInline() = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) {
        try {
            val configUrl = com.saheb.locker.BuildConfig.PROVISIONING_CONFIG_URL
            Timber.i("HeartbeatService Fallback config: fetching from %s", configUrl)
            
            val url = java.net.URL(configUrl)
            val conn = url.openConnection() as java.net.HttpURLConnection
            conn.connectTimeout = 5000
            conn.readTimeout = 5000
            conn.setRequestProperty("Accept", "application/json")
            
            val responseCode = conn.responseCode
            prefs.setInt("fallback_config_http", responseCode)
            if (responseCode == 200) {
                val body = conn.inputStream.bufferedReader().readText()
                // Simple JSON extract
                val serverUrl = extractJsonString(body, "serverUrl")
                    ?: extractJsonString(body, "server_url")
                val enrollToken = extractJsonString(body, "enrollmentToken")
                    ?: extractJsonString(body, "enrollment_token")
                
                if (!serverUrl.isNullOrBlank() && 
                    (prefs.backendBaseUrl.isNullOrBlank() || prefs.backendBaseUrl == com.saheb.locker.BuildConfig.BACKEND_BASE_URL)) {
                    val normalized = com.saheb.locker.device.LockerDeviceAdminReceiver.normalizeAndValidateUrl(serverUrl)
                    if (!normalized.isNullOrBlank()) {
                        prefs.backendBaseUrl = normalized
                        prefs.setString("provisioning_extras_source", "fallback_config_service")
                    }
                }
                if (!enrollToken.isNullOrBlank() &&
                    (prefs.enrollmentToken.isNullOrBlank() || prefs.deviceId.isNullOrBlank())) {
                    prefs.enrollmentToken = enrollToken
                    prefs.setBoolean("provisioning_extras_received", true)
                }
            } else {
                prefs.setString("fallback_config_error", "Service HTTP $responseCode")
            }
            conn.disconnect()
        } catch (t: Throwable) {
            Timber.w(t, "HeartbeatService Fallback config fetch failed")
            prefs.setString("fallback_config_error", "Service: ${t.javaClass.simpleName}: ${t.message}")
        }
    }

    private fun extractJsonString(json: String, key: String): String? {
        val pattern = "\"$key\"\\s*:\\s*\"([^\"]*)\""
        val match = Regex(pattern).find(json) ?: return null
        return match.groupValues[1].takeIf { it.isNotBlank() }
    }

    /**
     * Build the heartbeat request with current device telemetry.
     */
    private suspend fun buildHeartbeatRequest(deviceId: String): HeartbeatRequest {
        val batteryInfo = getBatteryInfo()
        val lockState = prefs.loadLockState()

        // Read SIM serial(s)
        val simInfo = readSimSerials()

        // Store original SIM hash on first successful read
        val originalHash = prefs.getString(SimChangeReceiver.KEY_ORIGINAL_SIM_HASH)
        if (originalHash.isNullOrBlank() && simInfo.first != null) {
            val combined = listOfNotNull(simInfo.first, simInfo.second)
                .sorted().joinToString("|")
            val digest = MessageDigest.getInstance("SHA-256")
            val hash = digest.digest(combined.toByteArray())
                .joinToString("") { "%02x".format(it) }
            prefs.setString(SimChangeReceiver.KEY_ORIGINAL_SIM_HASH, hash)
            Timber.i("HeartbeatService: stored original SIM hash")
        }

        // Read SIM change status
        val simChanged = prefs.getBoolean(SimChangeReceiver.KEY_SIM_CHANGE_DETECTED, false)

        // Read location
        val location = locationReporter.getLocation()

        // Read FRP status
        val frpEnabled = frpManager.isFrpEnabled()

        return HeartbeatRequest(
            deviceId = deviceId,
            batteryLevel = batteryInfo.first,
            isCharging = batteryInfo.second,
            simSerial1 = simInfo.first,
            simSerial2 = simInfo.second,
            simChangeDetected = simChanged,
            latitude = location?.latitude,
            longitude = location?.longitude,
            accuracy = location?.accuracy,
            lockState = HeartbeatLockState(
                isLocked = lockState.isLocked,
                reason = lockState.reason,
                lockedAt = lockState.lockedAt,
                lockedBy = lockState.lockedBy,
            ),
            failedPasswordAttempts = prefs.failedPasswordAttempts,
            isAdminActive = prefs.isAdminEnabled,
            isDeviceOwner = true,
            tamperDetected = prefs.isTamperDetected,
            frpEnabled = frpEnabled,
            clientVersion = BuildConfig.VERSION_NAME,
            clientTimestamp = System.currentTimeMillis(),
        )
    }

    /**
     * Read SIM serial numbers from TelephonyManager.
     * Returns a pair of (slot1, slot2) serial numbers.
     */
    @Suppress("MissingPermission")
    private fun readSimSerials(): Pair<String?, String?> {
        val hasPermission = try {
            applicationContext.checkPermission(
                android.Manifest.permission.READ_PHONE_STATE,
                android.os.Process.myPid(),
                android.os.Process.myUid()
            ) == PackageManager.PERMISSION_GRANTED
        } catch (t: Throwable) {
            false
        }
        if (!hasPermission) {
            return Pair(null, null)
        }

        return try {
            var sim1: String? = null
            var sim2: String? = null

            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP_MR1) {
                    val sm = SubscriptionManager.from(applicationContext)
                    val subs = sm.activeSubscriptionInfoList
                    if (subs != null) {
                        for (sub in subs) {
                            val iccId = sub.iccId
                            if (!iccId.isNullOrBlank()) {
                                if (sub.simSlotIndex == 0) sim1 = iccId
                                else if (sub.simSlotIndex == 1) sim2 = iccId
                            }
                        }
                    }
                }
            } catch (t: Throwable) {
                Timber.w(t, "HeartbeatService: SubscriptionManager lookup failed, falling back to TelephonyManager")
            }

            // Fallback for single SIM
            if (sim1 == null) {
                val tm = applicationContext.getSystemService(Context.TELEPHONY_SERVICE) as TelephonyManager
                @Suppress("DEPRECATION")
                sim1 = tm.simSerialNumber
            }

            Pair(sim1, sim2)
        } catch (se: SecurityException) {
            Timber.w("HeartbeatService: READ_PHONE_STATE not granted")
            Pair(null, null)
        } catch (t: Throwable) {
            Timber.w(t, "HeartbeatService: failed to read SIM serials")
            Pair(null, null)
        }
    }

    /**
     * Get battery level and charging status from the sticky BATTERY_CHANGED broadcast.
     */
    private fun getBatteryInfo(): Pair<Int?, Boolean?> {
        return try {
            val filter = IntentFilter(Intent.ACTION_BATTERY_CHANGED)
            val batteryStatus = applicationContext.registerReceiver(null, filter)
            val level = batteryStatus?.getIntExtra(BatteryManager.EXTRA_LEVEL, -1)
            val scale = batteryStatus?.getIntExtra(BatteryManager.EXTRA_SCALE, -1)
            val batteryPct = if (level != null && scale != null && scale > 0) {
                (level * 100) / scale
            } else null

            val status = batteryStatus?.getIntExtra(BatteryManager.EXTRA_STATUS, -1)
            val isCharging = status == BatteryManager.BATTERY_STATUS_CHARGING ||
                    status == BatteryManager.BATTERY_STATUS_FULL

            Pair(batteryPct, isCharging)
        } catch (t: Throwable) {
            Timber.w(t, "Failed to read battery info")
            Pair(null, null)
        }
    }

    // region -------- lock-state reconciliation --------

    /**
     * Authoritative lock-state reconciliation.
     *
     * Compares the backend's canonical [backendLockStatus] with the device's
     * locally persisted lock state and corrects any divergence.
     *
     * This handles the critical failure mode where:
     *   - The device was locked via the portal.
     *   - The pendingCommand was consumed and acknowledged.
     *   - App data was cleared (or SharedPreferences re-encrypted).
     *   - On next heartbeat, local state is "unlocked" but backend is "locked".
     *
     * Without this reconciliation, the device would remain unlocked until
     * a NEW lock command is issued  -  an unacceptable security gap.
     *
     * **Idempotency:** Both [DevicePolicyController.lock] and
     * [DevicePolicyController.unlockDevice] are idempotent. If a subsequent
     * command duplicates the reconciliation action, it's a no-op. If it
     * contradicts reconciliation (race between portal operator and
     * heartbeat), the command wins because it runs second.
     *
     * **No infinite loops:** The heartbeat reports the CURRENT local state
     * at send time. After reconciliation fixes the local state, the NEXT
     * heartbeat will report the corrected state. The backend compares on
     * lockStatus field, not on the heartbeat body  -  so there's no
     * feedback loop.
     *
     * @param backendLockStatus  "locked" or "unlocked" from the backend,
     *     or null if the server omitted it (legacy compat  -  skip reconciliation).
     */
    private fun reconcileLockState(backendLockStatus: String?) {
        lockReconciliationUseCase.reconcileLockState(backendLockStatus)
    }

    // endregion

    private suspend fun handleCommand(command: DeviceCommand?, deviceId: String) {
        if (command == null) {
            Timber.d("HeartbeatService tick  -  no pending command")
            return
        }

        val cmdId = command.commandId
        if (!cmdId.isNullOrBlank()) {
            if (prefs.getProcessedCommandIds().contains(cmdId)) {
                Timber.w("HeartbeatService: command %s already executed, ignoring to prevent replay", cmdId)
                repository.acknowledgeCommand(deviceId, cmdId)
                return
            }
        }

        val success = when (command) {
            is DeviceCommand.Lock -> {
                Timber.i("HeartbeatService applying Lock from %s, revision=%d", command.issuedBy, command.revision)
                lockStateEnforcer.lock(
                    context = applicationContext,
                    reason = command.reason,
                    lockedBy = command.issuedBy,
                    revision = command.revision
                )
            }
            is DeviceCommand.Unlock -> {
                Timber.i("HeartbeatService applying Unlock from %s, revision=%d", command.issuedBy, command.revision)
                lockStateEnforcer.unlock(
                    context = applicationContext,
                    revision = command.revision
                )
            }
            DeviceCommand.Wipe -> {
                Timber.w("HeartbeatService received Wipe  -  deferred to wipe worker")
                return
            }
            DeviceCommand.HeartbeatAck -> {
                Timber.d("HeartbeatService received HeartbeatAck")
                return
            }
        }

        // Acknowledge the command using the commandId threaded from the JWT
        if (success && !cmdId.isNullOrBlank()) {
            prefs.addProcessedCommandId(cmdId)
            // Persist-Before-ACK: State is already committed locally in the lockStateEnforcer.
            // We now attempt to acknowledge. If acknowledgement fails, we queue it for retry.
            repository.acknowledgeCommand(deviceId, cmdId)
                .onSuccess {
                    Timber.i("Command %s acknowledged successfully", cmdId)
                    prefs.removePendingAck(cmdId)
                }
                .onFailure { t ->
                    Timber.w(t, "Command ack failed, queuing for retry")
                    prefs.addPendingAck(cmdId)
                }
        }
    }

    // endregion

    private suspend fun drainPendingAcks(deviceId: String) {
        val now = System.currentTimeMillis()
        val pending = prefs.getPendingAcks().filter { now >= it.nextRetryTime }
        if (pending.isEmpty()) return
        Timber.i("Draining %d pending command acknowledgements", pending.size)

        for (ack in pending) {
            repository.acknowledgeCommand(deviceId, ack.commandId)
                .onSuccess {
                    Timber.i("Pending Command %s acknowledged successfully", ack.commandId)
                    prefs.removePendingAck(ack.commandId)
                }
                .onFailure { t ->
                    val nextAttempts = ack.attempts + 1
                    val delayMs = (30_000L * (1L shl minOf(nextAttempts, 10))).coerceAtMost(3600_000L)
                    val nextTime = System.currentTimeMillis() + delayMs
                    Timber.w(t, "Failed to acknowledge pending command %s, retrying in %d ms (attempt %d)", ack.commandId, delayMs, nextAttempts)
                    prefs.updatePendingAck(ack.copy(attempts = nextAttempts, nextRetryTime = nextTime))
                }
        }
    }

    private fun performFallbackSimCheck() {
        val simInfo = readSimSerials()
        val combined = listOfNotNull(simInfo.first, simInfo.second)

        val originalHash = prefs.getString(SimChangeReceiver.KEY_ORIGINAL_SIM_HASH)
        if (originalHash.isNullOrBlank()) {
            if (combined.isNotEmpty()) {
                val digest = MessageDigest.getInstance("SHA-256")
                val hash = digest.digest(combined.sorted().joinToString("|").toByteArray())
                    .joinToString("") { "%02x".format(it) }
                prefs.setString(SimChangeReceiver.KEY_ORIGINAL_SIM_HASH, hash)
                Timber.i("HeartbeatService: stored original SIM hash (fallback check)")
            }
            return
        }

        val currentHash = if (combined.isEmpty()) {
            null
        } else {
            val digest = MessageDigest.getInstance("SHA-256")
            digest.digest(combined.sorted().joinToString("|").toByteArray())
                .joinToString("") { "%02x".format(it) }
        }

        if (currentHash.isNullOrBlank()) {
            Timber.w("Fallback SIM check: SIM removed! Locking device.")
            triggerSimChangeLock("SIM card removed (fallback check)")
        } else if (currentHash != originalHash) {
            Timber.w("Fallback SIM check: SIM changed! Locking device.")
            triggerSimChangeLock("SIM card changed (fallback check)")
        }
    }

    private fun triggerSimChangeLock(reason: String) {
        prefs.setBoolean(SimChangeReceiver.KEY_SIM_CHANGE_DETECTED, true)
        prefs.setLong(SimChangeReceiver.KEY_SIM_CHANGE_TIMESTAMP, System.currentTimeMillis())

        policyController.lock(reason = reason, lockedBy = "fallback_sim_check")
        try {
            val intent = LockedScreenActivity.newIntent(applicationContext)
            startActivity(intent)
        } catch (t: Throwable) {
            Timber.e(t, "Fallback SIM check: failed to launch LockedScreenActivity")
        }
    }

    fun restoreOverlayIfLocked() {
        val lockState = policyController.getCurrentLockState()
        if (lockState.isLocked) {
            Timber.i("HeartbeatService: started while locked. Restoring LockedScreenActivity overlay.")
            try {
                val intent = LockedScreenActivity.newIntent(this)
                startActivity(intent)
            } catch (t: Throwable) {
                println("RESTORE_OVERLAY_ERROR: " + t.toString())
                t.printStackTrace()
                Timber.e(t, "Failed to restore LockedScreenActivity on service onCreate")
            }
        }
    }

    private companion object {
        const val COMMAND_ACK_LABEL = "heartbeat"

        /** Reason string persisted in LockState when reconciliation triggers a lock. */
        const val RECONCILIATION_LOCK_REASON = "Backend lock-state reconciliation"

        /** Actor identifier for reconciliation-triggered locks. */
        const val RECONCILIATION_ACTOR = "reconciliation"

        /** Grace period to delay auto-relock checks after local unlocks. */
        const val RECONCILIATION_UNLOCK_GRACE_MS = 5 * 60 * 1000L
    }
}
