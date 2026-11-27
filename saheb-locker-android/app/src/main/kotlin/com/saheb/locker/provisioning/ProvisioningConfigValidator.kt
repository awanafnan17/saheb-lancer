package com.saheb.locker.provisioning

interface ProvisioningConfigValidator {
    fun validate(config: ProvisioningAdminConfig?): Boolean
}
