package com.saheb.locker.ui

import android.content.Intent
import android.os.Bundle
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import com.saheb.locker.BuildConfig
import com.saheb.locker.data.local.SecurePreferenceStore
import com.saheb.locker.device.DevicePolicyController
import com.saheb.locker.device.FrpManager
import com.saheb.locker.device.LockerDeviceAdminReceiver
import com.saheb.locker.service.HeartbeatService
import dagger.hilt.android.AndroidEntryPoint
import timber.log.Timber
import javax.inject.Inject

/**
 * Launcher Activity.
 *
 * In production, enrollment is fully automatic, handled by HeartbeatService
 * on first launch. This activity displays a minimal "Saheb Locker" branded
 * status screen. There is no user interaction required.
 *
 * If the device is already locked, this activity redirects to
 * [LockedScreenActivity] immediately.
 */
@AndroidEntryPoint
class EnrollmentActivity : AppCompatActivity() {

    @Inject lateinit var devicePolicyController: DevicePolicyController
    @Inject lateinit var prefs: SecurePreferenceStore
    @Inject lateinit var frpManager: FrpManager

    private lateinit var statusView: TextView
    private val handler = android.os.Handler(android.os.Looper.getMainLooper())
    private val updateRunnable = object : Runnable {
        override fun run() {
            updateUI()
            handler.postDelayed(this, 1500)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        // If already locked, go straight to lock screen.
        val state = devicePolicyController.getCurrentLockState()
        if (state.isLocked) {
            Timber.i("EnrollmentActivity: device is locked, redirecting to LockedScreenActivity")
            startActivity(LockedScreenActivity.newIntent(this))
            finish()
            return
        }

        // Ensure FRP is enabled if device is enrolled
        if (!prefs.deviceId.isNullOrBlank() && !frpManager.isFrpEnabled()) {
            Timber.i("EnrollmentActivity: device enrolled but FRP not enabled, enabling now")
            frpManager.enableFrpProtection()
                .onSuccess { Timber.i("EnrollmentActivity: FRP enabled successfully") }
                .onFailure { Timber.w(it, "EnrollmentActivity: FRP enable failed (non-fatal)") }
        }

        // If extras were not captured, try fallback config fetch
        if (prefs.enrollmentToken.isNullOrBlank() || prefs.backendBaseUrl.isNullOrBlank() ||
            prefs.backendBaseUrl == BuildConfig.BACKEND_BASE_URL) {
            Timber.i("EnrollmentActivity: extras missing, scheduling fallback config fetch")
            fetchFallbackConfig()
        }

        buildProductionUI()
    }

    override fun onStart() {
        super.onStart()
        handler.post(updateRunnable)
    }

    override fun onStop() {
        super.onStop()
        handler.removeCallbacks(updateRunnable)
    }

    /**
     * Fallback: if QR extras were not received through the receiver callbacks,
     * attempt to download a provisioning config from the APK download host.
     * The config endpoint is: <apk-download-host>/downloads/provisioning-config.json
     *
     * This runs on a background thread to avoid NetworkOnMainThreadException.
     */
    private fun fetchFallbackConfig() {
        Thread {
            try {
                val configUrl = BuildConfig.PROVISIONING_CONFIG_URL
                Timber.i("Fallback config: fetching from %s", configUrl)
                prefs.setString("fallback_config_url", configUrl)

                val url = java.net.URL(configUrl)
                val conn = url.openConnection() as java.net.HttpURLConnection
                conn.connectTimeout = 5000
                conn.readTimeout = 5000
                conn.setRequestProperty("Accept", "application/json")

                val responseCode = conn.responseCode
                prefs.setInt("fallback_config_http", responseCode)
                if (responseCode == 200) {
                    val body = conn.inputStream.bufferedReader().readText()
                    Timber.i("Fallback config: received %d bytes", body.length)

                    // Parse JSON manually to avoid additional dependencies
                    val serverUrl = extractJsonString(body, "serverUrl")
                        ?: extractJsonString(body, "server_url")
                    val enrollToken = extractJsonString(body, "enrollmentToken")
                        ?: extractJsonString(body, "enrollment_token")

                    if (!serverUrl.isNullOrBlank() &&
                        (prefs.backendBaseUrl.isNullOrBlank() || prefs.backendBaseUrl == BuildConfig.BACKEND_BASE_URL)) {
                        val normalized = LockerDeviceAdminReceiver.normalizeAndValidateUrl(serverUrl)
                        if (!normalized.isNullOrBlank()) {
                            prefs.backendBaseUrl = normalized
                            prefs.setString("provisioning_extras_source", "fallback_config")
                            Timber.i("Fallback config: set backendBaseUrl to %s", normalized)
                        }
                    }
                    if (!enrollToken.isNullOrBlank() &&
                        (prefs.enrollmentToken.isNullOrBlank() || prefs.deviceId.isNullOrBlank())) {
                        prefs.enrollmentToken = enrollToken
                        prefs.setBoolean("provisioning_extras_received", true)
                        Timber.i("Fallback config: set enrollmentToken (overwrite=%s)", !prefs.enrollmentToken.isNullOrBlank())
                    }

                    // Trigger enrollment after config fetch
                    if (!prefs.enrollmentToken.isNullOrBlank() && prefs.deviceId.isNullOrBlank()) {
                        try {
                            val serviceIntent = Intent(this, HeartbeatService::class.java).apply {
                                action = "com.saheb.locker.TRIGGER_ENROLLMENT"
                            }
                            androidx.core.content.ContextCompat.startForegroundService(this, serviceIntent)
                        } catch (e: Exception) {
                            Timber.e(e, "Failed to start HeartbeatService after fallback config")
                        }
                    }
                } else {
                    Timber.w("Fallback config: HTTP %d", responseCode)
                    prefs.setString("fallback_config_error", "HTTP $responseCode")
                }
                conn.disconnect()
            } catch (t: Throwable) {
                Timber.w(t, "Fallback config fetch failed")
                prefs.setString("fallback_config_error", "${t.javaClass.simpleName}: ${t.message}")
            }
        }.start()
    }

    /** Simple JSON string value extractor — no external dependency needed. */
    private fun extractJsonString(json: String, key: String): String? {
        val pattern = "\"$key\"\\s*:\\s*\"([^\"]*)\""
        val match = Regex(pattern).find(json) ?: return null
        return match.groupValues[1].takeIf { it.isNotBlank() }
    }

    private fun buildProductionUI() {
        val scrollView = ScrollView(this).apply {
            setBackgroundColor(0xFF1A1A2E.toInt())
        }

        val layout = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(64, 96, 64, 64)
        }

        val titleView = TextView(this).apply {
            text = "Saheb Locker"
            textSize = 28f
            setTextColor(0xFFE94560.toInt())
            setPadding(0, 0, 0, 24)
        }
        layout.addView(titleView)

        statusView = TextView(this).apply {
            textSize = 14f
            setTextColor(0xFFEEEEEE.toInt())
            setLineSpacing(4f, 1f)
        }
        layout.addView(statusView)

        val retryButton = Button(this).apply {
            text = "Retry Enrollment"
            setTextColor(0xFFFFFFFF.toInt())
            val lp = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            ).apply {
                setMargins(0, 32, 0, 0)
            }
            layoutParams = lp
            setBackgroundColor(0xFFE94560.toInt())
            setOnClickListener {
                val nextCount = prefs.getInt("manual_retry_count", 0) + 1
                prefs.setInt("manual_retry_count", nextCount)

                try {
                    val serviceIntent = Intent(this@EnrollmentActivity, HeartbeatService::class.java).apply {
                        action = "com.saheb.locker.TRIGGER_ENROLLMENT"
                    }
                    androidx.core.content.ContextCompat.startForegroundService(this@EnrollmentActivity, serviceIntent)
                } catch (e: Exception) {
                    Timber.e(e, "Failed to start HeartbeatService for trigger")
                }
                updateUI()
            }
        }
        layout.addView(retryButton)

