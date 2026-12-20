#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""人物动画增强：身体重心起伏 + 左右侧倾。

原理：把合并后的静态身体收进 body 组，动画时整体做
  - position.y 上下起伏（跑步重心）
  - rotation.z 左右摇摆
腿仍然各自摆动（原有逻辑不变）。

只增加 1 个 Group，不增加 draw call。
"""
import os
import shutil
import datetime

ROOT = r"D:\onedrive\Desktop\DuanCengAction"
HTML = os.path.join(ROOT, "app", "src", "main", "assets", "index.html")
BAK = os.path.join(ROOT, "_dev", "backup")
MARK = "/* @ANIM-V2 */"

# ---- 1. createSoldier：静态身体收进 body 组 ----
OLD_BODY = """    root.userData.legs = legs;
    root.userData.gun = gun;
    root.userData.marker = marker;
    return root;
  }"""

NEW_BODY = """    /* @ANIM-V2 */
    // 合并后的静态身体收进 body 组：动画时可整体起伏/侧倾，不影响腿的独立摆动
    const bodyGroup = new THREE.Group();
    for (const c of [...root.children]) {
      if (c.isMesh) bodyGroup.add(c);
    }
    root.add(bodyGroup);

    root.userData.legs = legs;
    root.userData.body = bodyGroup;
    root.userData.gun = gun;
    root.userData.marker = marker;
    return root;
  }"""

# ---- 2. 僵尸分支动画 ----
OLD_Z = """      const swing = bot.moving ? Math.sin(matchTime * 12 + bot.phase) * .7 : 0;
      if (bot.root.userData.legs) {
        bot.root.userData.legs[0].rotation.x = swing;
        bot.root.userData.legs[1].rotation.x = -swing;
      }
      return;"""

NEW_Z = """      const swing = bot.moving ? Math.sin(matchTime * 12 + bot.phase) * .7 : 0;
      if (bot.root.userData.legs) {
        bot.root.userData.legs[0].rotation.x = swing;
        bot.root.userData.legs[1].rotation.x = -swing;
      }
      // 身体重心起伏 + 摇摆（僵尸步子更晃）
      if (bot.root.userData.body) {
        const bd = bot.root.userData.body, ph = matchTime * 12 + bot.phase;
        if (bot.moving) {
          bd.position.y = Math.abs(Math.sin(ph)) * .06;
          bd.rotation.z = Math.sin(ph) * .07;
        } else {
          bd.position.y *= .85;
          bd.rotation.z *= .85;
        }
      }
      return;"""

# ---- 3. 普通 bot 分支动画 ----
OLD_B = """      const swing = bot.moving ? Math.sin(matchTime * 9 + bot.phase) * .55 : 0;
      bot.root.userData.legs[0].rotation.x = swing;
      bot.root.userData.legs[1].rotation.x = -swing;"""

NEW_B = """      const swing = bot.moving ? Math.sin(matchTime * 9 + bot.phase) * .55 : 0;
      bot.root.userData.legs[0].rotation.x = swing;
      bot.root.userData.legs[1].rotation.x = -swing;
      // 身体重心起伏 + 左右侧倾（跑步时最像活人的一笔）
      if (bot.root.userData.body) {
        const bd = bot.root.userData.body, ph = matchTime * 9 + bot.phase;
        if (bot.moving) {
          bd.position.y = Math.abs(Math.sin(ph)) * .05;
          bd.rotation.z = Math.sin(ph) * .028;
        } else {
          // 静止时缓慢呼吸起伏
          bd.position.y = Math.sin(matchTime * 1.6 + bot.phase) * .008;
          bd.rotation.z *= .9;
        }
      }"""


def main() -> None:
    with open(HTML, "r", encoding="utf-8") as f:
        doc = f.read()

    if MARK in doc:
        print("已应用过动画 v2，跳过")
        return

    os.makedirs(BAK, exist_ok=True)
    stamp = datetime.datetime.now().strftime("%Y%m%d-%H%M%S")
    shutil.copy2(HTML, os.path.join(BAK, f"pre-anim-{stamp}.html"))

    ok = 0
    for desc, old, new in [
        ("body 分组", OLD_BODY, NEW_BODY),
        ("僵尸动画", OLD_Z, NEW_Z),
        ("普通 bot 动画", OLD_B, NEW_B),
    ]:
        if old in doc:
            doc = doc.replace(old, new, 1)
            ok += 1
            print(f"  [OK] {desc}")
        else:
            print(f"  [跳过] 未匹配: {desc}")

    with open(HTML, "w", encoding="utf-8", newline="") as f:
        f.write(doc)

    print(f"\n替换 {ok}/3，文件 {os.path.getsize(HTML):,} 字节")


if __name__ == "__main__":
    main()
