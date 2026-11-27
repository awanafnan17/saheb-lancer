package com.saheb.locker.domain.model

/**
 * Pairing of a verified [DeviceCommand] with the originating envelope's
 * commandId. Step 3's parser used to discard the commandId after JWT
 * verification  -  Step 4 needs it for the acknowledgement call (and for
 * WorkManager unique-work deduplication).
 *
 * Carries no state of its own. Equality is structural so WorkManager's
 * dedupe-by-commandId can rely on the same instance compare-equal across
 * heartbeat retries.
 */
data class CommandReceived(
    val commandId: String,
    val command: DeviceCommand,
)
