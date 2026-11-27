package com.saheb.locker.provisioning

interface ProvisioningStore {
    fun isProvisioningCompleted(): Boolean
    fun setProvisioningCompleted(completed: Boolean)
    fun saveConfig(config: ProvisioningAdminConfig): Boolean
}