        val fetchConfigButton = Button(this).apply {
            text = "Fetch Config Fallback"
            setTextColor(0xFFFFFFFF.toInt())
            val lp = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            ).apply {
                setMargins(0, 16, 0, 0)
            }
            layoutParams = lp
            setBackgroundColor(0xFF16213E.toInt())
            setOnClickListener {
                fetchFallbackConfig()
                handler.postDelayed({ updateUI() }, 2000)
            }
        }
        layout.addView(fetchConfigButton)

        scrollView.addView(layout)
        setContentView(scrollView)
        updateUI()
    }

    private fun updateUI() {
        val deviceId = prefs.deviceId
        val isAdmin = devicePolicyController.isAdminActive()
        val isDO = devicePolicyController.isDeviceOwner()
        val isFrp = frpManager.isFrpEnabled()

        val currentUrl = prefs.backendBaseUrl ?: BuildConfig.BACKEND_BASE_URL
        val host = try { java.net.URI(currentUrl).host } catch (e: Exception) { null } ?: "unknown"
        val tokenPresent = if (!prefs.enrollmentToken.isNullOrBlank()) "Yes" else "No"
        val lastError = prefs.getString("last_enroll_error")
        val lastHttpCode = prefs.getInt("last_http_code", 0)
        val httpCodeText = if (lastHttpCode == 0) "N/A" else lastHttpCode.toString()
        val retryCount = prefs.getInt("manual_retry_count", 0)

        // Provisioning diagnostics
        val extrasReceived = prefs.getBoolean("provisioning_extras_received", false)
        val extrasSource = prefs.getString("provisioning_extras_source") ?: "none"
        val lastAction = prefs.getString("last_provisioning_action") ?: "none"
        val extractError = prefs.getString("provisioning_extract_error")
        val extrasKeys = prefs.getString("provisioning_extras_keys") ?: "none"
        val pbKeys = prefs.getString("provisioning_pb_keys")
        val bundleKeys = prefs.getString("provisioning_bundle_keys")
        val fallbackError = prefs.getString("fallback_config_error")
        val fallbackHttp = prefs.getInt("fallback_config_http", 0)

        statusView.text = buildString {
            appendLine("App Version: v${BuildConfig.VERSION_NAME} (Build v10-STABLE-HTTPS)")
            appendLine("Device Owner: ${if (isDO) "Active" else "Not set"}")
            appendLine("Admin Active: ${if (isAdmin) "Active" else "Not set"}")
            appendLine("FRP: ${if (isFrp) "Enabled" else "Disabled"}")
            appendLine()
            appendLine("=== Provisioning Extras ===")
            appendLine("Extras Received: ${if (extrasReceived) "Yes" else "No"}")
            appendLine("Extras Source: $extrasSource")
            appendLine("Last Action: $lastAction")
            appendLine("Intent Keys: $extrasKeys")
            if (!pbKeys.isNullOrBlank()) appendLine("PB Keys: $pbKeys")
            if (!bundleKeys.isNullOrBlank()) appendLine("Bundle Keys: $bundleKeys")
            if (!extractError.isNullOrBlank()) appendLine("Extract Error: $extractError")
            appendLine()
            appendLine("=== Server & Enrollment ===")
            appendLine("Server Host: $host")
            appendLine("Token Present: $tokenPresent")
            appendLine("Last HTTP: $httpCodeText")
            appendLine("Manual Retries: $retryCount")
            if (!lastError.isNullOrBlank()) {
                appendLine("Last Error: $lastError")
            }
            if (fallbackHttp != 0) {
                appendLine("Fallback Config HTTP: $fallbackHttp")
            }
            if (!fallbackError.isNullOrBlank()) {
                appendLine("Fallback Error: $fallbackError")
            }
            appendLine()
            if (deviceId.isNullOrBlank()) {
                appendLine("Enrollment: Pending...")
                appendLine("Connecting to server...")
            } else {
                appendLine("Enrollment: Complete")
                appendLine("Device ID: ${deviceId.take(8)}...")
                appendLine("Status: Operational")
            }
        }
    }
}
