#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""《断层行动》v2.2 扩展模式修复补丁（幂等 marker: @V22-MODES）。

修复：
1) killconfirmed：modes.js 按 victim.team 给狗牌上色（team0=蓝 0x78c8ff，
   team1=红 0xff655f），但 bots.js 的 team1 bot 原来只找红牌，于是会冲向
   己方阵亡牌执行 onPick(bot) → denied++，既不得分也把玩家可捡的敌牌吃掉。
   现改为 team1 bot 只找蓝牌（team0 阵亡牌），捡到后按 modes.js 约定
   scores[1] +1。
2) ffa：checkEnd 在击杀达 25 的同一帧直接结束，结算面板读取的 scores 可能
   还停留在上一帧（例如 25 杀结算显示 24）。checkEnd 入口先同步最终比分。

只改 app/src/main/assets/index.html；修改前备份到 _dev/backup/。
重复运行检测到 @V22-MODES 直接跳过，不会重复写入。
"""
import datetime
import pathlib
import shutil
import sys

ROOT = pathlib.Path(r"D:\onedrive\Desktop\DuanCengAction")
INDEX = ROOT / "app" / "src" / "main" / "assets" / "index.html"
BACKUP_DIR = ROOT / "_dev" / "backup"
MARKER = "@V22-MODES"

REPLACEMENTS = [
    (
        "bots.js：killconfirmed 目标注释（红牌 → 蓝牌）",
        " *   - killconfirmed：无战斗目标时优先走向最近的「红牌」（label 含“狗牌” && color\n"
        " *     0xff655f，即玩家方阵亡牌），1.6m 内调牌条目的 onPick(bot)（modes.js 按拾取者加分\n",
        " *   - killconfirmed：无战斗目标时优先走向最近的「蓝牌」（label 含“狗牌” && color\n"
        " *     0x78c8ff，即 player/team0 方阵亡牌；@V22-MODES），1.6m 内调牌条目的 onPick(bot)（modes.js 按拾取者加分\n",
    ),
    (
        "bots.js：pickModeObjective 注释",
        "   * killconfirmed：最近的「红牌」（玩家方阵亡牌：label 含“狗牌”且 color 0xff655f）。\n",
        "   * killconfirmed：最近的「蓝牌」（team0/玩家方阵亡牌：label 含“狗牌”且 color 0x78c8ff）。\n"
        "   * @V22-MODES：modes.js 中 victim.team===0 → 蓝 0x78c8ff，victim.team===1 → 红 0xff655f；\n"
        "   * 只有 team1 bot 去捡 team0 蓝牌，onPick(bot) 才会执行 scores[1]++。\n",
    ),
    (
        "bots.js：team1 拾牌颜色过滤（核心修复）",
        "          if (!p || p.type !== 'custom' || p.color !== 0xff655f) continue;\n",
        "          /* @V22-MODES：team1 bot 捡 team0 蓝牌给敌方 +1；不能再捡红牌（那会 denied 自己的敌牌）。 */\n"
        "          if (!p || p.type !== 'custom' || p.color !== 0x78c8ff) continue;\n",
    ),
    (
        "modes.js：FFA checkEnd 同步最终比分（核心修复）",
        "    onUpdate: function () { ffaUpdate(); },\n"
        "    checkEnd: function () {\n"
        "      var p = GAME.player;\n"
        "      if (!p) return undefined;\n"
        "      if (p.kills >= FFA_TARGET) return 0;\n",
        "    onUpdate: function () { ffaUpdate(); },\n"
        "    checkEnd: function () {\n"
        "      ffaSyncScores(); /* @V22-MODES: 致命击杀同帧结束也把最终比分写回结算面板 */\n"
        "      var p = GAME.player;\n"
        "      if (!p) return undefined;\n"
        "      if (p.kills >= FFA_TARGET) return 0;\n",
    ),
]


def main() -> int:
    if not INDEX.is_file():
        print(f"[ERR] 找不到 {INDEX}")
        return 2
    with INDEX.open("r", encoding="utf-8", newline="") as f:
        text = f.read()
    if MARKER in text:
        print(f"[SKIP] 已含 {MARKER}，补丁已应用，不重复修改。")
        return 0

    missing = []
    updated = text
    for name, old, new in REPLACEMENTS:
        count = updated.count(old)
        if count != 1:
            missing.append((name, count))
            continue
        updated = updated.replace(old, new, 1)
        print(f"[OK] {name}")
    if missing:
        for name, count in missing:
            print(f"[FAIL] {name}: 匹配次数={count}，源码可能又被并发改动；未写入任何内容。")
        return 1

    BACKUP_DIR.mkdir(parents=True, exist_ok=True)
    stamp = datetime.datetime.now().strftime("%Y%m%d-%H%M%S")
    backup = BACKUP_DIR / f"index-pre-v22-modes-{stamp}.html"
    n = 1
    while backup.exists():
        backup = BACKUP_DIR / f"index-pre-v22-modes-{stamp}-{n}.html"
        n += 1
    shutil.copy2(INDEX, backup)
    with INDEX.open("w", encoding="utf-8", newline="") as f:
        f.write(updated)
    print(f"[DONE] 已备份：{backup}")
    print(f"[DONE] 已应用 {len(REPLACEMENTS)} 处修复，marker={MARKER}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
