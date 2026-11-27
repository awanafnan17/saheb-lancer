package com.saheb.locker.data.api.dto

import com.squareup.moshi.Json
import com.squareup.moshi.JsonClass

/**
 * Heartbeat payload sent to the backend on each tick.
 *
 * All numbers are nullable because not every device exposes every metric:
 * battery on USB-passthrough docks, GPS without consent, SIM info on
 * Wi-Fi-only tablets.
 */
@JsonClass(generateAdapter = true)
data class HeartbeatRequest(
    @Json(name = "device_id")            val deviceId: String,
    @Json(name = "battery_level")        val batteryLevel: Int?,
    @Json(name = "is_charging")          val isCharging: Boolean?,
    @Json(name = "sim_serial_1")         val simSerial1: String?,
    @Json(name = "sim_serial_2")         val simSerial2: String?,
    @Json(name = "sim_change_detected")  val simChangeDetected: Boolean,
    @Json(name = "lat")                  val latitude: Double?,
    @Json(name = "lng")                  val longitude: Double?,
    @Json(name = "accuracy")             val accuracy: Float?,
    @Json(name = "lock_state")           val lockState: HeartbeatLockState,
    @Json(name = "failed_password_attempts") val failedPasswordAttempts: Int,
    @Json(name = "is_admin_active")      val isAdminActive: Boolean,
    @Json(name = "is_device_owner")      val isDeviceOwner: Boolean,
    @Json(name = "tamper_detected")      val tamperDetected: Boolean,
    @Json(name = "frp_enabled")          val frpEnabled: Boolean = false,
    @Json(name = "client_version")       val clientVersion: String,
    @Json(name = "client_timestamp")     val clientTimestamp: Long,
)

@JsonClass(generateAdapter = true)
data class HeartbeatLockState(
    @Json(name = "is_locked") val isLocked: Boolean,
    @Json(name = "reason")    val reason: String?,
    @Json(name = "locked_at") val lockedAt: Long?,
    @Json(name = "locked_by") val lockedBy: String?,
)
