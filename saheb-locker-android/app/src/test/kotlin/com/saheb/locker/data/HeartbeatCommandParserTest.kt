package com.saheb.locker.data

import com.saheb.locker.data.api.DeviceCommandParser
import com.saheb.locker.data.api.JwtSignatureVerifier
import com.saheb.locker.data.api.dto.CommandEnvelope
import com.saheb.locker.data.api.dto.CommandPayload
import com.saheb.locker.data.local.SecurePreferenceStore
import com.saheb.locker.domain.model.DeviceCommand
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import org.mockito.kotlin.*

class HeartbeatCommandParserTest {

    private lateinit var mockVerifier: JwtSignatureVerifier
    private lateinit var mockPrefs: SecurePreferenceStore
    private lateinit var parser: DeviceCommandParser

    @Before
    fun setUp() {
        mockVerifier = mock()
        mockPrefs = mock()
        parser = DeviceCommandParser(mockVerifier, mockPrefs)
    }

    @Test
    fun testParseLockCommandCorrectly() {
        val envelope = CommandEnvelope(commandId = "cmd_123", signedJwt = "valid_jwt")
        val payload = CommandPayload(
            command = "LOCK",
            commandId = "cmd_123",
            deviceId = "device_xyz",
            reason = "Overdue payment",
            issuedBy = "admin_user",
            issuedAt = 1000L,
            expiresAt = 2000L
        )

        whenever(mockVerifier.verifyAndExtract(eq("valid_jwt"))).doReturn(payload)
        whenever(mockPrefs.deviceId).doReturn("device_xyz")

        val result = parser.parse(envelope)
        assertNotNull(result)
        assertTrue(result is DeviceCommand.Lock)
        val lockCmd = result as DeviceCommand.Lock
        assertEquals("Overdue payment", lockCmd.reason)
        assertEquals("admin_user", lockCmd.issuedBy)
        assertEquals("cmd_123", lockCmd.commandId)
        assertEquals(1000L, lockCmd.timestamp)
    }

    @Test
    fun testParseUnlockCommandCorrectly() {
        val envelope = CommandEnvelope(commandId = "cmd_456", signedJwt = "valid_jwt")
        val payload = CommandPayload(
            command = "UNLOCK",
            commandId = "cmd_456",
            deviceId = "device_xyz",
            issuedBy = "support",
            issuedAt = 3000L,
            expiresAt = 4000L
        )

        whenever(mockVerifier.verifyAndExtract(eq("valid_jwt"))).doReturn(payload)
        whenever(mockPrefs.deviceId).doReturn("device_xyz")

        val result = parser.parse(envelope)
        assertNotNull(result)
        assertTrue(result is DeviceCommand.Unlock)
        val unlockCmd = result as DeviceCommand.Unlock
        assertEquals("support", unlockCmd.issuedBy)
        assertEquals("cmd_456", unlockCmd.commandId)
        assertEquals(3000L, unlockCmd.timestamp)
    }

    @Test
    fun testParseRejectsCommandIdMismatch() {
        val envelope = CommandEnvelope(commandId = "cmd_expected", signedJwt = "valid_jwt")
        val payload = CommandPayload(
            command = "LOCK",
            commandId = "cmd_mismatched",
            deviceId = "device_xyz",
            issuedAt = 1000L,
            expiresAt = 2000L
        )

        whenever(mockVerifier.verifyAndExtract(eq("valid_jwt"))).doReturn(payload)

        val result = parser.parse(envelope)
        assertNull(result)
    }

    @Test
    fun testParseRejectsDeviceIdMismatch() {
        val envelope = CommandEnvelope(commandId = "cmd_123", signedJwt = "valid_jwt")
        val payload = CommandPayload(
            command = "LOCK",
            commandId = "cmd_123",
            deviceId = "device_xyz",
            issuedAt = 1000L,
            expiresAt = 2000L
        )

        whenever(mockVerifier.verifyAndExtract(eq("valid_jwt"))).doReturn(payload)
        whenever(mockPrefs.deviceId).doReturn("device_other")

        val result = parser.parse(envelope)
        assertNull(result)
    }

    @Test
    fun testParseRejectsIfLocalDeviceIdIsUnset() {
        val envelope = CommandEnvelope(commandId = "cmd_123", signedJwt = "valid_jwt")
        val payload = CommandPayload(
            command = "LOCK",
            commandId = "cmd_123",
            deviceId = "device_xyz",
            issuedAt = 1000L,
            expiresAt = 2000L
        )

        whenever(mockVerifier.verifyAndExtract(eq("valid_jwt"))).doReturn(payload)
        whenever(mockPrefs.deviceId).doReturn(null)

        val result = parser.parse(envelope)
        assertNull(result)
    }

    @Test
    fun testUnsupportedCommandReturnsNullSafely() {
        val envelope = CommandEnvelope(commandId = "cmd_123", signedJwt = "valid_jwt")
        val payload = CommandPayload(
            command = "REBOOT",
            commandId = "cmd_123",
            deviceId = "device_xyz",
            issuedAt = 1000L,
            expiresAt = 2000L
        )

        whenever(mockVerifier.verifyAndExtract(eq("valid_jwt"))).doReturn(payload)
        whenever(mockPrefs.deviceId).doReturn("device_xyz")

        val result = parser.parse(envelope)
        assertNull(result)
    }
}
