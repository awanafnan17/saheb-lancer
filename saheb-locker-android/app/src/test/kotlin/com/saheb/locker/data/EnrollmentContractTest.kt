package com.saheb.locker.data

import com.saheb.locker.data.api.ApiResponse
import com.saheb.locker.data.api.LockerApi
import com.saheb.locker.data.api.dto.EnrollmentRequest
import com.saheb.locker.data.api.dto.EnrollmentResponse
import com.saheb.locker.data.api.unwrap
import com.saheb.locker.data.local.SecurePreferenceStore
import com.saheb.locker.data.repository.DeviceRepository
import com.squareup.moshi.Moshi
import com.squareup.moshi.Types
import kotlinx.coroutines.runBlocking
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import org.mockito.kotlin.*

class EnrollmentContractTest {

    private lateinit var moshi: Moshi
    private lateinit var mockApi: LockerApi
    private lateinit var mockPrefs: SecurePreferenceStore
    private lateinit var repository: DeviceRepository

    @Before
    fun setUp() {
        moshi = Moshi.Builder().build()
        mockApi = mock()
        mockPrefs = mock()
        repository = DeviceRepository(mockApi, mockPrefs, mock())
    }

    @Test
    fun testEnrollmentResponseContractParsing() {
        // This JSON matches the exact payload sent by the backend's device.controller.js.
        val json = """
        {
          "success": true,
          "message": "Device enrolled successfully",
          "data": {
            "device_id": "e740b587-ccb9-4028-afdf-e317b0e0a22a",
            "access_token": "6024042967e2d34b69e1a3bc406d2839211eb75746f5e4deff3022e53a392945",
            "refresh_token": null,
            "raw_secret": "6024042967e2d34b69e1a3bc406d2839211eb75746f5e4deff3022e53a392945"
          }
        }
        """.trimIndent()

        val type = Types.newParameterizedType(ApiResponse::class.java, EnrollmentResponse::class.java)
        val adapter = moshi.adapter<ApiResponse<EnrollmentResponse>>(type)
        val response = adapter.fromJson(json)

        assertNotNull("Response envelope must not be null", response)
        assertTrue("Success field must be true", response!!.success)

        val data = response.unwrap()
        assertEquals("e740b587-ccb9-4028-afdf-e317b0e0a22a", data.deviceId)
        assertEquals("6024042967e2d34b69e1a3bc406d2839211eb75746f5e4deff3022e53a392945", data.accessToken)
        assertNull("Refresh token should be null", data.refreshToken)
        assertEquals("6024042967e2d34b69e1a3bc406d2839211eb75746f5e4deff3022e53a392945", data.rawSecret)
    }

    @Test
    fun testRepositoryPersistsCredentialsOnSuccessfulEnrollment() = runBlocking {
        val mockEnrollmentResponse = EnrollmentResponse(
            deviceId = "e740b587-ccb9-4028-afdf-e317b0e0a22a",
            accessToken = "6024042967e2d34b69e1a3bc406d2839211eb75746f5e4deff3022e53a392945",
            refreshToken = null,
            rawSecret = "6024042967e2d34b69e1a3bc406d2839211eb75746f5e4deff3022e53a392945"
        )
        val apiEnvelope = ApiResponse(success = true, data = mockEnrollmentResponse)

        val request = EnrollmentRequest(
            enrollmentToken = "valid-token",
            tenantId = "default",
            imei = "123456789012345",
            deviceModel = "SM-A107F",
            androidVersion = "11",
            manufacturer = "Samsung"
        )

        whenever(mockApi.enroll(any())).doReturn(apiEnvelope)

        val result = repository.enroll(request)
        assertTrue("Enrollment result must be success", result.isSuccess)

        // Verify properties are saved locally to SecurePreferenceStore
        verify(mockPrefs).deviceId = "e740b587-ccb9-4028-afdf-e317b0e0a22a"
        verify(mockPrefs).jwtAccessToken = "6024042967e2d34b69e1a3bc406d2839211eb75746f5e4deff3022e53a392945"
        verify(mockPrefs).jwtRefreshToken = null
    }
}
