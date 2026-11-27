package com.saheb.locker.util.di

import android.app.admin.DevicePolicyManager
import android.content.ComponentName
import android.content.Context
import android.os.UserManager
import com.saheb.locker.device.LockerDeviceAdminReceiver
import com.squareup.moshi.Moshi
import com.squareup.moshi.kotlin.reflect.KotlinJsonAdapterFactory
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.android.qualifiers.ApplicationContext
import dagger.hilt.components.SingletonComponent
import javax.inject.Qualifier
import javax.inject.Singleton

/**
 * Application-scoped DI module.
 *
 * Why a single module instead of split modules right now: Step 2's surface is
 * narrow  -  DPM + UserManager + Moshi + the admin ComponentName. Splitting
 * (DataModule / DeviceModule / NetworkModule) becomes worthwhile in Step 3
 * once Retrofit, OkHttp, and certificate pinning land. Moving providers between
 * modules is a no-op for callers, so we avoid premature subdivision.
 *
 * Constructor-injectable types (SecurePreferenceStore, DevicePolicyController)
 * are marked @Inject directly  -  they don't need an @Provides binding here.
 */
@Module
@InstallIn(SingletonComponent::class)
object AppModule {

    /**
     * The system DevicePolicyManager. Single instance  -  the framework already
     * guarantees this internally, but Hilt scoping makes it explicit.
     */
    @Provides
    @Singleton
    fun provideDevicePolicyManager(
        @ApplicationContext context: Context,
    ): DevicePolicyManager =
        context.getSystemService(Context.DEVICE_POLICY_SERVICE) as DevicePolicyManager

    /**
     * UserManager  -  used by the controller to interrogate restriction state
     * (e.g., is DISALLOW_FACTORY_RESET already set by another DO?).
     */
    @Provides
    @Singleton
    fun provideUserManager(
        @ApplicationContext context: Context,
    ): UserManager =
        context.getSystemService(Context.USER_SERVICE) as UserManager

    /**
     * Admin component name. We never construct this string by hand outside
     * BuildConfig  -  single source of truth lives in app/build.gradle.kts.
     */
    @Provides
    @Singleton
    @AdminComponent
    fun provideAdminComponent(
        @ApplicationContext context: Context,
    ): ComponentName =
        ComponentName(context, LockerDeviceAdminReceiver::class.java)

    /**
     * Moshi instance reused by Retrofit (Step 3) and EncryptedSharedPreferences
     * JSON serialization for LockState. KotlinJsonAdapterFactory is added as a
     * fallback for classes that don't have @JsonClass codegen  -  keep codegen
     * the default for serialized models to avoid reflection in production.
     */
    @Provides
    @Singleton
    fun provideMoshi(): Moshi =
        Moshi.Builder()
            .add(KotlinJsonAdapterFactory())
            .build()
}

/**
 * Qualifier so the admin ComponentName never gets confused with another
 * ComponentName binding (e.g., a service component injected later).
 */
@Qualifier
@Retention(AnnotationRetention.BINARY)
annotation class AdminComponent
