package com.saheb.locker.service

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.os.Build
import androidx.core.app.NotificationCompat
import com.saheb.locker.R

/**
 * Notification surface for the locker's foreground services.
 *
 * Centralised here for two reasons:
 *   1. The channel ID and the notification ID are used by both
 *      HeartbeatService (to call startForeground) and any future debug
 *      surface that wants to dismiss / update the same notification  - 
 *      having one source of truth prevents an "unkillable ghost" when
 *      two callers use slightly different IDs.
 *   2. Channel creation must be idempotent and must run before the first
 *      startForeground on Android 8+. Wrapping it here keeps that contract
 *      in one place.
 */
object NotificationHelper {

    const val CHANNEL_ID = "saheb_locker_heartbeat"
    const val FOREGROUND_NOTIFICATION_ID = 0xCAFE

    /**
     * Idempotent channel install. Safe to call on every onCreate  -  the
     * NotificationManager dedupes by channel id internally.
     */
    fun createChannel(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return

        val manager = context.getSystemService(NotificationManager::class.java) ?: return

        val channel = NotificationChannel(
            CHANNEL_ID,
            context.getString(R.string.heartbeat_channel_name),
            // LOW: ongoing system-status notification. We don't want to make
            // sound or vibrate every 5 minutes, but the user must still see
            // the running notification (foreground services require it).
            NotificationManager.IMPORTANCE_LOW,
        ).apply {
            description = context.getString(R.string.heartbeat_channel_description)
            setShowBadge(false)
            enableLights(false)
            enableVibration(false)
        }

        manager.createNotificationChannel(channel)
    }

    /**
     * Build the ongoing foreground notification. Kept minimal  -  no actions,
     * no expandable content. The user is told the locker is active and that's
     * all they need to know; richer device status lives in the admin panel.
     */
    fun buildForegroundNotification(context: Context): Notification =
        NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(context.getString(R.string.heartbeat_notification_title))
            .setContentText(context.getString(R.string.heartbeat_notification_text))
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .build()
}
