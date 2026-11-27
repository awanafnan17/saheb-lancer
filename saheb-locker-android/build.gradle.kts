// Top-level build file. Plugins are declared here for the version catalog
// to be the single source of truth; modules apply them via `alias(libs.plugins.X)`.
plugins {
    alias(libs.plugins.android.application) apply false
    alias(libs.plugins.kotlin.android)      apply false
    alias(libs.plugins.ksp)                 apply false
    alias(libs.plugins.hilt)                apply false
}
