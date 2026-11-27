package com.saheb.locker.data.api.dto

import com.squareup.moshi.Json
import com.squareup.moshi.JsonClass

/**
 * Heartbeat response. The server always includes [lockStatus] as the
 * authoritative source of truth for the device's expected lock state.
 * It may also include a [CommandEnvelope] when there is a pending
 * command  -  its absence means "no new command, but still reconcile
 * against lockStatus".
 *
 * Reconciliation flow (see HeartbeatService):
 *   1. Compare [lockStatus] against local persisted state.
 *   2. If diverged → apply backend truth immediately.
 *   3. Then process any [command] as before.
 */
@JsonClass(generateAdapter = true)
data class HeartbeatResponse(
    @Json(name = "lockStatus")                val lockStatus: String? = null,
    @Json(name = "next_heartbeat_in_seconds") val nextHeartbeatInSeconds: Long? = null,
    @Json(name = "command")                   val command: CommandEnvelope? = null,
    @Json(name = "offlineLockThresholdDays")  val offlineLockThresholdDays: Int? = null,
)
