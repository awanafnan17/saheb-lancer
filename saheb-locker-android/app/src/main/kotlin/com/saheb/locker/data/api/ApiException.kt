package com.saheb.locker.data.api

/**
 * Single thrown type for all backend-originated failures.
 *
 * - HTTP-level failures (network, 5xx) carry [httpStatus] and a null
 *   [errorCode].
 * - Application-level failures (envelope `success=false`) carry the
 *   server's [errorCode] and may have a null [httpStatus] when the HTTP
 *   call itself was 200.
 *
 * [message] is always populated  -  either the server's message or a
 * synthesized fallback. Suitable for surfacing via Toast / Timber.
 *
 * [isAuthFailure] is the canonical "JWT invalid / expired / revoked"
 * predicate  -  repositories use it to decide whether to wipe tokens and
 * trigger re-enrollment.
 */
class ApiException(
    val httpStatus: Int? = null,
    val errorCode: String? = null,
    override val message: String,
    cause: Throwable? = null,
) : RuntimeException(message, cause) {

    val isAuthFailure: Boolean
        get() = httpStatus == 401 ||
            errorCode == "AUTH_TOKEN_INVALID" ||
            errorCode == "AUTH_TOKEN_EXPIRED" ||
            errorCode == "AUTH_OUTSIDE_SCOPE"

    val isNotFound: Boolean
        get() = httpStatus == 404

    override fun toString(): String =
        "ApiException(httpStatus=$httpStatus, errorCode=$errorCode, message=\"$message\")"
}
