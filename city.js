// San Francisco: real terrain, aerial photos, building footprints + LiDAR heights, trees. Streams in 1 km tiles.
import * as THREE from 'three';
import { atmos, shared } from './atmosphere.js';

const TILE = 1024;
export const unpack = async blob => { const s = atob(JSON.parse(await blob.text())[0]), a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a.buffer; }; // data files are base64 inside JSON
const lerp = (a, b, t) => a + (b - a) * t;

const GROUND = /* glsl */`
uniform sampler2D uBase, uDet; uniform float uMix; uniform vec4 uTile; varying vec3 vCW;
vec3 photo(vec2 w){
  vec3 b=texture2D(uBase,vec2((w.x+8192.)/16384.,1.-(w.y+7168.)/15360.)).rgb;
  if(uMix>0.){ vec2 q=(w-uTile.xy)/1024.; b=mix(b,texture2D(uDet,vec2(q.x,1.-q.y)).rgb,uMix); }
  b*=vec3(.93,1.02,.90); return mix(b,vec3(dot(b,vec3(.3,.6,.1))),.14); }
float h11(float p){ p=fract(p*.1031); p*=p+33.33; p*=p+p; return fract(p); }
float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
`;

const FACADE = /* glsl */`
float pint(float x,float a,float b){ return floor(x)*(b-a)+clamp(fract(x)-a,0.,b-a); }
float pulse(float x,float a,float b){ float w=max(fwidth(x),1e-4); return clamp((pint(x+w*.5,a,b)-pint(x-w*.5,a,b))/w,0.,1.); }
vec3 palette(float s){
  int i=int(s*11.99);
  if(i==0) return vec3(.66,.61,.51); if(i==1) return vec3(.52,.44,.33); if(i==2) return vec3(.74,.73,.69); if(i==3) return vec3(.34,.40,.45);
  if(i==4) return vec3(.60,.47,.35); if(i==5) return vec3(.44,.27,.20); if(i==6) return vec3(.46,.55,.52); if(i==7) return vec3(.72,.62,.40);
  if(i==8) return vec3(.36,.22,.18); if(i==9) return vec3(.76,.73,.66); if(i==10) return vec3(.42,.47,.54); return vec3(.58,.50,.46); }
void facade(vec4 b, vec3 N, float D, inout vec3 col, inout float rough, inout float metal){
  float u=b.x*.05, v=b.y*.1, h=floor(b.z+.5)*.1, w8=floor(b.w+.5), id=floor((w8+.1)/8.), s=id/256., s2=h11(id*1.7+3.), s3=h11(id*4.1+9.); int flag=int(w8-id*8.+.5);
  float grime=texture2D(uNoise,vec2(u*.021+s,v*.013)).r;
  if(flag==3){ col=vec3(.36,.34,.31)*(.7+.5*grime); rough=.95; return; }
  if(flag==4){ col=vec3(.80,.77,.70)*(.82+.3*grime); rough=.85; return; }
  float fromTop=h-v; vec3 wall; float win, fl, bay, glassy=0.;
  if(flag==5){ col=vec3(.17,.19,.20)*(.75+.5*grime); rough=.7; return; }
  if(flag==6){ col=vec3(.42,.47,.46)*(.8+.35*grime); rough=.45; metal=.3; return; }
  if(flag==1){ fl=4.; bay=1.8; wall=vec3(.74,.73,.69); float body=step(v,h*.80); win=pulse(u/bay,.0,1.)*pulse(v/fl,.32,.74)*body; }
  else if(h<18.){ fl=3.15; bay=2.3+s2*1.5; wall=palette(s)*(.92+.2*s3);
    win=pulse(u/bay+s3,.27,.71)*pulse((fromTop-.55)/fl,.22,.74)*step(.75,fromTop);
    float tr=pulse(u/bay+s3,.20,.78)*pulse((fromTop-.55)/fl,.15,.81)*step(.6,fromTop); wall=mix(wall,min(wall*1.25,vec3(.92)),tr*.8*step(.3,s2));
    wall*=1.-.35*pulse((fromTop-.55)/fl,.0,.06); wall=mix(wall,wall*1.2,smoothstep(.62,.5,fromTop)*smoothstep(.0,.1,fromTop));
    wall*=mix(.72,1.,smoothstep(.0,3.4,v)); }
  else if(h<52.){ fl=3.5; bay=2.1+s2*1.7; wall=palette(fract(s*3.7))*(.82+.22*s3);
    float w=.18+.16*s3; win=pulse(u/bay,w,1.-w)*pulse((fromTop-1.1)/fl,.22,.76)*step(1.3,fromTop);
    wall*=1.-.22*pulse((fromTop-1.1)/fl,.0,.1); wall*=mix(1.18,1.,smoothstep(.9,1.2,fromTop)); }
  else { fl=3.95;
    if(s2<.42||flag==2){ bay=1.55; glassy=1.; wall=mix(vec3(.30,.36,.40),vec3(.52,.55,.56),s3); if(flag==2) wall=vec3(.66,.69,.70);
      win=pulse(u/bay,.05,.95)*pulse(fromTop/fl,.0,flag==2?.80:.74); }
    else if(s2<.72){ bay=2.9+s3; wall=mix(vec3(.55,.47,.36),vec3(.68,.65,.60),s)*(.8+.25*s3); win=pulse(u/bay,.24,.78)*pulse(fromTop/fl,.14,.80)*step(2.,fromTop); }
    else { bay=60.; wall=mix(vec3(.28,.23,.20),vec3(.62,.59,.54),s3); win=pulse(fromTop/fl,.32,.86)*step(1.5,fromTop); } }
  vec2 cell=vec2(floor(u/min(bay,4.)),floor(fromTop/fl)); float r=h21(cell+id*.37);
  float far_=smoothstep(.25,1.2,max(fwidth(u/bay),fwidth(v/fl))); r=mix(r,.5,far_);
  vec3 glass=mix(vec3(.030,.040,.050),vec3(.15,.16,.16),r*r*(1.-glassy*.6));
  if(glassy>.5) glass=mix(vec3(.05,.085,.11),vec3(.10,.15,.17),s3)*(.75+.5*r);
  wall*=.86+.26*grime; wall*=.92+.08*texture2D(uNoise,vec2(u,v)*.4).g;
  col=mix(wall,glass,win); rough=mix(.86,glassy>.5?.10:.16,win); metal=mix(0.,glassy>.5?.72:.35,win);
  col*=mix(.62,1.,smoothstep(-1.,14.,v+min(h,14.)*.0));
}`;

