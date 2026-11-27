package com.saheb.locker.device

import android.content.Context
import android.util.Log

object ProvisioningBreadcrumbs {
    private const val PREFS_NAME = "provisioning_breadcrumbs"

    fun write(context: Context, event: String, data: String?) {
        try {
            val deContext = context.createDeviceProtectedStorageContext()
            val prefs = deContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            val timestamp = System.currentTimeMillis()
            val entry = if (data != null) "$event ($data)" else event
            val existing = prefs.getString("log", "") ?: ""
            val newLog = if (existing.isEmpty()) {
                "$timestamp: $entry"
            } else {
                "$existing\n$timestamp: $entry"
            }
            prefs.edit().putString("log", newLog).apply()
            Log.i("ProvisioningBreadcrumbs", "Logged event: $entry")
        } catch (t: Throwable) {
            Log.e("ProvisioningBreadcrumbs", "Failed to write breadcrumb: ${t.message}")
        }
    }

    fun getLog(context: Context): String {
        return try {
            val deContext = context.createDeviceProtectedStorageContext()
            val prefs = deContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            prefs.getString("log", "") ?: ""
        } catch (t: Throwable) {
            ""
        }
    }
}
