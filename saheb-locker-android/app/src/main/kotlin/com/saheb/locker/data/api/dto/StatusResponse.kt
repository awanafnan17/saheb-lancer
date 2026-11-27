package com.saheb.locker.data.api.dto

import com.squareup.moshi.Json
import com.squareup.moshi.JsonClass

/**
 * Response from the GET /devices/{deviceId}/status polling endpoint.
 *
 * Like [HeartbeatResponse], the server always includes [lockStatus] as the
 * authoritative source of truth. A [CommandEnvelope] is present only when
 * there is a pending command. Both fields are used for reconciliation.
 */
@JsonClass(generateAdapter = true)
data class StatusResponse(
    @Json(name = "lockStatus") val lockStatus: String? = null,
    @Json(name = "command")    val command: CommandEnvelope? = null,
)
