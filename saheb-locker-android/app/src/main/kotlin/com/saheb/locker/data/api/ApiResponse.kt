package com.saheb.locker.data.api

import com.squareup.moshi.JsonClass

/**
 * Backend envelope. Every successful response uses this shape:
 *
 *   { "success": true,  "message": "...", "data": { ... } }
 *
 * Errors at the application layer (non-2xx HTTP) come through as the
 * matching error envelope:
 *
 *   { "success": false, "message": "Auth failed",  "errorCode": "AUTH_..." }
 *
 * We keep both branches in one class because Retrofit calls return whichever
 * the server sent  -  `success` is the single discriminator. The `unwrap()`
 * extension on this file is the *only* path through which repository code
 * accesses `data`; if `success == false` it throws ApiException so
 * Result-style callers can catch consistently.
 */
@JsonClass(generateAdapter = true)
data class ApiResponse<T>(
    val success: Boolean = false,
    val message: String? = null,
    val data: T? = null,
    val errorCode: String? = null,
)

/**
 * Returns [ApiResponse.data] iff `success == true` and data is non-null.
 * Throws [ApiException] otherwise so callers don't have to branch.
 */
fun <T> ApiResponse<T>.unwrap(): T {
    if (!success) {
        throw ApiException(
            httpStatus = null,
            errorCode = errorCode,
            message = message ?: "Request failed (success=false)",
        )
    }
    return data ?: throw ApiException(
        httpStatus = null,
        errorCode = errorCode,
        message = message ?: "Request succeeded but data was null",
    )
}
