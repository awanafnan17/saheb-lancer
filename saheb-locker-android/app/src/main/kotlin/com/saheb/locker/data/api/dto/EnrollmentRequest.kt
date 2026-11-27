package com.saheb.locker.data.api.dto

import com.squareup.moshi.Json
import com.squareup.moshi.JsonClass

/**
 * Sent on first-time enrollment. The provisioning JSON's
 * `enrollment_token` is the entry-point credential  -  server
 * verifies it server-side and issues a long-lived device JWT.
 */
@JsonClass(generateAdapter = true)
data class EnrollmentRequest(
    @Json(name = "enrollment_token") val enrollmentToken: String,
    @Json(name = "tenant_id")        val tenantId: String,
    @Json(name = "imei")             val imei: String?,
    @Json(name = "deviceModel")      val deviceModel: String,
    @Json(name = "androidVersion")   val androidVersion: String,
    @Json(name = "manufacturer")     val manufacturer: String,
)
