from PIL import Image
im = Image.open(r"D:\onedrive\Desktop\DuanCengAction\_dev\shots\v3\gun-v2.png")
w,h = im.size
c = im.crop((int(w*0.42), int(h*0.50), int(w*0.95), int(h*1.0)))
c = c.resize((int(c.width*1.9), int(c.height*1.9)), Image.LANCZOS)
c.save(r"D:\onedrive\Desktop\DuanCengAction\_dev\shots\v3\gun-v2-zoom.png")
print("ok")
