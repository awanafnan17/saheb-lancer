# Keep model classes serialized by Moshi
-keep class com.saheb.locker.data.model.** { *; }
-keep class com.saheb.locker.domain.model.** { *; }

# Moshi reflection adapters
-keep,allowobfuscation,allowshrinking @interface com.squareup.moshi.JsonClass
-keep class com.squareup.moshi.* { *; }
-dontwarn com.squareup.moshi.**

# OkHttp / Retrofit
-keepattributes Signature, InnerClasses, EnclosingMethod
-keepattributes RuntimeVisibleAnnotations, RuntimeVisibleParameterAnnotations
-keepattributes AnnotationDefault
-dontwarn okhttp3.**
-dontwarn okio.**
-dontwarn org.conscrypt.**

# Hilt — generated component classes
-keep class dagger.hilt.** { *; }
-keep class * extends dagger.hilt.android.internal.managers.ViewComponentManager$FragmentContextWrapper { *; }

# Keep DeviceAdminReceiver — referenced by the framework via component name
-keep class com.saheb.locker.device.LockerDeviceAdminReceiver { *; }

# Keep Application class — referenced by the framework
-keep class com.saheb.locker.LockerApplication { *; }

# Timber
-dontwarn org.jetbrains.annotations.**
