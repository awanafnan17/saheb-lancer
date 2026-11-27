package com.saheb.locker.provisioning

data class ProfileEnablementState(
    val isDeviceOwner: Boolean,
    val isProfileOwner: Boolean,
    val profileSetupComplete: Boolean
)

enum class ProfileEnablementAction {
    ENABLE_PROFILE,
    DO_NOT_ENABLE
}

class ProfileEnablementDecision {
    fun evaluate(state: ProfileEnablementState): ProfileEnablementAction {
        if (state.isDeviceOwner) {
            return ProfileEnablementAction.DO_NOT_ENABLE
        }
        if (state.isProfileOwner && state.profileSetupComplete) {
            return ProfileEnablementAction.ENABLE_PROFILE
        }
        return ProfileEnablementAction.DO_NOT_ENABLE
    }
}
