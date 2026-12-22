"""Dex: Microsoft Rocketbox 'Police_Male_01' body (MIT) without head or gear, a helmet modelled here,
and a suit projected from two reference pictures (front.png, back.png). Needs `pip install bpy opencv-python numpy`,
1_cutout.py run first, and Police_Male_01.fbx from github.com/microsoft/Microsoft-Rocketbox
(Assets/Avatars/Professions/Police_Male_01/Export) in this folder."""
import bpy,bmesh,numpy as np,cv2,math,sys
from mathutils import Vector
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.fbx(filepath='Police_Male_01.fbx')
arm=[o for o in bpy.data.objects if o.type=='ARMATURE'][0]; ob=[o for o in bpy.data.objects if o.type=='MESH' and 'hipoly' in o.name.lower()][0]
for o in bpy.data.objects: o.animation_data_clear()
for b in arm.pose.bones: b.matrix_basis.identity()
bpy.context.view_layer.update()
for o in list(bpy.data.objects):
    if o.type=='MESH' and o is not ob: bpy.data.objects.remove(o)
mw=ob.matrix_world.copy(); ob.parent=None; ob.matrix_world=mw; bpy.ops.object.select_all(action='DESELECT'); arm.select_set(True); ob.select_set(True); bpy.context.view_layer.objects.active=arm; bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
ob.parent=arm; ob.matrix_parent_inverse.identity(); bpy.context.view_layer.update(); print('scales',arm.scale[:],ob.matrix_world.to_scale()[:])
bm=bmesh.new(); bm.from_mesh(ob.data); bmesh.ops.delete(bm,geom=[f for f in bm.faces if f.material_index!=0],context='FACES'); bm.to_mesh(ob.data); bm.free(); me=ob.data
P=np.array([v.co for v in me.vertices]); names=[g.name for g in ob.vertex_groups]; W={n:np.zeros(len(P)) for n in names}
for v in me.vertices:
    for g in v.groups: W[names[g.group]][v.index]=g.weight
J=lambda n:np.array(arm.matrix_world@arm.data.bones['Bip01 '+n].head_local)
print('verts',len(P),'z',P[:,2].min(),P[:,2].max())
img={k:cv2.imread(k+'.png') for k in('front','back')}; mk={k:cv2.imread(k+'_m.png',0)>0 for k in img}; S=1024
for k in img: # boots: drop background that slipped into the cutout
    f=img[k].astype(int); y=np.arange(S)[:,None]; mk[k]&=~((y>.85*S)&(f.min(2)>135)); mk[k]=cv2.morphologyEx(mk[k].astype(np.uint8),cv2.MORPH_OPEN,np.ones((5,5)))>0
