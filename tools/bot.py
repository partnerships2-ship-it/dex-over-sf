"""A bot that flies every course, to check they are hard but beatable.
Serve the repo on port 8123 (python3 -m http.server 8123), pip install playwright, then: python3 tools/bot.py 6 hard"""
import sys,json
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.chromium.launch(args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']); g=b.new_page(viewport={'width':1200,'height':675})
    g.on('console',lambda m:print('LOG',m.text[:900]) if 'ReadPixels' not in m.text else None); g.on('pageerror',lambda e:print('ERR',str(e)[:900]))
    g.goto('http://127.0.0.1:8123/index.html#test'); g.wait_for_function('window.done',timeout=170000)
    print(g.evaluate("""()=>{const out=[];for(const m of G.courses){G.S.p.copy(m.start);G.fill();let L=0,prev=m.start;const bad=[];m.gates.forEach((q,i)=>{L+=q.p.distanceTo(prev);prev=q.p;if(!G.course.free(q.p,Math.min(q.r,7)-1))bad.push(i)});
      if(false){const q=m.gates[6].p.clone(),r=q.clone();const n=G.marks.collide(r,7);bad.push('dbg',q.toArray().map(Math.round),n&&n.toArray().map(v=>+v.toFixed(2)),r.distanceTo(q).toFixed(1),G.city.terrain(q.x,q.z))}out.push([m.id,'len',Math.round(L),'gates',m.gates.length,'blocked',bad.join()].join(' '))}return out.join('\\n')}"""))
    N=int(sys.argv[1]) if len(sys.argv)>1 else 3
    for hz in (sys.argv[2],):
      print('---',hz); print(g.evaluate("""([hz,N])=>{const S=G.S,C=G.course,T=G.THREE,out=[];const q0=new T.Vector3(),d=new T.Vector3();G.setHard(hz=='brutal');
       for(const m of G.courses){const res=[];for(let run=0;run<(hz=='none'?1:N);run++){G.startCourse(m);S.p.copy(m.start);G.fill(60);S.hold=0;let t=0,why='';if(hz=='none'){C.lasers.length=C.balls.length=C.copters.length=C.turrets.length=C.mines.length=0;C.m={...m,waves:{},storm:false};}
         const tr=m.trace?.map(a=>new T.Vector3(...a));let ti=0;C.left=hz=='none'?400:C.left;
         while(t<200&&!S.over){t+=1/60;if(S.dead){G.step(1/60);continue}
           let tg=C.target();if(!tg)break;q0.copy(tg);const gd=S.p.distanceTo(tg);if(tr&&gd>60){while(ti<tr.length-1&&tr[ti].distanceTo(S.p)<48)ti++;q0.copy(tr[ti]);q0.y=tg.y}
           const g=m.gates[C.i];if(g&&!tr){const a=d.copy(S.p).sub(g.p).dot(g.d);if(a<-20)q0.addScaledVector(g.d,Math.max(a*.45,-70))}
           d.copy(q0).sub(S.p);const l=d.length();const vy=Math.atan2(-d.x,-d.z);let dy=vy-S.yaw;dy=Math.atan2(Math.sin(dy),Math.cos(dy));const dp=Math.asin(d.y/l)-S.pitch;const lim=3.2/60;S.yaw+=Math.max(-lim,Math.min(lim,dy*.3));S.pitch+=Math.max(-lim,Math.min(lim,dp*.3));
           G.keys.clear();G.keys.add('KeyW');if(Math.abs(dy)>.9)G.keys.delete('KeyW');if(g&&gd<70&&Math.abs(dy)>.35)G.keys.delete('KeyW');if(window.BST&&Math.abs(dy)<.08&&gd>230&&S.energy>.4&&!tr)G.keys.add('ShiftLeft');
           if(!g&&m.finish){const h=Math.hypot(S.p.x-m.finish.p.x,S.p.z-m.finish.p.z);if(h<14){G.keys.clear();G.keys.add('KeyC')}else{S.pitch=0;S.yaw=vy;G.keys.delete('KeyW');if(S.v.length()<30)G.keys.add('KeyW')}}
           if(hz!='none'){const V=S.v,sp=V.length();let bx=0,by=0,bc=1e9;const rx=Math.cos(S.yaw),rz=-Math.sin(S.yaw);const fut=(k,X,Y)=>{const e=Math.min(k/.5,1);return [S.p.x+V.x*k+rx*X*e,S.p.y+V.y*k+Y*e,S.p.z+V.z*k+rz*X*e]};
             out0:for(const X of [0,-7,7,-13,13])for(const Y of [0,-7,7,-13,13]){let c=Math.hypot(X,Y)*.12,gc=0;if(g){const tt=-d.copy(S.p).sub(g.p).dot(g.d)/Math.max(V.dot(g.d),20);if(tt>0&&tt<1.3){const [x,y,z]=fut(tt,X,Y);const m2=Math.hypot(x-g.p.x,y-g.p.y,z-g.p.z)-g.r*.6;if(m2>0)gc=Math.min(12,m2*1.6)}}for(let k=.1;k<1.15;k+=.1){const [x,y,z]=fut(k,X,Y),D=(q)=>Math.hypot(q.x-x,q.y-y,q.z-z);for(const n of C.mines)if(n.on&&D(n.p)<7)c+=20;for(const b of C.balls){const a=Math.sin((S.t+k)*b.w+b.ph)*b.a,s=Math.sin(a)*b.l;if(Math.hypot(b.p.x+Math.sin(b.dir)*s-x,b.p.y-Math.cos(a)*b.l-y,b.p.z+Math.cos(b.dir)*s-z)<7.5)c+=20}for(const h of C.copters){const f=.5-.5*Math.cos(((S.t+k)/h.T+h.ph)*Math.PI);if(Math.hypot(h.a.x+(h.b.x-h.a.x)*f-x,h.a.y+(h.b.y-h.a.y)*f-y,h.a.z+(h.b.z-h.a.z)*f-z)<8)c+=20}
                 for(const w of C.warns)if(w.visible&&Math.abs(w.t-k)<.12&&Math.hypot(w.position.x-x,w.position.z-z)<17)c+=20;
                 for(const l of C.lasers){const al=(x-l.p.x)*l.d.x+(z-l.p.z)*l.d.z;if(Math.abs(al)<sp*.055+.6){const lat=(x-l.p.x)*l.s.x+(z-l.p.z)*l.s.z,yy=y-l.p.y;l.beams.forEach((b,i)=>{const o=l.vertical?Math.sin((S.t+k)*l.sp+l.ph+i*Math.PI)*(l.w-1.5)*.95:(i-2)*13.5+Math.sin((S.t+k)*l.sp+l.ph)*6.5;if(Math.abs((l.vertical?lat:yy)-o)<2.6)c+=20})}}
                 if(k>.3&&k<.8){const b=G.city.buildingAt(x,z);if(b&&b.top>y-2)c+=8}}if(!X&&!Y){if(c<8){bc=c;break out0}}c+=gc;if(c<bc){bc=c;bx=X;by=Y}}
             if(bx<0)G.keys.add('KeyA');if(bx>0)G.keys.add('KeyD');if(by>0)G.keys.add('Space');if(by<0)G.keys.add('KeyC');
             let dn=1e9;for(const q of C.drones)dn=Math.min(dn,q.p.distanceTo(S.p));if(dn<40&&S.energy>.15&&gd>170&&!m.id.match(/tower/)&&Math.abs(dy)<.5)G.keys.add('ShiftLeft');
             if(S.cd<=0&&(!g||gd>38)&&(dn<9&&sp<140||C.missiles.some(q=>q.p.distanceTo(S.p)<40)))G.roll(bx>=0?1:-1)}
           if((t*60|0)%4==0)G.city.update(S.p,1/15,1);G.step(1/60)}
         res.push((S.over&&(C.done)?'WIN':'fail')+' g'+C.i+' '+C.used.toFixed(0)+'s hits'+C.hits+' miss'+C.miss+' hp'+Math.round(S.hp)+(C.done?'':' '+(S.dead||S.hp<=0?S.why:'')))}out.push(m.id+': '+res.join(' | '))}G.home();return out.join('\\n')}""",[hz,N]))
    b.close()
