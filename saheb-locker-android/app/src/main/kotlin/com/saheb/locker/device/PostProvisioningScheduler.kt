package com.saheb.locker.device

import android.content.Context
import androidx.work.ExistingWorkPolicy
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import com.saheb.locker.service.BootstrapWorker
import android.util.Log

object PostProvisioningScheduler {
    private const val UNIQUE_BOOTSTRAP_WORK_NAME = "saheb_locker_bootstrap_work"

    fun enqueueUnique(context: Context) {
        try {
            val request = OneTimeWorkRequestBuilder<BootstrapWorker>()
                .build()

            WorkManager.getInstance(context).enqueueUniqueWork(
                UNIQUE_BOOTSTRAP_WORK_NAME,
                ExistingWorkPolicy.KEEP,
                request
            )
            Log.i("PostProvisioningScheduler", "Successfully scheduled unique bootstrap work")
            ProvisioningBreadcrumbs.write(context, "POST_PROVISIONING_SCHEDULED", "SUCCESS")
        } catch (t: Throwable) {
            Log.e("PostProvisioningScheduler", "Failed to schedule unique bootstrap work", t)
            ProvisioningBreadcrumbs.write(context, "POST_PROVISIONING_SCHEDULED", "EXCEPTION: ${t.javaClass.name}:${t.message}")
        }
    }
}
