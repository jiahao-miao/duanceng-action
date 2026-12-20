#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""给游戏材质加程序化表面细节（噪点 / 划痕），提升"质感"。

原来 mat() 只创建纯色 MeshStandardMaterial，所有建筑、箱体、枪械都是死板
的纯色块。这里生成一张共享的细节贴图，同时作为 roughnessMap + bumpMap，
让表面出现细微颗粒和凹凸，接近 PBR 材质的观感。

幂等：检测到已插入则跳过。
"""
import os
import shutil
import datetime

ROOT = r"D:\onedrive\Desktop\DuanCengAction"
HTML = os.path.join(ROOT, "app", "src", "main", "assets", "index.html")
BAK = os.path.join(ROOT, "_dev", "backup")
MARK = "/* @DETAIL-TEX */"

OLD_MAT = """  function mat(color, metal = .25, rough = .72, emissive = 0, intensity = 0) {"""

NEW_MAT = MARK + """
  // 共享的程序化表面细节贴图：细腻噪点 + 随机划痕
  // 同时作为 roughnessMap（粗糙度斑驳）与 bumpMap（细微凹凸）
  function detailTexture() {
    if (shared.detailTex) return shared.detailTex;
    const c = document.createElement('canvas');
    c.width = c.height = QUALITY >= 2 ? 512 : 256;
    const S = c.width;
    const x = c.getContext('2d');
    x.fillStyle = '#8a8a8a';
    x.fillRect(0, 0, S, S);
    const img = x.getImageData(0, 0, S, S), d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const n = 88 + ((Math.random() * 104) | 0);
      d[i] = d[i + 1] = d[i + 2] = n;
    }
    x.putImageData(img, 0, 0);
    // 划痕
    const streaks = QUALITY >= 2 ? 140 : 70;
    for (let i = 0; i < streaks; i++) {
      const bright = Math.random() < .5;
      x.strokeStyle = `rgba(${bright ? 240 : 40},${bright ? 240 : 40},${bright ? 240 : 40},${0.05 + Math.random() * 0.10})`;
      x.lineWidth = 0.5 + Math.random() * 1.2;
      x.beginPath();
      const sx = Math.random() * S, sy = Math.random() * S;
      x.moveTo(sx, sy);
      x.lineTo(sx + (Math.random() - .5) * S * 0.32, sy + (Math.random() - .5) * S * 0.32);
      x.stroke();
    }
    // 少量污渍斑块
    for (let i = 0; i < (QUALITY >= 2 ? 26 : 14); i++) {
      const r = 6 + Math.random() * (S * 0.09);
      const g = x.createRadialGradient(Math.random() * S, Math.random() * S, 0, 0, 0, r);
      x.fillStyle = `rgba(60,58,54,${0.05 + Math.random() * 0.07})`;
      x.beginPath();
      x.arc(Math.random() * S, Math.random() * S, r, 0, Math.PI * 2);
      x.fill();
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(3, 3);
    try { t.anisotropy = QUALITY >= 2 ? 8 : 4; } catch (e) { }
    shared.detailTex = t;
    return t;
  }

  function mat(color, metal = .25, rough = .72, emissive = 0, intensity = 0) {"""

OLD_BODY = """    if (!shared.mat[key]) shared.mat[key] = new THREE.MeshStandardMaterial({
      color,
      metalness: metal,
      roughness: rough,
      emissive,
      emissiveIntensity: intensity
    });"""

NEW_BODY = """    if (!shared.mat[key]) {
      const m = new THREE.MeshStandardMaterial({
        color,
        metalness: metal,
        roughness: rough,
        emissive,
        emissiveIntensity: intensity
      });
      if (QUALITY >= 1) {
        try {
          const dt = detailTexture();
          m.roughnessMap = dt;
          m.bumpMap = dt;
          m.bumpScale = QUALITY >= 2 ? 0.055 : 0.030;
          if (QUALITY >= 2) m.envMapIntensity = 0.6;
        } catch (e) { }
      }
      shared.mat[key] = m;
    }"""


def main() -> None:
    with open(HTML, "r", encoding="utf-8") as f:
        doc = f.read()

    if MARK in doc:
        print("已应用过细节纹理 patch，跳过")
        return

    if OLD_MAT not in doc:
        raise SystemExit("找不到 mat() 定义，patch 无法应用")
    if OLD_BODY not in doc:
        raise SystemExit("找不到 mat() 材质体，patch 无法应用")

    os.makedirs(BAK, exist_ok=True)
    stamp = datetime.datetime.now().strftime("%Y%m%d-%H%M%S")
    shutil.copy2(HTML, os.path.join(BAK, f"pre-detail-{stamp}.html"))

    doc = doc.replace(OLD_MAT, NEW_MAT, 1)
    doc = doc.replace(OLD_BODY, NEW_BODY, 1)

    with open(HTML, "w", encoding="utf-8", newline="") as f:
        f.write(doc)

    print(f"detailTexture 已插入: {MARK in doc}")
    print(f"材质体已替换: {'shared.mat[key] = m;' in doc}")
    print(f"文件大小: {os.path.getsize(HTML):,} 字节")
    print("OK")


if __name__ == "__main__":
    main()
