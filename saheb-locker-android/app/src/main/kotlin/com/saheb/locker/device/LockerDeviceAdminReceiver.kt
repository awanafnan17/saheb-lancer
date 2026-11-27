package com.saheb.locker.device

import android.app.admin.DeviceAdminReceiver
import android.app.admin.DevicePolicyManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.os.PersistableBundle
import com.saheb.locker.BuildConfig
import com.saheb.locker.R
import com.saheb.locker.data.local.SecurePreferenceStore
import com.saheb.locker.service.HeartbeatService
import com.saheb.locker.ui.EnrollmentActivity
import dagger.hilt.android.AndroidEntryPoint
import timber.log.Timber
import javax.inject.Inject

/**
 * The single bridge between the framework's policy lifecycle and our app.
 *
 * Why this stays thin: the framework instantiates this class with a no-arg
 * constructor, on a binder thread, with no app process guarantees. We field-
 * inject everything via @AndroidEntryPoint and delegate all logic to
 * controllers that can be unit-tested without an Android runtime.
 *
 * Why we never do network IO here: receivers are bound for ~10s before the
 * framework kills them. Schedule a Worker (Step 4) to do anything async.
 */
@AndroidEntryPoint
class LockerDeviceAdminReceiver : DeviceAdminReceiver() {

    @Inject lateinit var prefs: SecurePreferenceStore
    @Inject lateinit var policyController: DevicePolicyController

    // ---------------------------------------------------------------
    // onReceive: intercept ALL provisioning-related intents early
    // ---------------------------------------------------------------
    override fun onReceive(context: Context, intent: Intent) {
        super.onReceive(context, intent)
        val action = intent.action ?: "null"
        val keys = intent.extras?.keySet()?.joinToString(",") ?: ""
        android.util.Log.i("SAHEB_PROV", "ADMIN_RECEIVER_ON_RECEIVE action=$action extras_keys=$keys")
        ProvisioningDiagnosticReporter.report(context, "ADMIN_RECEIVER_STARTED")

        try {
            if (action == "android.app.action.DEVICE_OWNER_CHANGED") {
                android.util.Log.i("SAHEB_PROV", "ACTION_DEVICE_OWNER_CHANGED ENTRY")
                ProvisioningDiagnosticReporter.report(context, "DEVICE_OWNER_CHANGED")
            }
            if (action == "android.app.action.PROFILE_PROVISIONING_COMPLETE") {
                android.util.Log.i("SAHEB_PROV", "ACTION_PROFILE_PROVISIONING_COMPLETE ENTRY")
            }

            val dpm = context.getSystemService(Context.DEVICE_POLICY_SERVICE) as DevicePolicyManager
            val admin = ComponentName(context, LockerDeviceAdminReceiver::class.java)
            val isDO = dpm.isDeviceOwnerApp(context.packageName)
            val isPO = dpm.isProfileOwnerApp(context.packageName)
            val isActive = dpm.isAdminActive(admin)
            android.util.Log.i("SAHEB_PROV", "isDeviceOwnerApp=$isDO")
            if (isDO) {
                ProvisioningDiagnosticReporter.report(context, "DEVICE_OWNER_TRUE")
            } else {
                ProvisioningDiagnosticReporter.report(context, "DEVICE_OWNER_FALSE")
            }
            android.util.Log.i("SAHEB_PROV", "isProfileOwnerApp=$isPO")
            android.util.Log.i("SAHEB_PROV", "activeAdmin state=$isActive")

            logIntentAndExtrasSecure(context, intent)

            Timber.i("LockerDeviceAdminReceiver.onReceive action=%s", action)
            prefs.setString("last_provisioning_action", action)

            // Try to extract extras from every incoming intent
            extractAndSaveProvisioningExtras(context, intent, "onReceive($action)")

            if (action == "android.app.action.DEVICE_OWNER_CHANGED") {
                android.util.Log.i("SAHEB_PROV", "ACTION_DEVICE_OWNER_CHANGED EXIT")
            }
            if (action == "android.app.action.PROFILE_PROVISIONING_COMPLETE") {
                android.util.Log.i("SAHEB_PROV", "ACTION_PROFILE_PROVISIONING_COMPLETE EXIT")
            }
        } catch (t: Throwable) {
            val appStack = t.stackTrace
                .filter { it.className.startsWith("com.saheb.locker") }
                .take(5)
                .joinToString("\n")
            android.util.Log.e("SAHEB_PROV", "onReceive EXCEPTION type=${t.javaClass.name} message=[redacted] stack=$appStack")
            throw t
        }
    }

