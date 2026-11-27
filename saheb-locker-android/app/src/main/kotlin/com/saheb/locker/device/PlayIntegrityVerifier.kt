package com.saheb.locker.device

import android.content.Context
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import timber.log.Timber
import javax.inject.Inject
import javax.inject.Singleton

/**
 * Stub gateway in front of Play Integrity API.
 *
 * The actual SDK (com.google.android.play:integrity) is intentionally NOT
 * wired in here  -  the integration requires:
 *   1. A backend nonce endpoint (server-issued, single-use, replay-protected).
 *   2. A backend verdict-verification endpoint that decodes the signed JWT
 *      Play Integrity returns and checks it against Google's public keys.
 *   3. A signed APK with the production keystore (debug builds receive
 *      "UNEVALUATED" verdicts that would always fail).
 *
 * Until those three pieces land we surface a stable, non-blocking contract
 * that callers can build against. The result deliberately defaults to
 * [IntegrityResult.Invalid] when no real verifier is wired  -  fail-secure.
 */
@Singleton
class PlayIntegrityVerifier @Inject constructor(
    @ApplicationContext private val context: Context,
) {

    /**
     * Run an integrity check. Coroutine-based and dispatched off the main
     * thread so callers can launch it from a UI scope without juggling
     * executors. Never throws  -  every failure path maps to an
     * [IntegrityResult] subtype.
     *
     * @param nonce server-issued nonce. Must be opaque, single-use, and
     *   bound to the call site (e.g., the enrollment request id).
     */
    suspend fun verify(nonce: String): IntegrityResult = withContext(Dispatchers.IO) {
        if (nonce.isBlank()) {
            return@withContext IntegrityResult.Invalid(
                code = CODE_EMPTY_NONCE,
                detail = "nonce must not be blank",
            )
        }

        try {
            // PLACEHOLDER:
            //   IntegrityManagerFactory.create(context)
            //     .requestIntegrityToken(
            //       IntegrityTokenRequest.builder()
            //         .setNonce(nonce)
            //         .setCloudProjectNumber(BuildConfig.PLAY_PROJECT_NUMBER)
            //         .build())
            //     .await() // requires kotlinx-coroutines-play-services
            //   then ship token to backend for verdict verification.
            //
            // The stub returns Invalid so production builds without a wired
            // SDK never silently pass integrity. Flip this to Valid only
            // when the full chain (token → backend → verdict) is in place.
            Timber.w("PlayIntegrityVerifier: SDK not wired  -  returning Invalid (fail-secure)")
            IntegrityResult.Invalid(
                code = CODE_NOT_WIRED,
                detail = "Play Integrity SDK not yet wired into this build",
            )
        } catch (t: Throwable) {
            Timber.e(t, "PlayIntegrityVerifier: verification threw")
            IntegrityResult.Error(t)
        }
    }

    private companion object {
        const val CODE_EMPTY_NONCE = "empty_nonce"
        const val CODE_NOT_WIRED = "play_integrity_not_wired"
    }
}

/**
 * Outcome of a [PlayIntegrityVerifier.verify] call.
 *
 *   - [Valid]    -  backend confirmed the verdict; device is trustworthy.
 *   - [Invalid]  -  the verdict came back negative. Carries a stable code so
 *                 callers can branch (e.g., "device unrecognised" vs
 *                 "app tampered").
 *   - [Error]    -  the check itself could not be completed. Treat as
 *                 untrustworthy (fail-secure).
 */
sealed class IntegrityResult {
    data object Valid : IntegrityResult()
    data class Invalid(val code: String, val detail: String) : IntegrityResult()
    data class Error(val cause: Throwable) : IntegrityResult()
}
