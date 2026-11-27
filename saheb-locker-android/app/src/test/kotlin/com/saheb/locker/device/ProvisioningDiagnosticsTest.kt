package com.saheb.locker.device

import android.app.Activity
import android.app.admin.DevicePolicyManager
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.PersistableBundle
import com.saheb.locker.BuildConfig
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class ProvisioningDiagnosticsTest {

    private lateinit var fakePreferences: FakeProvisioningDiagnosticPreferences
    private lateinit var fakeTransport: FakeDiagnosticTransport

    private val originalFactory = ProvisioningDiagnosticDependencies.preferencesFactory
    private val originalTransport = ProvisioningDiagnosticReporter.transport

    class FakeProvisioningDiagnosticPreferences : ProvisioningDiagnosticPreferences {
        var savedAttemptId: String = ""

        override fun getAttemptId(): String {
            return normalizeDiagnosticAttemptId(savedAttemptId)
        }

        override fun saveAttemptId(value: String) {
            savedAttemptId = normalizeDiagnosticAttemptId(value)
        }
    }

    class FakeDiagnosticTransport : ProvisioningDiagnosticTransport {
        val payloads = mutableListOf<DiagnosticPayload>()
        var shouldThrow = false

        override fun enqueue(payload: DiagnosticPayload) {
            if (shouldThrow) {
                throw RuntimeException("Simulated transport failure")
            }
            payloads.add(payload)
        }
    }

    @Before
    fun setUp() {
        fakePreferences = FakeProvisioningDiagnosticPreferences()
        fakeTransport = FakeDiagnosticTransport()
        
        ProvisioningDiagnosticDependencies.preferencesFactory = { fakePreferences }
        ProvisioningDiagnosticReporter.transport = fakeTransport
        
        // Wait for any asynchronous startup reports to finish executing, then clear
        Thread.sleep(150)
        fakeTransport.payloads.clear()
    }

    @After
    fun tearDown() {
        ProvisioningDiagnosticDependencies.preferencesFactory = originalFactory
        ProvisioningDiagnosticReporter.transport = originalTransport
    }

    @Test
    fun testGetProvisioningMode_attemptIdExtractedAndPersisted() {
        val adminExtras = PersistableBundle().apply {
            putString("diagnostic_attempt_id", "valid_attempt_12345")
        }
        val intent = Intent(DevicePolicyManager.ACTION_GET_PROVISIONING_MODE).apply {
            putIntegerArrayListExtra(
                DevicePolicyManager.EXTRA_PROVISIONING_ALLOWED_PROVISIONING_MODES,
                arrayListOf(DevicePolicyManager.PROVISIONING_MODE_FULLY_MANAGED_DEVICE)
            )
            putExtra(DevicePolicyManager.EXTRA_PROVISIONING_ADMIN_EXTRAS_BUNDLE, adminExtras)
        }
        val controller = Robolectric.buildActivity(GetProvisioningModeActivity::class.java, intent)
        controller.create()
        val activity = controller.get()
        assertTrue(activity.isFinishing)
        
        val shadowActivity = org.robolectric.Shadows.shadowOf(activity)
        assertEquals(Activity.RESULT_OK, shadowActivity.resultCode)
        assertEquals("valid_attempt_12345", fakePreferences.savedAttemptId)
    }

    @Test
    fun testGetProvisioningMode_invalidAttemptIdBecomesUnknown() {
        val adminExtras = PersistableBundle().apply {
            putString("diagnostic_attempt_id", "bad!") // invalid length
        }
        val intent = Intent(DevicePolicyManager.ACTION_GET_PROVISIONING_MODE).apply {
            putIntegerArrayListExtra(
                DevicePolicyManager.EXTRA_PROVISIONING_ALLOWED_PROVISIONING_MODES,
                arrayListOf(DevicePolicyManager.PROVISIONING_MODE_FULLY_MANAGED_DEVICE)
            )
            putExtra(DevicePolicyManager.EXTRA_PROVISIONING_ADMIN_EXTRAS_BUNDLE, adminExtras)
        }
        val controller = Robolectric.buildActivity(GetProvisioningModeActivity::class.java, intent)
        controller.create()
        val activity = controller.get()
        assertTrue(activity.isFinishing)
        
        val shadowActivity = org.robolectric.Shadows.shadowOf(activity)
        assertEquals(Activity.RESULT_OK, shadowActivity.resultCode)
        assertEquals("unknown", fakePreferences.savedAttemptId)
    }

    @Test
    fun testPureNormalizerValidation() {
        // null -> "unknown"
        assertEquals("unknown", normalizeDiagnosticAttemptId(null))
        
        // empty string -> "unknown"
        assertEquals("unknown", normalizeDiagnosticAttemptId(""))
        assertEquals("unknown", normalizeDiagnosticAttemptId("   "))

        // 7 characters -> "unknown"
        assertEquals("unknown", normalizeDiagnosticAttemptId("1234567"))

        // 8 characters -> "12345678"
        assertEquals("12345678", normalizeDiagnosticAttemptId("12345678"))

        // 80 characters -> valid
        val char80 = "a".repeat(80)
        assertEquals(char80, normalizeDiagnosticAttemptId(char80))

        // 81 characters -> "unknown"
        val char81 = "a".repeat(81)
        assertEquals("unknown", normalizeDiagnosticAttemptId(char81))

        // spaces -> "unknown"
        assertEquals("unknown", normalizeDiagnosticAttemptId("valid attempt"))

        // slash -> "unknown"
        assertEquals("unknown", normalizeDiagnosticAttemptId("valid/attempt"))

        // valid underscore -> valid
        assertEquals("valid_attempt", normalizeDiagnosticAttemptId("valid_attempt"))

        // valid hyphen -> valid
        assertEquals("valid-attempt", normalizeDiagnosticAttemptId("valid-attempt"))

        // valid alphanumeric -> valid
        assertEquals("validAttempt123", normalizeDiagnosticAttemptId("validAttempt123"))
    }

    @Test
    fun testReporterBehavior_invalidStagesIgnored() {
        val mockContext = Robolectric.setupActivity(Activity::class.java)
        ProvisioningDiagnosticReporter.report(mockContext, "INVALID_STAGE")
        
        // Should not be passed to transport
        assertTrue(fakeTransport.payloads.isEmpty())
    }

    @Test
    fun testReporterBehavior_neverThrows() {
        val mockContext = Robolectric.setupActivity(Activity::class.java)
        fakeTransport.shouldThrow = true
        
        // Should catch internally and not throw
        try {
            ProvisioningDiagnosticReporter.report(mockContext, "APP_ON_CREATE")
        } catch (t: Throwable) {
            org.junit.Assert.fail("Reporter propagated exception: ${t.message}")
        }
    }

    @Test
    fun testReporterBehavior_payloadCorrectness() {
        val mockContext = Robolectric.setupActivity(Activity::class.java)
        fakePreferences.savedAttemptId = "valid_attempt_123"
        
        ProvisioningDiagnosticReporter.report(mockContext, "APP_ON_CREATE")
        
        // Allow background launch to dispatch
        Thread.sleep(150)
        
        assertEquals(1, fakeTransport.payloads.size)
        val payload = fakeTransport.payloads[0]
        
        assertEquals("valid_attempt_123", payload.attemptId)
        assertEquals("APP_ON_CREATE", payload.stage)
        assertEquals(BuildConfig.VERSION_CODE, payload.versionCode)
        assertEquals(Build.VERSION.SDK_INT, payload.sdkInt)
        assertFalse(payload.timestamp.isEmpty())
    }
}
