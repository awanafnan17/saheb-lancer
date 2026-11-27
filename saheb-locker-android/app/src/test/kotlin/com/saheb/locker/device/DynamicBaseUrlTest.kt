package com.saheb.locker.device

import com.saheb.locker.data.api.DynamicBaseUrlInterceptor
import com.saheb.locker.data.local.SecurePreferenceStore
import okhttp3.Interceptor
import okhttp3.Protocol
import okhttp3.Request
import okhttp3.Response
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Test
import org.mockito.kotlin.any
import org.mockito.kotlin.doReturn
import org.mockito.kotlin.mock
import org.mockito.kotlin.whenever

class DynamicBaseUrlTest {

    private lateinit var mockPrefs: SecurePreferenceStore
    private lateinit var interceptor: DynamicBaseUrlInterceptor

    @Before
    fun setUp() {
        mockPrefs = mock()
        interceptor = DynamicBaseUrlInterceptor(mockPrefs)
    }

    @Test
    fun testUrlNormalizationAndValidation() {
        // Test normal HTTPS URLs
        val url1 = LockerDeviceAdminReceiver.normalizeAndValidateUrl("https://example.com")
        assertEquals("https://example.com/api/v1/", url1)

        val url2 = LockerDeviceAdminReceiver.normalizeAndValidateUrl("https://example.com/api/v1")
        assertEquals("https://example.com/api/v1/", url2)

        val url3 = LockerDeviceAdminReceiver.normalizeAndValidateUrl("https://example.com/api/v1/")
        assertEquals("https://example.com/api/v1/", url3)
        
        // Test blank URL returns null
        val blankUrl = LockerDeviceAdminReceiver.normalizeAndValidateUrl("   ")
        assertEquals(null, blankUrl)
    }

    @Test(expected = IllegalArgumentException::class)
    fun testInvalidSchemeThrowsException() {
        LockerDeviceAdminReceiver.normalizeAndValidateUrl("ftp://example.com")
    }

    @Test
    fun testInterceptorRewritesUrlWhenPrefIsSet() {
        // Set mock preference base URL
        whenever(mockPrefs.backendBaseUrl).doReturn("https://nickel-celebrities-latter-drinking.trycloudflare.com/api/v1/")

        // Setup request to default compiled base URL
        val originalRequest = Request.Builder()
            .url("https://api.saheb-locker.com/api/v1/devices/heartbeat?param=value")
            .build()

        val mockChain = mock<Interceptor.Chain>()
        whenever(mockChain.request()).doReturn(originalRequest)
        whenever(mockChain.proceed(any())).thenAnswer { invocation ->
            val requestArg = invocation.getArgument<Request>(0)
            Response.Builder()
                .request(requestArg)
                .protocol(Protocol.HTTP_1_1)
                .code(200)
                .message("OK")
                .build()
        }

        val response = interceptor.intercept(mockChain)
        val rewrittenRequest = response.request

        // Verify scheme, host, path segments, and query parameters are correct and preserved
        assertEquals("https", rewrittenRequest.url.scheme)
        assertEquals("nickel-celebrities-latter-drinking.trycloudflare.com", rewrittenRequest.url.host)
        assertEquals("/api/v1/devices/heartbeat", rewrittenRequest.url.encodedPath)
        assertEquals("param=value", rewrittenRequest.url.query)
    }

    @Test
    fun testInterceptorFallsBackWhenPrefIsEmpty() {
        // Unset preferences URL
        whenever(mockPrefs.backendBaseUrl).doReturn(null)

        val originalRequest = Request.Builder()
            .url("https://api.saheb-locker.com/api/v1/devices/heartbeat")
            .build()

        val mockChain = mock<Interceptor.Chain>()
        whenever(mockChain.request()).doReturn(originalRequest)
        whenever(mockChain.proceed(any())).thenAnswer { invocation ->
            val requestArg = invocation.getArgument<Request>(0)
            Response.Builder()
                .request(requestArg)
                .protocol(Protocol.HTTP_1_1)
                .code(200)
                .message("OK")
                .build()
        }

        val response = interceptor.intercept(mockChain)
        val rewrittenRequest = response.request

        // Verify URL remains unchanged
        assertEquals("https://api.saheb-locker.com/api/v1/devices/heartbeat", rewrittenRequest.url.toString())
    }
}
