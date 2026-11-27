package com.saheb.locker.domain.model

/**
 * Backend → device commands. The heartbeat response (Step 4) and the Socket.io
 * push channel (Step 4 / 5) both produce instances of this.
 *
 * Sealed so consumers can `when`-exhaustively dispatch  -  every new command
 * type forces every consumer to either handle it explicitly or opt out
 * with `else -> Unit`. That's a deliberate tax on adding remote commands:
 * a finance-locker shouldn't gain new powers silently.
 *
 * Variants:
 *  - [Lock]          enforce remote lock with a reason and an issuer
 *  - [Unlock]        clear lock state
 *  - [Wipe]          factory-reset the device (DO required)
 *  - [HeartbeatAck]  no-op acknowledgement; useful when the server has
 *                    nothing to issue but wants to confirm the heartbeat
 *                    was received (lets us time out stale enrollments).
 *
 * Wire format is JSON discriminated by a `command` string  -  the parser
 * (Step 3) maps the strings to these variants. Extra fields on the wire
 * are tolerated and ignored.
 */
sealed class DeviceCommand {

    /** The backend-issued command ID for ack purposes. */
    abstract val commandId: String?
    abstract val revision: Long

    data class Lock(
        val reason: String,
        val issuedBy: String,
        val timestamp: Long,
        override val revision: Long = 0L,
        override val commandId: String? = null,
    ) : DeviceCommand()

    data class Unlock(
        val issuedBy: String,
        val timestamp: Long,
        override val revision: Long = 0L,
        override val commandId: String? = null,
    ) : DeviceCommand()

    data object Wipe : DeviceCommand() {
        override val commandId: String? = null
        override val revision: Long = 0L
    }

    data object HeartbeatAck : DeviceCommand() {
        override val commandId: String? = null
        override val revision: Long = 0L
    }
}
