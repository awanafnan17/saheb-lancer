package com.saheb.locker.device

import com.saheb.locker.provisioning.ProvisioningModeDecision
import com.saheb.locker.provisioning.ProvisioningModeRequest
import com.saheb.locker.provisioning.ProvisioningModeResolver
import com.saheb.locker.provisioning.RejectionReason
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class ProvisioningModeResolverTest {

    private val resolver = ProvisioningModeResolver()

    @Test
    fun testResolve_success() {
        val request = ProvisioningModeRequest(
            actionIsValid = true,
            allowedModes = listOf(1, 2),
            fullyManagedMode = 1
        )
        val decision = resolver.resolve(request)
        assertTrue(decision is ProvisioningModeDecision.Success)
        assertEquals(1, (decision as ProvisioningModeDecision.Success).selectedMode)
    }

    @Test
    fun testResolve_invalidAction() {
        val request = ProvisioningModeRequest(
            actionIsValid = false,
            allowedModes = listOf(1, 2),
            fullyManagedMode = 1
        )
        val decision = resolver.resolve(request)
        assertTrue(decision is ProvisioningModeDecision.Rejected)
        assertEquals(RejectionReason.INVALID_ACTION, (decision as ProvisioningModeDecision.Rejected).reason)
    }

    @Test
    fun testResolve_missingAllowedModes() {
        val request = ProvisioningModeRequest(
            actionIsValid = true,
            allowedModes = null,
            fullyManagedMode = 1
        )
        val decision = resolver.resolve(request)
        assertTrue(decision is ProvisioningModeDecision.Rejected)
        assertEquals(RejectionReason.MISSING_ALLOWED_MODES, (decision as ProvisioningModeDecision.Rejected).reason)
    }

    @Test
    fun testResolve_emptyAllowedModes() {
        val request = ProvisioningModeRequest(
            actionIsValid = true,
            allowedModes = emptyList(),
            fullyManagedMode = 1
        )
        val decision = resolver.resolve(request)
        assertTrue(decision is ProvisioningModeDecision.Rejected)
        assertEquals(RejectionReason.EMPTY_ALLOWED_MODES, (decision as ProvisioningModeDecision.Rejected).reason)
    }

    @Test
    fun testResolve_fullyManagedNotAllowed() {
        val request = ProvisioningModeRequest(
            actionIsValid = true,
            allowedModes = listOf(2),
            fullyManagedMode = 1
        )
        val decision = resolver.resolve(request)
        assertTrue(decision is ProvisioningModeDecision.Rejected)
        assertEquals(RejectionReason.FULLY_MANAGED_NOT_ALLOWED, (decision as ProvisioningModeDecision.Rejected).reason)
    }

    @Test
    fun managedProfileOnly_returnsCanceled() {
        val request = ProvisioningModeRequest(
            actionIsValid = true,
            allowedModes = listOf(2), // 2 = PROVISIONING_MODE_MANAGED_PROFILE
            fullyManagedMode = 1 // 1 = PROVISIONING_MODE_FULLY_MANAGED_DEVICE
        )
        val decision = resolver.resolve(request)
        assertTrue(decision is ProvisioningModeDecision.Rejected)
        assertEquals(RejectionReason.FULLY_MANAGED_NOT_ALLOWED, (decision as ProvisioningModeDecision.Rejected).reason)
    }
}

