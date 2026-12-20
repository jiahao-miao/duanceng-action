#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""把「HTML + 19 张贴图」合成一个自包含单文件 HTML。

贴图以 base64 data URI 内嵌，输出可以直接双击用浏览器打开、
也可以单个文件发微信/QQ 给别人，不依赖任何外部文件。

输出：<项目根>\断层行动-完整版-单文件.html
"""
import os
import re
import base64
import shutil
import datetime

ROOT = r"D:\onedrive\Desktop\DuanCengAction"
SRC = os.path.join(ROOT, "app", "src", "main", "assets", "index.html")
ASSETS = os.path.join(ROOT, "app", "src", "main", "assets")
DST = os.path.join(ROOT, "断层行动html v2.2.html")
BAK = os.path.join(ROOT, "_dev", "backup")

LOAD_OLD = "      t = new THREE.TextureLoader().load(file);"
LOAD_NEW = "      t = new THREE.TextureLoader().load(TEX_DATA[file] || file);"

ANCHOR = "  const __REAL_TEX = {};"


def main() -> None:
    with open(SRC, "r", encoding="utf-8") as f:
        doc = f.read()

    if "const TEX_DATA" in doc:
        # 源文件已经是内嵌版（理论上不会），直接拷贝
        shutil.copy2(SRC, DST)
        print("源文件已内嵌，直接复制")
        return

    # 收集真正被引用的贴图名
    # v2.0：直接从 assets 扫全部 tex_*.jpg（含运行时拼名字的墙/地/金属贴图和 _n 法线贴图）
    names = sorted(f for f in os.listdir(ASSETS) if f.startswith("tex_") and f.endswith(".jpg"))
    print(f"引用的贴图 {len(names)} 张: {', '.join(names)}")

    entries = []
    total = 0
    for n in names:
        p = os.path.join(ASSETS, n)
        if not os.path.isfile(p):
            print(f"  [缺失] {n}")
            continue
        with open(p, "rb") as f:
            raw = f.read()
        b64 = base64.b64encode(raw).decode("ascii")
        total += len(b64)
        entries.append(f'    "{n}": "data:image/jpeg;base64,{b64}"')

    print(f"内嵌贴图 {len(entries)} 张，base64 合计 {total/1024/1024:.2f} MB")

    tex_block = (
        "  // 内嵌贴图（单文件版）：文件名 → data URI\n"
        "  const TEX_DATA = {\n" + ",\n".join(entries) + "\n  };\n\n"
    )

    if ANCHOR not in doc:
        raise SystemExit("找不到 __REAL_TEX 锚点")
    if LOAD_OLD not in doc:
        raise SystemExit("找不到 TextureLoader.load(file) 调用点")

    doc = doc.replace(ANCHOR, tex_block + ANCHOR, 1)
    doc = doc.replace(LOAD_OLD, LOAD_NEW, 1)
    # v2.0 法线贴图：load(nf) 也要走 TEX_DATA
    _nf_old = "      t = new THREE.TextureLoader().load(nf);"
    _nf_new = "      t = new THREE.TextureLoader().load(TEX_DATA[nf] || nf);"
    if _nf_old in doc:
        doc = doc.replace(_nf_old, _nf_new, 1)
    else:
        print("[warn] 未找到 load(nf)")


    with open(DST, "w", encoding="utf-8", newline="") as f:
        f.write(doc)

    with open(DST, "rb") as f:
        head = f.read(3)

    print(f"\n输出: {DST}")
    print(f"大小: {os.path.getsize(DST)/1024/1024:.2f} MB")
    print(f"文件头: {head[0]:02X} {head[1]:02X} {head[2]:02X}")
    print(f"含 TEX_DATA: {'const TEX_DATA' in doc}")
    print("OK")


if __name__ == "__main__":
    main()
