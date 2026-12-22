"""Aerial photos, 1 m per pixel, USGS The National Map."""
import math,urllib.request as u,concurrent.futures as cf,os,time,numpy as np,cv2,sys
from geo import *
os.makedirs('img',exist_ok=True)
S="https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/export?"
def grab(name,x0,z0,w,h,px,py):
    if os.path.exists(name): return
    lo0,la1=ll(x0,z0); lo1,la0=ll(x0+w,z0+h)
    m=lambda lo,la:(lo*111319.49079,math.log(math.tan(math.pi/4+math.radians(la)/2))*6378137)
    a,b=m(lo0,la0);c,d=m(lo1,la1)
    url=S+f"bbox={a},{b},{c},{d}&bboxSR=3857&imageSR=3857&size={px},{py}&format=jpg&f=image"
    for k in range(5):
        try:
            b=u.urlopen(url,timeout=90).read()
            if b[:2]==b'\xff\xd8': open(name,'wb').write(b); return
        except Exception as e: err=e
        time.sleep(2+k)
    print('fail',name,err if 'err' in dir() else '')
jobs=[]
# base: 1024 m cells at 1 m/px for everything
for i in range(16):
    for j in range(15):
        jobs.append((f'img/t_{i}_{j}.jpg',X0+i*1024,Z0+j*1024,1024,1024,1024,1024))
with cf.ThreadPoolExecutor(8) as ex: list(ex.map(lambda a:grab(*a),jobs))
print(len(os.listdir('img')))