    private fun logIntentAndExtrasSecure(context: Context, intent: Intent) {
        try {
            val action = intent.action ?: "null"
            val component = intent.component?.flattenToString() ?: "null"
            val extrasKeys = intent.extras?.keySet()?.joinToString(",") ?: "none"
            android.util.Log.i("SAHEB_PROV", "INTENT_SECURE action=$action component=$component extras_keys=$extrasKeys")

            val allowedModesKey = DevicePolicyManager.EXTRA_PROVISIONING_ALLOWED_PROVISIONING_MODES
            val rawAllowedModes = intent.extras?.get(allowedModesKey)
            val allowedModesPresent = rawAllowedModes != null
            val allowedModesClass = rawAllowedModes?.javaClass?.name ?: "null"
            val allowedModesValues = when (rawAllowedModes) {
                is ArrayList<*> -> rawAllowedModes.joinToString(",")
                is IntArray -> rawAllowedModes.joinToString(",")
                else -> rawAllowedModes?.toString() ?: "null"
            }
            val parsedAllowedModes = intent.getIntegerArrayListExtra(allowedModesKey).orEmpty()
            
            android.util.Log.i("SAHEB_PROV", "ALLOWED_MODES_PRESENT=$allowedModesPresent")
            android.util.Log.i("SAHEB_PROV", "ALLOWED_MODES_RUNTIME_CLASS=$allowedModesClass")
            android.util.Log.i("SAHEB_PROV", "ALLOWED_MODES_VALUES=$allowedModesValues")
            android.util.Log.i("SAHEB_PROV", "ALLOWED_MODES_PARSED=$parsedAllowedModes")

            val adminExtrasKey = DevicePolicyManager.EXTRA_PROVISIONING_ADMIN_EXTRAS_BUNDLE
            val rawAdminExtras = intent.extras?.get(adminExtrasKey)
            val adminExtrasPresent = rawAdminExtras != null
            val adminExtrasClass = rawAdminExtras?.javaClass?.name ?: "null"
            
            android.util.Log.i("SAHEB_PROV", "ADMIN_EXTRAS_PRESENT=$adminExtrasPresent")
            android.util.Log.i("SAHEB_PROV", "ADMIN_EXTRAS_RUNTIME_CLASS=$adminExtrasClass")

            if (rawAdminExtras is Bundle || rawAdminExtras is PersistableBundle) {
                val keys = when (rawAdminExtras) {
                    is Bundle -> rawAdminExtras.keySet()
                    is PersistableBundle -> rawAdminExtras.keySet()
                    else -> emptySet<String>()
                }
                android.util.Log.i("SAHEB_PROV", "ADMIN_EXTRAS_KEYS=${keys.joinToString(",")}")

                val hasBaseUrl = keys.contains("backend_base_url")
                val hasToken = keys.contains("enrollment_token")
                val tokenLength = when (rawAdminExtras) {
                    is Bundle -> rawAdminExtras.getString("enrollment_token")?.length ?: -1
                    is PersistableBundle -> rawAdminExtras.getString("enrollment_token")?.length ?: -1
                    else -> -1
                }
                val hasTenant = keys.contains("tenant_id")

                android.util.Log.i("SAHEB_PROV", "backend_base_url presence=$hasBaseUrl")
                android.util.Log.i("SAHEB_PROV", "enrollment_token presence=$hasToken")
                android.util.Log.i("SAHEB_PROV", "enrollment_token length=$tokenLength")
                android.util.Log.i("SAHEB_PROV", "tenant_id presence=$hasTenant")
            }
        } catch (t: Throwable) {
            android.util.Log.e("SAHEB_PROV", "logIntentAndExtrasSecure EXCEPTION", t)
        }
    }

