package com.saheb.locker.data.api

import com.saheb.locker.data.api.dto.CommandEnvelope
import com.saheb.locker.data.api.dto.CommandPayload
import com.saheb.locker.data.local.SecurePreferenceStore
import com.saheb.locker.domain.model.DeviceCommand
import timber.log.Timber
import javax.inject.Inject
import javax.inject.Singleton

/**
 * Maps a signed [CommandEnvelope] (from the heartbeat / status response) into
 * a sealed [DeviceCommand]  -  but only after:
 *
 *   1. Signature verification (RS256 via [JwtSignatureVerifier]).
 *   2. The decoded JWT's `command_id` matches the envelope's commandId
 *      (defense against an attacker swapping payloads while keeping the
 *      envelope wrapper).
 *   3. The decoded `device_id` matches our locally stored device id (defense
 *      against replaying a command issued for a different device).
 *
 * Any failure logs and returns null. Repositories treat null as "no
 * command to execute"  -  fail-safe rather than fail-secure (a missed lock
 * is recoverable on the next heartbeat).
 */
@Singleton
class DeviceCommandParser @Inject constructor(
    private val verifier: JwtSignatureVerifier,
    private val prefs: SecurePreferenceStore,
) {

    /**
     * Verify the envelope's JWT and convert to a [DeviceCommand].
     *
     * @return decoded command, or null on any rejection.
     */
    fun parse(envelope: CommandEnvelope): DeviceCommand? {
        val payload = verifier.verifyAndExtract(envelope.signedJwt) ?: run {
            Timber.w("Command rejected  -  JWT failed verification (commandId=%s)", envelope.commandId)
            return null
        }

        if (payload.commandId != envelope.commandId) {
            Timber.w(
                "Command rejected  -  commandId mismatch (envelope=%s, jwt=%s)",
                envelope.commandId, payload.commandId,
            )
            return null
        }

        val ourDeviceId = prefs.deviceId
        if (ourDeviceId.isNullOrBlank()) {
            Timber.w("Command rejected  -  local deviceId is unset (not enrolled?)")
            return null
        }
        if (payload.deviceId != ourDeviceId) {
            Timber.w(
                "Command rejected  -  deviceId mismatch (jwt=%s, local=%s)",
                payload.deviceId, ourDeviceId,
            )
            return null
        }

        return toDomain(payload)
    }

    private fun toDomain(p: CommandPayload): DeviceCommand? = when (p.command.uppercase()) {
        "LOCK" -> DeviceCommand.Lock(
            reason = p.reason ?: "Locked by administrator",
            issuedBy = p.issuedBy ?: "system",
            timestamp = p.issuedAt,
            revision = p.revision ?: 0L,
            commandId = p.commandId,
        )
        "UNLOCK" -> DeviceCommand.Unlock(
            issuedBy = p.issuedBy ?: "system",
            timestamp = p.issuedAt,
            revision = p.revision ?: 0L,
            commandId = p.commandId,
        )
        "WIPE" -> DeviceCommand.Wipe
        "HEARTBEAT_ACK" -> DeviceCommand.HeartbeatAck
        else -> {
            Timber.w("Command rejected  -  unknown verb %s", p.command)
            null
        }
    }
}
