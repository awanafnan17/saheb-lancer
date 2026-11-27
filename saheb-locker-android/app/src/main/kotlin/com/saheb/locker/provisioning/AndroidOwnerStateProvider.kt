package com.saheb.locker.provisioning

import android.app.admin.DevicePolicyManager
import android.content.Context
import dagger.hilt.android.qualifiers.ApplicationContext
import javax.inject.Inject

class AndroidOwnerStateProvider @Inject constructor(
    @ApplicationContext private val context: Context,
    private val devicePolicyManager: DevicePolicyManager
) : OwnerStateProvider {

    override fun isDeviceOwner(): Boolean =
        devicePolicyManager.isDeviceOwnerApp(context.packageName)

    override fun isProfileOwner(): Boolean =
        devicePolicyManager.isProfileOwnerApp(context.packageName)
}
