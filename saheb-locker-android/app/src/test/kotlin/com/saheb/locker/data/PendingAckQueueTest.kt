package com.saheb.locker.data

import android.content.SharedPreferences
import com.saheb.locker.data.local.SecurePreferenceStore
import com.saheb.locker.data.repository.DeviceRepository
import com.saheb.locker.domain.model.PendingAck
import com.saheb.locker.service.HeartbeatService
import com.squareup.moshi.Moshi
import com.squareup.moshi.Types
import kotlinx.coroutines.test.runTest
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import org.mockito.Answers
import org.mockito.Mockito
import org.mockito.kotlin.*
import java.lang.reflect.Method

class PendingAckQueueTest {

    private lateinit var store: SecurePreferenceStore
    private lateinit var mockSharedPrefs: SharedPreferences
    private lateinit var mockEditor: SharedPreferences.Editor
    private val moshi = Moshi.Builder().build()
    private val adapter = moshi.adapter<List<PendingAck>>(Types.newParameterizedType(List::class.java, PendingAck::class.java))

    @Before
    fun setUp() {
        store = Mockito.mock(SecurePreferenceStore::class.java, Answers.CALLS_REAL_METHODS)

        mockSharedPrefs = mock()
        mockEditor = mock()
        whenever(mockSharedPrefs.edit()).doReturn(mockEditor)
        whenever(mockEditor.putString(any(), any())).doReturn(mockEditor)

        injectField(store, "prefs", mockSharedPrefs)
        injectField(store, "pendingAcksAdapter", adapter)
    }

    private fun injectField(target: Any, name: String, value: Any) {
        val field = target.javaClass.getDeclaredField(name)
        field.isAccessible = true
        field.set(target, value)
    }

    @Test
    fun testPendingAckSerializationAndDeserialization() {
        val acks = listOf(
            PendingAck(commandId = "cmd_1", attempts = 2, nextRetryTime = 123456789L)
        )
        val json = adapter.toJson(acks)

        // Deserialization check
        whenever(mockSharedPrefs.getString(eq("pending_acks_json"), anyOrNull())).doReturn(json)
        val loaded = store.getPendingAcks()
        assertEquals(1, loaded.size)
        assertEquals("cmd_1", loaded[0].commandId)
        assertEquals(2, loaded[0].attempts)
        assertEquals(123456789L, loaded[0].nextRetryTime)

        // Serialization check on adding
        store.addPendingAck("cmd_2")
        val expectedList = listOf(
            PendingAck(commandId = "cmd_1", attempts = 2, nextRetryTime = 123456789L),
            PendingAck(commandId = "cmd_2", attempts = 0, nextRetryTime = 0L)
        )
        val expectedJson = adapter.toJson(expectedList)
        verify(mockEditor).putString(eq("pending_acks_json"), eq(expectedJson))
    }

    @Test
    fun testDrainPendingAcksSuccessfulAckClearsQueue() = runTest {
        val service = HeartbeatService()
        val mockRepo = mock<DeviceRepository>()

        injectField(service, "prefs", store)
        injectField(service, "repository", mockRepo)

        // Load 1 pending ack ready for retry
        val ack = PendingAck(commandId = "cmd_success", attempts = 0, nextRetryTime = 0L)
        whenever(store.getPendingAcks()).doReturn(listOf(ack))
        whenever(mockRepo.acknowledgeCommand(eq("device_123"), eq("cmd_success"))).doReturn(Result.success(Unit))

        val drainMethod = HeartbeatService::class.java.declaredMethods.first { it.name == "drainPendingAcks" }
        drainMethod.isAccessible = true

        val continuation = object : kotlin.coroutines.Continuation<Unit> {
            override val context: kotlin.coroutines.CoroutineContext = kotlin.coroutines.EmptyCoroutineContext
            override fun resumeWith(result: Result<Unit>) {}
        }
        drainMethod.invoke(service, "device_123", continuation)

        // Successful ack should remove it from queue
        verify(store).removePendingAck(eq("cmd_success"))
        verify(store, never()).updatePendingAck(any())
    }

    @Test
    fun testDrainPendingAcksFailedAckPreservesQueueAndAppliesBackoff() = runTest {
        val service = HeartbeatService()
        val mockRepo = mock<DeviceRepository>()

        injectField(service, "prefs", store)
        injectField(service, "repository", mockRepo)

        // Load 1 pending ack ready for retry (attempt count 1)
        val ack = PendingAck(commandId = "cmd_fail", attempts = 1, nextRetryTime = 0L)
        whenever(store.getPendingAcks()).doReturn(listOf(ack))
        whenever(mockRepo.acknowledgeCommand(eq("device_123"), eq("cmd_fail"))).doReturn(Result.failure(Exception("Network error")))

        val drainMethod = HeartbeatService::class.java.declaredMethods.first { it.name == "drainPendingAcks" }
        drainMethod.isAccessible = true

        val continuation = object : kotlin.coroutines.Continuation<Unit> {
            override val context: kotlin.coroutines.CoroutineContext = kotlin.coroutines.EmptyCoroutineContext
            override fun resumeWith(result: Result<Unit>) {}
        }
        drainMethod.invoke(service, "device_123", continuation)

        // Failed ack should update it in the queue with incremented attempts (1 -> 2)
        // and next retry time using backoff: 30s * 2^2 = 120s
        val captor = argumentCaptor<PendingAck>()
        verify(store).updatePendingAck(captor.capture())
        verify(store, never()).removePendingAck(any())

        val updatedAck = captor.firstValue
        assertEquals("cmd_fail", updatedAck.commandId)
        assertEquals(2, updatedAck.attempts)
        // Next retry time should be approximately now + 120,000ms
        val expectedTimeMin = System.currentTimeMillis() + 110_000L
        val expectedTimeMax = System.currentTimeMillis() + 130_000L
        assertTrue(updatedAck.nextRetryTime in expectedTimeMin..expectedTimeMax)
    }
}
