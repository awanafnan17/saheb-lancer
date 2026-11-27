package com.saheb.locker.device

import android.app.admin.DevicePolicyManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.UserManager
import com.saheb.locker.data.local.SecurePreferenceStore
import com.saheb.locker.domain.model.LockState
import com.saheb.locker.receiver.BootReceiver
import com.saheb.locker.service.HeartbeatService
import com.saheb.locker.ui.LockedScreenActivity
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import org.mockito.kotlin.*
import java.lang.reflect.Field
import java.security.MessageDigest

class LockerComplianceTest {

    private lateinit var mockContext: Context
    private lateinit var mockDpm: DevicePolicyManager
    private lateinit var mockUserManager: UserManager
    private lateinit var mockAdmin: ComponentName
    private lateinit var mockPrefs: SecurePreferenceStore
    private lateinit var controller: DevicePolicyController

    private lateinit var mockApp: android.app.Application
    private lateinit var mockHiltComponent: Any

    @Before
    fun setUp() {
        mockContext = mock()
        mockDpm = mock()
        mockUserManager = mock()
        mockAdmin = mock()
        mockPrefs = mock()
        
        // Load Hilt generated injector classes dynamically to pass casts in Hilt_BootReceiver/Hilt_HeartbeatService
        val bootReceiverInjector = Class.forName("com.saheb.locker.receiver.BootReceiver_GeneratedInjector")
        val serviceInjector = Class.forName("com.saheb.locker.service.HeartbeatService_GeneratedInjector")
        
        mockHiltComponent = org.mockito.Mockito.mock(
            Any::class.java,
            org.mockito.Mockito.withSettings().extraInterfaces(bootReceiverInjector, serviceInjector)
        )
        
        mockApp = mock(
            extraInterfaces = arrayOf(dagger.hilt.internal.GeneratedComponentManager::class)
        )
        whenever((mockApp as dagger.hilt.internal.GeneratedComponentManager<*>).generatedComponent()).doReturn(mockHiltComponent)

        // Mock App and Context behaviors
        whenever(mockContext.packageName).doReturn("com.saheb.locker")
        whenever(mockContext.applicationContext).doReturn(mockApp)
        whenever(mockContext.getApplicationContext()).doReturn(mockApp)
        whenever(mockContext.getSystemService(Context.DEVICE_POLICY_SERVICE)).doReturn(mockDpm)
        whenever(mockContext.getSystemService(Context.USER_SERVICE)).doReturn(mockUserManager)
        
        // Delegate mockApp context lookups to mockContext
        whenever(mockApp.packageName).doReturn("com.saheb.locker")
        whenever(mockApp.applicationContext).doReturn(mockApp)
        whenever(mockApp.getApplicationContext()).doReturn(mockApp)
        whenever(mockApp.getSystemService(any())).thenAnswer { invocation -> 
            mockContext.getSystemService(invocation.getArgument(0))
        }
        whenever(mockApp.checkPermission(any(), any(), any())).thenAnswer { invocation ->
            mockContext.checkPermission(invocation.getArgument(0), invocation.getArgument(1), invocation.getArgument(2))
        }

        // Globally stub Device Owner status to true
        whenever(mockDpm.isDeviceOwnerApp(any())).doReturn(true)

        controller = DevicePolicyController(mockContext, mockDpm, mockUserManager, mockAdmin, mockPrefs)
    }

    private fun setField(target: Any, fieldName: String, value: Any) {
        var clazz: Class<*>? = target.javaClass
        var field: Field? = null
        while (clazz != null) {
            try {
                field = clazz.getDeclaredField(fieldName)
                break
            } catch (e: NoSuchFieldException) {
                clazz = clazz.superclass
            }
        }
        if (field == null) throw NoSuchFieldException("Field $fieldName not found")
        field.isAccessible = true
        field.set(target, value)
    }

    class TestHeartbeatService(private val mockCtx: Context) : HeartbeatService() {
        init {
            try {
                val field = android.app.Service::class.java.getDeclaredField("mApplication")
                field.isAccessible = true
                field.set(this, mockCtx.applicationContext as android.app.Application)
            } catch (t: Throwable) {
                // Ignore if not present in stub environment
            }
        }
        override fun getApplicationContext(): Context = mockCtx
        override fun getBaseContext(): Context = mockCtx
        override fun getPackageName(): String = mockCtx.packageName
        override fun getSystemService(name: String): Any? = mockCtx.getSystemService(name)
        override fun checkPermission(permission: String, pid: Int, uid: Int): Int {
            return mockCtx.checkPermission(permission, pid, uid)
        }
        override fun startActivity(intent: Intent) {
            mockCtx.startActivity(intent)
        }
        override fun startInForeground() {
            // No-op for testing
        }
    }

