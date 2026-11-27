package com.saheb.locker.domain.model

import com.squareup.moshi.JsonClass

/**
 * Represents a pending command acknowledgement that failed to send and needs retry.
 */
@JsonClass(generateAdapter = true)
data class PendingAck(
    val commandId: String,
    val attempts: Int = 0,
    val nextRetryTime: Long = 0L,
)