# torso and legs: match outline widths height by height
Zm=np.array([-.05,0,.10,.262,.497,.83,.985,1.20,1.428,1.50,1.60]); Yi=np.array([1.0,.972,.925,.852,.725,.580,.462,.35,.235,.193,.165])
yv=np.interp(P[:,2],Zm,Yi)
armw=lambda s:sum(W.get(f'Bip01 {s} {n}',0) for n in ['UpperArm','Forearm','Hand']+[f'Finger{a}{b}' for a in range(5) for b in('','1','2')])
AL,AR=armw('L'),armw('R'); leg=np.clip((.86-P[:,2])/.05,0,1)
UV={}
for k in img:
    m=mk[k]; rows={}
    def edges(y):
        r=int(np.clip(y*S,0,S-1)); 
        if r not in rows:
            x=np.where(m[r])[0]; c=x[(x>.36*S)&(x<.64*S)]; d=np.diff(c); g=np.where(d>6)[0]
            rows[r]=(c[0]/S,c[-1]/S,(c[g[0]]/S,c[g[0]+1]/S) if len(g) else (.497,.503)) if len(c) else (.42,.58,(.497,.503))
        return rows[r]
    U=np.zeros((len(P),2)); body=(AL<.3)&(AR<.3)
    zb=np.round(P[:,2]*40).astype(int); hw={}; li={}
    for z in np.unique(zb):
        q=body&(np.abs(zb-z)<=1); hw[z]=np.abs(P[q,0]).max() if q.any() else .2; r=q&(np.abs(P[:,0])>.004); li[z]=np.abs(P[r,0]).min() if r.any() else .02
    for i,(x,y,z) in enumerate(P):
        e=edges(yv[i]); s=1 if x>0 else -1; H=max(hw[zb[i]],.05); sg=s if k=='front' else -s
        half=.5*(e[1]-e[0]); torso=.5+sg*min(abs(x)/H,1)*half*.97
        inn=(e[2][1] if sg>0 else e[2][0]); out=(e[1] if sg>0 else e[0]); L0=min(li[zb[i]],H-.03); t=np.clip((abs(x)-L0)/(H-L0),0,1); lg=inn+(out-inn)*(.02+t*.95)
        U[i]=(torso*(1-leg[i])+lg*leg[i],yv[i])
    # arms: along the limb, then across it
    for s,A in(('L',AL),('R',AR)):
        si=1 # the suit is symmetrical, so both sleeves use the cleaner cutout
        a3=[J(s+' UpperArm'),J(s+' Forearm'),J(s+' Hand')]; hd=P[(A>.5)]; tip=hd[hd[:,2].argmin()]; a3.append(tip); a2=np.array([[abs(a[0]),a[2]] for a in a3])
        b2=np.array([[.105,.232],[.205,.318],[.316,.383],[.386,.434]]) # measured on the pictures, from centre line
        for i in np.where(A>.02)[0]:
            p=np.array([abs(P[i,0]),P[i,2]]); best=None
            for n in range(3):
                d=a2[n+1]-a2[n]; l=np.hypot(*d); d=d/l; t=(p-a2[n])@d/l; tt=np.clip(t,-.6 if n==0 else 0,1.02 if n==2 else 1); f=p-a2[n]-d*l*tt; dist=np.hypot(*f)
                if best is None or dist<best[0]: best=(dist,n,tt,np.sign(d[0]*f[1]-d[1]*f[0])*dist)
            _,n,t,off=best; d=b2[n+1]-b2[n]; l=np.hypot(*d); nr=np.array([d[1],-d[0]])/l; c=b2[n]+d*t
            pr=(c+nr*0)*1.0; ctr=np.array([.5+si*pr[0],pr[1]]); up=np.array([si*nr[0],nr[1]]); sc=1
            def reach(v):
                r=0
                while r<.09:
                    q=ctr+v*r; 
                    if not m[int(np.clip(q[1]*S,0,S-1)),int(np.clip(q[0]*S,0,S-1))]: break
                    r+=.002
                return r
            # radius of the mesh limb here
            rad=.062 if n==0 else .05 if n==1 else .045
            f=np.clip(off/rad,-1,1); R=reach(up if f>0 else -up); q=ctr+up*f*R*.93 if f>0 else ctr+up*f*R*.93
            w=np.clip((A[i]-.25)/.5,0,1); U[i]=U[i]*(1-w)+q*w
    UV[k]=U
# atlas: front | back, background filled from the suit's edge
X0,X1,Y0,Y1=.09,.91,.155,.985; tiles=[]
for k in img:
    i=img[k].copy(); m=(mk[k]*255).astype(np.uint8); m[:int(.186*S)]=0; dist,lab=cv2.distanceTransformWithLabels(255-m,cv2.DIST_L2,5,labelType=cv2.DIST_LABEL_PIXEL); ys,xs=np.where(m>0); L=np.zeros((lab.max()+1,2),int); L[lab[ys,xs]]=np.stack([ys,xs],1); q=L[lab]; i=i[q[...,0],q[...,1]]
    f=i.astype(np.float32)/255; g=f.mean(2,keepdims=True); f=np.clip(g+(f-g)*1.3,0,1); f=np.clip((f-.5)*1.12+.485,0,1); tiles.append((f*255).astype(np.uint8)[int(Y0*S):int(Y1*S),int(X0*S):int(X1*S)])
at=np.hstack(tiles); cv2.imwrite('suit.jpg',at,[1,92]); print('atlas',at.shape)
while me.uv_layers: me.uv_layers.remove(me.uv_layers[0])
for n,k in enumerate(img):
    u=me.uv_layers.new(name=k); u=me.uv_layers[k]; q=UV[k]; uu=((q[:,0]-X0)/(X1-X0)).clip(.002,.998)*.5+n*.5; vv=1-((q[:,1]-Y0)/(Y1-Y0)).clip(.002,.998)
    for l in me.loops: u.data[l.index].uv=(uu[l.vertex_index],vv[l.vertex_index])
me.materials.clear(); me.materials.append(bpy.data.materials.new('suit'))
# helmet, neck
hb=J('Head'); C=np.array([0,-.022,hb[2]+.062])
def grid(nu,nv,fn,mat,name):
    vs=[fn(a/nu,b/nv) for b in range(nv+1) for a in range(nu)]; fs=[(b*nu+a,b*nu+(a+1)%nu,(b+1)*nu+(a+1)%nu,(b+1)*nu+a) for b in range(nv) for a in range(nu)]
    m=bpy.data.meshes.new(name); m.from_pydata([Vector(v) for v in vs],[],fs); m.materials.append(bpy.data.materials.new(mat)); [setattr(p,'use_smooth',True) for p in m.polygons]; o=bpy.data.objects.new(name,m); bpy.context.collection.objects.link(o)
    g=o.vertex_groups.new(name='Bip01 Head' if name!='neck' else 'Bip01 Neck'); g.add(range(len(vs)),1,'REPLACE'); b=bmesh.new(); b.from_mesh(m); bmesh.ops.recalc_face_normals(b,faces=b.faces); b.to_mesh(m); b.free(); return o