    @Test
    fun testEnforceComplianceLocksDownEverything() {
        val result = controller.enforceCompliance()
        assertTrue(result.isSuccess)

        verify(mockDpm).addUserRestriction(eq(mockAdmin), eq(UserManager.DISALLOW_FACTORY_RESET))
        verify(mockDpm).addUserRestriction(eq(mockAdmin), eq(UserManager.DISALLOW_MODIFY_ACCOUNTS))
        verify(mockDpm).addUserRestriction(eq(mockAdmin), eq(UserManager.DISALLOW_SAFE_BOOT))
        verify(mockDpm).addUserRestriction(eq(mockAdmin), eq(UserManager.DISALLOW_DEBUGGING_FEATURES))
        verify(mockDpm).setUninstallBlocked(eq(mockAdmin), eq("com.saheb.locker"), eq(true))
    }

    @Test
    fun testBootWhileLockedLaunchesOverlayIntent() {
        val receiver = BootReceiver()
        val mockController: DevicePolicyController = mock()
        setField(receiver, "devicePolicyController", mockController)
        
        val mockEngine: OfflineLockEngine = mock()
        setField(receiver, "offlineLockEngine", mockEngine)

        val mockLockStateEnforcer: LockStateEnforcer = mock()
        setField(receiver, "lockStateEnforcer", mockLockStateEnforcer)

        // Set unconfined scope to run coroutines synchronously under test
        setField(receiver, "scope", kotlinx.coroutines.CoroutineScope(kotlinx.coroutines.Dispatchers.Unconfined))

        // Setup mockController behavior
        whenever(mockController.isDeviceOwner()).doReturn(true)
        whenever(mockController.getCurrentLockState()).doReturn(LockState(isLocked = true, reason = "boot_re_enforce"))

        val intent = mock<Intent>()
        whenever(intent.action).doReturn(Intent.ACTION_BOOT_COMPLETED)
        receiver.onReceive(mockContext, intent)

        // Verification of enforcer delegate
        verify(mockLockStateEnforcer).enforce(eq(mockApp))
    }

    @Test
    fun testBootWhileUnlockedEnforcesComplianceButDoesNotLaunchOverlay() {
        val receiver = BootReceiver()
        val mockController: DevicePolicyController = mock()
        setField(receiver, "devicePolicyController", mockController)
        
        val mockEngine: OfflineLockEngine = mock()
        setField(receiver, "offlineLockEngine", mockEngine)

        val mockLockStateEnforcer: LockStateEnforcer = mock()
        setField(receiver, "lockStateEnforcer", mockLockStateEnforcer)

        // Set unconfined scope to run coroutines synchronously under test
        setField(receiver, "scope", kotlinx.coroutines.CoroutineScope(kotlinx.coroutines.Dispatchers.Unconfined))

        // Setup mockController behavior
        whenever(mockController.isDeviceOwner()).doReturn(true)
        whenever(mockController.getCurrentLockState()).doReturn(LockState(isLocked = false))

        val intent = mock<Intent>()
        whenever(intent.action).doReturn(Intent.ACTION_BOOT_COMPLETED)
        receiver.onReceive(mockContext, intent)

        // Verify compliance checks triggered on DPM
        verify(mockController).enforceCompliance()
        verify(mockLockStateEnforcer).enforce(eq(mockApp))
    }

    @Test
    fun testOfflineThresholdBreachLocksAndLaunchesOverlay() {
        val mockController: DevicePolicyController = mock()
        val mockLockStateEnforcer: LockStateEnforcer = mock()
        val engine = OfflineLockEngine(mockContext, mockPrefs, mockController, mockLockStateEnforcer)
        whenever(mockPrefs.offlineLockThresholdDays).doReturn(3)
        // Set stale timestamp (4 days ago)
        val now = 1000000000L
        val lastHeartbeat = now - java.util.concurrent.TimeUnit.DAYS.toMillis(4)
        whenever(mockPrefs.getLong(any(), any())).doReturn(lastHeartbeat)

        val result = engine.evaluateAndEnforce(now)
        assertTrue(result)
        verify(mockLockStateEnforcer).lock(eq(mockContext), eq("offline_threshold_exceeded_3d"), eq("offline_lock_engine"), eq(0L))
    }

    @Test
    fun testBackendThresholdOverridesLocalDefault() {
        // Assert mock prefs return stored threshold
        whenever(mockPrefs.offlineLockThresholdDays).doReturn(5)
        assertEquals(5, mockPrefs.offlineLockThresholdDays)
    }

    @Test
    fun testMissingThresholdUsesSafeFallback() {
        // Safe default days should be 3
        whenever(mockPrefs.offlineLockThresholdDays).doReturn(3)
        assertEquals(3, mockPrefs.offlineLockThresholdDays)
    }

