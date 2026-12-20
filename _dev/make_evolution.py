#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""生成版本进化的前后对照图（给玩家看）。"""
import os
from PIL import Image, ImageDraw, ImageFont

ROOT = r"D:\onedrive\Desktop\DuanCengAction"
WORK = r"D:\AndroidProjects\_compare"
OUT = os.path.join(ROOT, "_dev", "compare-out")
os.makedirs(OUT, exist_ok=True)
os.makedirs(WORK, exist_ok=True)

try:
    F_TITLE = ImageFont.truetype("C:/Windows/Fonts/msyhbd.ttc", 34)
    F_LABEL = ImageFont.truetype("C:/Windows/Fonts/msyhbd.ttc", 26)
    F_SMALL = ImageFont.truetype("C:/Windows/Fonts/msyh.ttc", 17)
except Exception:
    F_TITLE = F_LABEL = F_SMALL = ImageFont.load_default()

BG = (10, 13, 18)
LIME = (214, 255, 100)
ORANGE = (245, 166, 35)
GREY = (120, 132, 146)


def load(p):
    return Image.open(p).convert("RGB")


def crop_fit(im, box, target_w):
    """按比例裁剪后缩放到目标宽度"""
    c = im.crop(box)
    r = target_w / c.width
    return c.resize((target_w, max(1, int(c.height * r))), Image.LANCZOS)


def side_by_side(before_img, after_img, before_label, after_label, title, out_name,
                 target_w=900, gap=18, header=96):
    """左右并排对照"""
    bh = int(before_img.height * target_w / before_img.width)
    ah = int(after_img.height * target_w / after_img.width)
    body_h = max(bh, ah)
    W = target_w * 2 + gap * 3
    H = header + 46 + body_h + 22
    out = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(out)

    # 标题
    d.text((gap, 22), title, font=F_TITLE, fill=(238, 243, 232))
    d.line([(gap, header - 12), (W - gap, header - 12)], fill=(46, 54, 44), width=1)

    # 左右标签
    d.text((gap * 2, header + 4), before_label, font=F_LABEL, fill=(150, 160, 172))
    d.text((target_w + gap * 2, header + 4), after_label, font=F_LABEL, fill=LIME)

    y0 = header + 46
    out.paste(before_img.resize((target_w, bh), Image.LANCZOS), (gap, y0))
    out.paste(after_img.resize((target_w, ah), Image.LANCZOS), (target_w + gap * 2, y0))

    # 边框
    d.rectangle([gap, y0, gap + target_w - 1, y0 + bh - 1], outline=(60, 66, 58), width=2)
    d.rectangle([target_w + gap * 2, y0, target_w + gap * 2 + target_w - 1, y0 + ah - 1],
                outline=(214, 255, 100), width=2)

    p = os.path.join(OUT, out_name)
    out.save(p, "PNG", optimize=True)
    print(f"  {out_name}  {out.size}  {os.path.getsize(p)/1024:.0f} KB")
    return p


def main():
    # ---------- 1. 比赛画面全景 ----------
    before = load(r"D:\deh工作区\断层行动-截图-战斗.png")   # 原始真机
    after = load(os.path.join(ROOT, "_dev", "shots", "v4", "apk-v5.png"))  # 当前真机
    side_by_side(before, after,
                 "修改前 · 原始移植版", "现在 · v1.7",
                 "比赛画面：画质、光影、贴图、人物、武器全面重做",
                 "01-比赛画面.png", target_w=880)

    # ---------- 2. 人物模型特写 ----------
    # 修改前：从原始比赛截图裁人物（左侧）
    b2 = load(r"D:\deh工作区\断层行动-截图-战斗.png")
    W, H = b2.size
    before_soldier = crop_fit(b2, (int(W * 0.13), int(H * 0.22), int(W * 0.42), int(H * 0.72)), 880)
    # 现在：新模型特写
    after_soldier = load(os.path.join(ROOT, "_dev", "shots", "v2", "soldier-v4-zoom.png"))
    side_by_side(before_soldier, after_soldier,
                 "修改前 · 方块拼接", "现在 · 胶囊体 + 战术装备",
                 "人物模型：从「几个方块」到分层特战兵",
                 "02-人物模型.png", target_w=880)

    # ---------- 3. 武器特写 ----------
    b3 = load(r"D:\deh工作区\断层行动-截图-战斗.png")
    W3, H3 = b3.size
    before_gun = crop_fit(b3, (int(W3 * 0.50), int(H3 * 0.55), int(W3 * 0.92), int(H3 * 0.98)), 880)
    after_gun = load(os.path.join(ROOT, "_dev", "shots", "v3", "gun-v2-zoom.png"))
    side_by_side(before_gun, after_gun,
                 "修改前 · 方块堆叠", "现在 · 八棱柱 + 镜框镜片",
                 "第一人称武器：轮廓、导轨、瞄具全部重做",
                 "03-武器模型.png", target_w=880)

    # ---------- 4. 画质档位对照 ----------
    q0 = load(os.path.join(ROOT, "_dev", "shots", "quality", "cmp-q0.png"))
    q3 = load(os.path.join(ROOT, "_dev", "shots", "quality", "cmp-q3.png"))
    side_by_side(q0, q3,
                 "流畅档（无抗锯齿/无阴影）", "极致档（FXAA+Bloom+阴影+调色）",
                 "画质四档系统：同一场景的画质差异",
                 "04-画质档位.png", target_w=880)

    # ---------- 5. 大厅 ----------
    lb = load(os.path.join(WORK, "lobby-before.png"))
    la = load(os.path.join(WORK, "lobby-after.png"))
    side_by_side(lb, la,
                 "修改前 · 4 个死按钮", "现在 · 全部接通 + 商店/活动/排行",
                 "大厅：左侧导航从装饰变成真正可用的系统",
                 "05-大厅.png", target_w=880)

    print("\n全部对照图生成完毕")
    for f in sorted(os.listdir(OUT)):
        if f.endswith(".png"):
            print("  ", f, f"{os.path.getsize(os.path.join(OUT, f))/1024:.0f} KB")


if __name__ == "__main__":
    main()
