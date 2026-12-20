from PIL import Image
im = Image.open(r"D:\onedrive\Desktop\DuanCengAction\_dev\shots\v2\soldier-v2.png")
w,h = im.size
print("size:", im.size)
# 中间偏左区域（队友常出现的位置）
box = (int(w*0.12), int(h*0.30), int(w*0.62), int(h*0.95))
c = im.crop(box)
c = c.resize((c.width*2, c.height*2), Image.LANCZOS)
c.save(r"D:\onedrive\Desktop\DuanCengAction\_dev\shots\v2\soldier-v2-zoom.png")
print("zoom saved", c.size)
