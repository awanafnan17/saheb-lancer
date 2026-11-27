package com.saheb.locker.receiver

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import com.saheb.locker.BuildConfig
import com.saheb.locker.data.local.SecurePreferenceStore
import com.saheb.locker.device.DevicePolicyController
import com.saheb.locker.device.LockStateEnforcer
import com.saheb.locker.device.OfflineLockEngine
import com.saheb.locker.ui.LockedScreenActivity
import dagger.hilt.android.AndroidEntryPoint
import timber.log.Timber
import javax.inject.Inject

/**
 * Debug-only broadcast receiver for testing enforcement behavior via adb.
 *
 * Usage:
 *   adb shell am broadcast -a com.saheb.locker.DEBUG_LOCK -n com.saheb.locker/.receiver.DebugCommandReceiver
 *   adb shell am broadcast -a com.saheb.locker.DEBUG_UNLOCK -n com.saheb.locker/.receiver.DebugCommandReceiver
 *   adb shell am broadcast -a com.saheb.locker.DEBUG_STATUS -n com.saheb.locker/.receiver.DebugCommandReceiver
 *   adb shell am broadcast -a com.saheb.locker.DEBUG_CLEAR_TAMPER -n com.saheb.locker/.receiver.DebugCommandReceiver
 *
 * This receiver is gate-checked to DEBUG builds only. It will refuse to
 * execute in release builds as a safety measure.
 */
@AndroidEntryPoint
class DebugCommandReceiver : BroadcastReceiver() {

    @Inject lateinit var devicePolicyController: DevicePolicyController
    @Inject lateinit var offlineLockEngine: OfflineLockEngine
    @Inject lateinit var prefs: SecurePreferenceStore
    @Inject lateinit var lockStateEnforcer: LockStateEnforcer

    override fun onReceive(context: Context, intent: Intent) {
        if (!BuildConfig.DEBUG) {
            Timber.w("DebugCommandReceiver: blocked in non-debug build")
            return
        }

        when (intent.action) {
            ACTION_LOCK -> {
                Timber.i("DebugCommandReceiver: LOCK command received")
                val reason = intent.getStringExtra("reason") ?: "manual_debug_test"
                val lockedBy = intent.getStringExtra("lockedBy") ?: "adb_debug"
                lockStateEnforcer.lock(context, reason = reason, lockedBy = lockedBy, revision = 0L)
            }

            ACTION_UNLOCK -> {
                Timber.i("DebugCommandReceiver: UNLOCK command received")
                lockStateEnforcer.unlock(context, revision = 0L)
            }

            ACTION_STATUS -> {
                val lockState = devicePolicyController.getCurrentLockState()
                val isDO = devicePolicyController.isDeviceOwner()
                val isAdmin = devicePolicyController.isAdminActive()
                val isOfflineLocked = offlineLockEngine.isOfflineLocked()
                val lastHB = offlineLockEngine.lastHeartbeatMillis()
                Timber.i(
                    "DebugCommandReceiver: STATUS -> isLocked=%b, reason=%s, isDO=%b, isAdmin=%b, offlineLocked=%b, lastHeartbeat=%d",
                    lockState.isLocked, lockState.reason, isDO, isAdmin, isOfflineLocked, lastHB,
                )
            }

            ACTION_CLEAR_TAMPER -> {
                Timber.i("DebugCommandReceiver: CLEAR_TAMPER command received")
                prefs.isTamperDetected = false
                devicePolicyController.unlockDevice()
                Timber.i("DebugCommandReceiver: tamper flag cleared + unlock applied")
            }
        }
    }

    companion object {
        const val ACTION_LOCK = "com.saheb.locker.DEBUG_LOCK"
        const val ACTION_UNLOCK = "com.saheb.locker.DEBUG_UNLOCK"
        const val ACTION_STATUS = "com.saheb.locker.DEBUG_STATUS"
        const val ACTION_CLEAR_TAMPER = "com.saheb.locker.DEBUG_CLEAR_TAMPER"
    }
}
