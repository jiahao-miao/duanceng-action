#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""v2.0 渲染升级 Part 1：法线贴图接入 + Lambert 材质统一到 PBR。

A) 法线贴图
   - 新增 realNormal(file, rx, ry)：加载 tex_xxx_n.jpg，线性色彩空间
   - mat()：QUALITY >= 2 时用 normalMap 替代 bumpMap（有方向的凹凸光照）
   - 地面材质：同样加 normalMap（repeat 与颜色贴图一致 16×16）

C) Lambert → PBR
   - 12 处 MeshLambertMaterial 换成 MeshStandardMaterial（吃 IBL 环境反射）
"""
import os
import shutil
import datetime

ROOT = r"D:\onedrive\Desktop\DuanCengAction"
HTML = os.path.join(ROOT, "app", "src", "main", "assets", "index.html")
BAK = os.path.join(ROOT, "_dev", "backup")
MARK = "/* @V2-NORMAL */"

# ---- 1. realNormal 函数 ----
OLD1 = """    __REAL_TEX[key] = t;
    return t;
  }

  function mat(color, metal = .25, rough = .72, emissive = 0, intensity = 0, texType = '') {"""

NEW1 = """    __REAL_TEX[key] = t;
    return t;
  }

  /* @V2-NORMAL */
  // 法线贴图加载器：tex_asphalt.jpg → tex_asphalt_n.jpg
  // 法线是方向数据，必须线性色彩空间（不能当 sRGB）
  const __REAL_NRM = {};
  function realNormal(file, rx, ry) {
    const nf = file.replace(/\\.jpg$/, '_n.jpg');
    const key = nf + '|' + rx + '|' + ry;
    if (__REAL_NRM[key]) return __REAL_NRM[key];
    let t;
    try {
      t = new THREE.TextureLoader().load(nf);
    } catch (e) {
      t = new THREE.Texture();
    }
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rx || 1, ry || 1);
    t.colorSpace = THREE.NoColorSpace;
    try { t.anisotropy = QUALITY >= 2 ? 8 : 4; } catch (e) { }
    __REAL_NRM[key] = t;
    return t;
  }

  function mat(color, metal = .25, rough = .72, emissive = 0, intensity = 0, texType = '') {"""

# ---- 2. mat() 接入 normalMap ----
OLD2 = """          const rt = realTex(file, 2, 2);
          m.map = rt;
          m.bumpMap = rt;
          m.bumpScale = QUALITY >= 2 ? 0.028 : 0.015;
          // 贴图整体偏中灰，乘上去会压暗，这里把基色提亮补偿
          m.color = new THREE.Color(color).multiplyScalar(1.68);"""

NEW2 = """          const rt = realTex(file, 2, 2);
          m.map = rt;
          // v2.0：高质量档用真·法线贴图（有方向的凹凸光照），低档仍用灰度 bump
          if (QUALITY >= 2) {
            m.normalMap = realNormal(file, 2, 2);
            const ns = QUALITY >= 4 ? 1.65 : 1.30;
            m.normalScale = new THREE.Vector2(ns, ns);
          } else {
            m.bumpMap = rt;
            m.bumpScale = 0.015;
          }
          // 贴图整体偏中灰，乘上去会压暗，这里把基色提亮补偿
          m.color = new THREE.Color(color).multiplyScalar(1.68);"""

# ---- 3. 地面材质加 normalMap ----
OLD3 = """    const ground = part(shared.geo.plane, new THREE.MeshStandardMaterial({
      map: groundTexture(id),
      color: 0xffffff,
      roughness: .96,
      metalness: 0
    }), mapGroup, 0, 0, 0, S * 2, S * 2, 1);"""

NEW3 = """    // v2.0：地面加真实法线贴图（大面积表面，立体感提升最明显）
    const __groundMat = new THREE.MeshStandardMaterial({
      map: groundTexture(id),
      color: 0xffffff,
      roughness: .96,
      metalness: 0
    });
    if (QUALITY >= 2) {
      try {
        __groundMat.normalMap = realNormal(GROUND_TEX_MAP[id], 16, 16);
        const __gns = QUALITY >= 4 ? 1.0 : 0.78;
        __groundMat.normalScale = new THREE.Vector2(__gns, __gns);
      } catch (e) { }
    }
    const ground = part(shared.geo.plane, __groundMat, mapGroup, 0, 0, 0, S * 2, S * 2, 1);"""

# ---- 4. Lambert → PBR ----
LAMBERT_PAIRS = [
    ("window.THREE.MeshLambertMaterial({ color: 0x4a5544 })",
     "window.THREE.MeshStandardMaterial({ color: 0x4a5544, roughness: .72, metalness: .18 })"),
    ("window.THREE.MeshLambertMaterial({ color: 0x8a99a8 })",
     "window.THREE.MeshStandardMaterial({ color: 0x8a99a8, roughness: .42, metalness: .65 })"),
    ("dark: new T.MeshLambertMaterial({ color: 0x2c352f })",
     "dark: new T.MeshStandardMaterial({ color: 0x2c352f, roughness: .68, metalness: .25 })"),
    ("steel: new T.MeshLambertMaterial({ color: 0x4a5650 })",
     "steel: new T.MeshStandardMaterial({ color: 0x4a5650, roughness: .42, metalness: .62 })"),
    ("accent: new T.MeshLambertMaterial({ color: 0xd6ff64 })",
     "accent: new T.MeshStandardMaterial({ color: 0xd6ff64, roughness: .45, metalness: .15, emissive: 0x44551a, emissiveIntensity: .35 })"),
    ("body: new T.MeshLambertMaterial({ color: 0x8a6a35 })",
     "body: new T.MeshStandardMaterial({ color: 0x8a6a35, roughness: .78, metalness: .12 })"),
    ("strap: new T.MeshLambertMaterial({ color: 0x2e2a22 })",
     "strap: new T.MeshStandardMaterial({ color: 0x2e2a22, roughness: .82, metalness: .1 })"),
    ("lid: new T.MeshLambertMaterial({ color: 0xffc46a })",
     "lid: new T.MeshStandardMaterial({ color: 0xffc46a, roughness: .46, metalness: .3 })"),
    ("chute: new T.MeshLambertMaterial({ color: 0xd8e2da, side: T.DoubleSide, transparent: true, opacity: .92 })",
     "chute: new T.MeshStandardMaterial({ color: 0xd8e2da, roughness: .85, metalness: 0, side: T.DoubleSide, transparent: true, opacity: .92 })"),
    ("hull: new T.MeshLambertMaterial({ color: 0x39413c })",
     "hull: new T.MeshStandardMaterial({ color: 0x39413c, roughness: .55, metalness: .45 })"),
    ("dark: new T.MeshLambertMaterial({ color: 0x242b27 })",
     "dark: new T.MeshStandardMaterial({ color: 0x242b27, roughness: .62, metalness: .35 })"),
    ("rotor: new T.MeshLambertMaterial({ color: 0x151a18 })",
     "rotor: new T.MeshStandardMaterial({ color: 0x151a18, roughness: .5, metalness: .4 })"),
]


def main() -> None:
    with open(HTML, "r", encoding="utf-8") as f:
        doc = f.read()

    os.makedirs(BAK, exist_ok=True)
    stamp = datetime.datetime.now().strftime("%Y%m%d-%H%M%S")
    shutil.copy2(HTML, os.path.join(BAK, f"pre-v2normal-{stamp}.html"))

    ok = 0
    for desc, old, new in [("realNormal 函数", OLD1, NEW1), ("mat() 接入 normalMap", OLD2, NEW2), ("地面 normalMap", OLD3, NEW3)]:
        if old in doc:
            doc = doc.replace(old, new, 1)
            ok += 1
            print(f"  [OK] {desc}")
        else:
            print(f"  [跳过] 未匹配: {desc}")

    n_pbr = 0
    for old, new in LAMBERT_PAIRS:
        if old in doc:
            doc = doc.replace(old, new)
            n_pbr += 1
        else:
            print(f"  [跳过] Lambert 未匹配: {old[:50]}")

    print(f"  [PBR] 替换 {n_pbr}/{len(LAMBERT_PAIRS)} 处 Lambert → MeshStandardMaterial")

    with open(HTML, "w", encoding="utf-8", newline="") as f:
        f.write(doc)

    print(f"\n文件 {os.path.getsize(HTML):,} 字节，含 @V2-NORMAL: {MARK in doc}")
    print(f"剩余 MeshLambertMaterial: {doc.count('MeshLambertMaterial')}（three.js 内部定义不计）")


if __name__ == "__main__":
    main()
