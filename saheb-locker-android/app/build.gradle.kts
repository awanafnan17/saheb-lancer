import java.util.Properties

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.ksp)
    alias(libs.plugins.hilt)
}

android {
    namespace = "com.saheb.locker"
    compileSdk = 36

    val isRelease = gradle.startParameter.taskNames.any { it.contains("Release", ignoreCase = true) }
    val backendUrl = providers.gradleProperty("SAHEB_BACKEND_URL").orNull
        ?: System.getenv("SAHEB_BACKEND_URL")
        ?: ""
    val stagingRelease = (providers.gradleProperty("STAGING_RELEASE").orNull
        ?: System.getenv("STAGING_RELEASE")
        ?: "false").toBoolean()

    if (isRelease) {
        if (backendUrl.isEmpty()) {
            throw GradleException("ERROR: SAHEB_BACKEND_URL is required for release builds.")
        }
        val isInvalidUrl = backendUrl.contains("localhost") || 
                           backendUrl.contains("127.0.0.1") || 
                           backendUrl.contains("10.0.2.2") ||
                           Regex("https?://\\d{1,3}\\.\\d{1,3}\\.\\d{1,3}\\.\\d{1,3}").containsMatchIn(backendUrl)
        if (isInvalidUrl && !stagingRelease) {
            throw GradleException("ERROR: SAHEB_BACKEND_URL cannot be localhost or raw IP ($backendUrl) in production release builds. Set -PSTAGING_RELEASE=true if this is a staging release build.")
        }
    }

    val finalBackendUrl = if (isRelease) backendUrl else (if (backendUrl.isNotEmpty()) backendUrl else "http://10.0.2.2:3001/api/v1/")

    defaultConfig {
        applicationId = "com.saheb.locker"
        minSdk = 26
        targetSdk = 35
        versionCode = 14
        versionName = "14-PROVISIONING-CHECKPOINTS"

        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"

        // Single source of truth for the admin component used across:
        //   - AndroidManifest.xml (manifest placeholder)
        //   - Provisioning JSON (QR payload)
        //   - Runtime DevicePolicyManager calls (BuildConfig)
        val adminReceiver = "com.saheb.locker/.device.LockerDeviceAdminReceiver"
        manifestPlaceholders["adminReceiver"] = adminReceiver
        buildConfigField("String", "ADMIN_RECEIVER_COMPONENT", "\"$adminReceiver\"")

        // Backend base URL for the selected build environment.
        buildConfigField("String", "BACKEND_BASE_URL", "\"$finalBackendUrl\"")
        buildConfigField("Boolean", "STAGING_RELEASE", "$stagingRelease")

        val configUrl = finalBackendUrl.trimEnd('/')
            .replace("/api/v1", "")
            .trimEnd('/') + "/downloads/provisioning-config-v10.json"
        buildConfigField("String", "PROVISIONING_CONFIG_URL", "\"$configUrl\"")
    }

    sourceSets {
        getByName("main") {
            java.srcDirs("src/main/kotlin")
        }
    }

    signingConfigs {
        create("release") {
            val storeFilePath = providers.gradleProperty("SAHEB_UPLOAD_STORE_FILE").orNull
                ?: System.getenv("SAHEB_UPLOAD_STORE_FILE")
                ?: "${project.projectDir}/saheb-release.keystore"
            storeFile = file(storeFilePath)
            val keystorePropsFile = project.rootProject.file("keystore.properties")
            val keystoreProps = Properties()
            if (keystorePropsFile.exists()) {
                keystorePropsFile.inputStream().use { keystoreProps.load(it) }
            }

            val storePass = keystoreProps.getProperty("SAHEB_UPLOAD_STORE_PASSWORD")
                ?: providers.gradleProperty("SAHEB_UPLOAD_STORE_PASSWORD").orNull
                ?: System.getenv("SAHEB_UPLOAD_STORE_PASSWORD")
                ?: ""
            val alias = keystoreProps.getProperty("SAHEB_UPLOAD_KEY_ALIAS")
                ?: providers.gradleProperty("SAHEB_UPLOAD_KEY_ALIAS").orNull
                ?: System.getenv("SAHEB_UPLOAD_KEY_ALIAS")
                ?: "saheb"
            val keyPass = keystoreProps.getProperty("SAHEB_UPLOAD_KEY_PASSWORD")
                ?: providers.gradleProperty("SAHEB_UPLOAD_KEY_PASSWORD").orNull
                ?: System.getenv("SAHEB_UPLOAD_KEY_PASSWORD")
                ?: ""

            if (isRelease) {
                if (storePass.isEmpty() || storePass == "replace-with-your-keystore-password" ||
                    keyPass.isEmpty() || keyPass == "replace-with-your-key-password") {
                    throw GradleException("ERROR: Real keystore signing passwords must be provided in release builds. Placeholders are not allowed.")
                }
            }

            storePassword = storePass
            keyAlias = alias
            keyPassword = keyPass
        }
    }

    buildTypes {
        debug {
            isMinifyEnabled = false
            buildConfigField("Boolean", "ENABLE_PIN_BYPASS", "true")
            buildConfigField("long", "HEARTBEAT_INTERVAL_MS", "60000L") // 1 min for testing
        }
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro",
            )
            buildConfigField("Boolean", "ENABLE_PIN_BYPASS", "false")
            buildConfigField("long", "HEARTBEAT_INTERVAL_MS", "300000L") // 5 min production
            signingConfig = signingConfigs.getByName("release")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
        freeCompilerArgs += listOf(
            "-Xjvm-default=all",
            "-opt-in=kotlinx.coroutines.ExperimentalCoroutinesApi",
        )
    }
    buildFeatures {
        buildConfig = true
        viewBinding = true
    }
    packaging {
        resources.excludes += setOf(
            "META-INF/AL2.0",
            "META-INF/LGPL2.1",
        )
    }
    testOptions {
        unitTests {
            isReturnDefaultValues = true
            isIncludeAndroidResources = true
        }
    }
}

dependencies {
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.appcompat)
    implementation(libs.androidx.material)
    implementation(libs.androidx.activity)
    implementation(libs.androidx.lifecycle.runtime)

    implementation(libs.kotlinx.coroutines.core)
    implementation(libs.kotlinx.coroutines.android)

    implementation(libs.work.runtime.ktx)

    implementation(libs.hilt.android)
    implementation(libs.hilt.work)
    ksp(libs.hilt.compiler)
    ksp(libs.hilt.work.compiler)

    implementation(libs.retrofit)
    implementation(libs.retrofit.converter.moshi)
    implementation(libs.okhttp)
    implementation(libs.okhttp.logging)
    implementation(libs.moshi)
    implementation(libs.moshi.kotlin)
    ksp(libs.moshi.codegen)

    implementation(libs.security.crypto)
    implementation(libs.play.services.location)
    implementation(libs.timber)

    testImplementation(libs.junit)
    testImplementation("org.robolectric:robolectric:4.16.1")
    testImplementation("org.mockito:mockito-core:5.12.0")
    testImplementation("org.mockito.kotlin:mockito-kotlin:5.4.0")
    testImplementation("org.jetbrains.kotlinx:kotlinx-coroutines-test:1.9.0")
    testImplementation("com.google.dagger:hilt-android-testing:2.52")
    kspTest("com.google.dagger:hilt-compiler:2.52")
    androidTestImplementation(libs.androidx.junit)
    androidTestImplementation(libs.espresso)
}
