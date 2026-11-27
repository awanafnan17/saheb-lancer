package com.saheb.locker.data.api.dto

import com.squareup.moshi.Json
import com.squareup.moshi.JsonClass

/**
 * Backend-issued command envelope.
 *
 * The single field [signedJwt] is an RS256 JWT issued by the backend. The
 * payload (after signature verification) deserializes into [CommandPayload].
 *
 * A nested envelope is intentional: the OUTER ApiResponse is signed only by
 * TLS / pinning. The INNER JWT is signed by the backend's RS256 key, which
 * means a compromised CDN, broken cert, or tampered TLS terminator still
 * cannot forge a LOCK / UNLOCK / WIPE.
 *
 * The [commandId] is mirrored in the response envelope so the device can
 * acknowledge the command (idempotency on retried executions) without
 * needing to re-decode the JWT.
 */
@JsonClass(generateAdapter = true)
data class CommandEnvelope(
    @Json(name = "command_id") val commandId: String,
    @Json(name = "signed_jwt") val signedJwt: String,
)

/**
 * Decoded JWT payload. Field names match the backend's signing schema
 * exactly  -  adding fields here is safe (Moshi tolerates extras), removing
 * them is a wire-break.
 */
@JsonClass(generateAdapter = true)
data class CommandPayload(
    @Json(name = "command")      val command: String,        // "LOCK" | "UNLOCK" | "WIPE" | "HEARTBEAT_ACK"
    @Json(name = "command_id")   val commandId: String,
    @Json(name = "device_id")    val deviceId: String,
    @Json(name = "reason")       val reason: String? = null,
    @Json(name = "issued_by")    val issuedBy: String? = null,
    @Json(name = "revision")     val revision: Long? = null,
    @Json(name = "iat")          val issuedAt: Long,
    @Json(name = "exp")          val expiresAt: Long,
    @Json(name = "nbf")          val notBefore: Long? = null,
)