    override fun onEnabled(context: Context, intent: Intent) {
        android.util.Log.i("SAHEB_PROV", "onEnabled ENTRY")
        ProvisioningDiagnosticReporter.report(context, "ADMIN_ENABLED")
        try {
            Timber.i("Device admin ENABLED for %s", BuildConfig.ADMIN_RECEIVER_COMPONENT)
            prefs.isAdminEnabled = true
            prefs.isTamperDetected = false
            prefs.resetFailedPasswordAttempts()

            // Try to extract extras here too — some OEMs deliver them on onEnabled
            extractAndSaveProvisioningExtras(context, intent, "onEnabled")
        } finally {
            android.util.Log.i("SAHEB_PROV", "onEnabled EXIT")
        }
    }

    override fun onDisableRequested(context: Context, intent: Intent): CharSequence {
        val lockState = prefs.loadLockState()
        if (lockState.isLocked) {
            Timber.w("onDisableRequested: device is LOCKED, returning strong warning")
            return "This device is locked. Contact your agent to unlock before attempting to reset."
        }
        return context.getString(R.string.admin_disable_warning)
    }

    override fun onDisabled(context: Context, intent: Intent) {
        Timber.w("Device admin DISABLED, raising tamper flag")
        prefs.isAdminEnabled = false
        prefs.isTamperDetected = true
        // Best-effort: blank the JWT so any in-flight heartbeat gets 401'd.
        prefs.jwtAccessToken = null
        prefs.jwtRefreshToken = null
    }

    override fun onProfileProvisioningComplete(context: Context, intent: Intent) {
        android.util.Log.i("SAHEB_PROV", "onProfileProvisioningComplete ENTRY")
        ProvisioningDiagnosticReporter.report(context, "PROFILE_PROVISIONING_COMPLETE")
        try {
            ProvisioningBreadcrumbs.write(context, "PROFILE_PROVISIONING_COMPLETE", null)
            try {
                val dpm = context.getSystemService(Context.DEVICE_POLICY_SERVICE) as DevicePolicyManager
                val admin = ComponentName(context, LockerDeviceAdminReceiver::class.java)
                
                val isDeviceOwner = dpm.isDeviceOwnerApp(context.packageName)
                val isProfileOwner = dpm.isProfileOwnerApp(context.packageName)
                
                Timber.i("Profile provisioning complete, DO=%b, PO=%b", isDeviceOwner, isProfileOwner)

                if (isProfileOwner) {
                    try {
                        dpm.setProfileEnabled(admin)
                        Timber.i("onProfileProvisioningComplete: setProfileEnabled called successfully")
                    } catch (t: Throwable) {
                        Timber.w(t, "onProfileProvisioningComplete: Failed to call setProfileEnabled")
                    }
                } else {
                    Timber.i("onProfileProvisioningComplete: skipping setProfileEnabled (Device Owner)")
                }

                // Primary extraction point
                try {
                    extractAndSaveProvisioningExtras(context, intent, "onProfileProvisioningComplete")
                } catch (t: Throwable) {
                    Timber.e(t, "onProfileProvisioningComplete: Failed to extract extras")
                }

                // Enqueue unique post-provisioning worker
                PostProvisioningScheduler.enqueueUnique(context)

            } catch (t: Throwable) {
                Timber.e(t, "onProfileProvisioningComplete: Uncaught exception in callback")
            }
        } finally {
            android.util.Log.i("SAHEB_PROV", "onProfileProvisioningComplete EXIT")
        }
    }

    /**
     * Failed PIN/pattern/password attempt. Persist a counter so:
     *  - the heartbeat (Step 4) can report the count up to the backend,
     *  - after 5 consecutive failures, trigger an immediate heartbeat to
     *    notify the backend of the brute-force attempt.
     *
     * Note: this only fires while a device admin is active. In DO mode we
     * always are.
     */
    override fun onPasswordFailed(context: Context, intent: Intent) {
        val attempts = prefs.incrementFailedPasswordAttempts()
        Timber.w("Password failed (attempt #%d)", attempts)

        if (attempts >= PASSWORD_FAIL_THRESHOLD) {
            Timber.w("Password fail threshold reached (%d), triggering heartbeat report", attempts)
            prefs.resetFailedPasswordAttempts()
            // Start HeartbeatService to report the password failure event
            try {
                val serviceIntent = Intent(context, HeartbeatService::class.java)
                androidx.core.content.ContextCompat.startForegroundService(context, serviceIntent)
            } catch (t: Throwable) {
                Timber.e(t, "Failed to start HeartbeatService after password failure threshold")
            }
        }
    }

