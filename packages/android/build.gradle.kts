import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    id("com.android.library") version "8.13.2"
    id("com.android.application") version "8.13.2" apply false
    id("org.jetbrains.kotlin.android") version "2.2.21"
    id("org.jetbrains.kotlin.plugin.compose") version "2.2.21"
    `maven-publish`
    signing
}

group = "com.kopees"
version = Regex("SDK_VERSION: String = \"(.+)\"").find(file("src/main/kotlin/com/kopees/sdk/KopeesClient.kt").readText())!!.groupValues[1]

android {
    namespace = "com.kopees.sdk"
    compileSdk = 36
    defaultConfig {
        minSdk = 24
        consumerProguardFiles("consumer-rules.pro")
    }
    buildFeatures.compose = true
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_11
        targetCompatibility = JavaVersion.VERSION_11
    }
    // The answers `npm run native-data` writes, shared with the iOS SDK.
    sourceSets["test"].resources.srcDir("../ios/Tests/KopeesTests/Fixtures")
    publishing.singleVariant("release") { withSourcesJar() }
}

kotlin {
    explicitApi()
    compilerOptions.jvmTarget = JvmTarget.JVM_11
}

dependencies {
    api(platform("androidx.compose:compose-bom:2025.10.01"))
    api("androidx.compose.runtime:runtime")
    api("androidx.compose.ui:ui")
    implementation("androidx.compose.foundation:foundation")
    implementation("androidx.activity:activity-compose:1.10.1")
    implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.9.4")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.9.4")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.10.2")
    testImplementation("junit:junit:4.13.2")
}

// Releases: see "Release" in README.md.

// Maven Central asks for a file with documentation. The code's comments are in the sources.
val docs = tasks.register<Jar>("docs") {
    archiveClassifier = "javadoc"
    from("README.md", "LICENSE")
}

publishing {
    publications.register<MavenPublication>("release") {
        artifactId = "kopees-android"
        artifact(docs)
        afterEvaluate { from(components["release"]) }
        pom {
            name = "Kopees for Android"
            description = "Onboarding flows for Android apps, drawn with Jetpack Compose and changed over the air."
            url = "https://github.com/kopees-org/kopees"
            licenses {
                license {
                    name = "Apache-2.0"
                    url = "https://www.apache.org/licenses/LICENSE-2.0.txt"
                }
            }
            developers {
                developer {
                    name = "Team Kopees"
                    email = "team@kopees.com"
                    organization = "Kopees"
                    organizationUrl = "https://github.com/kopees-org"
                }
            }
            scm {
                url = "https://github.com/kopees-org/kopees/tree/main/packages/android"
                connection = "scm:git:https://github.com/kopees-org/kopees.git"
                developerConnection = "scm:git:ssh://git@github.com/kopees-org/kopees.git"
            }
        }
    }
    repositories.maven {
        name = "bundle"
        url = uri(layout.buildDirectory.dir("bundle"))
    }
}

signing {
    // Only a release is signed, so building the SDK needs no key.
    val key = providers.environmentVariable("SIGNING_KEY").orNull
    isRequired = key != null
    if (key != null) {
        useInMemoryPgpKeys(key, providers.environmentVariable("SIGNING_PASSWORD").orNull)
        sign(publishing.publications)
    }
}

val emptyBundle = tasks.register<Delete>("emptyBundle") { delete(layout.buildDirectory.dir("bundle")) }
tasks.withType<PublishToMavenRepository>().configureEach { dependsOn(emptyBundle) }

/** The zip that the Central Portal takes: build/kopees-android.zip. */
tasks.register<Zip>("centralBundle") {
    dependsOn("publishReleasePublicationToBundleRepository")
    from(layout.buildDirectory.dir("bundle")) { exclude("**/maven-metadata*") }
    archiveFileName = "kopees-android.zip"
    destinationDirectory = layout.buildDirectory
}
