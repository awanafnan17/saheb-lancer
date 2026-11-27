package com.saheb.locker.data.api


import com.saheb.locker.data.api.dto.EnrollmentRequest
import com.saheb.locker.data.api.dto.EnrollmentResponse
import com.saheb.locker.data.api.dto.HeartbeatRequest
import com.saheb.locker.data.api.dto.HeartbeatResponse
import com.saheb.locker.data.api.dto.StatusResponse
import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.POST
import retrofit2.http.Path

/**
 * Retrofit description of the device-facing endpoints.
 *
 * The base URL is `${BACKEND_BASE_URL}` (e.g., `https://api.saheb.example.com/api/v1/`)
 *  -  note the trailing slash; Retrofit treats relative paths against it.
 *
 * No headers are declared here: the AuthInterceptor injects `Authorization`
 * on every request, the UserAgentInterceptor injects identifying metadata.
 */
interface LockerApi {

    /**
     * Device self-enrollment (no user JWT required).
     * Called by the app on first launch. Backend creates a device record
     * and returns a deviceId + raw secret for subsequent Device auth.
     */
    @POST("devices/self-enroll")
    suspend fun selfEnroll(
        @Body request: EnrollmentRequest,
    ): ApiResponse<EnrollmentResponse>

    /**
     * First-time enrollment. The device sends the one-time provisioning
     * `enrollment_token`, the backend returns a long-lived JWT + device id.
     *
     * Called by the EnrollmentActivity post-provisioning, before any other
     * call (no Authorization header on this request  -  interceptor skips
     * when token store is empty).
     */
    @POST("devices/enroll")
    suspend fun enroll(
        @Body request: EnrollmentRequest,
    ): ApiResponse<EnrollmentResponse>

    /**
     * Heartbeat  -  the workhorse of the polling loop (Step 4). Server may
     * piggy-back a pending CommandEnvelope on the response.
     */
    @POST("devices/{deviceId}/heartbeat")
    suspend fun heartbeat(
        @Path("deviceId") deviceId: String,
        @Body request: HeartbeatRequest,
    ): ApiResponse<HeartbeatResponse>

    /**
     * Out-of-band status poll. Used by the BootReceiver (Step 5) and
     * CommandWorker when we want to fetch lock status + any pending command
     * without sending the full heartbeat payload.
     */
    @GET("devices/{deviceId}/status")
    suspend fun status(
        @Path("deviceId") deviceId: String,
    ): ApiResponse<StatusResponse>

    /**
     * Acknowledge a command was executed. Idempotent  -  backend keys on
     * commandId. Repository calls this AFTER the policy controller returns
     * success.
     */
    @POST("devices/{deviceId}/commands/{commandId}/ack")
    suspend fun acknowledgeCommand(
        @Path("deviceId") deviceId: String,
        @Path("commandId") commandId: String,
    ): ApiResponse<Any>
}
