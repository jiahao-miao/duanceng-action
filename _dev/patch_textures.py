#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""把真实照片贴图（Poly Haven CC0）接入游戏。

接入三个点：
  1. realTex()      —— 贴图加载器（异步加载，Texture 对象同步返回）
  2. groundTexture  —— 5 张地图各自换成对应真实地面（沥青/沙/雪/地砖）
  3. mat()          —— 新增 texType 参数，建筑主体带墙面贴图
  4. addObstacle    —— 传 texType，区分金属/混凝土

幂等：检测 @TEXTURES-REAL 标记。
"""
import os
import shutil
import datetime

ROOT = r"D:\onedrive\Desktop\DuanCengAction"
HTML = os.path.join(ROOT, "app", "src", "main", "assets", "index.html")
BAK = os.path.join(ROOT, "_dev", "backup")
MARK = "/* @TEXTURES-REAL */"


# ---------------------------------------------------------------- 1. 加载器
OLD1 = """  function mat(color, metal = .25, rough = .72, emissive = 0, intensity = 0) {
    const key = `${color}/${metal}/${rough}/${emissive}/${intensity}`;"""

NEW1 = MARK + """
  // 真实照片贴图加载器（Texture 对象同步返回，图片异步到位）
  const __REAL_TEX = {};
  function realTex(file, rx, ry) {
    const key = file + '|' + rx + '|' + ry;
    if (__REAL_TEX[key]) return __REAL_TEX[key];
    let t;
    try {
      t = new THREE.TextureLoader().load(file);
    } catch (e) {
      t = new THREE.Texture();
    }
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rx || 1, ry || 1);
    t.colorSpace = THREE.SRGBColorSpace;
    try { t.anisotropy = QUALITY >= 2 ? 8 : 4; } catch (e) { }
    __REAL_TEX[key] = t;
    return t;
  }

  function mat(color, metal = .25, rough = .72, emissive = 0, intensity = 0, texType = '') {
    const key = `${color}/${metal}/${rough}/${emissive}/${intensity}/${texType}`;"""

# ---------------------------------------------------- 2. 材质接入贴图
OLD2 = """          if (QUALITY >= 2) m.envMapIntensity = 0.6;
        } catch (e) { }
      }
      shared.mat[key] = m;"""

NEW2 = """          if (QUALITY >= 2) m.envMapIntensity = 0.6;
        } catch (e) { }
      }
      // 真实贴图：map 与 color 相乘，提供"该色调的实物表面"
      if (texType && QUALITY >= 1) {
        try {
          const file = texType === 'metal' ? 'tex_metal.jpg'
            : texType === 'rust' ? 'tex_rust.jpg'
              : texType === 'brick' ? 'tex_brick.jpg'
                : texType === 'wood' ? 'tex_wood.jpg'
                  : texType === 'fabric' ? 'tex_fabric.jpg'
                    : texType === 'plaster' ? 'tex_plaster.jpg'
                      : 'tex_wall.jpg';
          const rt = realTex(file, 2, 2);
          m.map = rt;
          m.bumpMap = rt;
          m.bumpScale = QUALITY >= 2 ? 0.028 : 0.015;
          // 贴图整体偏中灰，乘上去会压暗，这里把基色提亮补偿
          m.color = new THREE.Color(color).multiplyScalar(1.45);
        } catch (e) { }
      }
      shared.mat[key] = m;"""

# ------------------------------------------------- 3. 地面换真实贴图
OLD3 = """  function groundTexture(id) {
    if (shared.textures[id]) return shared.textures[id];"""

NEW3 = """  // 每张地图对应的真实地面贴图
  const GROUND_TEX_MAP = {
    harbor: 'tex_asphalt.jpg',
    desert: 'tex_sand.jpg',
    snow: 'tex_snow.jpg',
    hotel: 'tex_tiles.jpg',
    nuketown: 'tex_asphalt2.jpg'
  };

  function groundTexture(id) {
    if (QUALITY >= 1) {
      const gf = GROUND_TEX_MAP[id];
      if (gf) {
        const gk = 'realground_' + id;
        if (!shared.textures[gk]) shared.textures[gk] = realTex(gf, 16, 16);
        return shared.textures[gk];
      }
    }
    if (shared.textures[id]) return shared.textures[id];"""

# ------------------------------------------- 4. 建筑主体带贴图
OLD4 = "    const m = part(shared.geo.box, mat(color, type === 'metal' ? .55 : .15, type === 'metal' ? .48 : .85), mapGroup, x, y + h / 2, z, w, h, d);"

NEW4 = "    const m = part(shared.geo.box, mat(color, type === 'metal' ? .55 : .15, type === 'metal' ? .48 : .85, 0, 0, type === 'metal' ? 'metal' : 'wall'), mapGroup, x, y + h / 2, z, w, h, d);"


PATCHES = [
    ("贴图加载器 + mat 签名", OLD1, NEW1),
    ("材质接入真实贴图", OLD2, NEW2),
    ("地面换真实贴图", OLD3, NEW3),
    ("建筑主体带贴图", OLD4, NEW4),
]


def main() -> None:
    with open(HTML, "r", encoding="utf-8") as f:
        doc = f.read()

    if MARK in doc:
        print("已应用过贴图 patch，跳过")
        return

    os.makedirs(BAK, exist_ok=True)
    stamp = datetime.datetime.now().strftime("%Y%m%d-%H%M%S")
    shutil.copy2(HTML, os.path.join(BAK, f"pre-tex-{stamp}.html"))

    for desc, old, new in PATCHES:
        if old not in doc:
            raise SystemExit(f"[失败] 找不到原文: {desc}")
        doc = doc.replace(old, new, 1)
        print(f"  [OK] {desc}")

    with open(HTML, "w", encoding="utf-8", newline="") as f:
        f.write(doc)

    print(f"\n文件大小: {os.path.getsize(HTML):,} 字节")
    print(f"标记存在: {MARK in doc}")
    print("OK")


if __name__ == "__main__":
    main()
