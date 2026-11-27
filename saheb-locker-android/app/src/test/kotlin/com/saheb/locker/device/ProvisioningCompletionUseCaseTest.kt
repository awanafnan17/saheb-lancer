package com.saheb.locker.device

import com.saheb.locker.provisioning.*
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.mockito.kotlin.*

class ProvisioningCompletionUseCaseTest {

    private lateinit var mockOwnerStateProvider: OwnerStateProvider
    private lateinit var mockConfigValidator: ProvisioningConfigValidator
    private lateinit var mockStore: ProvisioningStore
    private lateinit var mockPolicyInitializer: DevicePolicyInitializer
    private lateinit var mockWorkScheduler: PostProvisioningWorkScheduler
    private lateinit var coordinator: PostProvisioningCoordinator

    private val validConfig = ProvisioningAdminConfig(
        serverUrl = "https://api.example.com/",
        enrollmentToken = "test_token",
        tenantId = "test_tenant"
    )

    @Before
    fun setUp() {
        mockOwnerStateProvider = mock()
        mockConfigValidator = mock()
        mockStore = mock()
        mockPolicyInitializer = mock()
        mockWorkScheduler = mock()

        coordinator = PostProvisioningCoordinatorImpl(
            ownerStateProvider = mockOwnerStateProvider,
            configValidator = mockConfigValidator,
            store = mockStore,
            policyInitializer = mockPolicyInitializer,
            workScheduler = mockWorkScheduler
        )

        // Default setup: Device Owner, valid config, successful saves/policies/scheduling
        whenever(mockOwnerStateProvider.isDeviceOwner()).doReturn(true)
        whenever(mockOwnerStateProvider.isProfileOwner()).doReturn(false)
        whenever(mockConfigValidator.validate(any())).doReturn(true)
        whenever(mockStore.isProvisioningCompleted()).doReturn(false)
        whenever(mockStore.saveConfig(any())).doReturn(true)
        whenever(mockPolicyInitializer.initializePolicies()).doReturn(true)
        whenever(mockWorkScheduler.scheduleBootstrapWork()).doReturn(true)
    }

    @Test
    fun testCompleteProvisioning_successOrder() {
        val result = coordinator.completeProvisioning(validConfig)

        assertEquals(ProvisioningCompletionResult.Success, result)

        inOrder(mockOwnerStateProvider, mockConfigValidator, mockStore, mockPolicyInitializer, mockWorkScheduler) {
            verify(mockOwnerStateProvider).isDeviceOwner()
            verify(mockStore).isProvisioningCompleted()
            verify(mockConfigValidator).validate(validConfig)
            verify(mockStore).saveConfig(validConfig)
            verify(mockPolicyInitializer).initializePolicies()
            verify(mockWorkScheduler).scheduleBootstrapWork()
            verify(mockStore).setProvisioningCompleted(true)
        }
    }

    @Test
    fun testCompleteProvisioning_optionalTenantMissing() {
        val configWithoutTenant = ProvisioningAdminConfig(
            serverUrl = "https://api.example.com/",
            enrollmentToken = "test_token",
            tenantId = null
        )
        val result = coordinator.completeProvisioning(configWithoutTenant)
        assertEquals(ProvisioningCompletionResult.Success, result)

        verify(mockStore).saveConfig(configWithoutTenant)
    }

    @Test
    fun testCompleteProvisioning_invalidOwner() {
        whenever(mockOwnerStateProvider.isDeviceOwner()).doReturn(false)
        whenever(mockOwnerStateProvider.isProfileOwner()).doReturn(false)

        val result = coordinator.completeProvisioning(validConfig)

        assertTrue(result is ProvisioningCompletionResult.Failure)
        assertEquals(FailureReason.INVALID_OWNER, (result as ProvisioningCompletionResult.Failure).reason)

        verify(mockStore, never()).saveConfig(any())
        verify(mockStore, never()).setProvisioningCompleted(any())
    }

    @Test
    fun testCompleteProvisioning_validationFailure() {
        whenever(mockConfigValidator.validate(any())).doReturn(false)

        val result = coordinator.completeProvisioning(validConfig)

        assertTrue(result is ProvisioningCompletionResult.Failure)
        assertEquals(FailureReason.VALIDATION_FAILED, (result as ProvisioningCompletionResult.Failure).reason)

        verify(mockStore, never()).saveConfig(any())
        verify(mockStore, never()).setProvisioningCompleted(any())
    }

    @Test
    fun testCompleteProvisioning_persistenceFailure() {
        whenever(mockStore.saveConfig(any())).doReturn(false)

        val result = coordinator.completeProvisioning(validConfig)

        assertTrue(result is ProvisioningCompletionResult.Failure)
        assertEquals(FailureReason.PERSISTENCE_FAILED, (result as ProvisioningCompletionResult.Failure).reason)

        verify(mockPolicyInitializer, never()).initializePolicies()
        verify(mockStore, never()).setProvisioningCompleted(any())
    }

    @Test
    fun testCompleteProvisioning_policyFailure() {
        whenever(mockPolicyInitializer.initializePolicies()).doReturn(false)

        val result = coordinator.completeProvisioning(validConfig)

        assertTrue(result is ProvisioningCompletionResult.Failure)
        assertEquals(FailureReason.POLICY_FAILED, (result as ProvisioningCompletionResult.Failure).reason)

        verify(mockWorkScheduler, never()).scheduleBootstrapWork()
        verify(mockStore, never()).setProvisioningCompleted(any())
    }

    @Test
    fun testCompleteProvisioning_workSchedulerFailure() {
        whenever(mockWorkScheduler.scheduleBootstrapWork()).doReturn(false)

        val result = coordinator.completeProvisioning(validConfig)

        assertTrue(result is ProvisioningCompletionResult.Failure)
        assertEquals(FailureReason.WORK_FAILED, (result as ProvisioningCompletionResult.Failure).reason)

        verify(mockStore, never()).setProvisioningCompleted(any())
    }

    @Test
    fun testCompleteProvisioning_duplicateInvocation() {
        // First invocation
        val result1 = coordinator.completeProvisioning(validConfig)
        assertEquals(ProvisioningCompletionResult.Success, result1)

        // Simulate marker is written
        whenever(mockStore.isProvisioningCompleted()).doReturn(true)

        // Second invocation
        val result2 = coordinator.completeProvisioning(validConfig)
        assertEquals(ProvisioningCompletionResult.Success, result2)

        // Verify config is saved only once, policy is initialized only once, but bootstrap work is rescheduled
        verify(mockStore, times(1)).saveConfig(validConfig)
        verify(mockPolicyInitializer, times(1)).initializePolicies()
        verify(mockWorkScheduler, times(2)).scheduleBootstrapWork()
    }
}
