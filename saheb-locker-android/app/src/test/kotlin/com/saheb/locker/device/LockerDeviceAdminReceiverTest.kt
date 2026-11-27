package com.saheb.locker.device

import android.app.admin.DevicePolicyManager
import android.content.Context
import android.content.Intent
import com.saheb.locker.data.local.SecurePreferenceStore
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.mockito.kotlin.*
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], application = TestApplication::class)
class LockerDeviceAdminReceiverTest {

    private lateinit var mockContext: Context
    private lateinit var mockDpm: DevicePolicyManager
    private lateinit var mockPrefs: SecurePreferenceStore
    private lateinit var receiver: LockerDeviceAdminReceiver

    @Before
    fun setUp() {
        mockContext = mock()
        mockDpm = mock()
        mockPrefs = mock()

        whenever(mockContext.getSystemService(Context.DEVICE_POLICY_SERVICE)).doReturn(mockDpm)
        whenever(mockContext.packageName).doReturn("com.saheb.locker")

        receiver = LockerDeviceAdminReceiver()
        try {
            val field = LockerDeviceAdminReceiver::class.java.getDeclaredField("prefs")
            field.isAccessible = true
            field.set(receiver, mockPrefs)
        } catch (e: Exception) {
            // Ignore or fail
        }
    }

    @Test
    fun testOnProfileProvisioningComplete_whenProfileOwner_callsSetProfileEnabledExactlyOnce() {
        whenever(mockDpm.isProfileOwnerApp(any())).doReturn(true)
        whenever(mockDpm.isDeviceOwnerApp(any())).doReturn(false)

        val intent = Intent()
        receiver.onProfileProvisioningComplete(mockContext, intent)

        verify(mockDpm, times(1)).setProfileEnabled(any())
    }

    @Test
    fun testOnProfileProvisioningComplete_whenDeviceOwner_doesNotCallSetProfileEnabled() {
        whenever(mockDpm.isProfileOwnerApp(any())).doReturn(false)
        whenever(mockDpm.isDeviceOwnerApp(any())).doReturn(true)

        val intent = Intent()
        receiver.onProfileProvisioningComplete(mockContext, intent)

        verify(mockDpm, never()).setProfileEnabled(any())
    }

    @Test
    fun testOnProfileProvisioningComplete_whenNeitherOwner_doesNotCallSetProfileEnabled() {
        whenever(mockDpm.isProfileOwnerApp(any())).doReturn(false)
        whenever(mockDpm.isDeviceOwnerApp(any())).doReturn(false)

        val intent = Intent()
        receiver.onProfileProvisioningComplete(mockContext, intent)

        verify(mockDpm, never()).setProfileEnabled(any())
    }

    @Test
    fun testOnProfileProvisioningComplete_duplicateCallbackIsSafe() {
        whenever(mockDpm.isProfileOwnerApp(any())).doReturn(true)
        whenever(mockDpm.isDeviceOwnerApp(any())).doReturn(false)

        val intent = Intent()
        // First call
        receiver.onProfileProvisioningComplete(mockContext, intent)
        // Second call
        receiver.onProfileProvisioningComplete(mockContext, intent)

        verify(mockDpm, times(2)).setProfileEnabled(any())
    }
}