export class City {
  constructor(renderer) {
    this.group = new THREE.Group(); this.tiles = new Map(); this.renderer = renderer; this.queue = [];
    this.casters = new THREE.Group(); this.loadingPhotos = 0; this.dummy = new THREE.DataTexture(new Uint8Array([90, 90, 86, 255]), 1, 1); this.dummy.colorSpace = THREE.SRGBColorSpace; this.dummy.needsUpdate = true;
  }
  async load(progress) {
    const files = { world: ['world/world.json', 7e3], terrain: ['world/terrain.json', 2626740], buildings: ['world/buildings.json', 7471356], roads: ['world/roads.json', 541350], trees: ['world/trees.json', 2408796], base: ['world/base.jpg', 5241102] };
    const total = Object.values(files).reduce((a, f) => a + f[1], 0); let got = 0;
    const grab = async ([url]) => { const r = await fetch(url); if (!r.ok) throw new Error(url + ' ' + r.status);
      const rd = r.body.getReader(), parts = []; for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; progress(Math.min(got / total, 1)); }
      return new Blob(parts); };
    const [world, terrain, buildings, roads, trees, base] = await Promise.all(Object.values(files).map(grab));
    this.w = JSON.parse(await world.text()); this.roads = JSON.parse(await roads.text()); this.h = new Int16Array(await unpack(terrain));
    this.b = new DataView(await unpack(buildings)); this.tr = new DataView(await unpack(trees));
    this.base = new THREE.Texture(await createImageBitmap(base, { imageOrientation: 'flipY' })); this.photoSetup(this.base);
    this.detail = new Set(this.w.photos); this.packs = new Map();
    this.treeGeo = this.makeTreeGeo(); this.treeMat = atmos(new THREE.MeshStandardMaterial({ roughness: 1, envMapIntensity: 1.1, side: THREE.DoubleSide }), 'tree', sh => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLP=position;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vLP;').replace('#include <color_fragment>', `#include <color_fragment>
        float tn=texture2D(uNoise,vAtW.xz*.09+vAtW.y*.07).r; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.10,.16,.05),.35)*(.7+.9*smoothstep(-.5,1.,vLP.y))*(.5+1.1*tn);
        vec2 lq=vLP.xz*.31+vLP.y*vec2(.23,.17)+vAtW.xz*.013; float leaf=texture2D(uNoise,lq).r*.5+texture2D(uNoise,lq*3.1).g*.5; float rim=abs(dot(normalize(vNormal),normalize(vViewPosition)));
        if(leaf+rim*1.5<.72) discard; diffuseColor.rgb*=.55+.95*leaf;`); });
    for (let j = 0; j < this.w.nz; j++) for (let i = 0; i < this.w.nx; i++) this.addTile(i, j);
  }
  photoSetup(t) { t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true; }

  // ---- height queries -------------------------------------------------
  terrain(x, z) {
    const w = this.w, fx = Math.min(Math.max((x - w.x0) / 16, 0), w.tw - 1.001), fz = Math.min(Math.max((z - w.z0) / 16, 0), w.th - 1.001), i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, h = this.h, n = w.tw, k = j * n + i;
    return lerp(lerp(h[k], h[k + 1], u), lerp(h[k + n], h[k + n + 1], u), v) / 10;
  }
  buildingsNear(x, z) {
    const out = []; for (const t of [this.tiles.get(`${Math.floor((x - this.w.x0) / TILE)}_${Math.floor((z - this.w.z0) / TILE)}`)]) {
      if (!t?.bins) continue; const l = t.bins.get(((z - t.z) / 64 | 0) * 16 + ((x - t.x) / 64 | 0)); if (l) out.push(...l); } return out;
  }
  buildingAt(x, z) { // the tallest footprint containing this point
    let best = null; for (const b of this.buildingsNear(x, z)) { if (x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1 || (best && best.top > b.top)) continue;
      const p = b.p; let c = false; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if ((p[i + 1] > z) !== (p[j + 1] > z) && x < (p[j] - p[i]) * (z - p[i + 1]) / (p[j + 1] - p[i + 1]) + p[i]) c = !c;
      if (c) best = b; } return best;
  }
  // Same, but the Transamerica Pyramid narrows as it goes up. Returns { b, ring } with the outline at that height.
  hit(p) {
    const b = this.buildingAt(p.x, p.z); if (!b || b.flag !== 1) return b && { b, ring: b.p };
    if (!b.c) { let x = 0, z = 0; for (let i = 0; i < b.p.length; i += 2) { x += b.p[i]; z += b.p[i + 1]; } b.c = [x * 2 / b.p.length, z * 2 / b.p.length]; }
    const s = Math.max(.02, 1 - (p.y - b.base) / (b.top - b.base)), r = b.p.map((v, i) => b.c[i % 2] + (v - b.c[i % 2]) * s); let c = false;
    for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if ((r[i + 1] > p.z) !== (r[j + 1] > p.z) && p.x < (r[j] - r[i]) * (p.z - r[i + 1]) / (r[j + 1] - r[i + 1]) + r[i]) c = !c;
    return c ? { b, ring: r } : null;
  }

  // ---- tiles ------------------------------------------------------------
  tileMaterial(t, roof) {
    const edit = sh => {
      Object.assign(sh.uniforms, t.u);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vCW; ${roof ? 'attribute vec4 b; varying vec4 vB; varying vec3 vCN;' : ''}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>\nvCW=(modelMatrix*vec4(position,1.)).xyz; ${roof ? 'vB=b; vCN=normal;' : ''}`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${roof ? 'varying vec4 vB; varying vec3 vCN;' : ''}`)
        .replace('#include <fog_pars_fragment>', `#include <fog_pars_fragment>\n${GROUND}\n${roof ? FACADE : ''}`)
        .replace('#include <color_fragment>', roof ? `
          float fRough=.9, fMetal=0.; vec3 fc; float hh=vB.z*.1, bw=floor(vB.w+.5), bid=floor((bw+.1)/8.), bf=bw-bid*8.;
          if(vCN.y>.5 && bf<.5){ vec3 ph=photo(vCW.xz); float s=bid/256., g=texture2D(uNoise,vCW.xz*.03).r;
            vec3 own=mix(vec3(.20,.20,.20),vec3(.46,.45,.43),s)*(.7+.6*g); float lum=dot(ph,vec3(.33)); 
            fc=mix(max(ph*.9,own*.4),own,smoothstep(26.,60.,hh)); }
          else if(vCN.y>.5){ fc=bf>2.5&&bf<3.5?vec3(.42,.41,.38)*(.7+.5*texture2D(uNoise,vCW.xz*.02).r):vec3(.55,.54,.52); }
          else facade(vB,vCN,0.,fc,fRough,fMetal);
          diffuseColor.rgb=fc;` : `
          vec3 g=photo(vCW.xz); float dn=texture2D(uNoise,vCW.xz*.11).r*.6+texture2D(uNoise,vCW.xz*.027).g*.4; float cd=distance(cameraPosition,vCW);
          g*=mix(.72+.56*dn,1.,smoothstep(60.,900.,cd)); diffuseColor.rgb=g;`)
        .replace('#include <roughnessmap_fragment>', roof ? 'float roughnessFactor=fRough;' : 'float roughnessFactor=.95;')
        .replace('#include <metalnessmap_fragment>', roof ? 'float metalnessFactor=fMetal;' : 'float metalnessFactor=0.;');
    };
    return atmos(new THREE.MeshStandardMaterial({ envMapIntensity: roof ? 1 : .6 }), roof ? 'building' : 'ground', edit);
  }
  addTile(i, j) {
    const x = this.w.x0 + i * TILE, z = this.w.z0 + j * TILE, key = `${i}_${j}`;
    const t = { i, j, key, x, z, cx: x + 512, cz: z + 512, u: { uBase: { value: this.base }, uDet: { value: this.dummy }, uMix: { value: 0 }, uTile: { value: new THREE.Vector4(x, z, 0, 0) } }, hasPhoto: this.detail.has(key) };
    this.tiles.set(key, t); if (!t.hasPhoto && !this.w.b[key]) return;
    if (t.hasPhoto) { t.gmat = this.tileMaterial(t, false);
      t.lo = new THREE.Mesh(this.groundGeo(t, 4), t.gmat); t.lo.position.set(x, 0, z); t.lo.receiveShadow = true; t.lo.matrixAutoUpdate = false; t.lo.updateMatrix(); this.group.add(t.lo); }
  }
  groundGeo(t, step) {
    const n = 64 / step + 1, w = this.w, H = this.h, tw = w.tw, th = w.th, pos = [], nor = [], idx = [];
    const at = (a, b) => H[Math.min(Math.max(b, 0), th - 1) * tw + Math.min(Math.max(a, 0), tw - 1)] / 10;
    const put = (a, b, drop) => { const I = t.i * 64 + a * step, J = t.j * 64 + b * step, s = step; pos.push(a * step * 16, at(I, J) - drop, b * step * 16);
      const nx = at(I - s, J) - at(I + s, J), nz = at(I, J - s) - at(I, J + s), ny = 32 * s, l = Math.hypot(nx, ny, nz); nor.push(nx / l, ny / l, nz / l); };
    for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) put(a, b, 0);
    for (let b = 0; b < n - 1; b++) for (let a = 0; a < n - 1; a++) { const k = b * n + a; idx.push(k, k + n, k + 1, k + 1, k + n, k + n + 1); }
    const edge = (f, flip) => { const s = pos.length / 3; for (let q = 0; q < n; q++) { const [a, b] = f(q); put(a, b, 0); put(a, b, 14); }
      for (let q = 0; q < n - 1; q++) { const k = s + q * 2; flip ? idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3) : idx.push(k, k + 1, k + 2, k + 2, k + 1, k + 3); } };
    edge(q => [q, 0], true); edge(q => [q, n - 1], false); edge(q => [0, q], false); edge(q => [n - 1, q], true);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx); g.computeBoundingSphere(); return g;
  }
  buildBuildings(t) {
    const rec = this.w.b[t.key]; if (!rec) return; const dv = this.b; let o = rec[0]; const list = []; t.bins = new Map();
    let nv = 0; for (let k = 0; k < rec[2]; k++) { const n = dv.getUint16(o, true), base = dv.getInt16(o + 2, true) / 10, h = dv.getUint16(o + 4, true) / 10, flag = dv.getUint8(o + 6), seed = dv.getUint8(o + 7), p = new Float32Array(n * 2); o += 8;
      let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let q = 0; q < n; q++, o += 4) { const px = dv.getInt16(o, true) / 10, pz = dv.getInt16(o + 2, true) / 10; p[q * 2] = px; p[q * 2 + 1] = pz; x0 = Math.min(x0, px); x1 = Math.max(x1, px); z0 = Math.min(z0, pz); z1 = Math.max(z1, pz); }
      list.push({ p, base, h, flag, seed, top: base + h, x0, x1, z0, z1 }); }
    const pos = [], nor = [], bb = [], idx = [];
    const vert = (x, y, z, nx, ny, nz, u, v, h, w) => { pos.push(x, y, z); nor.push(nx * 127, ny * 127, nz * 127, 0); bb.push(Math.min(65535, u * 20), Math.max(0, v * 10), h * 10, w); return nv++; };
    const extrude = (p, y0, y1, h, w, vbase, scale) => { // scale(y01) lets towers taper
      const n = p.length / 2; let cx = 0, cz = 0; for (let q = 0; q < n; q++) { cx += p[q * 2] / n; cz += p[q * 2 + 1] / n; }
      const rings = scale ? scale.length : 2, S = r => scale ? scale[r] : [r, 1]; let u = 0;
      for (let q = 0; q < n; q++) { const a = q * 2, b = (q + 1) % n * 2, dx = p[b] - p[a], dz = p[b + 1] - p[a + 1], L = Math.hypot(dx, dz) || 1, nx = dz / L, nz = -dx / L; let pa, pb;
        for (let r = 0; r < rings; r++) { const [f, s] = S(r), y = lerp(y0, y1, f), v = y - vbase, A = vert(cx + (p[a] - cx) * s, y, cz + (p[a + 1] - cz) * s, nx, 0, nz, u, v, h, w), B = vert(cx + (p[b] - cx) * s, y, cz + (p[b + 1] - cz) * s, nx, 0, nz, u + L, v, h, w);
          if (r) idx.push(pa, A, pb, pb, A, B); pa = A; pb = B; } u += L; }
      const s = S(rings - 1)[1]; if (s < .02) return; const c = []; for (let q = 0; q < n; q++) c.push(new THREE.Vector2(cx + (p[q * 2] - cx) * s, cz + (p[q * 2 + 1] - cz) * s));
      const st = nv; for (const v of c) vert(v.x, y1, v.y, 0, 1, 0, 0, h, h, w); for (const f of THREE.ShapeUtils.triangulateShape(c, [])) idx.push(st + f[0], st + f[2], st + f[1]); };
    let tall = 0;
    for (const b of list) { const w = b.seed * 8 + b.flag, { p, h } = b;
      if (b.flag === 1) extrude(p, b.base, b.top, h, w, b.base, [[0, 1], [.8, .2], [1, .012]]);
      else if (b.flag === 2) extrude(p, b.base, b.top, h, w, b.base, [[0, 1], [.55, 1], [.7, .975], [.82, .92], [.91, .84], [.97, .75], [1, .66]]);
      else if (b.flag === 5) extrude(p, b.base, b.top, h, w, b.base, [[0, 1], [1, .01]]);
      else if (b.flag === 6) extrude(p, b.base, b.top, h, w, b.base, [0, .2, .4, .58, .74, .87, .96, 1].map(f => [f, Math.max(.01, Math.sqrt(1 - f * f))]));
      else { extrude(p, b.base, b.top, h, w, b.base);
        if (h > 26 && b.flag === 0 && p.length < 60) { const n = p.length / 2; let cx = 0, cz = 0; for (let q = 0; q < n; q++) { cx += p[q * 2] / n; cz += p[q * 2 + 1] / n; } const k = .3 + (b.seed % 40) / 130; extrude(p.map((v, q) => q % 2 ? cz + (v - cz) * k : cx + (v - cx) * k), b.top - .5, b.top + 3 + h * .025, h, b.seed * 8 + 4, b.top); } }
      if (h > 14) tall = idx.length;
      b.p = p.map((v, q) => v + (q % 2 ? t.z : t.x)); b.x0 += t.x; b.x1 += t.x; b.z0 += t.z; b.z1 += t.z;
      for (let a = Math.max(0, (b.x0 - t.x - 3) / 64 | 0); a <= Math.min(15, (b.x1 - t.x + 3) / 64 | 0); a++) for (let c = Math.max(0, (b.z0 - t.z - 3) / 64 | 0); c <= Math.min(15, (b.z1 - t.z + 3) / 64 | 0); c++) { const k = c * 16 + a; t.bins.has(k) ? t.bins.get(k).push(b) : t.bins.set(k, [b]); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(nor), 4, true)); g.setAttribute('b', new THREE.BufferAttribute(new Uint16Array(bb), 4)); g.setIndex(new THREE.BufferAttribute(new Uint32Array(idx), 1)); g.computeBoundingSphere();
    t.all = idx.length; t.tall = tall; t.bmesh = new THREE.Mesh(g, this.tileMaterial(t, true)); t.bmesh.position.set(t.x, 0, t.z); t.bmesh.castShadow = t.bmesh.receiveShadow = true; t.bmesh.matrixAutoUpdate = false; t.bmesh.updateMatrix(); this.group.add(t.bmesh);
  }
  // Streets drawn over the photos: asphalt, sidewalks and lane paint.
  buildRoads(t) {
    const list = this.roads[t.key]; t.road = null; if (!list) return; const W = [22, 16, 13, 10.5], pos = [], uv = [], idx = [], nor = []; t.lines = [];
    for (const r of list) { const c = r[0], w = W[c] / 2, P = []; for (let i = 1; i < r.length - 2; i += 2) { const ax = r[i], az = r[i + 1], bx = r[i + 2], bz = r[i + 3], l = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(l / 9)); for (let k = i > 1 ? 1 : 0; k <= n; k++) P.push([ax + (bx - ax) * k / n, az + (bz - az) * k / n]); }
      let s = 0, base = pos.length / 3; const line = { c, w, p: [], len: 0 };
      P.forEach((p, i) => { const a = P[Math.max(i - 1, 0)], b = P[Math.min(i + 1, P.length - 1)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1, nx = -dz / l, nz = dx / l; if (i) s += Math.hypot(p[0] - P[i - 1][0], p[1] - P[i - 1][1]); const y0 = this.terrain(t.x + p[0], t.z + p[1]);
        for (const k of [-1, 0, 1]) { const x = p[0] + nx * w * k, z = p[1] + nz * w * k; pos.push(x, Math.max(this.terrain(t.x + x, t.z + z), y0 - 2) + .42 - c * .05, z); uv.push(k * w, s, c, w); nor.push(0, 1, 0); }
        if (i) { const q = base + (i - 1) * 3; for (const k of [0, 1]) idx.push(q + k, q + k + 1, q + k + 3, q + k + 1, q + k + 4, q + k + 3); } line.p.push([t.x + p[0], y0, t.z + p[1], s]); }); line.len = s; if (s > 25) t.lines.push(line); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('r', new THREE.Float32BufferAttribute(uv, 4)); g.setIndex(idx); g.computeBoundingSphere();
    this.roadMat ??= atmos(new THREE.MeshStandardMaterial({ roughness: .92, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, envMapIntensity: .6 }), 'street', sh => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 r; varying vec4 vR;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvR=r;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vR; float ln(float x,float w){ float a=max(fwidth(x),.001); return clamp((w-abs(x))/a+.5,0.,1.)*min(1.,2.*w/a); }').replace('#include <color_fragment>', `
        float n1=texture2D(uNoise,vAtW.xz*.021).r, n2=texture2D(uNoise,vAtW.xz*.23).g, x=vR.x, e=vR.w-abs(x), c=vR.z;
        vec3 col=mix(vec3(.085,.087,.09),vec3(.15,.148,.142),n1)*(.8+.4*n2); float walk=1.-smoothstep(2.35,2.5,e); if(c<.5) walk=0.;
        col=mix(col,vec3(.36,.345,.32)*(.75+.4*n2)*(1.-.3*ln(fract(vR.y/1.8)-.5,.02)),walk); col*=1.-.55*ln(e-2.5,.12)*step(.5,c);
        float dash=step(fract(vR.y/11.),.36); vec3 yel=vec3(.75,.50,.08), wht=vec3(.72); 
        if(c<2.5){ col=mix(col,yel,ln(abs(x)-.16,.06)*.85); col=mix(col,wht,ln(abs(x)-3.3,.07)*dash*.8*(1.-walk)); if(c<.5) col=mix(col,wht,ln(abs(x)-6.6,.07)*dash*.8); } else col=mix(col,yel,ln(x,.06)*dash*.45);
        diffuseColor.rgb=col;`); });
    t.road = new THREE.Mesh(g, this.roadMat); t.road.position.set(t.x, 0, t.z); t.road.receiveShadow = true; t.road.updateMatrix(); t.road.matrixAutoUpdate = false; this.group.add(t.road);
  }
  carKit() {
    if (this.car) return; const box = (w, h, d, x, y, z, top = 1) => { const g = new THREE.BoxGeometry(w, h, d); const p = g.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) { p.setX(i, p.getX(i) * (top < 1 ? .84 : 1)); p.setZ(i, p.getZ(i) * top); } g.translate(x, y, z); g.computeVertexNormals(); return g; };
    const parts = [box(1.85, .62, 4.5, 0, .72, 0, .97), box(1.62, .62, 2.6, 0, 1.32, .15, .66), box(1.9, .34, .7, 0, .33, 1.4), box(1.9, .34, .7, 0, .33, -1.4)], pos = [], nor = [], col = []; parts.forEach((g, i) => { const n = g.toNonIndexed(); pos.push(...n.attributes.position.array); nor.push(...n.attributes.normal.array); for (let k = 0; k < n.attributes.position.count; k++) { const v = i === 0 ? 1 : i === 1 ? (n.attributes.normal.getY(k) > .8 ? .95 : .07) : .03; col.push(v, v, v); } });
    this.car = new THREE.BufferGeometry(); this.car.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); this.car.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); this.car.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); this.carMat = atmos(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .28, metalness: .35 }), 'vcar'); this.paint = [0xdedfdc, 0xc3c6c8, 0x202225, 0x5a5f64, 0x2a3c57, 0x8a2019, 0xaaa494, 0x36443a, 0xe9e9e6, 0x14161a].map(c => new THREE.Color(c));
  }
  place(m, i, x, y, z, dx, dy, dz) { const M = this.M4 ??= new THREE.Matrix4(), f = new THREE.Vector3(dx, dy, dz).normalize(), r = new THREE.Vector3(f.z, 0, -f.x).normalize(), u = new THREE.Vector3().crossVectors(f, r); M.makeBasis(r, u, f).setPosition(x, y, z); m.setMatrixAt(i, M); }
  parkCars(t) {
    this.carKit(); const L = []; for (const r of t.lines || []) { if (r.c < 2) continue; for (let i = 0; i < r.p.length - 1; i++) { const a = r.p[i], b = r.p[i + 1], l = Math.hypot(b[0] - a[0], b[2] - a[2]); if (l < 5) continue; const dx = (b[0] - a[0]) / l, dz = (b[2] - a[2]) / l; for (const s of [-1, 1]) if (Math.random() < .62 && L.length < 1700) { const f = .5 + (Math.random() - .5) * .3, o = (r.w - 3.5) * s; L.push([a[0] + (b[0] - a[0]) * f - dz * o, a[1] + (b[1] - a[1]) * f + .4, a[2] + (b[2] - a[2]) * f + dx * o, dx * s, (b[1] - a[1]) / l * s, dz * s]); } } }
    if (!L.length) { t.parked = null; return; } const m = t.parked = new THREE.InstancedMesh(this.car, this.carMat, L.length); L.forEach((c, i) => { this.place(m, i, ...c); m.setColorAt(i, this.paint[Math.random() * 10 | 0]); }); m.castShadow = m.receiveShadow = true; m.computeBoundingSphere(); this.group.add(m);
  }
  // Moving traffic on the streets around the player.
  traffic(p, dt) {
    this.carKit(); const N = 170; if (!this.tm) { this.tm = new THREE.InstancedMesh(this.car, this.carMat, N); this.tm.frustumCulled = false; this.tm.castShadow = true; this.tc = Array.from({ length: N }, () => ({})); for (let i = 0; i < N; i++) this.tm.setColorAt(i, this.paint[Math.random() * 10 | 0]); this.group.add(this.tm); }
    const near = []; for (const t of this.tiles.values()) if (t.d < 420 && t.lines) near.push(t); this.tn = (this.tn || 0) + 1;
    this.tc.forEach((c, i) => { if (c.r) { c.s += c.v * dt; const q = c.r.p; if (c.s <= 1 || c.s >= c.r.len - 1 || ((i + this.tn) % 40 === 0 && Math.hypot(q[0][0] - p.x, q[0][2] - p.z) > 900)) c.r = null; }
      if (!c.r && near.length && (i + this.tn) % 7 === 0) { const t = near[Math.random() * near.length | 0], r = t.lines[Math.random() * t.lines.length | 0]; if (r && r.c < 3 + (Math.random() < .3)) { c.r = r; c.k = Math.random() < .5 ? 1 : -1; c.v = c.k * (r.c ? 8 + Math.random() * 6 : 22); c.s = Math.random() * r.len; c.o = (r.c < 2 && Math.random() < .5 ? 5 : 1.9) * c.k; } }
      if (!c.r) { this.place(this.tm, i, 0, -999, 0, 0, 0, 1); return; } const q = c.r.p; let k = 0; while (k < q.length - 2 && q[k + 1][3] < c.s) k++; const a = q[k], b = q[k + 1], l = b[3] - a[3] || 1, f = Math.min(Math.max((c.s - a[3]) / l, 0), 1), dx = (b[0] - a[0]) / l, dz = (b[2] - a[2]) / l; this.place(this.tm, i, a[0] + (b[0] - a[0]) * f - dz * c.o, a[1] + (b[1] - a[1]) * f + .42, a[2] + (b[2] - a[2]) * f + dx * c.o, dx * c.k, (b[1] - a[1]) / l * c.k, dz * c.k); });
    this.tm.instanceMatrix.needsUpdate = true;
  }
  makeTreeGeo() {
    const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position; const f = new Map();
    for (let i = 0; i < p.count; i++) { const k = [p.getX(i), p.getY(i), p.getZ(i)].map(v => v.toFixed(2)).join(); if (!f.has(k)) f.set(k, .72 + Math.random() * .5); const s = f.get(k); p.setXYZ(i, p.getX(i) * s, p.getY(i) * s * 1.1, p.getZ(i) * s); }
    g.deleteAttribute('uv'); const n = p.clone(); for (let i = 0; i < n.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(n, i).normalize(); n.setXYZ(i, v.x, v.y, v.z); } g.setAttribute('normal', n); return g;
  }
  buildTrees(t) {
    const r = this.w.t[t.key]; if (!r) { t.trees = null; return; }
    const m = new THREE.InstancedMesh(this.treeGeo, this.treeMat, r[1]), M = new THREE.Matrix4(), c = new THREE.Color(), d = this.tr;
    for (let k = 0, o = r[0]; k < r[1]; k++, o += 8) { const x = d.getUint16(o, true) / 60, z = d.getUint16(o + 2, true) / 60, s = d.getUint8(o + 7) / 255, R = 3.2 + s * 3, h = this.terrain(t.x + x, t.z + z);
      M.makeRotationY(s * 40).scale({ x: R, y: R * (.9 + s * .7), z: R }); M.setPosition(x, h + R * .8, z); m.setMatrixAt(k, M);
      c.setRGB(Math.max(d.getUint8(o + 4), 34) / 255, Math.max(d.getUint8(o + 5), 44) / 255, Math.max(d.getUint8(o + 6), 26) / 255, THREE.SRGBColorSpace); m.setColorAt(k, c); }
    m.position.set(t.x, 0, t.z); m.castShadow = true; m.receiveShadow = true; m.updateMatrix(); m.matrixAutoUpdate = false; m.computeBoundingSphere(); t.trees = m; this.group.add(m);
  }
  async loadPhoto(t) {
    t.photo = 'loading'; this.loadingPhotos++;
    try { const pack = `${t.i >> 1}_${t.j >> 1}`; // one photo covers 2 x 2 tiles
      if (!this.packs.has(pack)) this.packs.set(pack, fetch(`world/p${pack}.jpg`).then(r => { if (!r.ok) throw r.status; return r.blob(); }));
      const im = await createImageBitmap(await this.packs.get(pack), t.i % 2 * 1024, t.j % 2 * 1024, 1024, 1024, { imageOrientation: 'flipY' }), x = new THREE.Texture(im); this.photoSetup(x); this.renderer.initTexture(x); im.close?.(); t.u.uDet.value = x; t.photo = x; t.fade = true; }
    catch { this.packs.delete(`${t.i >> 1}_${t.j >> 1}`); t.photo = null; } this.loadingPhotos--;
  }
  // Decide what each tile shows from here. budget = heavy jobs allowed this frame.
  update(p, dt, budget = 1) {
    const jobs = [];
    for (const t of this.tiles.values()) {
      const d = Math.hypot(Math.max(Math.abs(p.x - t.cx) - 512, 0), Math.max(Math.abs(p.z - t.cz) - 512, 0)); t.d = d;
      if (t.hasPhoto) {
        if (d < 2300 && !t.photo && this.loadingPhotos < 4) this.loadPhoto(t);
        if (d > 3600 && t.photo && t.photo !== 'loading') { t.u.uMix.value = 0; t.u.uDet.value = this.dummy; t.photo.dispose(); t.photo = null; t.fade = false; }
        if (t.fade) { t.u.uMix.value = Math.min(1, t.u.uMix.value + dt * 2); if (t.u.uMix.value >= 1) t.fade = false; }
        if (d < 1700 && !t.hi) jobs.push([d, () => { t.hi = new THREE.Mesh(this.groundGeo(t, 1), t.gmat); t.hi.position.copy(t.lo.position); t.hi.receiveShadow = true; t.hi.updateMatrix(); t.hi.matrixAutoUpdate = false; this.group.add(t.hi); }]);
        const hi = !!t.hi && d < 2600; if (t.hi) t.hi.visible = hi; t.lo.visible = !hi;
        if (d < 1500 && t.road === undefined) jobs.push([d + 100, () => this.buildRoads(t)]);
        if (t.road) t.road.visible = d < 2400;
        if (d < 260 && t.parked === undefined && t.road) jobs.push([d + 200, () => this.parkCars(t)]);
        if (t.parked) t.parked.visible = d < 600;
        if (d < 1050 && t.trees === undefined) jobs.push([d + 300, () => this.buildTrees(t)]);
        if (t.trees) t.trees.visible = d < 1700;
      }
      if (this.w.b[t.key]) {
        if (d < 9000 && t.bmesh === undefined) jobs.push([d, () => this.buildBuildings(t)]);
        if (t.bmesh) { t.bmesh.geometry.setDrawRange(0, d < 3000 ? t.all : t.tall); t.bmesh.visible = d < 10500; }
      }
    }
    this.pending = jobs.length; if (!jobs.length) return;
    jobs.sort((a, b) => a[0] - b[0]); for (let k = 0; k < Math.min(budget, jobs.length); k++) jobs[k][1]();
  }
}
