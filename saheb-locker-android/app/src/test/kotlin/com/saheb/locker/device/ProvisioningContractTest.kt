package com.saheb.locker.device

import android.app.Activity
import android.app.admin.DevicePolicyManager
import android.content.Context
import android.content.Intent
import android.os.PersistableBundle
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.mockito.kotlin.*
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], application = TestApplication::class)
class ProvisioningContractTest {

    @Test
    fun testGetProvisioningMode_fullyManagedOnly() {
        val intent = Intent(DevicePolicyManager.ACTION_GET_PROVISIONING_MODE).apply {
            putIntegerArrayListExtra(
                DevicePolicyManager.EXTRA_PROVISIONING_ALLOWED_PROVISIONING_MODES,
                arrayListOf(DevicePolicyManager.PROVISIONING_MODE_FULLY_MANAGED_DEVICE)
            )
        }
        val controller = Robolectric.buildActivity(GetProvisioningModeActivity::class.java, intent)
        controller.create()
        val activity = controller.get()
        assertTrue(activity.isFinishing)
        val shadowActivity = shadowOf(activity)
        assertEquals(Activity.RESULT_OK, shadowActivity.resultCode)
        assertEquals(
            DevicePolicyManager.PROVISIONING_MODE_FULLY_MANAGED_DEVICE,
            shadowActivity.resultIntent.getIntExtra(DevicePolicyManager.EXTRA_PROVISIONING_MODE, -1)
        )
    }

    @Test
    fun testGetProvisioningMode_managedProfileOnly() {
        val intent = Intent(DevicePolicyManager.ACTION_GET_PROVISIONING_MODE).apply {
            putIntegerArrayListExtra(
                DevicePolicyManager.EXTRA_PROVISIONING_ALLOWED_PROVISIONING_MODES,
                arrayListOf(DevicePolicyManager.PROVISIONING_MODE_MANAGED_PROFILE)
            )
        }
        val controller = Robolectric.buildActivity(GetProvisioningModeActivity::class.java, intent)
        controller.create()
        val activity = controller.get()
        assertTrue(activity.isFinishing)
        val shadowActivity = shadowOf(activity)
        assertEquals(Activity.RESULT_CANCELED, shadowActivity.resultCode)
    }

    @Test
    fun testGetProvisioningMode_bothModes() {
        val intent = Intent(DevicePolicyManager.ACTION_GET_PROVISIONING_MODE).apply {
            putIntegerArrayListExtra(
                DevicePolicyManager.EXTRA_PROVISIONING_ALLOWED_PROVISIONING_MODES,
                arrayListOf(
                    DevicePolicyManager.PROVISIONING_MODE_MANAGED_PROFILE,
                    DevicePolicyManager.PROVISIONING_MODE_FULLY_MANAGED_DEVICE
                )
            )
        }
        val controller = Robolectric.buildActivity(GetProvisioningModeActivity::class.java, intent)
        controller.create()
        val activity = controller.get()
        assertTrue(activity.isFinishing)
        val shadowActivity = shadowOf(activity)
        assertEquals(Activity.RESULT_OK, shadowActivity.resultCode)
        assertEquals(
            DevicePolicyManager.PROVISIONING_MODE_FULLY_MANAGED_DEVICE,
            shadowActivity.resultIntent.getIntExtra(DevicePolicyManager.EXTRA_PROVISIONING_MODE, -1)
        )
    }

    @Test
    fun testGetProvisioningMode_missingModes() {
        val intent = Intent(DevicePolicyManager.ACTION_GET_PROVISIONING_MODE)
        val controller = Robolectric.buildActivity(GetProvisioningModeActivity::class.java, intent)
        controller.create()
        val activity = controller.get()
        assertTrue(activity.isFinishing)
        val shadowActivity = shadowOf(activity)
        assertEquals(Activity.RESULT_CANCELED, shadowActivity.resultCode)
    }

    @Test
    fun testGetProvisioningMode_adminExtrasPreserved() {
        val adminExtras = PersistableBundle().apply {
            putString("tenant_id", "my_tenant_123")
            putString("backend_base_url", "https://emilockers.com/api/v1/")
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
        val shadowActivity = shadowOf(activity)
        assertEquals(Activity.RESULT_OK, shadowActivity.resultCode)
        val returnedExtras = shadowActivity.resultIntent.getParcelableExtra<PersistableBundle>(
            DevicePolicyManager.EXTRA_PROVISIONING_ADMIN_EXTRAS_BUNDLE
        )
        assertEquals("my_tenant_123", returnedExtras?.getString("tenant_id"))
        assertEquals("https://emilockers.com/api/v1/", returnedExtras?.getString("backend_base_url"))
    }

    @Test
    fun testAdminPolicyCompliance_asDeviceOwner() {
        val mockDpm = mock<DevicePolicyManager>()
        whenever(mockDpm.isDeviceOwnerApp(any())).doReturn(true)
        whenever(mockDpm.isProfileOwnerApp(any())).doReturn(false)

        val app = RuntimeEnvironment.getApplication()
        val shadowApp = shadowOf(app)
        shadowApp.setSystemService(Context.DEVICE_POLICY_SERVICE, mockDpm)

        val intent = Intent(DevicePolicyManager.ACTION_ADMIN_POLICY_COMPLIANCE)
        val controller = Robolectric.buildActivity(AdminPolicyComplianceActivity::class.java, intent)
        controller.create()
        val activity = controller.get()
        assertTrue(activity.isFinishing)

        val shadowActivity = shadowOf(activity)
        assertEquals(Activity.RESULT_OK, shadowActivity.resultCode)
        verify(mockDpm, never()).setProfileEnabled(any())
    }

    @Test
    fun testAdminPolicyCompliance_asProfileOwner() {
        val mockDpm = mock<DevicePolicyManager>()
        whenever(mockDpm.isDeviceOwnerApp(any())).doReturn(false)
        whenever(mockDpm.isProfileOwnerApp(any())).doReturn(true)

        val app = RuntimeEnvironment.getApplication()
        val shadowApp = shadowOf(app)
        shadowApp.setSystemService(Context.DEVICE_POLICY_SERVICE, mockDpm)

        val intent = Intent(DevicePolicyManager.ACTION_ADMIN_POLICY_COMPLIANCE)
        val controller = Robolectric.buildActivity(AdminPolicyComplianceActivity::class.java, intent)
        controller.create()
        val activity = controller.get()
        assertTrue(activity.isFinishing)

        val shadowActivity = shadowOf(activity)
        assertEquals(Activity.RESULT_OK, shadowActivity.resultCode)
        verify(mockDpm, times(1)).setProfileEnabled(any())
    }

    @Test
    fun testProvisioningSuccessful_networkAndDatabaseOffline() {
        val intent = Intent(DevicePolicyManager.ACTION_PROVISIONING_SUCCESSFUL)
        val controller = Robolectric.buildActivity(ProvisioningSuccessfulActivity::class.java, intent)
        controller.create()
        val activity = controller.get()
        assertTrue(activity.isFinishing)

        val shadowActivity = shadowOf(activity)
        assertEquals(Activity.RESULT_OK, shadowActivity.resultCode)
    }
}
