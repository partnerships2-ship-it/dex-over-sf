"""Turn the downloaded map data into the files in /world. Needs scripts 1 to 6 to have run in this folder first."""
import base64,json,numpy as np,cv2,struct,shapely,math
from shapely.geometry import shape,Polygon,Point,LineString
from shapely.strtree import STRtree
from shapely.ops import unary_union
from geo import *
OUT='../../world/'
def save(name,raw): json.dump([base64.b64encode(raw).decode()],open(OUT+name+'.json','w'))  # base64 in JSON, so any static host serves it
H=np.load('dem8.npy')  # 8 m, [z,x]
def hs(x,z):
    x=np.clip((np.asarray(x)-X0)/8,0,H.shape[1]-1.001);z=np.clip((np.asarray(z)-Z0)/8,0,H.shape[0]-1.001)
    i=x.astype(int);j=z.astype(int);f=x-i;g=z-j
    return (H[j,i]*(1-f)+H[j,i+1]*f)*(1-g)+(H[j+1,i]*(1-f)+H[j+1,i+1]*f)*g
# terrain 16 m; push land above and sea below the waterline so shores read cleanly
T=cv2.GaussianBlur(H,(3,3),0)[::2,::2].copy()
land=T>0.6
T=np.where(land,np.maximum(T,1.6),np.minimum(T*1.0-3,-3))
save('terrain',np.round(T*10).astype('<i2').tobytes()); print('terrain',T.shape)
# imagery
def grade(i):
    f=i.astype(np.float32)/255
    f=np.clip((f-np.array([.16,.155,.13]))/np.array([.78,.80,.80]),0,1)
    g=f.mean(2,keepdims=True); f=np.clip(g+(f-g)*1.25,0,1)
    f=f*f*(3-2*f)*.35+f*.65
    return (f*np.array([.97,.98,1.02])*255).clip(0,255).astype(np.uint8)
base=np.zeros((15*256,16*256,3),np.uint8);full={}
det=[]
for i in range(16):
    for j in range(15):
        im=grade(cv2.imread(f'img/t_{i}_{j}.jpg')); base[j*256:j*256+256,i*256:i*256+256]=cv2.resize(im,(256,256),interpolation=cv2.INTER_AREA)
        sub=land[j*64:j*64+65,i*64:i*64+65]
        if sub.mean()>.015:
            det.append([i,j]); full[i,j]=im
