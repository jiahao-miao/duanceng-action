"""合并改进前后对比图：左=原版画质(q0)，右=最终画质(q3)"""
from PIL import Image, ImageDraw, ImageFont
import os

BASE = r"D:\onedrive\Desktop\DuanCengAction\_dev\shots\quality"
a = Image.open(os.path.join(BASE, "cmp-q0.png")).convert("RGB")
b = Image.open(os.path.join(BASE, "cmp-q3.png")).convert("RGB")

w, h = a.size
BAR = 46
out = Image.new("RGB", (w, h * 2 + BAR * 2), (8, 10, 14))
d = ImageDraw.Draw(out)

try:
    font = ImageFont.truetype("C:/Windows/Fonts/msyhbd.ttc", 24)
    small = ImageFont.truetype("C:/Windows/Fonts/msyh.ttc", 15)
except Exception:
    font = ImageFont.load_default()
    small = font


def label(y, title, sub, color):
    d.rectangle([0, y, w, y + BAR], fill=(14, 18, 24))
    d.text((16, y + 9), title, font=font, fill=color)
    d.text((w - 420, y + 15), sub, font=small, fill=(120, 132, 146))


label(0, "原版画质（QUALITY 0 / 等同原移动端）",
      "无抗锯齿 · 无阴影 · 纯色材质 · pixelRatio 1 · 无后处理", (150, 160, 172))
out.paste(a, (0, BAR))

label(BAR + h, "最终画质（QUALITY 3 / 极致）",
      "MSAA+FXAA · 实时阴影 · 19张真实贴图 · IBL环境反射 · 青橙调色 · Bloom · 锐化", (214, 255, 100))
out.paste(b, (0, BAR * 2 + h))

dst = r"D:\onedrive\Desktop\DuanCengAction\画质对比-改进前vs改进后.png"
out.save(dst, "PNG", optimize=True)
print(f"saved: {dst}  {os.path.getsize(dst)/1024:.0f} KB  {out.size}")
