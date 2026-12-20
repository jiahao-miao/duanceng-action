#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""v2.0 对照图：v1.7 vs v2.0、电影级档位、设置面板等。"""
import os
from PIL import Image, ImageDraw, ImageFont

ROOT = r"D:\onedrive\Desktop\DuanCengAction"
WORK = r"D:\AndroidProjects\_compare2"
SHOTS = r"D:\AndroidProjects\_v2-shots"
OUT = os.path.join(ROOT, "_dev", "compare-out-v2")
os.makedirs(OUT, exist_ok=True)

try:
    F_TITLE = ImageFont.truetype("C:/Windows/Fonts/msyhbd.ttc", 34)
    F_LABEL = ImageFont.truetype("C:/Windows/Fonts/msyhbd.ttc", 26)
except Exception:
    F_TITLE = F_LABEL = ImageFont.load_default()

BG = (10, 13, 18)
LIME = (214, 255, 100)
GREY = (150, 160, 172)


def load(p):
    return Image.open(p).convert("RGB")


def side_by_side(before, after, blabel, alabel, title, out_name, target_w=880, gap=18, header=96):
    bh = int(before.height * target_w / before.width)
    ah = int(after.height * target_w / after.width)
    W = target_w * 2 + gap * 3
    H = header + 46 + max(bh, ah) + 22
    out = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(out)
    d.text((gap, 22), title, font=F_TITLE, fill=(238, 243, 232))
    d.line([(gap, header - 12), (W - gap, header - 12)], fill=(46, 54, 44), width=1)
    d.text((gap * 2, header + 4), blabel, font=F_LABEL, fill=GREY)
    d.text((target_w + gap * 2, header + 4), alabel, font=F_LABEL, fill=LIME)
    y0 = header + 46
    out.paste(before.resize((target_w, bh), Image.LANCZOS), (gap, y0))
    out.paste(after.resize((target_w, ah), Image.LANCZOS), (target_w + gap * 2, y0))
    d.rectangle([gap, y0, gap + target_w - 1, y0 + bh - 1], outline=(60, 66, 58), width=2)
    d.rectangle([target_w + gap * 2, y0, target_w + gap * 2 + target_w - 1, y0 + ah - 1], outline=LIME, width=2)
    p = os.path.join(OUT, out_name)
    out.save(p, "PNG", optimize=True)
    print(f"  {out_name}  {out.size}  {os.path.getsize(p)/1024:.0f} KB")


def full_width(img, title, out_name, target_w=1800, header=110):
    h = int(img.height * target_w / img.width)
    out = Image.new("RGB", (target_w + 36, header + h + 18), BG)
    d = ImageDraw.Draw(out)
    d.text((18, 18), title, font=F_TITLE, fill=(238, 243, 232))
    out.paste(img.resize((target_w, h), Image.LANCZOS), (18, header))
    p = os.path.join(OUT, out_name)
    out.save(p, "PNG", optimize=True)
    print(f"  {out_name}  {out.size}  {os.path.getsize(p)/1024:.0f} KB")


def main():
    v17 = load(os.path.join(WORK, "v17-q3.png"))
    v20q4 = load(os.path.join(WORK, "v20-q4.png"))
    v20q3 = load(os.path.join(WORK, "v20-q3.png"))

    # 1. v1.7 vs v2.0 电影级
    side_by_side(v17, v20q4, "v1.7 · 极致档", "v2.0 · 电影级", "版本对比：v1.7 → v2.0（同场景同参数）",
                 "01-v17-vs-v20.png")
    # 2. v2.0 内：极致档 vs 电影级
    side_by_side(v20q3, v20q4, "v2.0 · 极致档（Q3）", "v2.0 · 电影级（Q4）", "电影级档位：新增 SSAO + SSR + 增强 AA",
                 "02-v20-q3-vs-q4.png")
    # 3. 设置面板五档（真机截图）
    full_width(load(os.path.join(SHOTS, "settings-5tier.png")), "设置面板：新增第 5 档「电影级」", "03-设置五档.png")
    # 4. 真机 v2.0 电影级
    full_width(load(os.path.join(SHOTS, "apk-v2-final-cinematic.png")), "真机 v2.0 电影级（34 FPS）", "04-真机v2电影级.png")
    # 5. 单文件 HTML q4
    sf = os.path.join(SHOTS, "singlefile-v2-q4.png")
    if os.path.isfile(sf):
        full_width(load(sf), "单文件 HTML v2.0（双击即玩，贴图内嵌）", "05-单文件v2.png")

    print("\n全部 v2.0 对照图完成")


if __name__ == "__main__":
    main()