    /**
     * A successful unlock zeroes the failed counter. We do not log success
     * unless debugging to avoid a high-frequency log on devices with face
     * unlock.
     */
    override fun onPasswordSucceeded(context: Context, intent: Intent) {
        if (prefs.failedPasswordAttempts > 0) {
            Timber.i("Password succeeded, clearing failed-attempt counter (was %d)", prefs.failedPasswordAttempts)
            prefs.resetFailedPasswordAttempts()
        }
    }

    /**
     * LockTask kiosk mode just took over the screen. Useful as a tripwire
     * for telemetry. If we ever see this fire without the locker having
     * issued a lock command, that is an integration bug.
     */
    override fun onLockTaskModeEntering(context: Context, intent: Intent, pkg: String) {
        Timber.i("LockTask ENTERING for package=%s", pkg)
    }

    /**
     * LockTask exited. We do not assume this means the device is unlocked.
     * The user could have hardware-bypassed (extremely rare in DO mode).
     * The heartbeat (Step 4) reconciles real state with backend.
     */
    override fun onLockTaskModeExiting(context: Context, intent: Intent) {
        Timber.i("LockTask EXITING")
    }

    // ---------------------------------------------------------------
    // Provisioning extras extraction — the core v5 fix
    // ---------------------------------------------------------------

