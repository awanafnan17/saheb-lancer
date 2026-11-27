package com.saheb.locker.device

import com.saheb.locker.provisioning.ProfileEnablementAction
import com.saheb.locker.provisioning.ProfileEnablementDecision
import com.saheb.locker.provisioning.ProfileEnablementState
import org.junit.Assert.assertEquals
import org.junit.Test

class ProfileEnablementDecisionTest {

    private val decision = ProfileEnablementDecision()

    @Test
    fun testEvaluate_deviceOwner_doesNotEnable() {
        val state = ProfileEnablementState(
            isDeviceOwner = true,
            isProfileOwner = false,
            profileSetupComplete = true
        )
        assertEquals(ProfileEnablementAction.DO_NOT_ENABLE, decision.evaluate(state))
    }

    @Test
    fun testEvaluate_profileOwnerSetupComplete_enables() {
        val state = ProfileEnablementState(
            isDeviceOwner = false,
            isProfileOwner = true,
            profileSetupComplete = true
        )
        assertEquals(ProfileEnablementAction.ENABLE_PROFILE, decision.evaluate(state))
    }

    @Test
    fun testEvaluate_profileOwnerSetupIncomplete_doesNotEnable() {
        val state = ProfileEnablementState(
            isDeviceOwner = false,
            isProfileOwner = true,
            profileSetupComplete = false
        )
        assertEquals(ProfileEnablementAction.DO_NOT_ENABLE, decision.evaluate(state))
    }

    @Test
    fun testEvaluate_neitherOwner_doesNotEnable() {
        val state = ProfileEnablementState(
            isDeviceOwner = false,
            isProfileOwner = false,
            profileSetupComplete = true
        )
        assertEquals(ProfileEnablementAction.DO_NOT_ENABLE, decision.evaluate(state))
    }
}
