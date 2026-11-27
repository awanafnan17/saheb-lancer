package com.saheb.locker.device

import android.os.PersistableBundle
import com.saheb.locker.provisioning.AndroidProvisioningAdminExtrasParser
import com.saheb.locker.provisioning.ProvisioningExtrasParseResult
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], application = TestApplication::class)
class ProvisioningAdminExtrasParserTest {

    private val parser = AndroidProvisioningAdminExtrasParser()

    @Test
    fun testParse_nullBundle() {
        val result = parser.parse(null)
        assertTrue(result is ProvisioningExtrasParseResult.Failure)
        assertEquals("Extras bundle is null", (result as ProvisioningExtrasParseResult.Failure).reason)
    }

    @Test
    fun testParse_canonicalKeys() {
        val bundle = PersistableBundle().apply {
            putString("backend_base_url", "https://api.saheb.example.com/")
            putString("enrollment_token", "jwt_token")
            putString("tenant_id", "my_tenant")
        }
        val result = parser.parse(bundle)
        assertTrue(result is ProvisioningExtrasParseResult.Success)
        val config = (result as ProvisioningExtrasParseResult.Success).config
        assertEquals("https://api.saheb.example.com/", config.serverUrl)
        assertEquals("jwt_token", config.enrollmentToken)
        assertEquals("my_tenant", config.tenantId)
    }

    @Test
    fun testParse_aliasKeys_ignored() {
        val bundle = PersistableBundle().apply {
            putString("serverUrl", "https://server.example.com")
            putString("enrollmentToken", "token123")
            putString("tenantId", "tenant456")
        }
        val result = parser.parse(bundle)
        assertTrue(result is ProvisioningExtrasParseResult.Success)
        val config = (result as ProvisioningExtrasParseResult.Success).config
        assertEquals(null, config.serverUrl)
        assertEquals(null, config.enrollmentToken)
        assertEquals(null, config.tenantId)
    }

    @Test
    fun testParse_snakeCaseAliases() {
        val bundle = PersistableBundle().apply {
            putString("server_url", "https://server2.example.com")
            putString("enrollment_token", "token234")
            putString("tenant_id", "tenant567")
        }
        val result = parser.parse(bundle)
        assertTrue(result is ProvisioningExtrasParseResult.Success)
        val config = (result as ProvisioningExtrasParseResult.Success).config
        assertEquals("https://server2.example.com", config.serverUrl)
        assertEquals("token234", config.enrollmentToken)
        assertEquals("tenant567", config.tenantId)
    }
}
