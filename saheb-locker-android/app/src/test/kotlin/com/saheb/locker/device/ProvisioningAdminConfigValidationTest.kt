package com.saheb.locker.device

import com.saheb.locker.provisioning.ProvisioningAdminConfig
import com.saheb.locker.provisioning.ProvisioningConfigValidatorDecision
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ProvisioningAdminConfigValidationTest {

    private val decision = ProvisioningConfigValidatorDecision()

    @Test
    fun testValidConfiguration() {
        val config = ProvisioningAdminConfig(
            serverUrl = "https://api.example.com",
            enrollmentToken = "valid_token",
            tenantId = "my_tenant"
        )
        assertTrue(decision.isValid(config))
    }

    @Test
    fun testValidConfiguration_optionalTenantMissing() {
        val config = ProvisioningAdminConfig(
            serverUrl = "https://api.example.com",
            enrollmentToken = "valid_token",
            tenantId = null
        )
        assertTrue(decision.isValid(config))
    }

    @Test
    fun testInvalidConfiguration_missingUrl() {
        val config = ProvisioningAdminConfig(
            serverUrl = null,
            enrollmentToken = "valid_token",
            tenantId = "my_tenant"
        )
        assertFalse(decision.isValid(config))
    }

    @Test
    fun testInvalidConfiguration_missingToken() {
        val config = ProvisioningAdminConfig(
            serverUrl = "https://api.example.com",
            enrollmentToken = null,
            tenantId = "my_tenant"
        )
        assertFalse(decision.isValid(config))
    }

    @Test
    fun testInvalidConfiguration_badUrlScheme() {
        val config = ProvisioningAdminConfig(
            serverUrl = "ftp://api.example.com",
            enrollmentToken = "valid_token",
            tenantId = "my_tenant"
        )
        assertFalse(decision.isValid(config))
    }

    @Test
    fun testInvalidConfiguration_nullConfig() {
        assertFalse(decision.isValid(null))
    }
}
