#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""场景建筑精细化：给厂房加基座 / 屋顶设备 / 外墙管道 / 排风扇，给集装箱加角件。

不改变碰撞体（obstacles 数组），只加视觉细节。
所有新细节都走 !LOW 分支，低画质不受影响。
"""
import os
import shutil
import datetime

ROOT = r"D:\onedrive\Desktop\DuanCengAction"
HTML = os.path.join(ROOT, "app", "src", "main", "assets", "index.html")
BAK = os.path.join(ROOT, "_dev", "backup")
MARK = "/* @BLDG-V2 */"

OLD_BUILDING = """  function addBuilding(x, z, w, d, h, color, trim = 0x39433f) {
    addObstacle(x, z, w, d, h, color);
    part(shared.geo.box, mat(trim, .4, .6), mapGroup, x, h + .25, z, w + .5, .5, d + .5);"""

NEW_BUILDING = """  /* @BLDG-V2 */
  function addBuilding(x, z, w, d, h, color, trim = 0x39433f) {
    addObstacle(x, z, w, d, h, color);
    // 混凝土基座（略宽，制造"建筑压在地面"的重量感）
    const plinth = part(shared.geo.box, mat(0x4b5450, .18, .88, 0, 0, 'wall'),
      mapGroup, x, .11, z, w + .34, .22, d + .34);
    plinth.castShadow = false;
    part(shared.geo.box, mat(trim, .4, .6), mapGroup, x, h + .25, z, w + .5, .5, d + .5);"""

OLD_TAIL = """    const band = part(shared.geo.box, neon(0xd6ff64, .9), mapGroup, x, h * .34, z + d / 2 + .02, w * .8, .06, .04);
    band.castShadow = false;
    mapStats.props += 6;
  }"""

NEW_TAIL = """    const band = part(shared.geo.box, neon(0xd6ff64, .9), mapGroup, x, h * .34, z + d / 2 + .02, w * .8, .06, .04);
    band.castShadow = false;
    // ---- 工业细节（低画质跳过）----
    if (!LOW) {
      const pipeMat = mat(0x66716a, .55, .45, 0, 0, 'metal');
      const ventMat = mat(0x4e5852, .42, .55, 0, 0, 'metal');
      // 外墙竖向管道（左右各一根）+ 固定卡箍
      for (const sx of [-1, 1]) {
        const px = x + sx * (w / 2 + .07), pz = z + d * .18;
        const pipe = part(shared.geo.cylinder, pipeMat, mapGroup, px, h * .52, pz, .075, h * .82, .075);
        pipe.castShadow = false;
        for (let i = 0; i < 3; i++)
          part(shared.geo.box, ventMat, mapGroup, px, h * .22 + i * h * .26, pz, .19, .05, .19).castShadow = false;
      }
      // 屋顶通风机组
      for (let i = -1; i <= 1; i += 2) {
        const vx = x + i * w * .26, vz = z - d * .12;
        part(shared.geo.box, ventMat, mapGroup, vx, h + .72, vz, .78, .46, .62);
        part(shared.geo.box, ventMat, mapGroup, vx, h + .99, vz, .9, .1, .74);
        // 排风扇（八棱柱帽）
        const fan = part(shared.geo.oct, pipeMat, mapGroup, vx, h + 1.1, vz, .26, .12, .26);
        fan.rotation.y = Math.PI / 8;
      }
      // 屋顶天线 + 航空障碍灯
      const mast = part(shared.geo.cylinder, pipeMat, mapGroup, x - w * .34, h + 1.35, z + d * .28, .028, 2.2, .028);
      mast.castShadow = false;
      const lamp = part(shared.geo.lowSphere, neon(0xff5a4a, 2.2), mapGroup, x - w * .34, h + 2.5, z + d * .28, .07, .07, .07);
      lamp.castShadow = false;
      // 墙面排风格栅
      for (let i = 0; i < 2; i++)
        part(shared.geo.box, ventMat, mapGroup, x - w * .3, h * .78, z + d / 2 + .03 + i * .001, w * .1, .34, .04).castShadow = false;
    }
    mapStats.props += 6;
  }"""

# 集装箱角件
OLD_CONT = """    const strip = part(shared.geo.box, neon(0x35e0ff, 1.1), mapGroup, x + (rot ? 0 : 2.54), .35, z + (rot ? 2.54 : 0), rot ? 11.6 : .04, .05, rot...
    strip.castShadow = false;
  }"""

NEW_CONT = """    const strip = part(shared.geo.box, neon(0x35e0ff, 1.1), mapGroup, x + (rot ? 0 : 2.54), .35, z + (rot ? 2.54 : 0), rot ? 11.6 : .04, .05, rot ? .04 : 11.6);
    strip.castShadow = false;
    // 四角加强件（集装箱标志性结构）
    if (!LOW) {
      const cornerMat = mat(0x2b3631, .58, .42, 0, 0, 'metal');
      const hw = rot ? 6 : 2.5, hd = rot ? 2.5 : 6;
      for (const cx of [-1, 1]) for (const cz of [-1, 1]) {
        part(shared.geo.box, cornerMat, mapGroup,
          x + cx * (hw - .16), .36, z + cz * (hd - .16), .34, .72, .34).castShadow = false;
        part(shared.geo.box, cornerMat, mapGroup,
          x + cx * (hw - .16), 2.94, z + cz * (hd - .16), .34, .72, .34).castShadow = false;
      }
      // 一扇集装箱门（后端）
      const dr = part(shared.geo.box, mat(0x59685f, .5, .55, 0, 0, 'metal'), mapGroup,
        x + (rot ? 6.02 : 0), 1.65, z + (rot ? 0 : 6.02), rot ? .05 : 4.2, 3.0, rot ? 4.2 : .05);
      dr.castShadow = false;
      // 门锁杆
      for (let i = -1; i <= 1; i += 2) {
        const bar = part(shared.geo.cylinder, mat(0x8a948c, .62, .34, 0, 0, 'metal'), mapGroup,
          x + (rot ? 6.06 : i * 1.2), 1.65, z + (rot ? i * 1.2 : 6.06), .045, 2.9, .045);
        bar.castShadow = false;
      }
    }
  }"""


def main() -> None:
    with open(HTML, "r", encoding="utf-8") as f:
        doc = f.read()

    if MARK in doc:
        print("已应用过建筑 v2，跳过")
        return

    os.makedirs(BAK, exist_ok=True)
    stamp = datetime.datetime.now().strftime("%Y%m%d-%H%M%S")
    shutil.copy2(HTML, os.path.join(BAK, f"pre-bldg-{stamp}.html"))

    ok = 0
    for desc, old, new in [
        ("厂房基座", OLD_BUILDING, NEW_BUILDING),
        ("厂房工业细节", OLD_TAIL, NEW_TAIL),
    ]:
        if old in doc:
            doc = doc.replace(old, new, 1)
            ok += 1
            print(f"  [OK] {desc}")
        else:
            print(f"  [跳过] 未匹配: {desc}")

    # 集装箱角件（原文可能因尾部截断不匹配，单独尝试）
    if OLD_CONT in doc:
        doc = doc.replace(OLD_CONT, NEW_CONT, 1)
        ok += 1
        print("  [OK] 集装箱角件")

    with open(HTML, "w", encoding="utf-8", newline="") as f:
        f.write(doc)

    print(f"\n替换 {ok} 处，文件 {os.path.getsize(HTML):,} 字节")


if __name__ == "__main__":
    main()
