#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""v2.2 性能优化（lead 自己实现的部分）：

1. SSR：resolutionScale 0.5→0.4、maxDistance 24→16、fadeStart 14→10
2. SSAO：12 采样 → 8 采样（去掉最远的 4 个 kernel 点，SAMPLE_COUNT 12→8）
3. 阴影：Q4 电影级 2048 → 1536
4. pixelRatio 上限：Q4 1.5→1.25、Q3 2.0→1.5、Q2 1.5→1.25、Q1 1.25→1.0
5. 自适应分辨率模块 perf.js 已在 _dev/v2.1-modules 里（inject.py 自动注入）
"""
import os
import shutil
import datetime

ROOT = r"D:\onedrive\Desktop\DuanCengAction"
SSR = os.path.join(ROOT, "_dev", "v2-modules", "ssr.js")
SSAO = os.path.join(ROOT, "_dev", "v2-modules", "ssao.js")
HTML = os.path.join(ROOT, "app", "src", "main", "assets", "index.html")
BAK = os.path.join(ROOT, "_dev", "backup")


def patch_file(path, pairs):
    with open(path, "r", encoding="utf-8") as f:
        s = f.read()
    orig = s
    for old, new in pairs:
        if old in s:
            s = s.replace(old, new, 1); print("  [OK]", old.strip()[:70])
        else:
            print("  [skip]", old.strip()[:70])
    if s != orig:
        with open(path, "w", encoding="utf-8", newline="") as f:
            f.write(s)
    return s != orig


def main():
    shutil.copy2(SSR, os.path.join(BAK, "pre-v22perf-ssr-" + datetime.datetime.now().strftime("%H%M%S") + ".js"))
    shutil.copy2(SSAO, os.path.join(BAK, "pre-v22perf-ssao-" + datetime.datetime.now().strftime("%H%M%S") + ".js"))
    shutil.copy2(HTML, os.path.join(BAK, "pre-v22perf-index-" + datetime.datetime.now().strftime("%H%M%S") + ".html"))

    print("== SSR ==")
    patch_file(SSR, [
        ("    resolutionScale: 0.5,", "    resolutionScale: 0.4,  // v2.2 perf: 0.5→0.4"),
        ("    maxDistance: 24.0,", "    maxDistance: 16.0,      // v2.2 perf: 24→16"),
        ("    fadeStart: 14.0,", "    fadeStart: 10.0,         // v2.2 perf: 14→10"),
        ("          uMaxDistance: { value: 24.0 },", "          uMaxDistance: { value: 16.0 },  // v2.2 perf"),
        ("          uFadeStart: { value: 14.0 },", "          uFadeStart: { value: 10.0 },  // v2.2 perf"),
    ])

    print("== SSAO ==")
    drop = [
        "    '  occlusion += sampleOcclusion(P, TBN, vec3( 0.2693,  0.2363, 0.5583));',\n",
        "    '  occlusion += sampleOcclusion(P, TBN, vec3(-0.3385,  0.0073, 0.6600));',\n",
        "    '  occlusion += sampleOcclusion(P, TBN, vec3( 0.2103, -0.2011, 0.7698));',\n",
        "    '  occlusion += sampleOcclusion(P, TBN, vec3(-0.0122,  0.1847, 0.8879));',\n",
    ]
    with open(SSAO, "r", encoding="utf-8") as f:
        a = f.read()
    ok = True
    for d in drop:
        if d in a:
            a = a.replace(d, "", 1)
        else:
            ok = False
    if ok:
        a = a.replace("'const float SAMPLE_COUNT = 12.0;',", "'const float SAMPLE_COUNT = 8.0;',  // v2.2 perf: 12→8", 1)
        with open(SSAO, "w", encoding="utf-8", newline="") as f:
            f.write(a)
        print("  [OK] SSAO 12→8 采样（去掉最远 4 个 kernel 点）")
    else:
        print("  [skip] SSAO 采样行未匹配（可能已改过）")

    print("== index.html 阴影 & pixelRatio ==")
    with open(HTML, "r", encoding="utf-8") as f:
        h = f.read()
    old_shadow = "const __SM = QUALITY >= 2 ? 2048 : QUALITY >= 1 ? 1024 : 512;"
    new_shadow = "const __SM = QUALITY >= 4 ? 1536 : QUALITY >= 2 ? 2048 : QUALITY >= 1 ? 1024 : 512;  // v2.2 perf: Q4 1536"
    if old_shadow in h:
        h = h.replace(old_shadow, new_shadow, 1); print("  [OK] shadow Q4 1536")
    else:
        print("  [skip] shadow line")

    old_pr = """    const __PR = QUALITY >= 4 ? Math.min(devicePixelRatio || 1, 1.5)
    : QUALITY >= 3 ? Math.min(devicePixelRatio || 1, 2)
    : QUALITY >= 2 ? Math.min(devicePixelRatio || 1, 1.5)
    : QUALITY >= 1 ? Math.min(devicePixelRatio || 1, 1.25) : 1;"""
    new_pr = """    // v2.2 perf：上限下调（Q4 1.5→1.25 / Q3 2→1.5 / Q2 1.5→1.25 / Q1 1.25→1）
    const __PR = QUALITY >= 4 ? Math.min(devicePixelRatio || 1, 1.25)
    : QUALITY >= 3 ? Math.min(devicePixelRatio || 1, 1.5)
    : QUALITY >= 2 ? Math.min(devicePixelRatio || 1, 1.25)
    : QUALITY >= 1 ? Math.min(devicePixelRatio || 1, 1) : 1;"""
    if old_pr in h:
        h = h.replace(old_pr, new_pr, 1); print("  [OK] pixelRatio 上限下调")
    else:
        print("  [skip] pixelRatio lines")

    with open(HTML, "w", encoding="utf-8", newline="") as f:
        f.write(h)
    print("done")


if __name__ == "__main__":
    main()
