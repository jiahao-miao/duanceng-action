#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""v2.1 → v2.2：版本号 + 去掉 a10/a13 两个 flavor，改成一个通用包。"""
import os

ROOT = r"D:\onedrive\Desktop\DuanCengAction"
GRADLE = os.path.join(ROOT, "app", "build.gradle.kts")
MAIN = os.path.join(ROOT, "app", "src", "main", "java", "com", "goldenhour", "duanceng", "MainActivity.java")
EXP = os.path.join(ROOT, "_dev", "expansion.js")
MSF = os.path.join(ROOT, "_dev", "make_singlefile.py")

OLD_FLAVOR_BLOCK = '''        versionCode = 21
        versionName = "2.1"
        resValue("string", "app_name", "断层行动")
    }

    // ------------------------------------------------------------------
    // 两个系统适配版本（同时支持，可共存安装）
    //   a10 → Android 10（vivo Y52s 等中端机）：标准画质，稳帧优先
    //   a13 → Android 13 及以上：高清画质，开 FXAA 后处理
    // ------------------------------------------------------------------
    flavorDimensions += "os"

    productFlavors {
        create("a10") {
            dimension = "os"
            applicationIdSuffix = ".a10"
            resValue("string", "app_name", "对安卓10适配 v2.1")
            // 画质档位：0 流畅 / 1 标准 / 2 高清 / 3 极致
            buildConfigField("int", "DEFAULT_QUALITY", "1")
            buildConfigField("String", "TARGET_OS_LABEL", "\\"Android 10\\"")
        }
        create("a13") {
            dimension = "os"
            applicationIdSuffix = ".a13"
            resValue("string", "app_name", "对安卓13适配 v2.1")
            buildConfigField("int", "DEFAULT_QUALITY", "2")
            buildConfigField("String", "TARGET_OS_LABEL", "\\"Android 13+\\"")
        }
    }

    signingConfigs {'''

NEW_FLAVOR_BLOCK = '''        versionCode = 22
        versionName = "2.2"
        resValue("string", "app_name", "断层行动 v2.2")
    }

    // v2.2：不再分 a10 / a13 两个 flavor —— 合并成一个通用包（Android 10 ~ 14+）。
    // 画质默认不传 q 参数，由游戏按设备（CPU 核心 / 内存）自动选择。

    signingConfigs {'''

OLD_URL = '''    private static final String START_URL = "https://" + APP_HOST + "/index.html?q="
            + BuildConfig.DEFAULT_QUALITY + "&f=" + BuildConfig.FLAVOR + "&v=2.1";'''
NEW_URL = '''    // v2.2 通用包：不传 q，画质由游戏按设备自动选择（用户设置仍优先）
    private static final String START_URL = "https://" + APP_HOST + "/index.html?v=2.2";'''

OLD_LABELS = '''    var __verLabel = __fm === 'a10' ? '对安卓10适配 v2.1'
      : __fm === 'a13' ? '对安卓13适配 v2.1' : 'v2.1';
    var __osLabel = __fm === 'a10' ? 'Android 10 专用构建'
      : __fm === 'a13' ? 'Android 13+ 专用构建' : '通用构建';'''
NEW_LABELS = '''    var __verLabel = 'v2.2';
    var __osLabel = '通用适配（Android 10–14+）';'''


def patch(path, pairs):
    if not os.path.isfile(path):
        print("  [缺]", path); return
    with open(path, "r", encoding="utf-8") as f:
        t = f.read()
    for old, new in pairs:
        if old in t:
            t = t.replace(old, new, 1)
            print("  [OK]", os.path.basename(path), ":", old.strip().splitlines()[0][:60])
        else:
            print("  [未匹配]", os.path.basename(path), ":", old.strip().splitlines()[0][:60])
    with open(path, "w", encoding="utf-8", newline="") as f:
        f.write(t)


def main():
    patch(GRADLE, [
        (OLD_FLAVOR_BLOCK, NEW_FLAVOR_BLOCK),
    ])
    patch(MAIN, [
        (OLD_URL, NEW_URL),
    ])
    patch(EXP, [
        (OLD_LABELS, NEW_LABELS),
    ])
    patch(MSF, [
        ('"断层行动html v2.1.html"', '"断层行动html v2.2.html"'),
    ])
    print("\nv2.2 版本 & 通用包改造完成")


if __name__ == "__main__":
    main()
