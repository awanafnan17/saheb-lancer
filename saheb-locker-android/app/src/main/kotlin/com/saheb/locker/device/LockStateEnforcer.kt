package com.saheb.locker.device

import android.content.Context
import android.content.Intent
import com.saheb.locker.domain.model.LockState
import com.saheb.locker.data.local.SecurePreferenceStore
import com.saheb.locker.ui.LockedScreenActivity
import timber.log.Timber
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class LockStateEnforcer @Inject constructor(
    private val policyController: DevicePolicyController,
    private val prefs: SecurePreferenceStore
) {
    private val lock = Any()

    /**
     * Entry point to evaluate and enforce the current persistent lock state.
     * Safe to call from BootReceiver, Heartbeat, CommandWorker, ScreenOn, SimChange, etc.
     */
    fun enforce(context: Context) {
        synchronized(lock) {
            val state = prefs.loadLockState()
            Timber.d("LockStateEnforcer.enforce: isLocked=%b, revision=%d, reason=%s", state.isLocked, state.revision, state.reason)
            if (state.isLocked) {
                // Apply DPM restrictions
                policyController.setScreenLockPermanently()
                
                // Launch LockedScreenActivity kiosk overlay
                try {
                    val intent = LockedScreenActivity.newIntent(context).apply {
                        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                        addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP)
                    }
                    context.startActivity(intent)
                    Timber.d("LockedScreenActivity launched from Enforcer")
                } catch (t: Throwable) {
                    Timber.e(t, "Failed to launch LockedScreenActivity from Enforcer")
                }
            } else {
                policyController.unlockDevice()
            }
        }
    }

    /**
     * Process a LOCK command with sequence/revision checking.
     */
    fun lock(context: Context, reason: String, lockedBy: String, revision: Long): Boolean {
        synchronized(lock) {
            val currentRevision = prefs.lastAppliedRevision
            if (revision > 0 && revision <= currentRevision) {
                Timber.w("Rejecting stale/duplicate LOCK command: incoming revision=%d, current applied revision=%d", revision, currentRevision)
                return false
            }

            Timber.i("Applying LOCK command: revision=%d, reason=%s, by=%s", revision, reason, lockedBy)
            val state = LockState(
                isLocked = true,
                reason = reason,
                lockedAt = System.currentTimeMillis(),
                lockedBy = lockedBy,
                revision = if (revision > 0) revision else currentRevision
            )
            prefs.saveLockState(state)
            enforce(context)
            return true
        }
    }

    /**
     * Process an UNLOCK command with sequence/revision checking.
     */
    fun unlock(context: Context, revision: Long): Boolean {
        synchronized(lock) {
            val currentRevision = prefs.lastAppliedRevision
            if (revision > 0 && revision <= currentRevision) {
                Timber.w("Rejecting stale/duplicate UNLOCK command: incoming revision=%d, current applied revision=%d", revision, currentRevision)
                return false
            }

            Timber.i("Applying UNLOCK command: revision=%d", revision)
            val state = LockState(
                isLocked = false,
                reason = null,
                lockedAt = null,
                lockedBy = null,
                revision = if (revision > 0) revision else currentRevision
            )
            prefs.saveLockState(state)
            enforce(context)
            return true
        }
    }
}
