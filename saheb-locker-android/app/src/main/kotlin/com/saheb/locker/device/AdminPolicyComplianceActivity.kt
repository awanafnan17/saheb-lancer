package com.saheb.locker.device

import android.app.Activity
import android.app.admin.DevicePolicyManager
import android.content.ComponentName
import android.os.Bundle
import android.os.PersistableBundle

class AdminPolicyComplianceActivity : Activity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        android.util.Log.i("SAHEB_PROV", "COMPLIANCE_STARTED")
        ProvisioningDiagnosticReporter.report(applicationContext, "COMPLIANCE_STARTED")
        val action = intent?.action ?: "null"
        val extrasKeys = intent?.extras?.keySet()?.joinToString(",") ?: ""
        android.util.Log.i("SAHEB_PROV", "COMPLIANCE_ACTION=$action")
        android.util.Log.i("SAHEB_PROV", "COMPLIANCE_EXTRAS_KEYS=$extrasKeys")

        try {
            val dpm = getSystemService(DevicePolicyManager::class.java)

            val admin = ComponentName(
                this,
                LockerDeviceAdminReceiver::class.java
            )

            val isDeviceOwner = dpm.isDeviceOwnerApp(packageName)
            val isProfileOwner = dpm.isProfileOwnerApp(packageName)

            android.util.Log.i("SAHEB_PROV", "COMPLIANCE_DEVICE_OWNER=$isDeviceOwner")
            if (isDeviceOwner) {
                ProvisioningDiagnosticReporter.report(applicationContext, "COMPLIANCE_DEVICE_OWNER_TRUE")
            } else {
                ProvisioningDiagnosticReporter.report(applicationContext, "COMPLIANCE_DEVICE_OWNER_FALSE")
            }
            android.util.Log.i("SAHEB_PROV", "COMPLIANCE_PROFILE_OWNER=$isProfileOwner")

            val rawAdminExtras = intent?.extras?.get(DevicePolicyManager.EXTRA_PROVISIONING_ADMIN_EXTRAS_BUNDLE)
            val adminExtrasPresent = rawAdminExtras != null
            ProvisioningBreadcrumbs.write(
                this,
                "ADMIN_COMPLIANCE_ENTER",
                "DO=$isDeviceOwner,PO=$isProfileOwner"
            )

            /*
             * Do not call setProfileEnabled() for Device Owner.
             * Only call it when this process is a Profile Owner.
             */
            if (isProfileOwner) {
                dpm.setProfileEnabled(admin)
            }

            /*
             * Do not perform backend enrollment, heartbeat,
             * WorkManager scheduling, kiosk startup, location,
             * SIM collection, or full policy initialization here.
             */

            ProvisioningDiagnosticReporter.report(applicationContext, "COMPLIANCE_RESULT_OK")
            setResult(RESULT_OK)

            ProvisioningBreadcrumbs.write(
                this,
                "ADMIN_COMPLIANCE_RESULT_OK",
                "DO=$isDeviceOwner,PO=$isProfileOwner"
            )
        } catch (t: Throwable) {
            ProvisioningBreadcrumbs.write(
                this,
                "ADMIN_COMPLIANCE_EXCEPTION",
                "${t.javaClass.name}:${t.message}"
            )
            ProvisioningDiagnosticReporter.report(applicationContext, "COMPLIANCE_EXCEPTION")
            ProvisioningDiagnosticReporter.report(applicationContext, "COMPLIANCE_RESULT_CANCELED")
            setResult(RESULT_CANCELED)
        } finally {
            finish()
        }
    }
}
