package com.saheb.locker.service

import android.content.Context
import com.saheb.locker.data.local.SecurePreferenceStore
import com.saheb.locker.device.DevicePolicyController
import com.saheb.locker.device.LockStateEnforcer
import com.saheb.locker.domain.model.LockState
import dagger.hilt.android.qualifiers.ApplicationContext
import timber.log.Timber
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
open class LockReconciliationUseCase @Inject constructor(
    @ApplicationContext private val context: Context,
    private val policyController: DevicePolicyController,
    private val prefs: SecurePreferenceStore,
    private val lockStateEnforcer: LockStateEnforcer
) {
    companion object {
        const val RECONCILIATION_UNLOCK_GRACE_MS = 5 * 60 * 1000L // 5 minutes grace
        const val RECONCILIATION_LOCK_REASON = "Backend lock-state reconciliation"
        const val RECONCILIATION_ACTOR = "reconciliation"
    }

    fun reconcileLockState(backendLockStatus: String?) {
        if (backendLockStatus == null) {
            Timber.d("Reconciliation: backend lockStatus is null  -  skipping")
            return
        }

        val localState = policyController.getCurrentLockState()
        val backendWantsLocked = backendLockStatus.equals("locked", ignoreCase = true)
        val localIsLocked = localState.isLocked

        if (backendWantsLocked == localIsLocked) {
            Timber.d(
                "Reconciliation: states match (backend=%s, local=%s)  -  no action",
                backendLockStatus, if (localIsLocked) "locked" else "unlocked",
            )
            return
        }

        if (backendWantsLocked && !localIsLocked) {
            // Check if we recently unlocked the device locally (prevent infinite loop on failed ack)
            val lastUnlock = prefs.lastUnlockTimestamp
            val now = System.currentTimeMillis()
            if (now - lastUnlock < RECONCILIATION_UNLOCK_GRACE_MS) {
                Timber.i(
                    "Reconciliation: backend wants LOCKED but local is UNLOCKED. " +
                        "Skipping reconciliation because device was recently unlocked locally (grace period active)."
                )
                return
            }

            // CRITICAL: Backend says "locked" but device thinks it's unlocked.
            Timber.w(
                "Reconciliation: DIVERGENCE  -  backend=%s but local=unlocked. " +
                    "Enforcing lock immediately.",
                backendLockStatus,
            )
            lockStateEnforcer.lock(
                context = context,
                reason = RECONCILIATION_LOCK_REASON,
                lockedBy = RECONCILIATION_ACTOR,
                revision = 0L
            )
        }
    }
}
