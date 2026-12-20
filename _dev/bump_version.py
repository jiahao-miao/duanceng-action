#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""把项目里所有 v1.5 版本标识统一改成 v1.7。

涉及：
  - app/build.gradle.kts : versionCode 15->17, versionName 1.5->1.7, 两个 flavor 的 app_name
  - MainActivity.java    : URL 上的 &v=1.5
  - _dev/expansion.js    : 设置面板里显示的版本标注
  - _dev/make_singlefile.py : 单文件 HTML 输出名
  - v1.5-交付说明.md      : 重命名为 v1.7，并替换正文里的版本号
"""
import os
import re

ROOT = r"D:\onedrive\Desktop\DuanCengAction"

EDITS = [
    (os.path.join(ROOT, "app", "build.gradle.kts"), [
        ("versionCode = 15", "versionCode = 17"),
        ('versionName = "1.5"', 'versionName = "1.7"'),
        ('resValue("string", "app_name", "对安卓10适配 v1.5")',
         'resValue("string", "app_name", "对安卓10适配 v1.7")'),
        ('resValue("string", "app_name", "对安卓13适配 v1.5")',
         'resValue("string", "app_name", "对安卓13适配 v1.7")'),
    ]),
    (os.path.join(ROOT, "app", "src", "main", "java", "com", "goldenhour", "duanceng", "MainActivity.java"), [
        ('"&f=" + BuildConfig.FLAVOR + "&v=1.5"', '"&f=" + BuildConfig.FLAVOR + "&v=1.7"'),
    ]),
    (os.path.join(ROOT, "_dev", "expansion.js"), [
        ("'对安卓10适配 v1.5'", "'对安卓10适配 v1.7'"),
        ("'对安卓13适配 v1.5'", "'对安卓13适配 v1.7'"),
        ("'v1.5'", "'v1.7'"),
    ]),
    (os.path.join(ROOT, "_dev", "make_singlefile.py"), [
        ('os.path.join(ROOT, "断层行动html v1.5.html")',
         'os.path.join(ROOT, "断层行动html v1.7.html")'),
    ]),
]


def main() -> None:
    for path, pairs in EDITS:
        if not os.path.isfile(path):
            print(f"  [跳过] 文件不存在: {path}")
            continue
        with open(path, "r", encoding="utf-8") as f:
            txt = f.read()
        before = txt
        for old, new in pairs:
            if old in txt:
                txt = txt.replace(old, new)
                print(f"  [OK] {os.path.basename(path)}: {old[:46]}...")
            else:
                print(f"  [跳过] {os.path.basename(path)} 未匹配: {old[:46]}")
        if txt != before:
            with open(path, "w", encoding="utf-8", newline="") as f:
                f.write(txt)

    # 文档改名 + 内容替换
    old_doc = os.path.join(ROOT, "v1.5-交付说明.md")
    new_doc = os.path.join(ROOT, "v1.7-交付说明.md")
    if os.path.isfile(old_doc):
        with open(old_doc, "r", encoding="utf-8") as f:
            d = f.read()
        d = d.replace("v1.5", "v1.7").replace("V1.5", "V1.7")
        # 标题里的版本描述
        d = d.replace("安卓 v1.7 交付说明", "安卓 v1.7 交付说明")
        with open(new_doc, "w", encoding="utf-8", newline="") as f:
            f.write(d)
        if os.path.abspath(old_doc) != os.path.abspath(new_doc):
            os.remove(old_doc)
        print(f"  [OK] 文档: v1.5-交付说明.md -> v1.7-交付说明.md")
    else:
        print("  [跳过] 找不到 v1.5-交付说明.md")

    # 项目结构说明里的版本引用
    pss = os.path.join(ROOT, "项目结构说明.md")
    if os.path.isfile(pss):
        with open(pss, "r", encoding="utf-8") as f:
            s = f.read()
        n = s.replace("v1.5", "v1.7")
        if n != s:
            with open(pss, "w", encoding="utf-8", newline="") as f:
                f.write(n)
            print("  [OK] 项目结构说明.md 版本号已更新")

    print("\n代码侧版本号替换完成")


if __name__ == "__main__":
    main()
