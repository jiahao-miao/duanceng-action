#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""瞄具精细化：红点/全息镜改成"镜框 + 玻璃镜片 + 发光点芯"结构。

原来红点镜就是一个实心方块 + 一个发光面，完全没有"镜"的感觉。
改成：
  - 四条边框围出镜框（中间镂空）
  - 半透明发光镜片
  - 中心红点（更小更亮）
  - 底部支架 + 调节旋钮
"""
import os
import shutil
import datetime

ROOT = r"D:\onedrive\Desktop\DuanCengAction"
HTML = os.path.join(ROOT, "app", "src", "main", "assets", "index.html")
BAK = os.path.join(ROOT, "_dev", "backup")
MARK = "/* @OPTIC-V2 */"

OLD_REFLEX = """    } else if (opt === 'reflex') {
      box(darkM, 0, .32, -.16, .1, .08, .12);
      const rg = box(cell, 0, .34, -.16, .07, .06, .02);
      rg.castShadow = false;
      box(metal, 0, .3, -.16, .04, .03, .06);
    } else if (opt === 'holo') {
      box(darkM, 0, .32, -.16, .11, .09, .14);
      box(accent, 0, .34, -.16, .08, .06, .02);
      const hg = box(cell, 0, .35, -.16, .06, .05, .015);
      hg.castShadow = false;
      box(metal, 0, .3, -.16, .04, .03, .07);
    } else {"""

NEW_REFLEX = """    } else if (opt === 'reflex') {
      /* @OPTIC-V2 */
      // 镜框（四条边围出中空）
      box(darkM, 0, .375, -.16, .105, .014, .135);   // 上框
      box(darkM, 0, .272, -.16, .105, .014, .135);   // 下框
      box(darkM, -.052, .324, -.16, .014, .092, .135); // 左框
      box(darkM, .052, .324, -.16, .014, .092, .135);  // 右框
      // 半透明发光镜片
      const lensR = box(basic(0x5fd4f0, .30, true), 0, .324, -.161, .090, .078, .006);
      lensR.castShadow = false;
      // 中心红点
      const dotR = box(cell, 0, .324, -.166, .013, .013, .004);
      dotR.castShadow = false;
      // 支架 + 调节旋钮
      box(metal, 0, .268, -.16, .038, .055, .075);
      part(shared.geo.oct, metal, g, .046, .324, -.16, .016, .026, .026).rotation.z = Math.PI / 2;
    } else if (opt === 'holo') {
      // 全息：更宽的方形镜框 + 蓝绿色全息面
      box(darkM, 0, .392, -.16, .118, .015, .15);
      box(darkM, 0, .258, -.16, .118, .015, .15);
      box(darkM, -.058, .325, -.16, .015, .148, .15);
      box(darkM, .058, .325, -.16, .015, .148, .15);
      const lensH = box(basic(0x46e0c0, .26, true), 0, .325, -.161, .104, .134, .006);
      lensH.castShadow = false;
      // 全息准星（十字）
      const hg = box(cell, 0, .325, -.167, .010, .070, .004);
      hg.castShadow = false;
      const hg2 = box(cell, 0, .325, -.167, .056, .008, .004);
      hg2.castShadow = false;
      box(metal, 0, .245, -.16, .042, .05, .08);
      part(shared.geo.oct, metal, g, .052, .325, -.16, .017, .028, .028).rotation.z = Math.PI / 2;
    } else {"""


def main() -> None:
    with open(HTML, "r", encoding="utf-8") as f:
        doc = f.read()

    if MARK in doc:
        print("已应用过瞄具 v2，跳过")
        return
    if OLD_REFLEX not in doc:
        raise SystemExit("找不到 reflex/holo 分支原文")

    os.makedirs(BAK, exist_ok=True)
    stamp = datetime.datetime.now().strftime("%Y%m%d-%H%M%S")
    shutil.copy2(HTML, os.path.join(BAK, f"pre-optic-{stamp}.html"))

    doc = doc.replace(OLD_REFLEX, NEW_REFLEX, 1)

    with open(HTML, "w", encoding="utf-8", newline="") as f:
        f.write(doc)

    print(f"瞄具已重做，文件 {os.path.getsize(HTML):,} 字节")
    print(f"标记: {MARK in doc}")


if __name__ == "__main__":
    main()
