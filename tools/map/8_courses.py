import base64,json,numpy as np,struct,heapq,cv2,math
from geo import *
H=np.load('dem8.npy'); w=json.load(open('../../world/world.json')); blob=base64.b64decode(json.load(open('../../world/buildings.json'))[0])
C=4; A0,A1,B0,B1=-1700,4700,400,6400; nx,nz=(A1-A0)//C,(B1-B0)//C
top=np.zeros((nz,nx),np.float32)
for k,(o,l,n) in w['b'].items():
    i,j=map(int,k.split('_')); ox,oz=X0+i*1024,Z0+j*1024
    if ox>A1 or ox+1024<A0 or oz>B1 or oz+1024<B0: continue
    for _ in range(n):
        c,b,h,f,s=struct.unpack_from('<HhHBB',blob,o); o+=8; p=np.frombuffer(blob,'<i2',c*2,o).reshape(-1,2)/10; o+=4*c
        q=np.round((p+[ox-A0,oz-B0])/C).astype(np.int32); t=(b+h)/10
        m=np.zeros_like(top[:1,:1]); x0,z0=np.maximum(q.min(0)-1,0); x1,z1=q.max(0)+2
        if x1<=0 or z1<=0 or x0>=nx or z0>=nz: continue
        sub=top[z0:z1,x0:x1]; mk=np.zeros(sub.shape,np.uint8); cv2.fillPoly(mk,[q-[x0,z0]],1); sub[mk>0]=np.maximum(sub[mk>0],t)
xs=A0+(np.arange(nx)+.5)*C; zs=B0+(np.arange(nz)+.5)*C
T=H[np.clip(((zs-Z0)/8).astype(int),0,1920)][:,np.clip(((xs-X0)/8).astype(int),0,2048)]; T=np.maximum(T,0)
def path(pts,agl,prefer=14,mn=8):
    blocked=(top>T+agl-6).astype(np.uint8); D=cv2.distanceTransform(1-blocked,cv2.DIST_L2,5)*C
    cost=1+np.clip((prefer-D)/prefer,0,1)*9; out=[]
    for (ax,az),(bx,bz) in zip(pts,pts[1:]):
        def free(x,z):
            i,j=int((x-A0)/C),int((z-B0)/C); y,xg=np.mgrid[max(j-25,0):j+25,max(i-25,0):i+25]; d=(y-j)**2+(xg-i)**2+1e6*(D[max(j-25,0):j+25,max(i-25,0):i+25]<prefer); k=np.unravel_index(d.argmin(),d.shape); return int(xg[k]),int(y[k])
        s,g=(free(*((out[-1]) if out else (ax,az))),free(bx,bz)); q=[(0,s)]; best={s:0}; par={}
        while q:
            f,u=heapq.heappop(q)
            if u==g: break
            for dx in(-1,0,1):
                for dz in(-1,0,1):
                    if not(dx or dz): continue
                    v=(u[0]+dx,u[1]+dz)
                    if not(0<=v[0]<nx and 0<=v[1]<nz) or D[v[1],v[0]]<mn: continue
                    c=best[u]+math.hypot(dx,dz)*cost[v[1],v[0]]
                    if c<best.get(v,1e18): best[v]=c;par[v]=u;heapq.heappush(q,(c+math.hypot(v[0]-g[0],v[1]-g[1]),v))
        assert g in par,(ax,az,bx,bz); r=[g]
        while r[-1]!=s: r.append(par[r[-1]])
        r=r[::-1]; out+=[(A0+(i+.5)*C,B0+(j+.5)*C) for i,j in r[(1 if out else 0):]]
    P=np.array(out); 
    # smooth while keeping clearance
    for _ in range(60):
        N=P.copy(); N[1:-1]=.5*P[1:-1]+.25*(P[:-2]+P[2:]); i=((N[:,0]-A0)/C).astype(int); j=((N[:,1]-B0)/C).astype(int); ok=D[j,i]>=min(mn+2,11); P[ok]=N[ok]
    i=((P[:,0]-A0)/C).astype(int); j=((P[:,1]-B0)/C).astype(int)
    print('len',round(np.hypot(*np.diff(P,axis=0).T).sum()),'clear min/mean',round(D[j,i].min(),1),round(D[j,i].mean(),1)); return P,T[j,i],D[j,i]
def gates(P,G,D,agl,step,wob=0,r0=11):
    s=np.r_[0,np.cumsum(np.hypot(*np.diff(P,axis=0).T))]; n=int(s[-1]//step); out=[]; tr=[]
    for k in range(1,n+1):
        q=s[-1]*k/n; a=min(np.searchsorted(s,q),len(P)-1); lo,hi=max(a-6,0),min(a+6,len(P)-1); d=P[hi]-P[lo]; d/=np.hypot(*d)
        out.append([round(float(P[a,0]),1),round(float(G[max(a-8,0):a+8].max()+agl+wob*math.sin(k*1.9)),1),round(float(P[a,1]),1),round(min(r0,float(D[a])-2.5),1),round(float(d[0]),2),round(float(d[1]),2)])
    for a in range(0,len(P),4): tr.append([round(float(P[a,0])),round(float(G[max(a-8,0):a+8].max()+agl)),round(float(P[a,1]))])
    return out,tr
R={}
P,G,D=path([(4080,1000),(3560,1500),(2960,1700),(2640,2270),(3350,2330),(3560,1880),(3950,2120),(4330,1700)],46); R['slalom']=gates(P,G,D,46,150,5)
P,G,D=path([(2300,3150),(1500,3300),(700,3900),(250,4700),(-350,5150),(-900,5650)],30,16,9); R['storm']=gates(P,G,D,34,230,6,15)
json.dump({'slalom':R['slalom'][0],'storm':R['storm'][0],'slalomPath':R['slalom'][1],'stormPath':R['storm'][1]},open('../../world/courses.json','w'),separators=(',',':'))
for n in R: print(n,len(R[n][0]),'gates')
