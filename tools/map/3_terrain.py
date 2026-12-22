"""Elevation, Terrain Tiles on AWS (USGS 3DEP and others)."""
import urllib.request as u,concurrent.futures as cf,numpy as np,cv2,math
from geo import *
Z=14;n=2**Z
def tx(lon):return (lon+180)/360*n
def ty(lat):r=math.radians(lat);return (1-math.log(math.tan(r)+1/math.cos(r))/math.pi)/2*n
lo0,la1=ll(X0-100,Z0-100);lo1,la0=ll(X1+100,Z1+100)
a,b=int(tx(lo0)),int(tx(lo1));c,d=int(ty(la1)),int(ty(la0))
M=np.zeros(((d-c+1)*256,(b-a+1)*256),np.float32)
def g(t):
    x,y=t
    i=cv2.imdecode(np.frombuffer(u.urlopen(f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{Z}/{x}/{y}.png",timeout=60).read(),np.uint8),1).astype(np.float32)
    M[(y-c)*256:(y-c+1)*256,(x-a)*256:(x-a+1)*256]=i[...,2]*256+i[...,1]+i[...,0]/256-32768
with cf.ThreadPoolExecutor(8) as ex: list(ex.map(g,[(x,y) for x in range(a,b+1) for y in range(c,d+1)]))
# 8 m grid
xs=np.arange(X0,X1+1,8);zs=np.arange(Z0,Z1+1,8)
lon=LON0+xs/MX;lat=LAT0-zs/MZ
px=(lon+180)/360*n; py=np.array([ty(v) for v in lat])
mx,my=np.meshgrid((px-a)*256-.5,(py-c)*256-.5)
H=cv2.remap(M,mx.astype(np.float32),my.astype(np.float32),cv2.INTER_LINEAR)
np.save('dem8.npy',H);print(H.shape,H.min(),H.max(),(H<=0).mean())
v=((np.clip(H,-20,300)+20)/320*255).astype(np.uint8);cv2.imwrite('dem.png',cv2.resize(cv2.applyColorMap(v,cv2.COLORMAP_JET),None,fx=.5,fy=.5))
