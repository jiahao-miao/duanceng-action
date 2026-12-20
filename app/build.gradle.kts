plugins {
    id("com.android.application")
}

// 签名资料只放在本地（_重要_不上传/，已在 .gitignore 中），不写进仓库。
val keystorePropsFile = rootProject.file("_重要_不上传/keystore.properties")
val hasKeystore = keystorePropsFile.exists()
val keystoreProps = java.util.Properties()
if (hasKeystore) {
    keystorePropsFile.reader(Charsets.UTF_8).use { keystoreProps.load(it) }
}

android {
    namespace = "com.goldenhour.duanceng"
    compileSdk = 37
    buildToolsVersion = "36.0.0"

    defaultConfig {
        applicationId = "com.goldenhour.duanceng"
        minSdk = 24
        targetSdk = 37
        versionCode = 22
        versionName = "2.2"
        resValue("string", "app_name", "断层行动 v2.2")
    }

    // v2.2：不再分 a10 / a13 两个 flavor —— 合并成一个通用包（Android 10 ~ 14+）。
    // 画质默认不传 q 参数，由游戏按设备（CPU 核心 / 内存）自动选择。

    signingConfigs {
        create("release") {
            if (hasKeystore) {
                storeFile = rootProject.file(keystoreProps.getProperty("storeFile"))
                storePassword = keystoreProps.getProperty("storePassword")
                keyAlias = keystoreProps.getProperty("keyAlias")
                keyPassword = keystoreProps.getProperty("keyPassword")
            }
        }
    }

    buildTypes {
        debug {
            applicationIdSuffix = ".debug"
        }
        release {
            isMinifyEnabled = false
            isShrinkResources = false
            signingConfig = if (hasKeystore) signingConfigs.getByName("release") else null
        }
    }

    buildFeatures {
        buildConfig = true
        resValues = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    androidResources {
        // 游戏是单个自包含 HTML，别让压缩破坏它；贴图保持原样
        noCompress += listOf("html")
    }
}

// 同上：构建中间产物放 OneDrive 之外（本机路径；按你自己的环境调整或删除这一行）
layout.buildDirectory = file("D:/AndroidProjects/_build/app")
