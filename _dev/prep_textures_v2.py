#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""v2.0 贴图资源：颜色贴图 512→1024，法线贴图 1024→512。

颜色贴图处理逻辑与 v1.5 的 prep_textures.py 完全一致（同样的饱和度/对比度/
亮度归一化），只是尺寸从 512 提到 1024，保证"只是更清晰，色调没变"。
法线贴图不做任何颜色处理，只 resize + JPEG。
"""
import os
from PIL import Image, ImageEnhance, ImageFilter, ImageFile

ImageFile.LOAD_TRUNCATED_IMAGES = True

ROOT = r"D:\onedrive\Desktop\DuanCengAction"
SRC_COLOR = os.path.join(ROOT, "_dev", "tex-test")      # 1024 原始颜色
SRC_NORMAL = r"D:\AndroidProjects\_normals"             # 1024 原始法线
DST = os.path.join(ROOT, "app", "src", "main", "assets")

MAP = {
    "concrete_wall_008": "tex_wall",
    "concrete_wall_004": "tex_wall2",
    "concrete_floor_02": "tex_floor",
    "asphalt_02": "tex_asphalt",
    "asphalt_01": "tex_asphalt2",
    "sand_01": "tex_sand",
    "snow_02": "tex_snow",
    "metal_plate": "tex_metal",
    "metal_plate_02": "tex_metal2",
    "rusty_metal_02": "tex_rust",
    "rocky_terrain_02": "tex_rock",
    "dark_wooden_planks": "tex_wood",
    "grey_plaster": "tex_plaster",
    "dirt_floor": "tex_dirt",
    "brown_floor_tiles": "tex_tiles",
    "denim_fabric_03": "tex_fabric",
    "brick_wall_005": "tex_brick",
    "brick_wall_02": "tex_brick2",
    "metal_plate_04": "tex_metal3",
}

COLOR_SIZE = 1024
COLOR_Q = 80
NORMAL_SIZE = 512
NORMAL_Q = 86


def norm_color(src_path: str, out_name: str) -> int:
    im = Image.open(src_path).convert("RGB")
    im = im.resize((COLOR_SIZE, COLOR_SIZE), Image.LANCZOS)
    im = im.filter(ImageFilter.UnsharpMask(radius=1.2, percent=55, threshold=2))
    im = ImageEnhance.Color(im).enhance(0.88)
    im = ImageEnhance.Contrast(im).enhance(1.06)
    # 亮度归一化到 0.72（与 v1.5 一致）
    gray = im.convert("L")
    hist = gray.histogram()
    total = sum(hist)
    mean = sum(i * h for i, h in enumerate(hist)) / max(total, 1) / 255.0
    if mean > 0.02:
        factor = min(3.0, max(0.4, 0.72 / mean))
        im = ImageEnhance.Brightness(im).enhance(factor)
    out = os.path.join(DST, out_name + ".jpg")
    im.save(out, "JPEG", quality=COLOR_Q, optimize=True, progressive=True)
    return os.path.getsize(out)


def norm_normal(src_path: str, out_name: str) -> int:
    im = Image.open(src_path).convert("RGB")
    im = im.resize((NORMAL_SIZE, NORMAL_SIZE), Image.LANCZOS)
    out = os.path.join(DST, out_name + "_n.jpg")
    im.save(out, "JPEG", quality=NORMAL_Q, optimize=True, progressive=True)
    return os.path.getsize(out)


def main() -> None:
    c_total = 0
    n_total = 0
    n_ok = 0
    for src, out in MAP.items():
        cp = os.path.join(SRC_COLOR, src + ".jpg")
        if os.path.isfile(cp):
            s = norm_color(cp, out)
            c_total += s
            print(f"  颜色 {out:14s} {COLOR_SIZE}px  {s/1024:6.1f} KB")
        else:
            print(f"  [缺颜色源] {src}")

        np_ = os.path.join(SRC_NORMAL, src + ".jpg")
        if os.path.isfile(np_):
            s = norm_normal(np_, out)
            n_total += s
            n_ok += 1
            print(f"  法线 {out}_n    {NORMAL_SIZE}px  {s/1024:6.1f} KB")
        else:
            print(f"  [缺法线源] {src}")

    print(f"\n颜色贴图合计: {c_total/1024/1024:.2f} MB")
    print(f"法线贴图: {n_ok} 张，{n_total/1024:.0f} KB")
    print(f"输出: {DST}")


if __name__ == "__main__":
    main()
