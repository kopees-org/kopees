import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}

android {
    namespace = "com.kopees.nativedemo"
    compileSdk = 36
    defaultConfig {
        applicationId = "com.kopees.nativedemo"
        minSdk = 24
        targetSdk = 36
        versionCode = 1
        versionName = "0.1.0"
    }
    buildFeatures.compose = true
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_11
        targetCompatibility = JavaVersion.VERSION_11
    }
    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
            // For trying it on a phone. The Play Store needs a key of your own.
            signingConfig = signingConfigs["debug"]
        }
    }
    // The templates of Studio, written by `npm run native-data`.
    sourceSets["main"].assets.srcDir(layout.buildDirectory.dir("flows"))
}

val flows = tasks.register<Copy>("flows") {
    from(rootProject.file("../ios/Tests/KopeesTests/Fixtures/flows.json"))
    into(layout.buildDirectory.dir("flows"))
}
tasks.named("preBuild") { dependsOn(flows) }

kotlin.compilerOptions.jvmTarget = JvmTarget.JVM_11

dependencies {
    implementation(project(":"))
    implementation("androidx.compose.material3:material3")
    implementation("androidx.activity:activity-compose:1.10.1")
}
