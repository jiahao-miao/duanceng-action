#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""把下载的 Poly Haven 贴图（CC0）处理成游戏用的小尺寸贴图。

- 统一 512x512（高档用 1024 会另存）
- 轻微色调统一，避免和游戏美术风格冲突
- 输出 JPEG q82，控制在每张 60-110 KB
写入 app/src/main/assets/ 扁平命名（tex_*.jpg），
这样不用改 MainActivity 的资产拦截逻辑。
"""
import os
import glob
from PIL import Image, ImageEnhance, ImageFilter, ImageFile
ImageFile.LOAD_TRUNCATED_IMAGES = True

ROOT = r"D:\onedrive\Desktop\DuanCengAction"
SRC = os.path.join(ROOT, "_dev", "tex-test")
DST = os.path.join(ROOT, "app", "src", "main", "assets")

# 源文件 -> 输出名
MAP = {
    "concrete_wall_008": "tex_wall",        # 通用混凝土墙
    "concrete_wall_004": "tex_wall2",       # 备用混凝土
    "concrete_floor_02": "tex_floor",       # 室内地面
    "asphalt_02": "tex_asphalt",            # 港口沥青
    "asphalt_01": "tex_asphalt2",           # 备用沥青
    "sand_01": "tex_sand",                  # 沙漠
    "snow_02": "tex_snow",                  # 雪地
    "metal_plate": "tex_metal",             # 集装箱金属
    "metal_plate_02": "tex_metal2",         # 备用金属
    "rusty_metal_02": "tex_rust",           # 锈蚀金属
    "rocky_terrain_02": "tex_rock",         # 岩石
    "dark_wooden_planks": "tex_wood",       # 木地板
    "grey_plaster": "tex_plaster",          # 灰泥墙
    "dirt_floor": "tex_dirt",               # 泥地
    "brown_floor_tiles": "tex_tiles",       # 地砖
    "denim_fabric_03": "tex_fabric",        # 布料（制服）
    "brick_wall_005": "tex_brick",          # 砖墙
    "brick_wall_02": "tex_brick2",          # 砖墙2
    "metal_plate_04": "tex_metal3",         # 金属3
}

SIZES = [(512, 82)]  # (尺寸, jpeg 质量)


def process(src_path: str, out_name: str) -> tuple:
    im = Image.open(src_path).convert("RGB")
    # 统一 512
    im = im.resize((512, 512), Image.LANCZOS)
    # 轻微锐化，弥补缩小损失
    im = im.filter(ImageFilter.UnsharpMask(radius=1.2, percent=55, threshold=2))
    # 轻微降低饱和，贴近游戏偏灰的军事色调
    im = ImageEnhance.Color(im).enhance(0.88)
    im = ImageEnhance.Contrast(im).enhance(1.06)

    # 亮度归一化：把所有贴图的平均亮度拉到 0.72，
    # 这样材质侧用固定系数提亮就能还原原色，不会忽明忽暗
    gray = im.convert("L")
    hist = gray.histogram()
    total = sum(hist)
    mean = sum(i * h for i, h in enumerate(hist)) / max(total, 1) / 255.0
    if mean > 0.02:
        target = 0.72
        factor = min(3.0, max(0.4, target / mean))
        im = ImageEnhance.Brightness(im).enhance(factor)

    out_path = os.path.join(DST, out_name + ".jpg")
    im.save(out_path, "JPEG", quality=82, optimize=True, progressive=True)
    return out_name, os.path.getsize(out_path)


def main() -> None:
    os.makedirs(DST, exist_ok=True)
    done = []
    for src_name, out_name in MAP.items():
        p = os.path.join(SRC, src_name + ".jpg")
        if not os.path.isfile(p):
            continue
        try:
            name, size = process(p, out_name)
            done.append((name, size))
            print(f"  {name:14s} {size/1024:6.1f} KB")
        except Exception as e:
            print(f"  [跳过] {src_name}: {e}")

    total = sum(s for _, s in done)
    print(f"\n共处理 {len(done)} 张，合计 {total/1024:.0f} KB")
    print(f"输出目录: {DST}")


if __name__ == "__main__":
    main()
