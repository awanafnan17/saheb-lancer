package com.saheb.locker.device

import android.content.Context
import android.os.Build
import com.saheb.locker.BuildConfig
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.time.Instant
import java.util.concurrent.TimeUnit

data class DiagnosticPayload(
    val attemptId: String,
    val stage: String,
    val versionCode: Int,
    val sdkInt: Int,
    val timestamp: String
)

interface ProvisioningDiagnosticTransport {
    fun enqueue(payload: DiagnosticPayload)
}

class OkHttpDiagnosticTransport : ProvisioningDiagnosticTransport {

    private val client = OkHttpClient.Builder()
        .connectTimeout(2, TimeUnit.SECONDS)
        .readTimeout(2, TimeUnit.SECONDS)
        .writeTimeout(2, TimeUnit.SECONDS)
        .callTimeout(3, TimeUnit.SECONDS)
        .retryOnConnectionFailure(false)
        .followRedirects(false)
        .followSslRedirects(false)
        .build()

    private val jsonMediaType = "application/json; charset=utf-8".toMediaType()

    override fun enqueue(payload: DiagnosticPayload) {
        try {
            val json = JSONObject().apply {
                put("attemptId", payload.attemptId)
                put("stage", payload.stage)
                put("versionCode", payload.versionCode)
                put("sdkInt", payload.sdkInt)
                put("timestamp", payload.timestamp)
            }

            val baseUrl = BuildConfig.BACKEND_BASE_URL
            val url = if (baseUrl.endsWith("/")) {
                baseUrl + "provisioning-diagnostics"
            } else {
                "$baseUrl/provisioning-diagnostics"
            }

            val request = Request.Builder()
                .url(url)
                .post(json.toString().toRequestBody(jsonMediaType))
                .build()

            client.newCall(request).enqueue(object : okhttp3.Callback {
                override fun onFailure(call: okhttp3.Call, e: java.io.IOException) {
                    // Swallow all failures internally
                }

                override fun onResponse(call: okhttp3.Call, response: okhttp3.Response) {
                    response.use {
                        // Consumed silently
                    }
                }
            })
        } catch (t: Throwable) {
            // Swallow all failures internally
        }
    }
}

object ProvisioningDiagnosticReporter {

    var transport: ProvisioningDiagnosticTransport = OkHttpDiagnosticTransport()

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    private val stageWhitelist = setOf(
        "APP_ON_CREATE",
        "GET_MODE_STARTED",
        "GET_MODE_RESULT_OK",
        "GET_MODE_RESULT_CANCELED",
        "GET_MODE_EXCEPTION",
        "ADMIN_RECEIVER_STARTED",
        "ADMIN_ENABLED",
        "PROFILE_PROVISIONING_COMPLETE",
        "DEVICE_OWNER_CHANGED",
        "DEVICE_OWNER_TRUE",
        "DEVICE_OWNER_FALSE",
        "COMPLIANCE_STARTED",
        "COMPLIANCE_DEVICE_OWNER_TRUE",
        "COMPLIANCE_DEVICE_OWNER_FALSE",
        "COMPLIANCE_RESULT_OK",
        "COMPLIANCE_RESULT_CANCELED",
        "COMPLIANCE_EXCEPTION",
        "PROVISIONING_SUCCESS_STARTED",
        "PROVISIONING_SUCCESS_DEVICE_OWNER_TRUE",
        "PROVISIONING_SUCCESS_DEVICE_OWNER_FALSE",
        "PROVISIONING_SUCCESS_FINISHED"
    )

    fun report(context: Context, stage: String) {
        if (!stageWhitelist.contains(stage)) {
            // Ignore invalid stages silently without throwing
            return
        }

        scope.launch {
            try {
                val preferences = ProvisioningDiagnosticDependencies.preferencesFactory(context.applicationContext)
                val attemptId = preferences.getAttemptId()
                
                val payload = DiagnosticPayload(
                    attemptId = attemptId,
                    stage = stage,
                    versionCode = BuildConfig.VERSION_CODE,
                    sdkInt = Build.VERSION.SDK_INT,
                    timestamp = Instant.now().toString()
                )

                transport.enqueue(payload)
            } catch (t: Throwable) {
                // Swallow all failures internally; never propagate
            }
        }
    }
}
