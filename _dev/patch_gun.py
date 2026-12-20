#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""第一人称武器精细化：把"方块堆"改成有圆润轮廓的枪。

1. 新增八棱柱几何 oct（方中带圆，替代 Box 做护木/握把/弹匣）
2. 护木、握把、机匣侧面、弹匣改用更有轮廓的形体
3. 导轨齿变细（原来太粗像积木）
4. 瞄具重做：镜筒 + 镜片 + 发光红点
"""
import os
import shutil
import datetime

ROOT = r"D:\onedrive\Desktop\DuanCengAction"
HTML = os.path.join(ROOT, "app", "src", "main", "assets", "index.html")
BAK = os.path.join(ROOT, "_dev", "backup")
MARK = "/* @GUN-V2 */"

PATCHES = []


def add(desc, old, new):
    PATCHES.append((desc, old, new))


# ---- 1. 八棱柱几何 ----
add(
    "八棱柱几何体",
    "    g.capsuleLow = new THREE.CapsuleGeometry(.5, 1, 2, 6);",
    "    g.capsuleLow = new THREE.CapsuleGeometry(.5, 1, 2, 6);\n"
    "    // 八棱柱：方中带圆，做护木/握把/弹匣比纯 Box 有轮廓\n"
    "    g.oct = new THREE.CylinderGeometry(.5, .5, 1, 8);\n"
    "    g.octTaper = new THREE.CylinderGeometry(.44, .52, 1, 8);",
)

# ---- 2. 枪身主体：机匣加侧面板轮廓 ----
add(
    "机匣轮廓",
    "    const long = id === 'sniper' ? 1.24 : id === 'dmr' ? 1.14 : id === 'shotgun' ? 1.02 : (id === 'smg' || id === 'pdw') ? .6 : 1;\n"
    "    box(metal, 0, .13, .04, .15, .23, .56 * long);\n"
    "    box(poly, 0, -.04, -.1, .16, .19, .44 * long);",
    "    const long = id === 'sniper' ? 1.24 : id === 'dmr' ? 1.14 : id === 'shotgun' ? 1.02 : (id === 'smg' || id === 'pdw') ? .6 : 1;\n"
    "    /* @GUN-V2 */\n"
    "    // 机匣主体：八棱柱做出圆润的上半轮廓（不再是一整块方砖）\n"
    "    const upper = part(shared.geo.oct, metal, g, 0, .13, .04, .152, .56 * long, .152);\n"
    "    upper.rotation.x = Math.PI / 2;\n"
    "    upper.rotation.z = Math.PI / 8;\n"
    "    // 下机匣/弹匣井\n"
    "    box(poly, 0, -.04, -.1, .155, .19, .44 * long);\n"
    "    // 机匣侧面加强筋（细条，制造层次）\n"
    "    if (!LOW) for (const sx of [-1, 1]) box(darkM, sx * .078, .10, .02, .012, .10, .34 * long);",
)

# ---- 3. 导轨齿变细 ----
add(
    "导轨齿变细",
    "      for (let i = 0; i < Math.max(3, Math.floor(7 * long)); i++) box(darkM, 0, .255, -.24 + i * .16, .07, .008, .07);",
    "      for (let i = 0; i < Math.max(3, Math.floor(9 * long)); i++) box(darkM, 0, .253, -.26 + i * .115, .052, .006, .046);",
)

# ---- 4. 护木：八棱柱 ----
add(
    "护木八棱柱",
    "    box(camo, 0, -.02, .42, .14, .21, .52 * long);",
    "    const hand = part(shared.geo.oct, camo, g, 0, -.02, .42, .138, .52 * long, .138);\n"
    "    hand.rotation.x = Math.PI / 2;\n"
    "    hand.rotation.z = Math.PI / 8;\n"
    "    // 护木两侧散热槽\n"
    "    if (!LOW) for (const sx of [-1, 1]) for (let i = 0; i < 3; i++)\n"
    "      box(darkM, sx * .072, -.02 + (i - 1) * .055, .42 + (i - 1) * .12, .010, .030, .085);",
)

# ---- 5. 握把：八棱柱 + 防滑纹 ----
add(
    "握把圆润化",
    "    const gr2 = box(grip, 0, -.2, -.14, .1, .18, .15);\n    gr2.rotation.x = .24;\n    if (!LOW)\n      for (let i = 0; i < 3; i++) box(darkM, 0, -.28 + i * .025, -.1, .09, .012, .12);",
    "    const gr2 = part(shared.geo.oct, grip, g, 0, -.2, -.14, .092, .18, .112);\n"
    "    gr2.rotation.x = .24;\n"
    "    gr2.rotation.y = Math.PI / 8;\n"
    "    // 握把防滑纹\n"
    "    if (!LOW)\n"
    "      for (let i = 0; i < 4; i++) box(darkM, 0, -.275 + i * .022, -.098 - i * .004, .086, .010, .10);",
)

# ---- 6. 弹匣：八棱柱 + 底板 ----
add(
    "弹匣圆润化",
    "      box(poly, 0, -.2, -.24, .1, .3, .16).rotation.x = id === 'sniper' ? .02 : -.1;\n      box(carbon, 0, -.3, -.3, .08, .05, .09);",
    "      const mag2 = part(shared.geo.oct, poly, g, 0, -.2, -.24, .104, .30, .148);\n"
    "      mag2.rotation.x = id === 'sniper' ? .02 : -.1;\n"
    "      mag2.rotation.y = Math.PI / 8;\n"
    "      box(carbon, 0, -.3, -.3, .085, .048, .095);",
)

def main() -> None:
    with open(HTML, "r", encoding="utf-8") as f:
        doc = f.read()

    if MARK in doc:
        print("已应用过武器 v2，跳过")
        return

    os.makedirs(BAK, exist_ok=True)
    stamp = datetime.datetime.now().strftime("%Y%m%d-%H%M%S")
    shutil.copy2(HTML, os.path.join(BAK, f"pre-gun-{stamp}.html"))

    ok = 0
    for desc, old, new in PATCHES:
        if old in doc:
            doc = doc.replace(old, new, 1)
            ok += 1
            print(f"  [OK] {desc}")
        else:
            print(f"  [跳过] 未匹配: {desc}")

    with open(HTML, "w", encoding="utf-8", newline="") as f:
        f.write(doc)

    print(f"\n替换 {ok}/{len(PATCHES)}，文件 {os.path.getsize(HTML):,} 字节")


if __name__ == "__main__":
    main()
