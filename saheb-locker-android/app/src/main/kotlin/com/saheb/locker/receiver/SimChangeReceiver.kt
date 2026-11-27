package com.saheb.locker.receiver

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.telephony.SubscriptionManager
import android.telephony.TelephonyManager
import android.os.Build
import com.saheb.locker.data.local.SecurePreferenceStore
import com.saheb.locker.device.DevicePolicyController
import com.saheb.locker.device.LockStateEnforcer
import com.saheb.locker.service.HeartbeatService
import com.saheb.locker.ui.LockedScreenActivity
import dagger.hilt.android.AndroidEntryPoint
import timber.log.Timber
import java.security.MessageDigest
import javax.inject.Inject

/**
 * Detects SIM card changes and immediately locks the device.
 *
 * Listens for system broadcasts indicating SIM state changes.
 * When a SIM swap or removal is detected, the device is locked
 * immediately and the event is reported to the backend via
 * HeartbeatService.
 *
 * Security: This receiver is not exported. Only system broadcasts
 * (protected by android.permission.READ_PHONE_STATE) trigger it.
 */
@AndroidEntryPoint
class SimChangeReceiver : BroadcastReceiver() {

    @Inject lateinit var prefs: SecurePreferenceStore
    @Inject lateinit var policyController: DevicePolicyController
    @Inject lateinit var lockStateEnforcer: LockStateEnforcer

    override fun onReceive(context: Context, intent: Intent) {
        val action = intent.action ?: return
        Timber.d("SimChangeReceiver: received action=%s", action)

        try {
            checkSimChange(context)
        } catch (t: Throwable) {
            Timber.e(t, "SimChangeReceiver: error checking SIM state")
        }
    }

    private fun checkSimChange(context: Context) {
        val originalHash = prefs.getString(KEY_ORIGINAL_SIM_HASH)
        if (originalHash.isNullOrBlank()) {
            // No original SIM stored yet (pre-enrollment). Store current.
            val currentHash = getCurrentSimHash(context)
            if (!currentHash.isNullOrBlank()) {
                prefs.setString(KEY_ORIGINAL_SIM_HASH, currentHash)
                Timber.i("SimChangeReceiver: stored initial SIM hash")
            }
            return
        }

        val currentHash = getCurrentSimHash(context)

        // SIM removed (no SIM present)
        if (currentHash.isNullOrBlank()) {
            Timber.w("SimChangeReceiver: SIM removed, locking device")
            triggerSimChangeLock(context, "SIM card removed")
            return
        }

        // SIM changed (different from original)
        if (currentHash != originalHash) {
            Timber.w("SimChangeReceiver: SIM changed (hash mismatch), locking device")
            triggerSimChangeLock(context, "SIM card changed")
            return
        }

        Timber.d("SimChangeReceiver: SIM unchanged")
    }

    private fun triggerSimChangeLock(context: Context, reason: String) {
        // Record the event
        prefs.setBoolean(KEY_SIM_CHANGE_DETECTED, true)
        prefs.setLong(KEY_SIM_CHANGE_TIMESTAMP, System.currentTimeMillis())

        // Lock device immediately using Enforcer
        lockStateEnforcer.lock(
            context = context,
            reason = reason,
            lockedBy = LOCKED_BY,
            revision = 0L
        )

        // Trigger immediate heartbeat to report event
        try {
            val serviceIntent = Intent(context, HeartbeatService::class.java)
            androidx.core.content.ContextCompat.startForegroundService(context, serviceIntent)
        } catch (t: Throwable) {
            Timber.e(t, "SimChangeReceiver: failed to start HeartbeatService")
        }
    }

    /**
     * Get a SHA-256 hash of the current SIM serial number(s).
     * Returns null if no SIM is present or permission is denied.
     * We hash the serial for privacy; the raw value is never stored.
     */
    @Suppress("MissingPermission")
    private fun getCurrentSimHash(context: Context): String? {
        return try {
            val tm = context.getSystemService(Context.TELEPHONY_SERVICE) as TelephonyManager

            // Try SubscriptionManager for multi-SIM on API 22+
            val serials = mutableListOf<String>()

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP_MR1) {
                val sm = SubscriptionManager.from(context)
                val subList = sm.activeSubscriptionInfoList
                if (subList != null) {
                    for (sub in subList) {
                        val iccId = sub.iccId
                        if (!iccId.isNullOrBlank()) {
                            serials.add(iccId)
                        }
                    }
                }
            }

            // Fallback: use TelephonyManager.getSimSerialNumber for single SIM
            if (serials.isEmpty()) {
                @Suppress("DEPRECATION")
                val serial = tm.simSerialNumber
                if (!serial.isNullOrBlank()) {
                    serials.add(serial)
                }
            }

            if (serials.isEmpty()) return null

            // Sort for deterministic hash across SIM slots
            serials.sort()
            val combined = serials.joinToString("|")

            // SHA-256 hash
            val digest = MessageDigest.getInstance("SHA-256")
            val hashBytes = digest.digest(combined.toByteArray())
            hashBytes.joinToString("") { "%02x".format(it) }
        } catch (se: SecurityException) {
            Timber.w("SimChangeReceiver: READ_PHONE_STATE not granted")
            null
        } catch (t: Throwable) {
            Timber.e(t, "SimChangeReceiver: error reading SIM info")
            null
        }
    }

    companion object {
        const val KEY_ORIGINAL_SIM_HASH = "original_sim_hash"
        const val KEY_SIM_CHANGE_DETECTED = "sim_change_detected_flag"
        const val KEY_SIM_CHANGE_TIMESTAMP = "sim_change_timestamp"
        private const val LOCKED_BY = "sim_change_receiver"
    }
}
