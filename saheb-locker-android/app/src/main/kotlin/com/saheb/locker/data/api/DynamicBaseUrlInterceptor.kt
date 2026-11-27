package com.saheb.locker.data.api

import com.saheb.locker.BuildConfig
import com.saheb.locker.data.local.SecurePreferenceStore
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.Interceptor
import okhttp3.Response
import timber.log.Timber
import javax.inject.Inject
import javax.inject.Singleton

/**
 * Intercepts outbound requests and dynamically rewrites the base URL (scheme, host, port, path prefix)
 * to match the server_url configured during provisioning, if present.
 *
 * Keeps original query parameters and endpoint paths intact.
 */
@Singleton
class DynamicBaseUrlInterceptor @Inject constructor(
    private val prefs: SecurePreferenceStore,
) : Interceptor {

    override fun intercept(chain: Interceptor.Chain): Response {
        val original = chain.request()
        val customBaseUrl = prefs.backendBaseUrl

        if (customBaseUrl.isNullOrBlank()) {
            return chain.proceed(original)
        }

        val newHttpUrl = customBaseUrl.toHttpUrlOrNull()
        if (newHttpUrl == null) {
            Timber.w("Stored backendBaseUrl is invalid: %s. Using default.", customBaseUrl)
            return chain.proceed(original)
        }

        // Determine path segments relative to the default base URL
        val defaultBaseUrl = BuildConfig.BACKEND_BASE_URL.toHttpUrlOrNull()
        val baseSegmentCount = defaultBaseUrl?.pathSegments?.filter { it.isNotEmpty() }?.size ?: 0
        val originalSegments = original.url.pathSegments
        val relativeSegments = if (originalSegments.size > baseSegmentCount) {
            originalSegments.subList(baseSegmentCount, originalSegments.size)
        } else {
            emptyList()
        }

        // Reconstruct the request URL dynamically
        val newUrlBuilder = original.url.newBuilder()
            .scheme(newHttpUrl.scheme)
            .host(newHttpUrl.host)
            .port(newHttpUrl.port)

        // Clear existing path segments
        val pathSize = original.url.pathSize
        for (i in 0 until pathSize) {
            newUrlBuilder.removePathSegment(0)
        }

        // Add custom base path segments
        for (segment in newHttpUrl.pathSegments) {
            if (segment.isNotEmpty()) {
                newUrlBuilder.addPathSegment(segment)
            }
        }

        // Add original relative path segments (e.g. devices/heartbeat)
        for (segment in relativeSegments) {
            newUrlBuilder.addPathSegment(segment)
        }

        val newUrl = newUrlBuilder.build()
        Timber.d("Rewriting URL: %s -> %s", original.url.host, newUrl.host)

        val rewrittenRequest = original.newBuilder()
            .url(newUrl)
            .build()

        return chain.proceed(rewrittenRequest)
    }
}
