package com.saheb.locker.device

import android.app.Activity
import android.app.admin.DevicePolicyManager
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.os.PersistableBundle


import android.content.Context

internal object ProvisioningDiagnosticDependencies {
    var preferencesFactory: (Context) -> ProvisioningDiagnosticPreferences = { context ->
        SecureProvisioningDiagnosticPreferences(context)
    }
}

class GetProvisioningModeActivity : Activity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        
        // 1. Preserve super.onCreate ordering and safely extract diagnostic attempt ID
        var attemptId: String? = null
        try {
            val raw = intent?.extras?.get(DevicePolicyManager.EXTRA_PROVISIONING_ADMIN_EXTRAS_BUNDLE)
            if (raw is PersistableBundle) {
                attemptId = raw.getString("diagnostic_attempt_id")
            }
        } catch (e: Throwable) {
            // Ignore
        }

        // Save attempt ID using diagnostic preferences boundary
        try {
            val preferences = ProvisioningDiagnosticDependencies.preferencesFactory(applicationContext)
            preferences.saveAttemptId(attemptId ?: "unknown")
        } catch (t: Throwable) {
            // never throw
        }

        // Log and report GET_MODE_STARTED
        android.util.Log.i("SAHEB_PROV", "GET_MODE_STARTED")
        ProvisioningDiagnosticReporter.report(applicationContext, "GET_MODE_STARTED")

        val action = intent?.action ?: "null"
        val extrasKeys = intent?.extras?.keySet()?.joinToString(",") ?: ""
        android.util.Log.i("SAHEB_PROV", "GET_MODE_ACTION=$action")
        android.util.Log.i("SAHEB_PROV", "GET_MODE_EXTRAS_KEYS=$extrasKeys")

        val allowedModesKey = DevicePolicyManager.EXTRA_PROVISIONING_ALLOWED_PROVISIONING_MODES
        val rawAllowedModes = intent?.extras?.get(allowedModesKey)
        val allowedModesPresent = rawAllowedModes != null
        val allowedModesClass = rawAllowedModes?.javaClass?.name ?: "null"
        val allowedModesRawValue = when (rawAllowedModes) {
            is ArrayList<*> -> rawAllowedModes.joinToString(",")
            is IntArray -> rawAllowedModes.joinToString(",")
            else -> rawAllowedModes?.toString() ?: "null"
        }
        android.util.Log.i("SAHEB_PROV", "ALLOWED_MODES_PRESENT=$allowedModesPresent")
        android.util.Log.i("SAHEB_PROV", "ALLOWED_MODES_RUNTIME_CLASS=$allowedModesClass")
        android.util.Log.i("SAHEB_PROV", "ALLOWED_MODES_RAW_VALUE=$allowedModesRawValue")

        val adminExtrasKey = DevicePolicyManager.EXTRA_PROVISIONING_ADMIN_EXTRAS_BUNDLE
        val rawAdminExtras = intent?.extras?.get(adminExtrasKey)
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

        ProvisioningBreadcrumbs.write(this, "GET_MODE_ENTER", null)

        try {
            val allowedModes = when (val raw = intent.extras?.get(DevicePolicyManager.EXTRA_PROVISIONING_ALLOWED_PROVISIONING_MODES)) {
                is ArrayList<*> -> raw.filterIsInstance<Int>()
                is IntArray -> raw.toList()
                is Array<*> -> raw.filterIsInstance<Int>()
                is List<*> -> raw.filterIsInstance<Int>()
                else -> intent.getIntegerArrayListExtra(DevicePolicyManager.EXTRA_PROVISIONING_ALLOWED_PROVISIONING_MODES).orEmpty()
            }

            android.util.Log.i("SAHEB_PROV", "ALLOWED_MODES_PARSED=$allowedModes")

            ProvisioningBreadcrumbs.write(this, "GET_MODE_ALLOWED_MODES", allowedModes.toString())

            val fullyManaged = DevicePolicyManager.PROVISIONING_MODE_FULLY_MANAGED_DEVICE
            val fullyManagedPresent = allowedModes.contains(fullyManaged)
            android.util.Log.i("SAHEB_PROV", "FULLY_MANAGED_PRESENT=$fullyManagedPresent")

            if (!allowedModes.contains(fullyManaged)) {
                ProvisioningBreadcrumbs.write(
                    this,
                    "GET_MODE_FULLY_MANAGED_NOT_ALLOWED",
                    allowedModes.toString()
                )
                android.util.Log.i("SAHEB_PROV", "GET_MODE_RESULT=RESULT_CANCELED reason=fully_managed_not_allowed")
                ProvisioningDiagnosticReporter.report(applicationContext, "GET_MODE_RESULT_CANCELED")
                setResult(RESULT_CANCELED)
                android.util.Log.i("SAHEB_PROV", "GET_MODE_FINISH")
                finish()
                return
            }

            val result = Intent().apply {
                putExtra(
                    DevicePolicyManager.EXTRA_PROVISIONING_MODE,
                    fullyManaged
                )

                val extras = getAdminExtras(intent)

                extras?.let {
                    putExtra(
                        DevicePolicyManager.EXTRA_PROVISIONING_ADMIN_EXTRAS_BUNDLE,
                        it
                    )
                }
            }

            ProvisioningBreadcrumbs.write(
                this,
                "GET_MODE_RESULT_OK",
                "FULLY_MANAGED"
            )

            android.util.Log.i("SAHEB_PROV", "GET_MODE_RESULT=RESULT_OK selected_mode=$fullyManaged")
            ProvisioningDiagnosticReporter.report(applicationContext, "GET_MODE_RESULT_OK")
            setResult(RESULT_OK, result)
        } catch (t: Throwable) {
            ProvisioningBreadcrumbs.write(
                this,
                "GET_MODE_EXCEPTION",
                "${t.javaClass.name}:${t.message}"
            )
            val appStack = t.stackTrace
                .filter { it.className.startsWith("com.saheb.locker") }
                .take(5)
                .joinToString("\n")
            android.util.Log.e("SAHEB_PROV", "GET_MODE_EXCEPTION type=${t.javaClass.name} message=[redacted] stack=$appStack")
            ProvisioningDiagnosticReporter.report(applicationContext, "GET_MODE_EXCEPTION")
            android.util.Log.i("SAHEB_PROV", "GET_MODE_RESULT=RESULT_CANCELED reason=exception")
            setResult(RESULT_CANCELED)
        } finally {
            android.util.Log.i("SAHEB_PROV", "GET_MODE_FINISH")
            finish()
        }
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

    private fun getAdminExtras(intent: Intent): PersistableBundle? {
        val raw = intent.extras?.get(DevicePolicyManager.EXTRA_PROVISIONING_ADMIN_EXTRAS_BUNDLE) ?: return null
        if (raw is PersistableBundle) return raw
        if (raw is Bundle) return bundleToPersistableBundle(raw)
        return null
    }
}