def shell(az,el,k=1.0): # az 0 = front
    x,y,z=math.sin(az)*math.cos(el),-math.cos(az)*math.cos(el),math.sin(el); f=max(0,-y)
    r=np.array([.128,.150 if y>0 else .140,.142 if z>0 else .150]); p=np.array([x,y,z])*r
    if z<0: p[1]-=.030*f*min(1,-z*2.2); p[0]*=1-.10*min(1,-z*1.2)          # chin bar
    if y>0 and z>.2: p[1]+=.010*math.exp(-((z-.45)/.16)**2)*y               # rear lip
    return C+p*k
E0,E1=-.93,math.pi/2
inside=lambda az,el:abs((az+math.pi)%(2*math.pi)-math.pi)<1.28 and -.26<el<.47
def helm(u,v):
    az,el=u*2*math.pi,E0+(E1-E0)*v; a=abs((az+math.pi)%(2*math.pi)-math.pi); edge=min((1.32-a)/.06,(el+.30)/.05,(.51-el)/.05); return shell(az,el,1-.045*np.clip(edge,0,1))
parts=[grid(72,44,helm,'helmet','helmet')]
def rim(u,v): q=shell(u*2*math.pi,E0,1); a=v*math.pi*2; c=np.array([C[0],C[1],q[2]]); d=(q-c)/np.linalg.norm(q-c); return q+d*math.cos(a)*.007+np.array([0,0,math.sin(a)*.008])
parts.append(grid(60,8,rim,'rubber','rim')); parts.append(grid(24,4,lambda u,v:np.array([math.cos(u*6.2832)*.066,-.002+math.sin(u*6.2832)*.066,1.44+v*.17]),'rubber','neck'))
def vis():
    n,m=36,16; vs=[shell(-1.30+2.6*a/n,-.275+.76*b/m,1.012) for b in range(m+1) for a in range(n+1)]; fs=[(b*(n+1)+a,b*(n+1)+a+1,(b+1)*(n+1)+a+1,(b+1)*(n+1)+a) for b in range(m) for a in range(n)]
    d=bpy.data.meshes.new('visor'); d.from_pydata([Vector(v) for v in vs],[],fs); d.materials.append(bpy.data.materials.new('visor')); [setattr(p,'use_smooth',True) for p in d.polygons]; o=bpy.data.objects.new('visor',d); bpy.context.collection.objects.link(o); o.vertex_groups.new(name='Bip01 Head').add(range(len(vs)),1,'REPLACE')
    b=bmesh.new(); b.from_mesh(d); [f.normal_flip() for f in b.faces if f.normal.dot(f.calc_center_median()-Vector(C))<0]; b.to_mesh(d); b.free(); return o
parts.append(vis())
for o in parts: o.parent=arm; o.matrix_parent_inverse.identity(); mo=o.modifiers.new('a','ARMATURE'); mo.object=arm
# game bone names; drop face and finger-tip bones
mp={'Pelvis':'Hips','Spine':'Spine','Spine1':'Spine1','Spine2':'Spine2','Neck':'Neck','Head':'Head'}
for s,n in(('L','Left'),('R','Right')): mp.update({f'{s} Clavicle':n+'Shoulder',f'{s} UpperArm':n+'Arm',f'{s} Forearm':n+'ForeArm',f'{s} Hand':n+'Hand',f'{s} Thigh':n+'UpLeg',f'{s} Calf':n+'Leg',f'{s} Foot':n+'Foot',f'{s} Toe0':n+'ToeBase'})
bpy.context.view_layer.objects.active=arm; bpy.ops.object.mode_set(mode='EDIT')
for b in list(arm.data.edit_bones):
    n=b.name.replace('Bip01 ','')
    if n not in mp and 'Finger' not in n and b.name!='Bip01': arm.data.edit_bones.remove(b)
bpy.ops.object.mode_set(mode='OBJECT')
for b in arm.data.bones:
    n=b.name.replace('Bip01 ',''); b.name=mp.get(n,n.replace(' ','_'))
for o in bpy.data.objects:
    if o.type=='MESH':
        for g in o.vertex_groups:
            n=g.name.replace('Bip01 ',''); 
            if g.name.startswith('Bip01 ') : g.name=mp.get(n,n.replace(' ','_'))
bpy.ops.export_scene.gltf(filepath='dex.glb',export_animations=False,export_image_format='NONE',export_yup=True)
import base64,json,shutil
json.dump([base64.b64encode(open('dex.glb','rb').read()).decode()],open('../../assets/dex.json','w')); shutil.copy('suit.jpg','../../assets/suit.jpg')
