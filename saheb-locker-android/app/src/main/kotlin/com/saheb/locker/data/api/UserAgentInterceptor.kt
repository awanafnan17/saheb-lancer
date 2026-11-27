package com.saheb.locker.data.api

import android.os.Build
import com.saheb.locker.BuildConfig
import okhttp3.Interceptor
import okhttp3.Response
import javax.inject.Inject
import javax.inject.Singleton

/**
 * Replaces OkHttp's default User-Agent with an identifying string so backend
 * logs can attribute requests:
 *
 *   SahebLocker/0.1.0 (Android 14; SM-A546B; arm64-v8a) okhttp/4.12.0
 *
 * Also adds a `X-Saheb-Client` header carrying the same identity in machine-
 * parseable form  -  useful for backend dashboards that filter by client kind.
 *
 * Reveals only what the backend already sees from the TLS / TCP fingerprint;
 * no per-user identifiers.
 */
@Singleton
class UserAgentInterceptor @Inject constructor() : Interceptor {

    private val userAgent: String = buildString {
        append("SahebLocker/").append(BuildConfig.VERSION_NAME)
        append(" (Android ").append(Build.VERSION.RELEASE)
        append("; ").append(Build.MODEL)
        append("; ").append(Build.SUPPORTED_ABIS.firstOrNull() ?: "unknown")
        append(") okhttp/4.12.0")
    }

    private val clientHeader: String =
        "android;version=${BuildConfig.VERSION_NAME};api=${Build.VERSION.SDK_INT}"

    override fun intercept(chain: Interceptor.Chain): Response =
        chain.proceed(
            chain.request().newBuilder()
                .header("User-Agent", userAgent)
                .header("X-Saheb-Client", clientHeader)
                .build(),
        )
}
