package com.saheb.locker.device

import android.content.Context
import com.saheb.locker.data.local.SecurePreferenceStore
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import org.mockito.kotlin.*
import java.util.concurrent.TimeUnit

class OfflineLockEngineTest {

    private lateinit var mockContext: Context
    private lateinit var mockPrefs: SecurePreferenceStore
    private lateinit var mockDpc: DevicePolicyController
    private lateinit var mockLockStateEnforcer: LockStateEnforcer
    private lateinit var engine: OfflineLockEngine

    @Before
    fun setUp() {
        mockContext = mock()
        mockPrefs = mock()
        mockDpc = mock()
        mockLockStateEnforcer = mock()
        engine = OfflineLockEngine(mockContext, mockPrefs, mockDpc, mockLockStateEnforcer)
    }

    @Test
    fun testOfflineThresholdRespectedAndFallbackWorks() {
        // Default threshold is 3 days
        whenever(mockPrefs.offlineLockThresholdDays).doReturn(3)

        // Stamp is 2 days ago (fresh)
        val now = 1000000000L
        val lastHeartbeat = now - TimeUnit.DAYS.toMillis(2)
        whenever(mockPrefs.getLong(eq(OfflineLockEngine.KEY_LAST_HEARTBEAT), any())).doReturn(lastHeartbeat)
        whenever(mockPrefs.getBoolean(eq(OfflineLockEngine.KEY_OFFLINE_LOCK), any())).doReturn(false)

        val result = engine.evaluateAndEnforce(now)
        assertFalse(result)
        verify(mockLockStateEnforcer, never()).lock(any(), any(), any(), any())
    }

    @Test
    fun testDeviceLocksAfterThresholdExceeded() {
        // Threshold set to 3 days
        whenever(mockPrefs.offlineLockThresholdDays).doReturn(3)

        // Stamp is 4 days ago (stale)
        val now = 1000000000L
        val lastHeartbeat = now - TimeUnit.DAYS.toMillis(4)
        whenever(mockPrefs.getLong(eq(OfflineLockEngine.KEY_LAST_HEARTBEAT), any())).doReturn(lastHeartbeat)
        whenever(mockLockStateEnforcer.lock(any(), any(), any(), any())).doReturn(true)

        val result = engine.evaluateAndEnforce(now)
        assertTrue(result)
        verify(mockPrefs).setBoolean(OfflineLockEngine.KEY_OFFLINE_LOCK, true)
        verify(mockLockStateEnforcer).lock(eq(mockContext), eq("offline_threshold_exceeded_3d"), eq("offline_lock_engine"), eq(0L))
    }

    @Test
    fun testDeviceDoesNotLockPostEnrollmentBeforeFirstHeartbeat() {
        // Never stamped (lastHeartbeat = 0L)
        val now = 1000000000L
        whenever(mockPrefs.getLong(eq(OfflineLockEngine.KEY_LAST_HEARTBEAT), any())).doReturn(0L)

        val result = engine.evaluateAndEnforce(now)
        assertFalse(result)
        verify(mockLockStateEnforcer, never()).lock(any(), any(), any(), any())
    }

    @Test
    fun testClockTamperingRollbackTriggersLock() {
        whenever(mockPrefs.offlineLockThresholdDays).doReturn(3)

        // Heartbeat is stamped in the future compared to 'now' (e.g. clock rolled backwards)
        val now = 1000000000L
        val lastHeartbeat = now + 10000L
        whenever(mockPrefs.getLong(eq(OfflineLockEngine.KEY_LAST_HEARTBEAT), any())).doReturn(lastHeartbeat)
        whenever(mockLockStateEnforcer.lock(any(), any(), any(), any())).doReturn(true)

        val result = engine.evaluateAndEnforce(now)
        assertTrue(result)
        verify(mockLockStateEnforcer).lock(eq(mockContext), eq("offline_threshold_exceeded_3d"), eq("offline_lock_engine"), eq(0L))
    }

    @Test
    fun testEvaluationFailureTriggersFailSecureLock() {
        // Force an exception during evaluation (e.g. prefs throws)
        whenever(mockPrefs.getLong(eq(OfflineLockEngine.KEY_LAST_HEARTBEAT), any())).thenThrow(RuntimeException("DB corrupt"))
        whenever(mockLockStateEnforcer.lock(any(), any(), any(), any())).doReturn(true)

        val result = engine.evaluateAndEnforce()
        assertTrue(result)
        verify(mockPrefs).setBoolean(OfflineLockEngine.KEY_OFFLINE_LOCK, true)
        verify(mockLockStateEnforcer).lock(eq(mockContext), eq("offline_lock_evaluation_failure"), eq("offline_lock_engine"), eq(0L))
    }

    @Test
    fun testRecordHeartbeatResetsOfflineLockFlag() {
        val now = 2000000000L
        whenever(mockPrefs.getBoolean(eq(OfflineLockEngine.KEY_OFFLINE_LOCK), any())).doReturn(true)

        engine.recordHeartbeat(now)
        verify(mockPrefs).setLong(OfflineLockEngine.KEY_LAST_HEARTBEAT, now)
        verify(mockPrefs).setBoolean(OfflineLockEngine.KEY_OFFLINE_LOCK, false)
    }
}
