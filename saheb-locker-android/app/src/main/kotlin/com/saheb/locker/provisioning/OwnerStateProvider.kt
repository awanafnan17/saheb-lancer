package com.saheb.locker.provisioning

interface OwnerStateProvider {
    fun isDeviceOwner(): Boolean
    fun isProfileOwner(): Boolean
}
