#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""建筑轮廓升级：打破"一根方柱"的观感。

加：
  - 顶部阶梯体（第二层体量）
  - 正面门廊雨棚 + 支撑柱
  - 墙面横向分缝（层间线）
  - 屋顶女儿墙
全部是视觉件，不影响 obstacles 碰撞。
"""
import os
import shutil
import datetime

ROOT = r"D:\onedrive\Desktop\DuanCengAction"
HTML = os.path.join(ROOT, "app", "src", "main", "assets", "index.html")
BAK = os.path.join(ROOT, "_dev", "backup")
MARK = "/* @BLDG-V3 */"

OLD = """    // 墙面排风格栅
      for (let i = 0; i < 2; i++)
        part(shared.geo.box, ventMat, mapGroup, x - w * .3, h * .78, z + d / 2 + .03 + i * .001, w * .1, .34, .04).castShadow = false;
    }"""

NEW = """    // 墙面排风格栅
      for (let i = 0; i < 2; i++)
        part(shared.geo.box, ventMat, mapGroup, x - w * .3, h * .78, z + d / 2 + .03 + i * .001, w * .1, .34, .04).castShadow = false;

      /* @BLDG-V3 */
      // ---- 打破单一长方体轮廓 ----
      const trimMat = mat(trim, .42, .58);
      // 1) 屋顶女儿墙（四周薄矮墙，厂房味更足）
      const parapetH = .42;
      part(shared.geo.box, trimMat, mapGroup, x, h + .5 + parapetH / 2, z + d / 2 - .12, w + .5, parapetH, .16).castShadow = false;
      part(shared.geo.box, trimMat, mapGroup, x, h + .5 + parapetH / 2, z - d / 2 + .12, w + .5, parapetH, .16).castShadow = false;
      for (const sx of [-1, 1])
        part(shared.geo.box, trimMat, mapGroup, x + sx * (w / 2 - .12), h + .5 + parapetH / 2, z, .16, parapetH, d + .5).castShadow = false;

      // 2) 第二层体量（顶部阶梯，只在高建筑上加）
      if (h > 4.5) {
        const tw = w * .44, td = d * .40, th = .55;
        const tier = part(shared.geo.box, mat(color, .15, .85, 0, 0, 'wall'),
          mapGroup, x - w * .16, h + .5 + th / 2, z - d * .14, tw, th, td);
        tier.castShadow = true;
        // 阶梯上的小设备箱
        part(shared.geo.box, ventMat, mapGroup, x - w * .16, h + .5 + th + .18, z - d * .14, .38, .36, .32).castShadow = false;
        // 女儿墙内侧的小窗
        part(shared.geo.box, basic(0x24403f, .55, false), mapGroup,
          x - w * .16, h + .5 + th * .55, z - d * .14 + td / 2 + .02, .5, .18, .02).castShadow = false;
      }

      // 3) 正面门廊雨棚 + 支撑柱（制造"入口"的层次）
      if (w > 6) {
        const cw = Math.min(w * .46, 5.2), cd = 1.15, cy = 3.05;
        const canopy = part(shared.geo.box, trimMat, mapGroup, x, cy, z + d / 2 + cd / 2, cw, .14, cd);
        canopy.castShadow = true;
        // 雨棚下的暖光灯带
        const strip2 = part(shared.geo.box, neon(0xffc46a, 1.5), mapGroup,
          x, cy - .09, z + d / 2 + cd - .06, cw * .82, .035, .05);
        strip2.castShadow = false;
        // 两根支撑柱
        for (const sx of [-1, 1])
          part(shared.geo.cylinder, mat(0x6a746d, .55, .45, 0, 0, 'metal'), mapGroup,
            x + sx * cw * .42, cy / 2, z + d / 2 + cd - .12, .085, cy, .085).castShadow = false;
      }

      // 4) 墙面横向分缝（层间线，让大墙面不空）
      for (let i = 1; i <= 2; i++) {
        const ly = h * (i / 3);
        part(shared.geo.box, mat(0x39443f, .3, .7), mapGroup,
          x, ly, z + d / 2 + .022, w * .96, .045, .03).castShadow = false;
      }

      // 5) 墙面企业标识牌
      part(shared.geo.box, basic(0xb9c4ad, .85, false), mapGroup,
        x + w * .26, h * .7, z + d / 2 + .026, w * .14, .34, .02).castShadow = false;
    }"""


def main() -> None:
    with open(HTML, "r", encoding="utf-8") as f:
        doc = f.read()

    if MARK in doc:
        print("已应用过建筑 v3，跳过")
        return
    if OLD not in doc:
        raise SystemExit("找不到 addBuilding 尾部原文")

    os.makedirs(BAK, exist_ok=True)
    stamp = datetime.datetime.now().strftime("%Y%m%d-%H%M%S")
    shutil.copy2(HTML, os.path.join(BAK, f"pre-bldg3-{stamp}.html"))

    doc = doc.replace(OLD, NEW, 1)
    with open(HTML, "w", encoding="utf-8", newline="") as f:
        f.write(doc)

    print(f"建筑轮廓升级已应用，文件 {os.path.getsize(HTML):,} 字节")


if __name__ == "__main__":
    main()
