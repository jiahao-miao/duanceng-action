#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""对游戏本体做"画质升级"精准 patch。

把原来的二元 LOW 开关升级成 4 档画质（QUALITY 0-3）：
  0 流畅 = 原移动端表现（无 AA、无阴影、pixelRatio 1）
  1 标准 = MSAA + 阴影 1024 + pixelRatio 1.25   ← 移动端默认
  2 高清 = + FXAA + 阴影 2048 + pixelRatio 1.5
  3 极致 = + Bloom 泛光 + pixelRatio 2          ← 桌面默认

幂等：已 patch 过的文件会被识别并跳过，可以反复运行。
每次运行前备份到 _dev/backup/patch-*.html。
"""
import os
import re
import shutil
import datetime

ROOT = r"D:\onedrive\Desktop\DuanCengAction"
HTML = os.path.join(ROOT, "app", "src", "main", "assets", "index.html")
BAK = os.path.join(ROOT, "_dev", "backup")

MARKER = "/* @QUALITY-PATCH */"

# ---------------------------------------------------------------- patch 定义
# (说明, 原文, 替换文) —— 原文必须存在，否则报错（防止静默失效）
PATCHES = []


def add(desc, old, new):
    PATCHES.append((desc, old, new))


# --- 1. LOW 定义 → QUALITY 档位 -------------------------------------------
add(
    "画质档位系统",
    "const LOW = MOBILE || PARAMS.has('low');",
    MARKER + "\n"
    "  // 画质档位：0 流畅 / 1 标准 / 2 高清 / 3 极致\n"
    "  const QUALITY = (() => {\n"
    "    try {\n"
    "      const qs = PARAMS.get('q');\n"
    "      if (qs != null && qs !== '') { const v = parseInt(qs, 10); if (!isNaN(v)) return Math.max(0, Math.min(3, v)); }\n"
    "      const saved = parseInt(localStorage.getItem('fdc-quality') || '', 10);\n"
    "      if (!isNaN(saved)) return Math.max(0, Math.min(3, saved));\n"
    "      if (!MOBILE) return 3;\n"
    "      const cores = navigator.hardwareConcurrency || 4;\n"
    "      const mem = navigator.deviceMemory || 3;\n"
    "      if (cores >= 8 && mem >= 6) return 2;\n"
    "      return 1;\n"
    "    } catch (e) { return MOBILE ? 1 : 3; }\n"
    "  })();\n"
    "  try { window.__QUALITY = QUALITY; } catch (e) {}\n"
    "  const LOW = QUALITY <= 0;",
)

# --- 2. pixelRatio 按档位 -------------------------------------------------
add(
    "像素比按档位",
    "renderer.setPixelRatio(LOW ? 1 : Math.min(devicePixelRatio || 1, 1.5));",
    "const __PR = QUALITY >= 3 ? Math.min(devicePixelRatio || 1, 2)\n"
    "    : QUALITY >= 2 ? Math.min(devicePixelRatio || 1, 1.5)\n"
    "    : QUALITY >= 1 ? Math.min(devicePixelRatio || 1, 1.25) : 1;\n"
    "  renderer.setPixelRatio(__PR);\n"
    "  try { window.__PIXEL_RATIO = __PR; } catch (e) {}",
)

# --- 3. 阴影贴图尺寸按档位 ------------------------------------------------
add(
    "阴影贴图档位",
    "sun.shadow.mapSize.set(LOW ? 512 : 2048, LOW ? 512 : 2048);",
    "const __SM = QUALITY >= 2 ? 2048 : QUALITY >= 1 ? 1024 : 512;\n"
    "  sun.shadow.mapSize.set(__SM, __SM);",
)

# --- 4. 抗锯齿显式按档位（原来 antialias: !LOW，语义一致但更明确） --------
add(
    "抗锯齿开关",
    "antialias: !LOW,",
    "antialias: QUALITY >= 1,",
)

# --- 5. 阴影类型：低档 PCF，高档 PCFSoft ---------------------------------
add(
    "阴影类型档位",
    "renderer.shadowMap.type = THREE.PCFSoftShadowMap;",
    "renderer.shadowMap.type = QUALITY >= 2 ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;",
)

# --- 6. 渲染入口挂后处理钩子 ---------------------------------------------
add(
    "后处理钩子",
    "    renderer.render(scene, camera);\n  }\n\n  function debugSnapshot() {",
    "    if (window.__PP && window.__PP.active) {\n"
    "      try { window.__PP.render(renderer, scene, camera); } catch (e) { window.__PP.active = false; renderer.render(scene, camera); }\n"
    "    } else {\n"
    "      renderer.render(scene, camera);\n"
    "    }\n"
    "  }\n"
    "\n"
    "  // 暴露渲染核心给扩展层（后处理 / 画质切换用）\n"
    "  try {\n"
    "    window.__RENDER_CORE = {\n"
    "      get renderer() { return renderer; },\n"
    "      get scene() { return scene; },\n"
    "      get camera() { return camera; },\n"
    "      get quality() { return QUALITY; },\n"
    "      THREE\n"
    "    };\n"
    "  } catch (e) {}\n"
    "\n"
    "  function debugSnapshot() {",
)

# --- 7. 各向异性过滤：贴图更清晰（低档 1，高档 8/16） ---------------------
add(
    "各向异性过滤",
    "t.anisotropy = 4;",
    "t.anisotropy = QUALITY >= 2 ? 8 : QUALITY >= 1 ? 4 : 1;",
)

# --- 8. 雾密度：高档更通透（远景更清晰） ---------------------------------
add(
    "雾密度档位",
    "scene.fog = new THREE.FogExp2(0x16201b, LOW ? .006 : .0038);",
    "scene.fog = new THREE.FogExp2(0x16201b, QUALITY >= 2 ? .0026 : QUALITY >= 1 ? .0038 : .006);",
)

# --- 9. 相机远裁剪：高档看更远 -------------------------------------------
add(
    "相机视距",
    "camera = new THREE.PerspectiveCamera(52, innerWidth / innerHeight, .06, 420);",
    "camera = new THREE.PerspectiveCamera(52, innerWidth / innerHeight, .06, QUALITY >= 2 ? 520 : 420);",
)

# --- 10. 光照增强：高档半球光更细腻 --------------------------------------
add(
    "光照档位",
    "hemi = new THREE.HemisphereLight(0xc9dfe0, 0x596052, 2.2);",
    "hemi = new THREE.HemisphereLight(0xc9dfe0, 0x596052, QUALITY >= 2 ? 2.45 : 2.2);",
)


def main() -> None:
    with open(HTML, "r", encoding="utf-8") as f:
        doc = f.read()

    if MARKER in doc:
        print("检测到已 patch，先回滚到最近一次 patch 前备份再重新应用")
        # 找到最近的 patch 备份
        cands = sorted(
            [p for p in os.listdir(BAK) if p.startswith("pre-patch-")],
            reverse=True,
        )
        if not cands:
            raise SystemExit("没有 pre-patch 备份，无法安全重跑；请手动检查")
        src = os.path.join(BAK, cands[0])
        shutil.copy2(src, HTML)
        with open(HTML, "r", encoding="utf-8") as f:
            doc = f.read()
        print(f"已回滚到 {cands[0]}")

    os.makedirs(BAK, exist_ok=True)
    stamp = datetime.datetime.now().strftime("%Y%m%d-%H%M%S")
    bak = os.path.join(BAK, f"pre-patch-{stamp}.html")
    shutil.copy2(HTML, bak)
    print(f"备份: {bak}")

    applied = 0
    for desc, old, new in PATCHES:
        if old not in doc:
            raise SystemExit(f"[失败] 找不到原文，patch「{desc}」无法应用:\n  {old[:120]}")
        cnt = doc.count(old)
        if cnt > 1:
            print(f"  [注意] 「{desc}」匹配 {cnt} 处，全部替换")
        doc = doc.replace(old, new)
        applied += 1
        print(f"  [OK] {desc}")

    with open(HTML, "w", encoding="utf-8", newline="") as f:
        f.write(doc)

    # 校验
    with open(HTML, "r", encoding="utf-8") as f:
        chk = f.read()
    with open(HTML, "rb") as f:
        head = f.read(3)

    print(f"\n应用 {applied}/{len(PATCHES)} 个 patch")
    print(f"文件大小: {os.path.getsize(HTML):,} 字节")
    print(f"QUALITY 存在: {MARKER in chk}")
    print(f"文件头: {head[0]:02X} {head[1]:02X} {head[2]:02X}")
    print("OK")


if __name__ == "__main__":
    main()