    /**
     * Tries every known method to extract server URL and enrollment token
     * from the provisioning intent. Only writes to prefs if the values are
     * non-blank AND not already set (first-write-wins across callbacks).
     *
     * Extraction order:
     *  1. PersistableBundle via typed API (TIRAMISU+)
     *  2. PersistableBundle via deprecated untyped API
     *  3. Bundle via getBundleExtra
     *  4. Bundle from intent.extras?.getBundle()
     *  5. Direct intent extras (flattened — some OEMs do this)
     */
    private fun extractAndSaveProvisioningExtras(context: Context, intent: Intent, source: String) {
        // Skip if we already have both values persisted
        if (!prefs.backendBaseUrl.isNullOrBlank() &&
            prefs.backendBaseUrl != BuildConfig.BACKEND_BASE_URL &&
            !prefs.enrollmentToken.isNullOrBlank()) {
            Timber.d("extractAndSave: already have serverUrl+token, skipping (%s)", source)
            return
        }

        try {
            // Log raw intent for diagnostics
            val allExtrasKeys = intent.extras?.keySet()?.joinToString(", ") ?: "none"
            Timber.i("extractAndSave [%s]: intent extras keys = [%s]", source, allExtrasKeys)
            prefs.setString("provisioning_extras_keys", allExtrasKeys)

            var serverUrl: String? = null
            var enrollToken: String? = null
            var extractSource = "none"

            // --- Strategy 1: PersistableBundle (typed, API 33+) ---
            if (serverUrl == null || enrollToken == null) {
                val pb = tryGetPersistableBundle(intent)
                if (pb != null) {
                    val keys = pb.keySet().joinToString(", ")
                    Timber.i("extractAndSave [%s]: PersistableBundle keys = [%s]", source, keys)
                    prefs.setString("provisioning_pb_keys", keys)
                    serverUrl = serverUrl ?: findServerUrl(pb)
                    enrollToken = enrollToken ?: findEnrollmentToken(pb)
                    if (serverUrl != null || enrollToken != null) extractSource = "persistable_bundle"
                }
            }

            // --- Strategy 2: Bundle via getBundleExtra ---
            if (serverUrl == null || enrollToken == null) {
                val bundle = intent.getBundleExtra(DevicePolicyManager.EXTRA_PROVISIONING_ADMIN_EXTRAS_BUNDLE)
                if (bundle != null) {
                    val keys = bundle.keySet().joinToString(", ")
                    Timber.i("extractAndSave [%s]: BundleExtra keys = [%s]", source, keys)
                    prefs.setString("provisioning_bundle_keys", keys)
                    serverUrl = serverUrl ?: findServerUrlInBundle(bundle)
                    enrollToken = enrollToken ?: findEnrollmentTokenInBundle(bundle)
                    if (serverUrl != null || enrollToken != null) extractSource = "bundle_extra"
                }
            }

            // --- Strategy 3: Bundle from intent.extras?.getBundle ---
            if (serverUrl == null || enrollToken == null) {
                val bundle = intent.extras?.getBundle(DevicePolicyManager.EXTRA_PROVISIONING_ADMIN_EXTRAS_BUNDLE)
                if (bundle != null) {
                    val keys = bundle.keySet().joinToString(", ")
                    Timber.i("extractAndSave [%s]: extras.getBundle keys = [%s]", source, keys)
                    serverUrl = serverUrl ?: findServerUrlInBundle(bundle)
                    enrollToken = enrollToken ?: findEnrollmentTokenInBundle(bundle)
                    if (serverUrl != null || enrollToken != null) extractSource = "extras_get_bundle"
                }
            }

            // --- Strategy 4: Direct intent extras (flattened by some OEMs) ---
            if (serverUrl == null || enrollToken == null) {
                val directBundle = intent.extras
                if (directBundle != null) {
                    serverUrl = serverUrl ?: findServerUrlInBundle(directBundle)
                    enrollToken = enrollToken ?: findEnrollmentTokenInBundle(directBundle)
                    if (serverUrl != null || enrollToken != null) extractSource = "direct_intent_extras"
                }
            }

            // --- Strategy 5: Check the PROVISIONING_ADMIN_EXTRAS_BUNDLE as a
            // nested PersistableBundle inside intent.extras (some Samsung devices) ---
            if (serverUrl == null || enrollToken == null) {
                val nested = intent.extras?.getParcelable<PersistableBundle>(
                    DevicePolicyManager.EXTRA_PROVISIONING_ADMIN_EXTRAS_BUNDLE
                )
                if (nested != null) {
                    serverUrl = serverUrl ?: findServerUrl(nested)
                    enrollToken = enrollToken ?: findEnrollmentToken(nested)
                    if (serverUrl != null || enrollToken != null) extractSource = "nested_parcelable"
                }
            }

            prefs.setString("provisioning_extras_source", extractSource)
            prefs.setBoolean("provisioning_extras_received", serverUrl != null || enrollToken != null)
            Timber.i("extractAndSave [%s]: source=%s, hasServerUrl=%b, hasToken=%b",
                source, extractSource, serverUrl != null, enrollToken != null)

            // Persist values
            if (!serverUrl.isNullOrBlank()) {
                val normalized = normalizeAndValidateUrl(serverUrl)
                if (!normalized.isNullOrBlank() && prefs.backendBaseUrl.isNullOrBlank()) {
                    prefs.backendBaseUrl = normalized
                    Timber.i("Provisioning extras: set backendBaseUrl to %s [via %s]", normalized, extractSource)
                }
            }
            if (!enrollToken.isNullOrBlank() && prefs.enrollmentToken.isNullOrBlank()) {
                prefs.enrollmentToken = enrollToken
                Timber.i("Provisioning extras: set enrollmentToken [via %s]", extractSource)
            }

            // Also try tenantId
            val tenantId = findValueMultiKey(intent.extras, "tenant_id")
                ?: findValueMultiKeyPB(tryGetPersistableBundle(intent), "tenant_id")
            if (!tenantId.isNullOrBlank() && prefs.tenantId.isNullOrBlank()) {
                prefs.tenantId = tenantId
                Timber.i("Provisioning extras: set tenantId to %s [via %s]", tenantId, extractSource)
            }

            // Extract diagnostic_attempt_id only for diagnostics
            val attemptId = findValueMultiKey(intent.extras, "diagnostic_attempt_id")
                ?: findValueMultiKeyPB(tryGetPersistableBundle(intent), "diagnostic_attempt_id")
            if (!attemptId.isNullOrBlank()) {
                val pattern = java.util.regex.Pattern.compile("^[A-Za-z0-9_-]{8,80}$")
                val validAttemptId = if (pattern.matcher(attemptId).matches()) attemptId else "unknown"
                prefs.setString("diagnostic_attempt_id", validAttemptId)
                Timber.i("Provisioning extras: set diagnostic_attempt_id [via %s]", extractSource)
            }

        } catch (t: Throwable) {
            Timber.e(t, "extractAndSaveProvisioningExtras failed [%s]", source)
            prefs.setString("provisioning_extract_error", "${t.javaClass.simpleName}: ${t.message}")
        }
    }

