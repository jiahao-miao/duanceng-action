from PIL import Image
a = Image.open(r"D:\onedrive\Desktop\DuanCengAction\_dev\shots\quality\v5-q3.png")
b = Image.open(r"D:\onedrive\Desktop\DuanCengAction\_dev\shots\quality\v6-detail-q3.png")
box = (820, 300, 1080, 480)   # 右侧箱体/建筑
ca, cb = a.crop(box), b.crop(box)
s = 4
ca = ca.resize((ca.width*s, ca.height*s), Image.LANCZOS)
cb = cb.resize((cb.width*s, cb.height*s), Image.LANCZOS)
w, h = ca.size
out = Image.new("RGB", (w, h*2+20), (10,12,16))
out.paste(ca, (0,0)); out.paste(cb, (0, h+20))
out.save(r"D:\onedrive\Desktop\DuanCengAction\_dev\shots\quality\detail-compare.png")
print("上=无细节纹理  下=有细节纹理")
