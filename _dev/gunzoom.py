from PIL import Image
import os
base = r"D:\onedrive\Desktop\DuanCengAction\_dev\shots\v2"
# 从 ADS 截图裁枪的区域（放大看细节）
im = Image.open(os.path.join(base, "FIX-ads-after.png"))
w, h = im.size
print("src", im.size)
# 枪在下方中间偏右
box = (int(w*0.28), int(h*0.55), int(w*0.78), int(h*1.0))
c = im.crop(box)
c = c.resize((int(c.width*1.6), int(c.height*1.6)), Image.LANCZOS)
c.save(os.path.join(base, "gun-zoom.png"))
print("gun zoom", c.size)

# 再从普通视角裁
im2 = Image.open(os.path.join(base, "soldier-v4.png"))
w2, h2 = im2.size
box2 = (int(w2*0.45), int(h2*0.55), int(w2*1.0), int(h2*1.0))
c2 = im2.crop(box2)
c2 = c2.resize((int(c2.width*1.8), int(c2.height*1.8)), Image.LANCZOS)
c2.save(os.path.join(base, "gun-zoom2.png"))
print("gun zoom2", c2.size)