    // ---------------------------------------------------------------
    // Key lookup helpers — support canonical keys
    // ---------------------------------------------------------------

    private fun findServerUrl(pb: PersistableBundle): String? =
        pb.getString("backend_base_url")
            ?: pb.getString("server_url")

    private fun findEnrollmentToken(pb: PersistableBundle): String? =
        pb.getString("enrollment_token")

    private fun findServerUrlInBundle(bundle: Bundle): String? =
        bundle.getString("backend_base_url")
            ?: bundle.getString("server_url")

    private fun findEnrollmentTokenInBundle(bundle: Bundle): String? =
        bundle.getString("enrollment_token")

    private fun findValueMultiKey(bundle: Bundle?, vararg keys: String): String? {
        if (bundle == null) return null
        for (key in keys) {
            val v = bundle.getString(key)
            if (!v.isNullOrBlank()) return v
        }
        return null
    }

    private fun findValueMultiKeyPB(pb: PersistableBundle?, vararg keys: String): String? {
        if (pb == null) return null
        for (key in keys) {
            val v = pb.getString(key)
            if (!v.isNullOrBlank()) return v
        }
        return null
    }

    private fun bundleToPersistableBundle(bundle: Bundle): PersistableBundle {
        val pb = PersistableBundle()
        for (key in bundle.keySet()) {
            val value = bundle.get(key)
            when (value) {
                is String -> pb.putString(key, value)
                is Int -> pb.putInt(key, value)
                is Long -> pb.putLong(key, value)
                is Double -> pb.putDouble(key, value)
                is Boolean -> pb.putBoolean(key, value)
                is Bundle -> pb.putPersistableBundle(key, bundleToPersistableBundle(value))
                is PersistableBundle -> pb.putPersistableBundle(key, value)
                is IntArray -> pb.putIntArray(key, value)
                is LongArray -> pb.putLongArray(key, value)
                is DoubleArray -> pb.putDoubleArray(key, value)
                is Array<*> -> {
                    if (value.isArrayOf<String>()) {
                        @Suppress("UNCHECKED_CAST")
                        pb.putStringArray(key, value as Array<String>)
                    }
                }
            }
        }
        return pb
    }

    private fun tryGetPersistableBundle(intent: Intent): PersistableBundle? {
        return try {
            val raw = intent.extras?.get(DevicePolicyManager.EXTRA_PROVISIONING_ADMIN_EXTRAS_BUNDLE) ?: return null
            if (raw is PersistableBundle) return raw
            if (raw is Bundle) return bundleToPersistableBundle(raw)
            null
        } catch (t: Throwable) {
            Timber.w(t, "tryGetPersistableBundle failed")
            null
        }
    }

    /**
     * Helper: every other class in the app gets the admin ComponentName from
     * here, never by reconstructing it themselves.
     */
    companion object {
        /** Number of consecutive password failures before triggering a heartbeat report. */
        private const val PASSWORD_FAIL_THRESHOLD = 5

        fun componentNameOf(context: Context): ComponentName =
            ComponentName(context, LockerDeviceAdminReceiver::class.java)

        fun normalizeAndValidateUrl(url: String?): String? {
            if (url.isNullOrBlank()) return null
            var trimmed = url.trim()
            val isHttps = trimmed.startsWith("https://", ignoreCase = true)
            val isHttp = trimmed.startsWith("http://", ignoreCase = true)
            if (!isHttps && !isHttp) {
                throw IllegalArgumentException("Invalid URL scheme. Must be HTTP or HTTPS.")
            }
            if (!trimmed.endsWith("/")) {
                trimmed += "/"
            }
            if (!trimmed.contains("/api/v1/")) {
                trimmed += "api/v1/"
            }
            if (trimmed.startsWith("http://", ignoreCase = true) &&
                !com.saheb.locker.BuildConfig.DEBUG &&
                !com.saheb.locker.BuildConfig.STAGING_RELEASE) {
                throw IllegalArgumentException("Unsecure HTTP endpoints are rejected in production release builds.")
            }
            return trimmed
        }
    }
}
