package com.saheb.locker.data.api

import com.saheb.locker.data.local.SecurePreferenceStore
import okhttp3.Interceptor
import okhttp3.Response
import javax.inject.Inject
import javax.inject.Singleton

/**
 * Injects device authentication on every outbound request, sourced from
 * [SecurePreferenceStore].
 *
 * The backend authenticateDevice middleware expects:
 *   `Authorization: Device <deviceId>:<rawSecret>`
 *
 * The deviceId and jwtAccessToken (which stores the raw secret returned
 * at enrollment) are read fresh per request  -  the enrollment flow can
 * set credentials mid-flight without rebuilding OkHttp.
 *
 * Skips injection in two cases:
 *   1. Credentials absent (e.g., the very first /devices/self-enroll call).
 *   2. The request already carries a Skip-Auth marker header  -  used by
 *      future retry-with-refresh logic to avoid recursion.
 *
 * Never logs the secret. Never includes it in exception messages.
 */
@Singleton
class AuthInterceptor @Inject constructor(
    private val prefs: SecurePreferenceStore,
) : Interceptor {

    override fun intercept(chain: Interceptor.Chain): Response {
        val original = chain.request()

        // Allow specific calls (enrollment, refresh) to bypass token injection.
        if (original.header(HEADER_SKIP_AUTH) != null) {
            val stripped = original.newBuilder().removeHeader(HEADER_SKIP_AUTH).build()
            return chain.proceed(stripped)
        }

        val deviceId = prefs.deviceId
        val secret = prefs.jwtAccessToken  // stores the raw device secret
        val request = if (deviceId.isNullOrBlank() || secret.isNullOrBlank()) {
            original
        } else {
            original.newBuilder()
                .header("Authorization", "Device $deviceId:$secret")
                .build()
        }
        return chain.proceed(request)
    }

    companion object {
        /** Add this header on a Retrofit call to bypass token injection. */
        const val HEADER_SKIP_AUTH = "X-Skip-Auth"
    }
}
