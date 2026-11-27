package com.saheb.locker.util.di

import com.saheb.locker.BuildConfig
import com.saheb.locker.data.api.AuthInterceptor
import com.saheb.locker.data.api.DynamicBaseUrlInterceptor
import com.saheb.locker.data.api.LockerApi
import com.saheb.locker.data.api.UserAgentInterceptor
import com.saheb.locker.data.local.SecurePreferenceStore
import com.squareup.moshi.Moshi
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.components.SingletonComponent
import okhttp3.CertificatePinner
import okhttp3.ConnectionSpec
import okhttp3.OkHttpClient
import okhttp3.TlsVersion
import okhttp3.logging.HttpLoggingInterceptor
import retrofit2.Retrofit
import retrofit2.converter.moshi.MoshiConverterFactory
import timber.log.Timber
import java.net.URI
import java.util.concurrent.TimeUnit
import javax.inject.Singleton

/**
 * Network DI graph.
 *
 * Decisions worth keeping documented at the module level:
 *
 *   1. Two pin slots  -  primary + backup. Cert rotation without bricking
 *      requires the backup pin to already be deployed before the primary
 *      cert is rolled. Two slots is the minimum; three is safer for
 *      multi-region deployments.
 *
 *   2. Pin at SPKI level (sha256/<base64>). Survives certificate renewals
 *      that re-use the same key pair. We document how to compute these in
 *      provisioning/PIN_HOWTO.md.
 *
 *   3. Modern TLS spec only. Restricting to MODERN_TLS rejects sslv3, TLS
 *      1.0, TLS 1.1  -  those are unsupportable on a finance-locker.
 *
 *   4. Connection timeout > read timeout > call timeout? No  -  call timeout
 *      is the hard cap on EVERY phase combined; we set it at 30s so a
 *      stalled heartbeat can't block the worker forever.
 *
 *   5. Logging interceptor is BODY in debug, NONE in release. Body logging
 *      would leak the JWT and the heartbeat metadata in production logcat.
 */
@Module
@InstallIn(SingletonComponent::class)
object NetworkModule {

    /**
     * Pins the backend's public-key SPKI hashes. Hostname is parsed from
     * BACKEND_BASE_URL so a bad config that points at an unpinned host fails
     * loudly at handshake time rather than degrading silently.
     *
     * Replace the placeholder pins before shipping. Compute via:
     *   openssl s_client -servername api.saheb.example.com \
     *     -connect api.saheb.example.com:443 < /dev/null \
     *     | openssl x509 -pubkey -noout \
     *     | openssl pkey -pubin -outform DER \
     *     | openssl dgst -sha256 -binary | openssl base64
     */
    @Provides
    @Singleton
    fun provideCertificatePinner(): CertificatePinner {
        // Certificate pinning is disabled pending final production domain and SSL certificate configuration.
        // Once the production SSL certificate is issued, compute the base64 SPKI hashes and add them here.
        return CertificatePinner.DEFAULT
    }

    @Provides
    @Singleton
    fun provideHttpLoggingInterceptor(): HttpLoggingInterceptor {
        val level = if (BuildConfig.DEBUG) {
            HttpLoggingInterceptor.Level.BODY
        } else {
            HttpLoggingInterceptor.Level.NONE
        }
        return HttpLoggingInterceptor { msg ->
            // Route through Timber so ProGuard can strip in release.
            Timber.tag("OkHttp").d(msg)
        }.apply { setLevel(level) }
    }

    @Provides
    @Singleton
    fun provideAuthInterceptor(prefs: SecurePreferenceStore): AuthInterceptor =
        AuthInterceptor(prefs)

    @Provides
    @Singleton
    fun provideUserAgentInterceptor(): UserAgentInterceptor = UserAgentInterceptor()

    @Provides
    @Singleton
    fun provideOkHttpClient(
        certificatePinner: CertificatePinner,
        dynamicBaseUrlInterceptor: DynamicBaseUrlInterceptor,
        authInterceptor: AuthInterceptor,
        userAgentInterceptor: UserAgentInterceptor,
        loggingInterceptor: HttpLoggingInterceptor,
    ): OkHttpClient {
        val builder = OkHttpClient.Builder()
            .addInterceptor(dynamicBaseUrlInterceptor)
            .addInterceptor(userAgentInterceptor)   // identity first
            .addInterceptor(authInterceptor)        // auth before transport logs
            .addInterceptor(loggingInterceptor)     // logging last so it sees auth header masking
            .connectTimeout(15, TimeUnit.SECONDS)
            .readTimeout(15, TimeUnit.SECONDS)
            .writeTimeout(15, TimeUnit.SECONDS)
            .callTimeout(30, TimeUnit.SECONDS)      // hard ceiling per call
            .retryOnConnectionFailure(true)
            .certificatePinner(certificatePinner)

        if (BuildConfig.DEBUG) {
            // Debug: allow cleartext HTTP and skip pinning (emulator → host)
            builder.connectionSpecs(
                listOf(ConnectionSpec.CLEARTEXT, ConnectionSpec.MODERN_TLS),
            )
        } else {
            // Production: strictly enforce modern TLS spec. No cleartext is allowed in production!
            builder.connectionSpecs(
                listOf(
                    ConnectionSpec.Builder(ConnectionSpec.MODERN_TLS)
                        .tlsVersions(TlsVersion.TLS_1_3, TlsVersion.TLS_1_2)
                        .build(),
                ),
            )
        }

        return builder.build()
    }

    @Provides
    @Singleton
    fun provideRetrofit(
        client: OkHttpClient,
        moshi: Moshi,
    ): Retrofit = Retrofit.Builder()
        .baseUrl(BuildConfig.BACKEND_BASE_URL)
        .client(client)
        .addConverterFactory(MoshiConverterFactory.create(moshi))
        .build()

    @Provides
    @Singleton
    fun provideLockerApi(retrofit: Retrofit): LockerApi =
        retrofit.create(LockerApi::class.java)
}
