plugins {
    id("com.android.application")
}

// Sur GitHub, chaque compilation a son numéro : la version suivante s'installe donc par-dessus la précédente (en local : 1).
val runNumber = System.getenv("GITHUB_RUN_NUMBER")?.toIntOrNull() ?: 1
val tagVersion: String? =
    if (System.getenv("GITHUB_REF_TYPE") == "tag") System.getenv("GITHUB_REF_NAME")?.removePrefix("v") else null

android {
    namespace = "app.freeboxplaystore"
    compileSdk = 35

    defaultConfig {
        applicationId = "app.freeboxplaystore"
        minSdk = 22          // Fire OS 5 (Android 5.1) et plus récent
        targetSdk = 34
        versionCode = runNumber
        versionName = tagVersion ?: "1.0.$runNumber"
    }

    // Clé de signature d'essai, publique par construction : toutes les compilations sont signées de la même façon,
    // donc une nouvelle version s'installe par-dessus l'ancienne. Pour publier sur un magasin, il faudra une clé privée.
    signingConfigs {
        getByName("debug") {
            storeFile = rootProject.file("debug.keystore")
            storePassword = "android"
            keyAlias = "androiddebugkey"
            keyPassword = "android"
        }
    }

    // l'interface (dossier web/ à la racine du dépôt) est embarquée telle quelle
    sourceSets {
        getByName("main") {
            assets.srcDir("../../web")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    lint {
        checkReleaseBuilds = false
    }
}

dependencies {
    implementation("androidx.webkit:webkit:1.8.0")
    // lecteur vidéo et audio (MKV, MP4, sous-titres, pistes multiples)
    implementation("androidx.media3:media3-exoplayer:1.8.0")
    implementation("androidx.media3:media3-ui:1.8.0")
}
