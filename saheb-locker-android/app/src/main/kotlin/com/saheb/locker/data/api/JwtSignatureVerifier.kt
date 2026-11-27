package com.saheb.locker.data.api

import android.content.Context
import com.saheb.locker.R
import com.saheb.locker.data.api.dto.CommandPayload
import com.squareup.moshi.JsonAdapter
import com.squareup.moshi.Moshi
import dagger.hilt.android.qualifiers.ApplicationContext
import okio.Buffer
import timber.log.Timber
import java.security.KeyFactory
import java.security.PublicKey
import java.security.Signature
import java.security.spec.X509EncodedKeySpec
import java.util.Base64
import javax.inject.Inject
import javax.inject.Singleton

/**
 * Verifies an RS256 JWT and extracts a [CommandPayload].
 *
 * Why a hand-rolled verifier instead of nimbus-jose-jwt / java-jwt:
 *  - We need exactly ONE algorithm (RS256) and ONE flow (verify-then-parse).
 *  - JWT libraries pull in tens of dependencies and broaden the attack
 *    surface (alg negotiation, JWE, EC variants we never want).
 *  - The primitives in java.security + java.util.Base64 are stable and
 *    audit-friendly. Total surface here is ~80 LOC.
 *
 * Defense against canonical JWT attacks:
 *  - "alg=none" attack            → enforce alg == "RS256" (case-sensitive).
 *  - "alg=HS256 with public key"  → only RSA verification path is exercised.
 *  - "kid switching"              → we only support a single configured key.
 *  - Signature truncation         → java.security.Signature returns false on
 *                                    short / malformed signatures.
 *  - Expired token replay         → enforce `exp` and `nbf` claim checks.
 *
 * Public key source:
 *  - res/raw/backend_public_key (PEM, X.509 SubjectPublicKeyInfo).
 *  - Loaded once at construction. If the file is the placeholder template,
 *    [verifyAndExtract] always returns null and emits a single error log so
 *    pre-deploy builds fail-secure rather than silently accepting commands.
 */
@Singleton
class JwtSignatureVerifier @Inject constructor(
    @ApplicationContext context: Context,
    moshi: Moshi,
) {
    private val payloadAdapter: JsonAdapter<CommandPayload> = moshi.adapter(CommandPayload::class.java)

    private val publicKey: PublicKey? = loadPublicKey(context)

    /**
     * Verify and decode. Returns null on ANY failure (logged); never throws
     * to callers  -  repository code expects a null payload as "reject".
     *
     * Returning a value means: signature valid, alg=RS256, exp not passed,
     * nbf already met. The caller is still responsible for matching the
     * `device_id` claim against the locally stored device id (replay across
     * devices defense).
     */
    fun verifyAndExtract(jwt: String): CommandPayload? {
        val key = publicKey
        if (key == null) {
            Timber.e("Backend public key unavailable  -  refusing to verify command JWT")
            return null
        }

        val parts = jwt.split('.')
        if (parts.size != 3) {
            Timber.w("JWT did not have three parts (header.payload.signature)")
            return null
        }
        val (encHeader, encPayload, encSignature) = parts

        // ----- Header: enforce RS256 -----
        val headerJson = decodeUrlSafe(encHeader)?.toString(Charsets.UTF_8) ?: return null
        if (!ALG_RS256_REGEX.containsMatchIn(headerJson)) {
            Timber.e("JWT header rejected  -  only alg=RS256 accepted (header=%s)", headerJson)
            return null
        }

        // ----- Signature verify -----
        val signature = decodeUrlSafe(encSignature) ?: return null
        val signedBytes = "$encHeader.$encPayload".toByteArray(Charsets.US_ASCII)
        val verified = try {
            Signature.getInstance("SHA256withRSA").run {
                initVerify(key)
                update(signedBytes)
                verify(signature)
            }
        } catch (t: Throwable) {
            Timber.e(t, "JWT signature check threw")
            return null
        }
        if (!verified) {
            Timber.w("JWT signature did not verify against the configured public key")
            return null
        }

        // ----- Payload: parse + temporal claims -----
        val payloadBytes = decodeUrlSafe(encPayload) ?: return null
        val payload: CommandPayload = try {
            payloadAdapter.fromJson(Buffer().write(payloadBytes))
                ?: run {
                    Timber.w("JWT payload parsed to null")
                    return null
                }
        } catch (t: Throwable) {
            Timber.e(t, "JWT payload JSON parse failed")
            return null
        }

        val now = System.currentTimeMillis() / 1000L  // JWT exp/nbf are seconds
        if (payload.expiresAt < now) {
            Timber.w("JWT expired (exp=%d, now=%d)", payload.expiresAt, now)
            return null
        }
        payload.notBefore?.let { nbf ->
            if (nbf > now + CLOCK_SKEW_SECONDS) {
                Timber.w("JWT not-yet-valid (nbf=%d, now=%d)", nbf, now)
                return null
            }
        }

        return payload
    }

    private fun decodeUrlSafe(s: String): ByteArray? = try {
        Base64.getUrlDecoder().decode(s.padEnd((s.length + 3) / 4 * 4, '='))
    } catch (t: Throwable) {
        Timber.w(t, "Base64URL decode failed")
        null
    }

    private fun loadPublicKey(context: Context): PublicKey? {
        return try {
            val pem = context.resources.openRawResource(R.raw.backend_public_key)
                .bufferedReader()
                .use { it.readText() }
            // Strip PEM armour and any non-base64 noise (placeholder file emits a
            // recognisable banner; no key block → null and we fail-secure).
            val body = PEM_BODY_REGEX.find(pem)?.groupValues?.getOrNull(1)
                ?.replace(Regex("\\s"), "")
                ?: run {
                    Timber.e(
                        "res/raw/backend_public_key does not contain a PUBLIC KEY block " +
                            " -  replace the placeholder before shipping",
                    )
                    return null
                }
            val der = Base64.getDecoder().decode(body)
            KeyFactory.getInstance("RSA").generatePublic(X509EncodedKeySpec(der))
        } catch (t: Throwable) {
            Timber.e(t, "Failed to load backend public key from res/raw/backend_public_key")
            null
        }
    }

    private companion object {
        // Match `"alg":"RS256"` allowing optional whitespace. Anything else fails.
        val ALG_RS256_REGEX = Regex("""\"alg\"\s*:\s*\"RS256\"""")

        val PEM_BODY_REGEX = Regex(
            """-----BEGIN PUBLIC KEY-----\s*([A-Za-z0-9+/=\s]+?)\s*-----END PUBLIC KEY-----""",
            RegexOption.DOT_MATCHES_ALL,
        )

        // Tolerate up to 60s of clock drift (NTP-typical bound) on `nbf`.
        const val CLOCK_SKEW_SECONDS = 60L
    }
}
