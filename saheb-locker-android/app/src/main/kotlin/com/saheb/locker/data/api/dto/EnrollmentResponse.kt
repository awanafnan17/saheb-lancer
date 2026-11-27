package com.saheb.locker.data.api.dto

import com.squareup.moshi.Json
import com.squareup.moshi.JsonClass

/**
 * Returned by POST /devices/enroll on success.
 *
 *   { "success": true,
 *     "data": {
 *       "device_id": "uuid",
 *       "access_token": "jwt",
 *       "refresh_token": "jwt",
 *       "raw_secret": "<one-time, used as transport HMAC if backend prefers>"
 *     } }
 *
 * The repository persists every field into [SecurePreferenceStore].
 */
@JsonClass(generateAdapter = true)
data class EnrollmentResponse(
    @Json(name = "device_id")    val deviceId: String,
    @Json(name = "access_token") val accessToken: String,
    @Json(name = "refresh_token") val refreshToken: String?,
    @Json(name = "raw_secret")   val rawSecret: String?,
)
