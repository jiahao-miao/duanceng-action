from PIL import Image
import sys
a = Image.open(r"D:\onedrive\Desktop\DuanCengAction\_dev\shots\quality\v3-q0.png")
b = Image.open(r"D:\onedrive\Desktop\DuanCengAction\_dev\shots\quality\v3-q3.png")
# 裁同一区域：右侧建筑边缘 + 枪械（有明显斜线的地方）
box = (760, 240, 1080, 460)
ca, cb = a.crop(box), b.crop(box)
scale = 3
ca = ca.resize((ca.width*scale, ca.height*scale), Image.NEAREST)
cb = cb.resize((cb.width*scale, cb.height*scale), Image.NEAREST)
w, h = ca.size
out = Image.new("RGB", (w, h*2+24), (10,12,16))
out.paste(ca, (0, 0))
out.paste(cb, (0, h+24))
out.save(r"D:\onedrive\Desktop\DuanCengAction\_dev\shots\quality\aa-compare.png")
print("上=档位0(无AA)  下=档位3(FXAA)")
