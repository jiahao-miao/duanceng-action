from PIL import Image
import os, re
base = r"D:\onedrive\Desktop\DuanCengAction\_dev\shots\v4\fps-samples"
# 右上角区域（FPS 显示位置），裁剪出来存一张拼接图供人眼读
imgs = []
for i in range(1, 7):
    p = os.path.join(base, f"s{i}.png")
    if not os.path.exists(p): continue
    im = Image.open(p).convert("RGB")
    w, h = im.size
    # FPS 数字在 "25 FPS" 那个位置，约 x 0.88-0.99, y 0.0-0.06
    c = im.crop((int(w*0.86), int(h*0.0), int(w*0.995), int(h*0.06)))
    imgs.append(c)
if imgs:
    w = max(c.width for c in imgs)
    total = sum(c.height for c in imgs)
    out = Image.new("RGB", (w, total), (0,0,0))
    y = 0
    for c in imgs:
        out.paste(c, (0, y)); y += c.height
    out = out.resize((w*2, total*2), Image.LANCZOS)
    out.save(os.path.join(base, "fps-strip.png"))
    print("strip saved", out.size)
