package com.saheb.locker.provisioning

import android.content.Context
import androidx.work.ExistingWorkPolicy
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import com.saheb.locker.service.BootstrapWorker
import timber.log.Timber
import dagger.hilt.android.qualifiers.ApplicationContext
import javax.inject.Inject

class AndroidPostProvisioningWorkScheduler @Inject constructor(
    @ApplicationContext private val context: Context
) : PostProvisioningWorkScheduler {

    override fun scheduleBootstrapWork(): Boolean {
        return try {
            val request = OneTimeWorkRequestBuilder<BootstrapWorker>()
                .build()
            
            WorkManager.getInstance(context).enqueueUniqueWork(
                UNIQUE_BOOTSTRAP_WORK_NAME,
                ExistingWorkPolicy.KEEP,
                request
            )
            Timber.i("AndroidPostProvisioningWorkScheduler: successfully scheduled unique bootstrap work")
            true
        } catch (t: Throwable) {
            Timber.e(t, "AndroidPostProvisioningWorkScheduler: failed to schedule unique bootstrap work")
            false
        }
    }

    companion object {
        const val UNIQUE_BOOTSTRAP_WORK_NAME = "saheb_locker_bootstrap_work"
    }
}
