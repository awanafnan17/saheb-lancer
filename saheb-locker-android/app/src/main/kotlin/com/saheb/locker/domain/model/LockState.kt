package com.saheb.locker.domain.model

import com.squareup.moshi.JsonClass

/**
 * Canonical lock state  -  persisted to EncryptedSharedPreferences and sent up
 * to the backend on each heartbeat.
 *
 * All four metadata fields are nullable because they're only meaningful when
 * isLocked = true. Keeping them on a single data class (rather than a sealed
 * Locked/Unlocked hierarchy) makes JSON round-tripping straightforward and
 * avoids an exhaustive-when explosion at every consumer.
 *
 * @property isLocked  true while the locker is enforcing keyguard restrictions
 * @property reason    backend-supplied reason text shown on the kiosk screen
 *                     ("Payment overdue", "Returned device", etc.)
 * @property lockedAt  epoch millis when the lock was applied locally
 * @property lockedBy  identifier of the actor who issued the command
 *                     (admin user id, "system" for offline-overdue auto-lock)
 */
@JsonClass(generateAdapter = true)
data class LockState(
    val isLocked: Boolean = false,
    val reason: String? = null,
    val lockedAt: Long? = null,
    val lockedBy: String? = null,
    val revision: Long = 0L,
) {
    companion object {
        /** Default state for freshly enrolled / freshly unlocked devices. */
        val UNLOCKED: LockState = LockState(isLocked = false, revision = 0L)
    }
}
