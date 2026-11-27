package com.saheb.locker.device

import android.app.Activity
import android.app.admin.DevicePolicyManager
import android.os.Bundle

class ProvisioningSuccessfulActivity : Activity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        
        android.util.Log.i("SAHEB_PROV", "PROVISIONING_SUCCESS_STARTED")
        ProvisioningDiagnosticReporter.report(applicationContext, "PROVISIONING_SUCCESS_STARTED")

        try {
            val dpm = getSystemService(DevicePolicyManager::class.java)
            val isDeviceOwner = dpm.isDeviceOwnerApp(packageName)
            android.util.Log.i("SAHEB_PROV", "PROVISIONING_SUCCESS_DEVICE_OWNER=$isDeviceOwner")
            if (isDeviceOwner) {
                ProvisioningDiagnosticReporter.report(applicationContext, "PROVISIONING_SUCCESS_DEVICE_OWNER_TRUE")
            } else {
                ProvisioningDiagnosticReporter.report(applicationContext, "PROVISIONING_SUCCESS_DEVICE_OWNER_FALSE")
            }

            ProvisioningBreadcrumbs.write(
                this,
                "PROVISIONING_SUCCESSFUL_ENTER",
                null
            )

            setResult(RESULT_OK)

            android.util.Log.i("SAHEB_PROV", "BOOTSTRAP_SCHEDULE_START")
            PostProvisioningScheduler.enqueueUnique(
                applicationContext
            )
            android.util.Log.i("SAHEB_PROV", "BOOTSTRAP_SCHEDULE_OK")

            ProvisioningBreadcrumbs.write(
                this,
                "PROVISIONING_SUCCESSFUL_RESULT_OK",
                null
            )
        } catch (t: Throwable) {
            ProvisioningBreadcrumbs.write(
                this,
                "PROVISIONING_SUCCESSFUL_EXCEPTION",
                "${t.javaClass.name}:${t.message}"
            )
            val appStack = t.stackTrace
                .filter { it.className.startsWith("com.saheb.locker") }
                .take(5)
                .joinToString("\n")
            android.util.Log.e("SAHEB_PROV", "PROVISIONING_SUCCESSFUL_EXCEPTION type=${t.javaClass.name} message=[redacted] stack=$appStack")
            /*
             * Do not cause Setup Wizard failure merely because
             * deferred backend initialization could not start.
             */
            setResult(RESULT_OK)
        } finally {
            android.util.Log.i("SAHEB_PROV", "PROVISIONING_SUCCESS_FINISH")
            ProvisioningDiagnosticReporter.report(applicationContext, "PROVISIONING_SUCCESS_FINISHED")
            finish()
        }
    }
}
