from PIL import Image
im = Image.open(r"D:\onedrive\Desktop\DuanCengAction\_dev\shots\v2\soldier-v3.png")
w,h = im.size
box = (int(w*0.02), int(h*0.28), int(w*0.55), int(h*0.98))
c = im.crop(box)
c = c.resize((int(c.width*2.2), int(c.height*2.2)), Image.LANCZOS)
c.save(r"D:\onedrive\Desktop\DuanCengAction\_dev\shots\v2\soldier-v3-zoom.png")
print("ok", c.size)
