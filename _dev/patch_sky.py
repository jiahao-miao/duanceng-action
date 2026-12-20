#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""天空提亮 + 光影增强，向 CODM 那种明亮通透的观感靠。

1. 天空 shader 用 gamma 0.80 提亮（暗部提得多，亮的保留层次）
2. 雾色提亮，远景不再发黑
3. 半球光 / 环境光强度微调，匹配更亮的天光
4. 太阳补一点强度

幂等：检测 @SKY-BRIGHT 标记。
"""
import os
import shutil
import datetime

ROOT = r"D:\onedrive\Desktop\DuanCengAction"
HTML = os.path.join(ROOT, "app", "src", "main", "assets", "index.html")
BAK = os.path.join(ROOT, "_dev", "backup")
MARK = "/* @SKY-BRIGHT */"

PATCHES = [
    # 1) 天空 shader 提亮
    (
        "天空 gamma 提亮",
        "fragmentShader: 'uniform vec3 top;uniform vec3 bottom;varying vec3 vP;void main(){float h=clamp(normalize(vP).y*.75+.3,0.0,1.0);gl_FragColor=vec4(mix(bottom,top,h),1.0);}'",
        "fragmentShader: 'uniform vec3 top;uniform vec3 bottom;varying vec3 vP;"
        "void main(){float h=clamp(normalize(vP).y*.75+.3,0.0,1.0);"
        + MARK +
        "vec3 c=mix(bottom,top,h);"
        "c=pow(max(c,vec3(0.0)),vec3(0.78))*1.07;"          # gamma 提亮
        "c+=vec3(0.010,0.014,0.020)*(1.0-h);"               # 地平线补一点大气散射
        "c=mix(c,vec3(dot(c,vec3(0.299,0.587,0.114))),-0.06);"  # 轻微去饱和，更像户外天光
        "gl_FragColor=vec4(c,1.0);}'",
    ),
    # 2) 雾色提亮（远景不再发黑）
    (
        "雾色提亮",
        "scene.fog = new THREE.FogExp2(0x16201b, QUALITY >= 2 ? .0026 : QUALITY >= 1 ? .0038 : .006);",
        "scene.fog = new THREE.FogExp2(0x2b3a37, QUALITY >= 2 ? .0024 : QUALITY >= 1 ? .0034 : .0055);",
    ),
    # 3) 半球光增强（天光更足）
    (
        "半球光增强",
        "hemi = new THREE.HemisphereLight(0xc9dfe0, 0x596052, QUALITY >= 2 ? 2.45 : 2.2);",
        "hemi = new THREE.HemisphereLight(0xd8eef0, 0x6c7565, QUALITY >= 2 ? 2.9 : 2.6);",
    ),
    # 4) 环境光提升
    (
        "环境光增强",
        "scene.add(new THREE.AmbientLight(0xd7e3d5, .75));",
        "scene.add(new THREE.AmbientLight(0xe4efdf, .95));",
    ),
    # 5) 太阳略强、偏暖
    (
        "太阳光增强",
        "sun = new THREE.DirectionalLight(0xffe3bd, 2.8);",
        "sun = new THREE.DirectionalLight(0xffeacb, 3.15);",
    ),
    # 6) 后处理曝光稍微提一点
    (
        "曝光微调",
        "renderer.toneMappingExposure = 1.42;",
        "renderer.toneMappingExposure = 1.5;",
    ),
]


def main() -> None:
    with open(HTML, "r", encoding="utf-8") as f:
        doc = f.read()

    if MARK in doc:
        print("已应用过天空提亮 patch，跳过")
        return

    os.makedirs(BAK, exist_ok=True)
    stamp = datetime.datetime.now().strftime("%Y%m%d-%H%M%S")
    shutil.copy2(HTML, os.path.join(BAK, f"pre-sky-{stamp}.html"))

    for desc, old, new in PATCHES:
        if old not in doc:
            print(f"  [跳过] 找不到原文: {desc}")
            continue
        doc = doc.replace(old, new, 1)
        print(f"  [OK] {desc}")

    with open(HTML, "w", encoding="utf-8", newline="") as f:
        f.write(doc)

    print(f"\n文件大小: {os.path.getsize(HTML):,} 字节")
    print(f"标记: {MARK in doc}")
    print("OK")


if __name__ == "__main__":
    main()