cv2.imwrite(OUT+'base.jpg',base,[1,86]); print('detail tiles',len(det))
# one photo file per 2 x 2 tiles
for a,b in sorted({(i//2,j//2) for i,j in det}):
    A=np.full((2048,2048,3),70,np.uint8)
    for i,j in det:
        if (i//2,j//2)==(a,b): A[(j%2)*1024:(j%2)*1024+1024,(i%2)*1024:(i%2)*1024+1024]=full[i,j]
    cv2.imwrite(OUT+f'p{a}_{b}.jpg',A,[1,81])
# footprints
B=[]
for b in json.load(open('b.json')):
    g=shape(b['shape']); h=float(b.get('hgt_median_m',0)); gm=float(b.get('gnd_mediancm',0))/100; mx=float(b.get('hgt_maxcm',0))/100; mj=float(b.get('hgt_majoritycm',0))/100
    for p in g.geoms:
        q=Polygon([xz(*c[:2]) for c in p.exterior.coords]).simplify(.45)
        if q.is_empty or q.geom_type!='Polygon' or q.area<22: continue
        if not q.is_valid: q=q.buffer(0)
        if q.geom_type!='Polygon' or q.is_empty: continue
        hh=max(h,mj) if q.area<4000 else h
        B.append([q,max(hh,3),gm,0])
print('polys',len(B))
tree=STRtree([b[0] for b in B]); drop=set(); add=[]
for t in json.load(open('tall.json')):
    g=shape(t['g']); gs=g.geoms if g.geom_type=='MultiPolygon' else [g]
    q=Polygon([xz(*c[:2]) for c in max(gs,key=lambda a:a.area).exterior.coords]).simplify(.4)
    if not q.is_valid: q=q.buffer(0)
    if q.geom_type!='Polygon': continue
    n=t['n'] or ''
    if n=='Sutro Tower' or n=='Center Anchorage': continue
    if t['h']==160 or round(t['h'])==160:
        c=q.centroid
        if any(math.hypot(c.x-a,c.y-b)<70 for a,b in((4771,1914),(5227,1378),(5717,801),(6173,264),(7176,-806))): continue
    hit=[k for k in tree.query(q) if B[k][0].intersection(q).area>.4*min(q.area,B[k][0].area)]
    f=1 if 'Transamerica Pyr' in n else 2 if n=='Salesforce Tower' else 4 if n=='Coit Tower' else 0
    if hit and max(B[k][1] for k in hit)>.8*t['h'] and not f: continue
    c=q.centroid; 
    for k in hit:
        if B[k][0].area<q.area*1.6 or f: drop.add(k)
    add.append([q,t['h'],float(hs(c.x,c.y)),f]); print('  +',round(t['h']),n,round(c.x),round(c.y),len(hit))
B=[b for k,b in enumerate(B) if k not in drop]+add
# detailed 3D parts mapped by OpenStreetMap contributors: setbacks, domes, spires
def poly(g):
    gs=g.geoms if g.geom_type=='MultiPolygon' else [g]; q=Polygon([xz(*c[:2]) for c in max(gs,key=lambda a:a.area).exterior.coords]).simplify(.25)
    if not q.is_valid: q=q.buffer(0)
    return q if q.geom_type=='Polygon' and q.area>1.5 else None
own={r['id']:r for r in json.load(open('obld.json'))}; by={}
for p in json.load(open('parts.json')):
    if not p.get('is_underground'): by.setdefault(p['building_id'],[]).append(p)
tree=STRtree([b[0] for b in B]); drop=set(); ex=[]; n1=n2=0
for bid,ps in by.items():
    o=own.get(bid); nm=(o or {}).get('n') or ''
    if not o or any(k in nm for k in('Sutro Tower','Transamerica Pyr','Salesforce Tower','Coit','Ferry Building','San Francisco Tower','Marin Tower','Golden Gate Bridge','Bay Bridge')): continue
    O=poly(shape(o['g'])); 
    if O is None: continue
    hit=[k for k in tree.query(O) if B[k][0].intersection(O).area>.5*B[k][0].area]; bh=max([B[k][1] for k in hit],default=0); gm=min([B[k][2] for k in hit if B[k][2]>0],default=0) or float(hs(O.centroid.x,O.centroid.y))
    P=[]
    for p in ps:
        q=poly(shape(p['g'])); h=p['height'] or (p['num_floors'] or 0)*3.7 or None
        if q is None or not h: continue
        P.append((q,h,p['min_height'] or 0,p['roof_shape'],p['roof_height']))
    if not P or len(P)>120: continue
    cov=unary_union([q for q,h,m,*_ in P if m<h*.3+3]).intersection(O).area/O.area; mh=max(h for _,h,*_ in P)
    if cov>.72 and mh>.75*bh: drop.update(hit); n1+=1; use=P
    else: use=[x for x in P if x[1]>bh+1]; n2+=1
    for q,h,m,rs,rh in use:
        W=2*math.sqrt(q.area/math.pi); f={'pyramidal':5,'hipped':5,'dome':6,'onion':6,'round':6}.get(rs,0)
        if f: rh=min(rh or W*.5,h-m); 
        if f and h-m-rh>.6: ex.append([q,h-rh,gm,0,m]); ex.append([q,h,gm,f,h-rh])
        elif f: ex.append([q,h,gm,f,m])
        else: ex.append([q,h,gm,0,m])
print('landmarks rebuilt from parts',n1,'topped up',n2,'pieces',len(ex))
near=lambda q:any(LineString([a,b]).distance(q)<34 for a,b in(((-3290,-330),(-3480,-2300)),((4640,2060),(6440,-70))))
ex=[e for e in ex if not near(e[0])]; B=[b for b in [b+[0] for k,b in enumerate(B) if k not in drop] if not (near(b[0]) and b[1]>40)]+ex
# pier decks under buildings standing over water
wet=[b[0] for b in B if hs(b[0].centroid.x,b[0].centroid.y)<=.9]
dk=unary_union([w.buffer(9,join_style=2) for w in wet]).simplify(2); dk=list(dk.geoms) if dk.geom_type=='MultiPolygon' else [dk]
for d in dk: B.append([Polygon(d.exterior),2.6,0,3,0])
print('decks',len(dk)); 
rng=np.random.default_rng(4); tiles={}; roof=[]
for q,h,gm,f,m in B:
    c=np.array(shapely.geometry.polygon.orient(q,1).exterior.coords)[:-1]
    if len(c)<3 or len(c)>400: continue
    cx,cz=q.centroid.x,q.centroid.y; i=int((cx-X0)//1024); j=int((cz-Z0)//1024)
    if not(0<=i<16 and 0<=j<15): continue
    e=hs(c[:,0],c[:,1]); 
    if f==3: b0,top=-3,2.6
    else: g0=max(gm if gm>0 else float(e.mean()),1.6); top=g0+h; b0=(g0+m) if m>0 else min(max(float(e.min()),1.6),g0)-1.5
    tiles.setdefault((i,j),[]).append((top-b0,struct.pack('<HhHBB',len(c),round(b0*10),round((top-b0)*10),f,int(rng.integers(256)))+np.round((c-[X0+i*1024,Z0+j*1024])*10).astype('<i2').tobytes()))
blob=b'';idx={}
for k,l in sorted(tiles.items()):
    l.sort(key=lambda a:-a[0]); s=b''.join(a[1] for a in l); idx[f'{k[0]}_{k[1]}']=[len(blob),len(s),len(l)]; blob+=s
save('buildings',blob); print('buildings MB',len(blob)/1e6,sum(v[2] for v in idx.values()))
# trees from greenness
tr=STRtree([b[0] for b in B]); tb=b'';ti={};tot=0
for (i,j),im in full.items():
    s=cv2.GaussianBlur(im,(0,0),2.2).astype(np.float32); b_,g_,r_=s[...,0],s[...,1],s[...,2]; lum=s.mean(2)
    m=(g_>r_*1.04)&(g_>b_*1.12)&(lum<92)&(lum>12)
    m=cv2.morphologyEx(m.astype(np.uint8),cv2.MORPH_OPEN,np.ones((3,3)))
    P=[]
    for z in np.arange(4,1020,8.5):
        for x in np.arange(4,1020,8.5):
            u=x+rng.uniform(-3.4,3.4);v=z+rng.uniform(-3.4,3.4);a,b=int(min(max(u,0),1023)),int(min(max(v,0),1023))
            if m[b,a]: P.append((u,v,a,b))
    if len(P)>5200: P=[P[k] for k in rng.permutation(len(P))[:5200]]
    if P:
        pts=shapely.points([(X0+i*1024+p[0],Z0+j*1024+p[1]) for p in P]); bad=set(tr.query(pts,predicate='intersects')[0].tolist())
        hh=hs([X0+i*1024+p[0] for p in P],[Z0+j*1024+p[1] for p in P])
        rec=b''.join(struct.pack('<HHBBBB',int(p[0]*60),int(p[1]*60),*[int(v) for v in s[p[3],p[2]][::-1]],int(rng.integers(256))) for k,p in enumerate(P) if k not in bad and hh[k]>1.5)
        if rec: ti[f'{i}_{j}']=[len(tb),len(rec)//8]; tb+=rec; tot+=len(rec)//8
save('trees',tb); print('trees',tot)
# roads: per tile, class byte + points in dm relative to tile
W={'motorway':0,'trunk':0,'primary':1,'secondary':1,'tertiary':2,'residential':3,'unclassified':3,'living_street':3}; R={}; tot=0
for c,pts in json.load(open('roads.json')):
    L=LineString([xz(*p[:2]) for p in pts]).simplify(.4)
    if L.length<8: continue
    n=max(1,math.ceil(L.length/420)); step=L.length/n
    for k in range(n): # split long streets so each stays near one tile
        a,b=k*step,(k+1)*step; q=[L.interpolate(a)]+[Point(p) for p in L.coords if a+1<L.project(Point(p))<b-1]+[L.interpolate(b)]
        mx,mz=L.interpolate((a+b)/2).coords[0]; i=int((mx-X0)//1024); j=int((mz-Z0)//1024)
        if not(0<=i<16 and 0<=j<15) or min(float(hs(p.x,p.y)) for p in q)<.8: continue
        R.setdefault(f'{i}_{j}',[]).append([W[c]]+[round(v*2)/2 for p in q for v in(p.x-X0-i*1024,p.y-Z0-j*1024)]); tot+=1
json.dump(R,open(OUT+'roads.json','w'),separators=(',',':')); print('road pieces',tot)
json.dump({'x0':X0,'z0':Z0,'nx':16,'nz':15,'size':1024,'tw':T.shape[1],'th':T.shape[0],'photos':[f'{i}_{j}' for i,j in det],'b':idx,'t':ti},open(OUT+'world.json','w'),separators=(',',':'))
