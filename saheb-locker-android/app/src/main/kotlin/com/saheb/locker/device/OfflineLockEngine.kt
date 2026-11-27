package com.saheb.locker.device

import android.content.Context
import com.saheb.locker.data.local.SecurePreferenceStore
import dagger.hilt.android.qualifiers.ApplicationContext
import timber.log.Timber
import java.util.concurrent.TimeUnit
import javax.inject.Inject
import javax.inject.Singleton

/**
 * Decides whether the device should be locked because the backend has not
 * been reachable for too long.
 *
 * Threat model:
 *   - A hostile holder of an enrolled device tries to defeat remote control by
 *     keeping the device permanently offline (airplane mode / faraday bag /
 *     SIM removed). Without this engine, a missed remote-lock command means
 *     the device stays unlocked indefinitely.
 *   - Mitigation: every successful heartbeat stamps `lastHeartbeat`. If the
 *     gap between now and `lastHeartbeat` exceeds the offline grace period
 *     (24h), this engine pushes the device into the locked state on its own.
 *
 * Fail-secure rules (applied in order):
 *   1. If we can't read the persisted heartbeat at all → lock.
 *   2. If our own evaluation throws → lock.
 *   3. If we successfully read a stamp older than the threshold → lock.
 *   4. If `lastHeartbeat == 0` (never stamped, e.g., immediately post-
 *      enrollment before the first heartbeat fires) → DO NOT lock. This is
 *      the only "fail-open" branch and it exists because locking a device
 *      that has never had a chance to phone home would brick fresh
 *      enrollments.
 *
 * The engine is intentionally side-effect-light beyond DPM:
 *   - Persists an `offlineLock` boolean so the UI / heartbeat can render
 *     the reason without re-deriving it from timestamps.
 *   - Updates `lastHeartbeat` only via [recordHeartbeat]  -  never clears it.
 *
 * Callers:
 *   - BootReceiver on BOOT_COMPLETED.
 *   - HeartbeatService when a heartbeat round fails (Step 5 part 2).
 *   - CommandWorker as a periodic safety net (Step 5 part 2).
 */
@Singleton
class OfflineLockEngine @Inject constructor(
    @ApplicationContext private val context: Context,
    private val prefs: SecurePreferenceStore,
    private val devicePolicyController: DevicePolicyController,
    private val lockStateEnforcer: LockStateEnforcer,
) {

    /**
     * Evaluate the heartbeat freshness and lock the device if the threshold
     * has been crossed.
     *
     * @return true if the device is (now) offline-locked, false otherwise.
     */
    fun evaluateAndEnforce(nowMillis: Long = System.currentTimeMillis()): Boolean {
        return try {
            val lastHeartbeat = readLastHeartbeat()
            val shouldLock = shouldLock(lastHeartbeat, nowMillis)

            if (shouldLock) {
                val ageMs = if (lastHeartbeat > 0L) nowMillis - lastHeartbeat else -1L
                val thresholdMs = getOfflineThresholdMs()
                val thresholdDays = prefs.offlineLockThresholdDays
                Timber.w(
                    "OfflineLockEngine: heartbeat stale (ageMs=%d, threshold=%d)  -  locking",
                    ageMs,
                    thresholdMs,
                )
                applyOfflineLock(reason = "offline_threshold_exceeded_${thresholdDays}d")
                true
            } else {
                Timber.d(
                    "OfflineLockEngine: heartbeat fresh (last=%d, now=%d)",
                    lastHeartbeat,
                    nowMillis,
                )
                false
            }
        } catch (t: Throwable) {
            Timber.e(t, "OfflineLockEngine: evaluation failed  -  fail-secure lock")
            applyOfflineLock(reason = REASON_EVALUATION_FAILURE)
            true
        }
    }

    /**
     * Stamp a fresh heartbeat. Clears the offlineLock flag because a
     * successful heartbeat by definition means the device is back online.
     * Does NOT release a DPM-applied lock  -  that requires an explicit
     * unlock command from the backend.
     */
    fun recordHeartbeat(nowMillis: Long = System.currentTimeMillis()) {
        prefs.setLong(KEY_LAST_HEARTBEAT, nowMillis)
        if (prefs.getBoolean(KEY_OFFLINE_LOCK, false)) {
            prefs.setBoolean(KEY_OFFLINE_LOCK, false)
            Timber.i("OfflineLockEngine: cleared offlineLock flag after heartbeat")
        }
    }

    /** Whether the last evaluation classified the device as offline-locked. */
    fun isOfflineLocked(): Boolean = prefs.getBoolean(KEY_OFFLINE_LOCK, false)

    /** Most recent heartbeat timestamp in epoch millis, or 0 if never stamped. */
    fun lastHeartbeatMillis(): Long = readLastHeartbeat()

    // region -------- internal --------

    private fun readLastHeartbeat(): Long = prefs.getLong(KEY_LAST_HEARTBEAT, 0L)

    private fun shouldLock(lastHeartbeat: Long, now: Long): Boolean {
        // Fail-open ONLY for the never-stamped case  -  see class KDoc.
        if (lastHeartbeat <= 0L) return false
        // Defensive: a clock that has been rolled backwards behind the last
        // stamp implies tampering. Treat as stale.
        if (now < lastHeartbeat) return true
        return (now - lastHeartbeat) >= getOfflineThresholdMs()
    }

    private fun getOfflineThresholdMs(): Long {
        val days = prefs.offlineLockThresholdDays
        return TimeUnit.DAYS.toMillis(days.toLong())
    }

    private fun applyOfflineLock(reason: String) {
        prefs.setBoolean(KEY_OFFLINE_LOCK, true)
        lockStateEnforcer.lock(context, reason = reason, lockedBy = LOCKED_BY, revision = 0L)
    }

    // endregion

    companion object {
        const val KEY_LAST_HEARTBEAT = "last_heartbeat_timestamp"
        const val KEY_OFFLINE_LOCK = "offline_lock_flag"

        private const val LOCKED_BY = "offline_lock_engine"
        private const val REASON_EVALUATION_FAILURE = "offline_lock_evaluation_failure"
    }
}
