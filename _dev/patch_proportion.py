#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""修正人物比例：头缩小、肩甲收窄、手臂姿势自然化。"""
import os
import shutil
import datetime

ROOT = r"D:\onedrive\Desktop\DuanCengAction"
HTML = os.path.join(ROOT, "app", "src", "main", "assets", "index.html")
BAK = os.path.join(ROOT, "_dev", "backup")

PATCHES = [
    # 头（缩小 ~18%）
    ("头部缩小",
     "    part(shared.geo.sphere, skin, root, 0, 1.70, 0, .195, .225, .195);",
     "    part(shared.geo.sphere, skin, root, 0, 1.715, 0, .158, .182, .158);"),
    # 头盔
    ("头盔缩小",
     "    const helmet = part(shared.geo.sphere, armor, root, 0, 1.745, -.005, .245, .215, .245);\n    helmet.scale.set(.245, .20, .25);",
     "    const helmet = part(shared.geo.sphere, armor, root, 0, 1.755, -.005, .198, .176, .202);\n    helmet.scale.set(.198, .168, .202);"),
    # 头盔前沿
    ("头盔前沿收窄",
     "    part(shared.geo.box, armor, root, 0, 1.80, .155, .30, .045, .16);",
     "    part(shared.geo.box, armor, root, 0, 1.795, .125, .245, .036, .115);"),
    # 束带
    ("头盔束带收窄",
     "    part(shared.geo.box, leather, root, 0, 1.665, 0, .255, .03, .25);",
     "    part(shared.geo.box, leather, root, 0, 1.688, 0, .205, .026, .20);"),
    # 护目镜
    ("护目镜缩小",
     "    part(shared.geo.box, glass, root, 0, 1.735, .175, .27, .085, .05);\n    part(shared.geo.box, armor, root, 0, 1.735, .202, .285, .10, .018);",
     "    part(shared.geo.box, glass, root, 0, 1.742, .139, .218, .068, .042);\n    part(shared.geo.box, armor, root, 0, 1.742, .163, .232, .082, .015);"),
    # 夜视支架
    ("夜视支架缩小",
     "    part(shared.geo.box, metal, root, 0, 1.855, .105, .07, .05, .13);",
     "    part(shared.geo.box, metal, root, 0, 1.845, .085, .055, .04, .10);"),
    # 天线位置跟随
    ("天线位置上移",
     "    const ant = part(shared.geo.cylinder, metal, root, -.13, 1.92, -.06, .007, .30, .007);",
     "    const ant = part(shared.geo.cylinder, metal, root, -.105, 1.915, -.055, .006, .26, .006);"),
    # 耳机
    ("耳机缩小",
     "      part(shared.geo.box, armor, root, sx * .215, 1.715, -.01, .055, .105, .115);\n      const earGlow = part(shared.geo.box, glowMat, root, sx * .222, 1.715, .045, .022, .035, .022);",
     "      part(shared.geo.box, armor, root, sx * .178, 1.722, -.01, .046, .088, .098);\n      const earGlow = part(shared.geo.box, glowMat, root, sx * .184, 1.722, .038, .019, .03, .019);"),
    # 面罩
    ("面罩缩小",
     "    part(shared.geo.box, vest, root, 0, 1.585, .115, .175, .105, .055);",
     "    part(shared.geo.box, vest, root, 0, 1.608, .092, .142, .086, .046);"),
    # 脖子
    ("脖子适配",
     "    part(shared.geo.cylinder, skin, root, 0, 1.545, 0, .062, .09, .062);",
     "    part(shared.geo.cylinder, skin, root, 0, 1.578, 0, .054, .078, .054);"),
    # 肩甲收窄（不再像两个大圆球）
    ("肩甲收窄",
     "      const shoulder = part(shared.geo.sphere, armor, root, sx * .315, 1.44, .005, .135, .105, .155);\n      shoulder.scale.set(.135, .105, .155);",
     "      const shoulder = part(shared.geo.sphere, armor, root, sx * .285, 1.432, .005, .112, .086, .132);\n      shoulder.scale.set(.112, .086, .132);"),
    # 肩灯跟随
    ("肩灯跟随",
     "      const pad = part(shared.geo.box, glowMat, root, sx * .325, 1.475, .055, .045, .018, .07);",
     "      const pad = part(shared.geo.box, glowMat, root, sx * .292, 1.458, .048, .038, .015, .058);"),
    # 手臂：上臂位置内收 + 前倾更自然
    ("上臂姿势",
     "      const upper = part(lowCap, cloth, root, sx * .345, 1.20, .07, .15, .20, .15);\n      upper.rotation.x = -.30;\n      upper.rotation.z = sx * .10;",
     "      const upper = part(lowCap, cloth, root, sx * .268, 1.185, .055, .135, .19, .135);\n      upper.rotation.x = -.55;\n      upper.rotation.z = sx * .07;"),
    # 护肘
    ("护肘跟随",
     "      const elbow = part(shared.geo.sphere, armor, root, sx * .365, 1.045, .175, .075, .065, .075);",
     "      const elbow = part(shared.geo.sphere, armor, root, sx * .282, 1.038, .155, .066, .058, .066);"),
    # 前臂
    ("前臂姿势",
     "      const fore = part(lowCap, cloth, root, sx * .375, .985, .285, .125, .17, .125);\n      fore.rotation.x = -.85;",
     "      const fore = part(lowCap, cloth, root, sx * .288, 1.005, .245, .112, .16, .112);\n      fore.rotation.x = -.95;"),
    # 手套
    ("手套跟随",
     "      const glove = part(shared.geo.box, leather, root, sx * .385, .90, .40, .085, .09, .10);\n      glove.rotation.x = -.7;",
     "      const glove = part(shared.geo.box, leather, root, sx * .292, .948, .322, .076, .082, .092);\n      glove.rotation.x = -.85;"),
    # 指节
    ("指节跟随",
     "      const knuckle = part(shared.geo.box, armor, root, sx * .385, .925, .445, .08, .035, .035);\n      knuckle.rotation.x = -.7;",
     "      const knuckle = part(shared.geo.box, armor, root, sx * .292, .972, .358, .071, .031, .031);\n      knuckle.rotation.x = -.85;"),
]


def main() -> None:
    with open(HTML, "r", encoding="utf-8") as f:
        doc = f.read()

    os.makedirs(BAK, exist_ok=True)
    stamp = datetime.datetime.now().strftime("%Y%m%d-%H%M%S")
    shutil.copy2(HTML, os.path.join(BAK, f"pre-proportion-{stamp}.html"))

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
