package com.saheb.locker.service

import android.content.Context
import com.saheb.locker.data.local.SecurePreferenceStore
import com.saheb.locker.device.DevicePolicyController
import com.saheb.locker.device.LockStateEnforcer
import com.saheb.locker.domain.model.LockState
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import org.mockito.kotlin.*

class UnlockGracePeriodTest {

    private lateinit var mockPrefs: SecurePreferenceStore
    private lateinit var mockDpc: DevicePolicyController
    private lateinit var mockLockStateEnforcer: LockStateEnforcer
    private lateinit var mockContext: Context
    private lateinit var useCase: LockReconciliationUseCase

    @Before
    fun setUp() {
        mockPrefs = mock()
        mockDpc = mock()
        mockLockStateEnforcer = mock()
        mockContext = mock()
        whenever(mockContext.applicationContext).doReturn(mockContext)

        useCase = LockReconciliationUseCase(
            context = mockContext,
            policyController = mockDpc,
            prefs = mockPrefs,
            lockStateEnforcer = mockLockStateEnforcer
        )
    }

    @Test
    fun testReconcileLockedStateGracePeriodActiveBlocksLock() {
        // Local state is unlocked
        whenever(mockDpc.getCurrentLockState()).doReturn(LockState.UNLOCKED)

        // Last unlock was 1 minute ago (grace is 5 minutes)
        val now = System.currentTimeMillis()
        whenever(mockPrefs.lastUnlockTimestamp).doReturn(now - 60_000L)

        // Run reconciliation: backend wants "locked"
        useCase.reconcileLockState("locked")

        // Verify that lock was NOT enforced
        verify(mockLockStateEnforcer, never()).lock(any(), any(), any(), any())
    }

    @Test
    fun testReconcileLockedStateGracePeriodExpiredEnforcesLock() {
        // Local state is unlocked
        whenever(mockDpc.getCurrentLockState()).doReturn(LockState.UNLOCKED)

        // Last unlock was 6 minutes ago (grace has expired)
        val now = System.currentTimeMillis()
        whenever(mockPrefs.lastUnlockTimestamp).doReturn(now - 360_000L)

        // Run reconciliation: backend wants "locked"
        useCase.reconcileLockState("locked")

        // Verify that lock WAS enforced using Enforcer
        verify(mockLockStateEnforcer).lock(
            context = eq(mockContext),
            reason = eq("Backend lock-state reconciliation"),
            lockedBy = eq("reconciliation"),
            revision = eq(0L)
        )
    }

    @Test
    fun testReconcileUnlockedStateBypassesGracePeriod() {
        // Under the hardened model, reconciliation NEVER automatically unlocks.
        // Even if backend wants "unlocked" and local is LOCKED, reconciliation must do nothing.
        val lockedState = LockState(isLocked = true, reason = "Payment overdue", lockedAt = 123456L, lockedBy = "admin")
        whenever(mockDpc.getCurrentLockState()).doReturn(lockedState)

        useCase.reconcileLockState("unlocked")

        // Verify that no unlock calls were made to enforcer or DPC
        verify(mockLockStateEnforcer, never()).unlock(any(), any())
        verify(mockDpc, never()).unlockDevice()
    }
}
