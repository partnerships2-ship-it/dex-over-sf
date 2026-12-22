import cv2,numpy as np
for n in('front','back'):
    i=cv2.imread(n+'.png'); print(i.shape); S=i.shape[0]
    g=i.astype(np.int32); bg=np.median(np.concatenate([g[:40,:40].reshape(-1,3),g[:40,-40:].reshape(-1,3)]),0)
    # grabcut from rough box
    m=np.full(i.shape[:2],cv2.GC_BGD,np.uint8); d=np.abs(g-bg).max(2); m[int(.03*S):int(.985*S),int(.09*S):int(.91*S)]=cv2.GC_PR_BGD; m[d>45]=cv2.GC_PR_FGD; m[:int(.03*S)]=0; m[:, :int(.09*S)]=0; m[:, int(.91*S):]=0
    cv2.grabCut(i,m,None,np.zeros((1,65)),np.zeros((1,65)),6,cv2.GC_INIT_WITH_MASK); k=((m==1)|(m==3)).astype(np.uint8); c,l,st,_=cv2.connectedComponentsWithStats(k); k=(l==1+st[1:,4].argmax()).astype(np.uint8); k=cv2.erode(cv2.morphologyEx(k,cv2.MORPH_CLOSE,np.ones((5,5))),np.ones((3,3)),iterations=2)
    cv2.imwrite(n+'_m.png',k*255); ys=np.where(k.any(1))[0]; print(n,ys[0],ys[-1],[(y,np.where(k[y])[0][[0,-1]].tolist()) for y in range(ys[0],ys[-1],S//24)])
    v=i.copy(); v[k==0]=(255,0,255); cv2.imwrite(n+'_v.jpg',cv2.resize(v,(700,700)))
a=np.hstack([cv2.imread('front_v.jpg'),cv2.imread('back_v.jpg')]); 
for g in range(0,700,70): cv2.putText(a,str(g/700),(2,g+12),0,.4,(0,0,0),1); cv2.line(a,(0,g),(1400,g),(0,200,0),1)
for g in range(0,1400,70): cv2.putText(a,f'{g%700/700:.1f}',(g,690),0,.4,(0,0,0),1); cv2.line(a,(g,0),(g,700),(0,200,0),1)
cv2.imwrite('v.jpg',a)