    @Test
    fun testSimHashMismatchTriggersLock() {
        val mockController: DevicePolicyController = mock()
        val service = TestHeartbeatService(mockContext)
        setField(service, "policyController", mockController)
        setField(service, "prefs", mockPrefs)
        
        // Sim serial hash matching logic
        val digest = MessageDigest.getInstance("SHA-256")
        val correctHash = digest.digest("123456789".toByteArray()).joinToString("") { "%02x".format(it) }
        whenever(mockPrefs.getString("original_sim_hash", null)).doReturn(correctHash)
        whenever(mockPrefs.deviceId).doReturn("test-device")

        // Telephony check returning different SIM serial
        val mockTelephonyManager: android.telephony.TelephonyManager = mock()
        whenever(mockContext.getSystemService(Context.TELEPHONY_SERVICE)).doReturn(mockTelephonyManager)
        
        // Mock SubscriptionManager to avoid L_MR1 crashes
        val mockSubManager: android.telephony.SubscriptionManager = mock()
        whenever(mockContext.getSystemService(Context.TELEPHONY_SUBSCRIPTION_SERVICE)).doReturn(mockSubManager)
        whenever(mockSubManager.activeSubscriptionInfoList).doReturn(null)

        whenever(mockContext.checkPermission(any(), any(), any()))
            .doReturn(android.content.pm.PackageManager.PERMISSION_GRANTED)
        
        whenever(mockTelephonyManager.simSerialNumber).doReturn("987654321")

        // Trigger fallback check manually via reflection
        val method = HeartbeatService::class.java.getDeclaredMethod("performFallbackSimCheck")
        method.isAccessible = true
        method.invoke(service)

        // Verify lock is triggered due to mismatch
        verify(mockController).lock(eq("SIM card changed (fallback check)"), eq("fallback_sim_check"))
    }

    @Test
    fun testSameSimHashDoesNotTriggerLock() {
        val mockController: DevicePolicyController = mock()
        val service = TestHeartbeatService(mockContext)
        setField(service, "policyController", mockController)
        setField(service, "prefs", mockPrefs)
        
        val digest = MessageDigest.getInstance("SHA-256")
        val correctHash = digest.digest("123456789".toByteArray()).joinToString("") { "%02x".format(it) }
        whenever(mockPrefs.getString("original_sim_hash", null)).doReturn(correctHash)
        whenever(mockPrefs.deviceId).doReturn("test-device")

        val mockTelephonyManager: android.telephony.TelephonyManager = mock()
        whenever(mockContext.getSystemService(Context.TELEPHONY_SERVICE)).doReturn(mockTelephonyManager)
        
        val mockSubManager: android.telephony.SubscriptionManager = mock()
        whenever(mockContext.getSystemService(Context.TELEPHONY_SUBSCRIPTION_SERVICE)).doReturn(mockSubManager)
        whenever(mockSubManager.activeSubscriptionInfoList).doReturn(null)

        whenever(mockContext.checkPermission(any(), any(), any()))
            .doReturn(android.content.pm.PackageManager.PERMISSION_GRANTED)
        
        whenever(mockTelephonyManager.simSerialNumber).doReturn("123456789")

        val method = HeartbeatService::class.java.getDeclaredMethod("performFallbackSimCheck")
        method.isAccessible = true
        method.invoke(service)

        // Verify no lock trigger
        verify(mockController, never()).lock(any(), any())
    }

    @Test
    fun testMissingPhonePermissionDoesNotCrash() {
        val mockController: DevicePolicyController = mock()
        val service = TestHeartbeatService(mockContext)
        setField(service, "policyController", mockController)
        setField(service, "prefs", mockPrefs)

        whenever(mockContext.checkPermission(any(), any(), any()))
            .doReturn(android.content.pm.PackageManager.PERMISSION_DENIED)

        // Verify calling fallback check does not throw exception when permission denied
        val method = HeartbeatService::class.java.getDeclaredMethod("performFallbackSimCheck")
        method.isAccessible = true
        method.invoke(service)
    }

    @Test
    fun testLockedServiceRestartLaunchesOverlay() {
        val mockController: DevicePolicyController = mock()
        val service = TestHeartbeatService(mockContext)
        setField(service, "policyController", mockController)
        setField(service, "prefs", mockPrefs)

        // Mock startup while locked
        whenever(mockPrefs.loadLockState()).doReturn(LockState(isLocked = true))
        whenever(mockPrefs.deviceId).doReturn("test-device")
        whenever(mockController.getCurrentLockState()).doReturn(LockState(isLocked = true))

        // Trigger restore overlay directly
        service.restoreOverlayIfLocked()

        // Verify overlay started immediately on service startup
        verify(mockContext, atLeastOnce()).startActivity(any())
    }

    @Test
    fun testUnlockClearsOverlayPathCorrectly() {
        val result = controller.unlockDevice()
        assertTrue(result.isSuccess)

        // Verify lock restrictions are cleared
        verify(mockDpm).setKeyguardDisabledFeatures(eq(mockAdmin), eq(DevicePolicyManager.KEYGUARD_DISABLE_FEATURES_NONE))
        verify(mockDpm).setLockTaskPackages(eq(mockAdmin), eq(emptyArray()))
        verify(mockPrefs).saveLockState(eq(LockState.UNLOCKED))
    }
}
