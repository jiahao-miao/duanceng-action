#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""加环境反射（IBL）：用程序生成的渐变环境贴图做 scene.environment。

没有环境贴图时，Three.js 的 MeshStandardMaterial 只有直接光，金属材质会发黑、
表面没有环境色溢出。加上 IBL 后金属有反射、粗糙面有环境光，质感提升明显。

幂等：检测 @IBL 标记。
"""
import os
import shutil
import datetime

ROOT = r"D:\onedrive\Desktop\DuanCengAction"
HTML = os.path.join(ROOT, "app", "src", "main", "assets", "index.html")
BAK = os.path.join(ROOT, "_dev", "backup")
MARK = "/* @IBL */"

OLD = """    renderer.setClearColor(0x111714);
    hemi = new THREE.HemisphereLight(0xc9dfe0, 0x596052, QUALITY >= 2 ? 2.45 : 2.2);"""

NEW = """    renderer.setClearColor(0x111714);
    /* @IBL */
    // 程序生成环境贴图（天顶冷灰 → 地平线暖灰 → 地面暗绿），做 IBL 环境光照
    if (QUALITY >= 1) {
      try {
        const ec = document.createElement('canvas');
        ec.width = 128; ec.height = 64;
        const ex = ec.getContext('2d');
        const g = ex.createLinearGradient(0, 0, 0, 64);
        g.addColorStop(0, '#9fb4c2');   // 天顶
        g.addColorStop(0.42, '#7d949e'); // 高空
        g.addColorStop(0.52, '#5d6f72'); // 地平线
        g.addColorStop(1, '#2a332e');   // 地面反射
        ex.fillStyle = g;
        ex.fillRect(0, 0, 128, 64);
        // 一点太阳方向的亮斑，让金属有高光方向感
        const sg = ex.createRadialGradient(96, 18, 1, 96, 18, 26);
        sg.addColorStop(0, 'rgba(255,238,205,0.95)');
        sg.addColorStop(1, 'rgba(255,238,205,0)');
        ex.fillStyle = sg;
        ex.fillRect(0, 0, 128, 64);

        const envTex = new THREE.CanvasTexture(ec);
        envTex.mapping = THREE.EquirectangularReflectionMapping;
        envTex.colorSpace = THREE.SRGBColorSpace;

        const pmrem = new THREE.PMREMGenerator(renderer);
        pmrem.compileEquirectangularShader();
        const rt = pmrem.fromEquirectangular(envTex);
        scene.environment = rt.texture;
        if ('environmentIntensity' in scene) scene.environmentIntensity = 0.55;
        envTex.dispose();
        pmrem.dispose();
      } catch (e) {
        console.warn('IBL 环境贴图生成失败', e);
      }
    }
    hemi = new THREE.HemisphereLight(0xc9dfe0, 0x596052, QUALITY >= 2 ? 2.45 : 2.2);"""


def main() -> None:
    with open(HTML, "r", encoding="utf-8") as f:
        doc = f.read()

    if MARK in doc:
        print("已应用过 IBL patch，跳过")
        return
    if OLD not in doc:
        raise SystemExit("找不到插入点")

    os.makedirs(BAK, exist_ok=True)
    stamp = datetime.datetime.now().strftime("%Y%m%d-%H%M%S")
    shutil.copy2(HTML, os.path.join(BAK, f"pre-ibl-{stamp}.html"))

    doc = doc.replace(OLD, NEW, 1)
    with open(HTML, "w", encoding="utf-8", newline="") as f:
        f.write(doc)

    print(f"IBL 已插入: {MARK in doc}")
    print(f"文件大小: {os.path.getsize(HTML):,} 字节")
    print("OK")


if __name__ == "__main__":
    main()
