package com.saheb.locker.provisioning

interface PostProvisioningWorkScheduler {
    fun scheduleBootstrapWork(): Boolean
}
