package com.saheb.locker.device

import android.content.Context
import dagger.hilt.EntryPoint
import dagger.hilt.InstallIn
import dagger.hilt.android.EntryPointAccessors
import dagger.hilt.components.SingletonComponent
import com.saheb.locker.data.local.SecurePreferenceStore
import java.util.regex.Pattern

interface ProvisioningDiagnosticPreferences {
    fun getAttemptId(): String
    fun saveAttemptId(value: String)
}

fun normalizeDiagnosticAttemptId(value: String?): String {
    if (value.isNullOrBlank()) return "unknown"
    val pattern = Pattern.compile("^[A-Za-z0-9_-]{8,80}$")
    return if (pattern.matcher(value).matches()) value else "unknown"
}

class SecureProvisioningDiagnosticPreferences(private val context: Context) : ProvisioningDiagnosticPreferences {

    @EntryPoint
    @InstallIn(SingletonComponent::class)
    interface PreferencesEntryPoint {
        fun securePreferenceStore(): SecurePreferenceStore
    }

    override fun getAttemptId(): String {
        return try {
            val entryPoint = EntryPointAccessors.fromApplication(
                context.applicationContext,
                PreferencesEntryPoint::class.java
            )
            val stored = entryPoint.securePreferenceStore().getString("diagnostic_attempt_id")
            normalizeDiagnosticAttemptId(stored)
        } catch (t: Throwable) {
            "unknown"
        }
    }

    override fun saveAttemptId(value: String) {
        try {
            val normalized = normalizeDiagnosticAttemptId(value)
            val entryPoint = EntryPointAccessors.fromApplication(
                context.applicationContext,
                PreferencesEntryPoint::class.java
            )
            entryPoint.securePreferenceStore().setString("diagnostic_attempt_id", normalized)
        } catch (t: Throwable) {
            // Catch and swallow all errors; never throw into provisioning
        }
    }
}
