package com.saheb.locker.data

import android.content.SharedPreferences
import com.saheb.locker.data.local.SecurePreferenceStore
import com.squareup.moshi.Moshi
import com.squareup.moshi.Types
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import org.mockito.Answers
import org.mockito.Mockito
import org.mockito.kotlin.*

class CommandReplayRegistryTest {

    private lateinit var store: SecurePreferenceStore
    private lateinit var mockSharedPrefs: SharedPreferences
    private lateinit var mockEditor: SharedPreferences.Editor

    @Before
    fun setUp() {
        // Construct the store bypassing the constructor using Mockito Answers.CALLS_REAL_METHODS
        store = Mockito.mock(SecurePreferenceStore::class.java, Answers.CALLS_REAL_METHODS)

        mockSharedPrefs = mock()
        mockEditor = mock()
        whenever(mockSharedPrefs.edit()).doReturn(mockEditor)
        whenever(mockEditor.putString(any(), any())).doReturn(mockEditor)

        val moshi = Moshi.Builder().build()
        val adapter = moshi.adapter<List<String>>(Types.newParameterizedType(List::class.java, String::class.java))

        // Inject the required fields
        injectField(store, "prefs", mockSharedPrefs)
        injectField(store, "processedCommandIdsAdapter", adapter)
    }

    private fun injectField(target: Any, name: String, value: Any) {
        val field = target.javaClass.getDeclaredField(name)
        field.isAccessible = true
        field.set(target, value)
    }

    @Test
    fun testNewCommandIdIsAcceptedAndSaved() {
        // Mock preferences to return null (no commands processed yet)
        whenever(mockSharedPrefs.getString(eq("processed_command_ids"), anyOrNull())).doReturn(null)

        val ids = store.getProcessedCommandIds()
        assertTrue(ids.isEmpty())

        // Add a new command ID
        store.addProcessedCommandId("cmd_123")

        // Verify that it serializes and saves ["cmd_123"]
        verify(mockEditor).putString(eq("processed_command_ids"), eq("[\"cmd_123\"]"))
        verify(mockEditor).apply()
    }

    @Test
    fun testDuplicateCommandIdIsIgnored() {
        // Already processed: ["cmd_123"]
        whenever(mockSharedPrefs.getString(eq("processed_command_ids"), anyOrNull())).doReturn("[\"cmd_123\"]")

        store.addProcessedCommandId("cmd_123")

        // Editor should never be invoked because it is a duplicate
        verify(mockSharedPrefs, never()).edit()
    }

    @Test
    fun testRegistryCapsOldIdsAtOneHundred() {
        // Populate 100 processed IDs
        val initialIds = (1..100).map { "cmd_$it" }
        val moshi = Moshi.Builder().build()
        val adapter = moshi.adapter<List<String>>(Types.newParameterizedType(List::class.java, String::class.java))
        val json = adapter.toJson(initialIds)

        whenever(mockSharedPrefs.getString(eq("processed_command_ids"), anyOrNull())).doReturn(json)

        // Add 101st command
        store.addProcessedCommandId("cmd_101")

        // Verify that the oldest ("cmd_1") is removed, and "cmd_101" is appended at the end
        val expected = (2..101).map { "cmd_$it" }
        val expectedJson = adapter.toJson(expected)

        verify(mockEditor).putString(eq("processed_command_ids"), eq(expectedJson))
    }
}
