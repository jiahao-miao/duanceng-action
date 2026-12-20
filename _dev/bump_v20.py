#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""v1.7 → v2.0 版本号升级。"""
import os

ROOT = r"D:\onedrive\Desktop\DuanCengAction"

PAIRS = [
    (os.path.join(ROOT, "app", "build.gradle.kts"), [
        ("versionCode = 17", "versionCode = 20"),
        ('versionName = "1.7"', 'versionName = "2.0"'),
        ('"对安卓10适配 v1.7"', '"对安卓10适配 v2.0"'),
        ('"对安卓13适配 v1.7"', '"对安卓13适配 v2.0"'),
    ]),
    (os.path.join(ROOT, "app", "src", "main", "java", "com", "goldenhour", "duanceng", "MainActivity.java"), [
        ('"&f=" + BuildConfig.FLAVOR + "&v=1.7"', '"&f=" + BuildConfig.FLAVOR + "&v=2.0"'),
    ]),
    (os.path.join(ROOT, "_dev", "expansion.js"), [
        ("'对安卓10适配 v1.7'", "'对安卓10适配 v2.0'"),
        ("'对安卓13适配 v1.7'", "'对安卓13适配 v2.0'"),
        ("'v1.7'", "'v2.0'"),
    ]),
    (os.path.join(ROOT, "_dev", "make_singlefile.py"), [
        ('"断层行动html v1.7.html"', '"断层行动html v2.0.html"'),
    ]),
]


def main() -> None:
    for path, pairs in PAIRS:
        if not os.path.isfile(path):
            print(f"  [缺] {path}")
            continue
        with open(path, "r", encoding="utf-8") as f:
            t = f.read()
        for old, new in pairs:
            if old in t:
                t = t.replace(old, new)
                print(f"  [OK] {os.path.basename(path)}: {old[:44]}…")
            else:
                print(f"  [跳过] {os.path.basename(path)} 未匹配 {old[:44]}…")
        with open(path, "w", encoding="utf-8", newline="") as f:
            f.write(t)

    print("\nv2.0 版本号替换完成")


if __name__ == "__main__":
    main()
