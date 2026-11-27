package com.saheb.locker.location

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Build
import android.os.Bundle
import android.os.Looper
import androidx.core.content.ContextCompat
import com.google.android.gms.location.FusedLocationProviderClient
import com.google.android.gms.location.LocationCallback
import com.google.android.gms.location.LocationRequest
import com.google.android.gms.location.LocationResult
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.Priority
import dagger.hilt.android.qualifiers.ApplicationContext
import timber.log.Timber
import javax.inject.Inject
import javax.inject.Singleton
import kotlin.coroutines.resume
import kotlin.coroutines.suspendCoroutine
import kotlinx.coroutines.withTimeoutOrNull

/**
 * Reports device GPS location for the heartbeat payload.
 *
 * Strategy:
 *   1. Try FusedLocationProviderClient (Google Play Services) for best accuracy.
 *   2. Fall back to LocationManager if Play Services unavailable.
 *   3. Return last known location first (fast), then request fresh with 10s timeout.
 *   4. Skip silently if location permission not granted.
 *
 * Security: Location is sent only over HTTPS to the backend.
 * No location data is stored locally in plain text.
 */
@Singleton
class LocationReporter @Inject constructor(
    @ApplicationContext private val context: Context,
) {
    data class LocationData(
        val latitude: Double,
        val longitude: Double,
        val accuracy: Float,
        val timestamp: Long,
    )

    /**
     * Get the current device location.
     * Returns null if permission not granted or location unavailable.
     */
    suspend fun getLocation(): LocationData? {
        if (!hasLocationPermission()) {
            Timber.d("LocationReporter: no location permission")
            return null
        }

        return try {
            // Try fused location first, fall back to system LocationManager
            val location = withTimeoutOrNull(TIMEOUT_MS) {
                getFusedLocation() ?: getSystemLocation()
            }
            location?.let {
                LocationData(
                    latitude = it.latitude,
                    longitude = it.longitude,
                    accuracy = it.accuracy,
                    timestamp = it.time,
                )
            }
        } catch (t: Throwable) {
            Timber.w(t, "LocationReporter: failed to get location")
            null
        }
    }

    private fun hasLocationPermission(): Boolean {
        return ContextCompat.checkSelfPermission(
            context, Manifest.permission.ACCESS_FINE_LOCATION
        ) == PackageManager.PERMISSION_GRANTED ||
        ContextCompat.checkSelfPermission(
            context, Manifest.permission.ACCESS_COARSE_LOCATION
        ) == PackageManager.PERMISSION_GRANTED
    }

    @Suppress("MissingPermission")
    private suspend fun getFusedLocation(): Location? {
        return try {
            val client: FusedLocationProviderClient =
                LocationServices.getFusedLocationProviderClient(context)

            // Try last known location first (instant)
            val lastKnown = suspendCoroutine<Location?> { cont ->
                client.lastLocation
                    .addOnSuccessListener { location -> cont.resume(location) }
                    .addOnFailureListener { cont.resume(null) }
            }

            // If last known is fresh enough (< 5 minutes), use it
            if (lastKnown != null) {
                val ageMs = System.currentTimeMillis() - lastKnown.time
                if (ageMs < FRESH_THRESHOLD_MS) {
                    Timber.d("LocationReporter: using fresh last-known location (age=%dms)", ageMs)
                    return lastKnown
                }
            }

            // Request a fresh location
            val fresh = suspendCoroutine<Location?> { cont ->
                val request = LocationRequest.Builder(Priority.PRIORITY_HIGH_ACCURACY, 5000L)
                    .setMaxUpdates(1)
                    .setDurationMillis(TIMEOUT_MS)
                    .build()

                val callback = object : LocationCallback() {
                    override fun onLocationResult(result: LocationResult) {
                        client.removeLocationUpdates(this)
                        cont.resume(result.lastLocation)
                    }
                }

                client.requestLocationUpdates(request, callback, Looper.getMainLooper())
            }

            fresh ?: lastKnown
        } catch (t: Throwable) {
            Timber.w(t, "LocationReporter: FusedLocationProvider failed, trying system")
            null
        }
    }

    @Suppress("MissingPermission")
    private suspend fun getSystemLocation(): Location? {
        return try {
            val lm = context.getSystemService(Context.LOCATION_SERVICE) as LocationManager

            // Check if any provider is enabled
            val provider = when {
                lm.isProviderEnabled(LocationManager.GPS_PROVIDER) -> LocationManager.GPS_PROVIDER
                lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER) -> LocationManager.NETWORK_PROVIDER
                else -> return null
            }

            // Try last known first
            val lastKnown = lm.getLastKnownLocation(provider)
            if (lastKnown != null) {
                val ageMs = System.currentTimeMillis() - lastKnown.time
                if (ageMs < FRESH_THRESHOLD_MS) {
                    return lastKnown
                }
            }

            // Request fresh location
            val fresh = suspendCoroutine<Location?> { cont ->
                val listener = object : LocationListener {
                    override fun onLocationChanged(location: Location) {
                        lm.removeUpdates(this)
                        cont.resume(location)
                    }
                    @Deprecated("Deprecated in Java")
                    override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) {}
                    override fun onProviderEnabled(provider: String) {}
                    override fun onProviderDisabled(provider: String) {
                        lm.removeUpdates(this)
                        cont.resume(null)
                    }
                }
                lm.requestLocationUpdates(provider, 1000L, 0f, listener, Looper.getMainLooper())
            }

            fresh ?: lastKnown
        } catch (t: Throwable) {
            Timber.w(t, "LocationReporter: system location failed")
            null
        }
    }

    companion object {
        private const val TIMEOUT_MS = 10_000L
        private const val FRESH_THRESHOLD_MS = 5 * 60 * 1000L // 5 minutes
    }
}
