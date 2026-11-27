package com.saheb.locker.device

import androidx.work.WorkInfo
import androidx.work.WorkManager
import com.saheb.locker.provisioning.AndroidPostProvisioningWorkScheduler
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RuntimeEnvironment
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], application = TestApplication::class)
class PostProvisioningWorkSchedulerTest {

    @Test
    fun testScheduleBootstrapWork_enqueuesCorrectUniqueWork() {
        val context = RuntimeEnvironment.getApplication()
        
        try {
            WorkManager.initialize(context, androidx.work.Configuration.Builder().build())
        } catch (e: Exception) {
            // Already initialized
        }
        
        val scheduler = AndroidPostProvisioningWorkScheduler(context)
        val success = scheduler.scheduleBootstrapWork()
        
        assertTrue(success)
        
        val workInfos = WorkManager.getInstance(context)
            .getWorkInfosForUniqueWork(AndroidPostProvisioningWorkScheduler.UNIQUE_BOOTSTRAP_WORK_NAME)
            .get()
            
        assertEquals(1, workInfos.size)
        val workInfo = workInfos[0]
        assertEquals(WorkInfo.State.ENQUEUED, workInfo.state)
    }
}
