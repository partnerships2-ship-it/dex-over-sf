// Hand-built landmarks: Golden Gate Bridge, Bay Bridge, Sutro Tower, Ferry Building clock, boats and bridge traffic.
import * as THREE from 'three';
import { mergeGeometries } from './lib/utils/BufferGeometryUtils.js';
import { atmos } from './atmosphere.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0);
const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
function beam(a, b, w, d = w) { // box between two points
  const l = a.distanceTo(b), g = new THREE.BoxGeometry(w, l, d), q = new THREE.Quaternion().setFromUnitVectors(UP, b.clone().sub(a).normalize());
  return g.applyQuaternion(q).translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
}
const steel = (hex, r = .55) => atmos(new THREE.MeshStandardMaterial({ color: hex, roughness: r, metalness: .15 }), 'steel', sh => {
  sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
    float sn=texture2D(uNoise,vAtW.xz*.03+vAtW.y*.021).r; diffuseColor.rgb*=.80+.34*sn;`); });

function roadTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 256; const g = c.getContext('2d');
  g.fillStyle = '#46474a'; g.fillRect(0, 0, 256, 256); for (let i = 0; i < 5000; i++) { g.fillStyle = `rgba(${Math.random() < .5 ? '0,0,0' : '255,255,255'},.05)`; g.fillRect(Math.random() * 256, Math.random() * 256, 2, 5); }
  g.fillStyle = '#8c8a86'; g.fillRect(0, 0, 26, 256); g.fillRect(230, 0, 26, 256);
  g.fillStyle = '#e9e7de'; for (const x of [60, 94, 162, 196]) g.fillRect(x - 1, 0, 3, 110); g.fillStyle = '#e8b73a'; g.fillRect(126, 0, 4, 256);
  const t = new THREE.CanvasTexture(c); t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16; return t;
}

export class Landmarks {
  constructor(city) {
    this.group = new THREE.Group(); this.solids = []; this.decks = []; this.movers = []; this.city = city; this.road = roadTexture();
    this.goldenGate(); this.bayBridge(); this.sutro(); this.ferryClock(); this.boats();
  }
  add(parts, mat, parent = this.group) { const g = mergeGeometries(parts.map(p => p.index ? p.toNonIndexed() : p)); const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; parent.add(m); return m; }
  // Local frame: origin under the first tower at sea level, +z along the bridge.
  frame(x, z, x2, z2) { const o = new THREE.Group(); o.position.set(x, 0, z); o.rotation.y = Math.atan2(x2 - x, z2 - z); o.updateMatrixWorld(); this.group.add(o); return o; }
  solid(o, w, h, d, x, y, z) { this.solids.push({ inv: o.matrixWorld.clone().invert(), m: o.matrixWorld, min: V(x - w / 2, y - h / 2, z - d / 2), max: V(x + w / 2, y + h / 2, z + d / 2) }); }
  deck(o, width, z0, z1, f, tex = this.road) { // f(z) gives road height
    const n = Math.ceil((z1 - z0) / 20), p = [], u = [], ix = []; for (let i = 0; i <= n; i++) { const z = z0 + (z1 - z0) * i / n, y = f(z); p.push(-width / 2, y, z, width / 2, y, z); u.push(0, z / 12, 1, z / 12); if (i < n) { const k = i * 2; ix.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(ix); g.computeVertexNormals();
    const m = new THREE.Mesh(g, atmos(new THREE.MeshStandardMaterial({ map: tex, roughness: .9 }), 'road')); m.receiveShadow = true; o.add(m);
    this.decks.push({ inv: o.matrixWorld.clone().invert(), w: width / 2, z0, z1, f });
  }
  cable(o, pts, r, x, mat, seg) { const c = new THREE.CatmullRomCurve3(pts.map(p => V(x, p[1], p[0])), false, 'catmullrom', .1); const m = new THREE.Mesh(new THREE.TubeGeometry(c, seg, r, 7), mat); m.castShadow = true; o.add(m); }
  traffic(o, lanes, z0, z1, f, count) {
    const body = mergeGeometries([box(1.9, .75, 4.5, 0, .75, 0), box(1.65, .65, 2.3, 0, 1.4, -.2)]), m = new THREE.InstancedMesh(body, atmos(new THREE.MeshStandardMaterial({ roughness: .3, metalness: .4 }), 'car'), count), c = new THREE.Color(), cars = [];
    const cols = [0xe8e8e6, 0xd2d4d6, 0x1b1d20, 0x5b6066, 0x27364d, 0x8b1f1c, 0xb9b4a6, 0x33413a];
    for (let i = 0; i < count; i++) { const l = i % lanes.length; cars.push({ x: lanes[l], z: z0 + Math.random() * (z1 - z0), v: (lanes[l] < 0 ? 1 : -1) * (17 + Math.random() * 6) }); m.setColorAt(i, c.set(cols[Math.random() * cols.length | 0])); }
    m.frustumCulled = false; m.castShadow = true; o.add(m); const M = new THREE.Matrix4();
    this.movers.push(dt => { cars.forEach((k, i) => { k.z += k.v * dt; if (k.z > z1) k.z = z0; if (k.z < z0) k.z = z1; M.makeTranslation(k.x, f(k.z), k.z); m.setMatrixAt(i, M); }); m.instanceMatrix.needsUpdate = true; });
  }

  goldenGate() {
    const S = [-3321, -670], N = [-3438, -1951], L = Math.hypot(N[0] - S[0], N[1] - S[1]), o = this.frame(...S, ...N), orange = steel(0xb83a24, .62), concrete = steel(0xb5ada0, .95);
    const SIDE = 343, road = z => 70 + 9 * Math.max(0, 1 - ((z - L / 2) / (L / 2 + SIDE)) ** 2), W = 13.7, p = [];
    const tower = z => {
      const st = [[4, 72, 9.6, 16.5], [72, 122, 8.4, 14], [122, 163, 7.4, 12], [163, 197, 6.4, 10.2], [197, 227, 5.4, 8.6]];
      for (const s of [-1, 1]) { for (const [a, b, w, d] of st) { p.push(box(w, b - a, d, s * W, (a + b) / 2, z)); // legs with fluted faces
            for (const f of [-.3, 0, .3]) { p.push(box(w * .16, b - a - 3, d + .9, s * W + f * w, (a + b) / 2, z)); } for (const f of [-.3, 0, .3]) p.push(box(w + .8, b - a - 3, d * .14, s * W, (a + b) / 2, z + f * d)); p.push(box(w + 1.1, 1.6, d + 1.1, s * W, b - .8, z)); }
        p.push(box(6.4, 3.2, 10.4, s * W, 228.4, z)); this.solid(o, 10, 228, 17, s * W, 114, z); }
      for (const [y, h, d] of [[119, 11, 8], [160, 9.5, 7.2], [194, 8.5, 6.4], [223, 8, 5.8]]) { p.push(box(W * 2 - 4, h, d, 0, y, z), box(W * 2 - 6, h * .55, d + 1.1, 0, y, z)); for (let k = -3; k <= 3; k++) p.push(box(.7, h, d + 1.7, k * 2.7, y, z)); this.solid(o, W * 2, h, d, 0, y, z); }
      for (const [a, b] of [[8, 36], [36, 62]]) for (const s of [-1, 1]) p.push(beam(V(-W * s, a, z), V(W * s, b, z), 3, 4)); p.push(box(W * 2, 4, 6, 0, 36, z), box(W * 2, 5, 9, 0, 63, z));
    };
    tower(0); tower(L);
    for (const s of [-W, W]) for (let z = -SIDE - 40; z < L + SIDE; z += 7.6) { // stiffening truss
      const y = road(z), y2 = road(z + 7.6), k = Math.round(z / 7.6) % 2; p.push(beam(V(s, y - .3, z), V(s, y2 - .3, z + 7.6), .9, 1.1), beam(V(s, y - 7.6, z), V(s, y2 - 7.6, z + 7.6), .9, 1.1), box(.5, 7.4, .5, s, y - 4, z), k ? beam(V(s, y - .5, z), V(s, y2 - 7.4, z + 7.6), .5) : beam(V(s, y - 7.4, z), V(s, y2 - .5, z + 7.6), .5));
      p.push(beam(V(s, y + 1.3, z), V(s, y2 + 1.3, z + 7.6), .22)); if (s < 0) p.push(box(W * 2, 1.2, .8, 0, y - .9, z), box(W * 2, .8, .6, 0, y - 7.4, z)); }
    const sag = z => { const t = (z - L / 2) / (L / 2); return road(L / 2) + 3 + (228 - road(L / 2) - 3) * t * t; }, side = (t, end) => 228 + (road(end) + 4 - 228) * t - 26 * t * (1 - t);
    for (const s of [-W, W]) {
      const main = []; for (let i = 0; i <= 40; i++) main.push([L * i / 40, sag(L * i / 40)]); this.cable(o, main, .62, s, orange, 120);
      for (const [z0, dir] of [[0, -1], [L, 1]]) { const q = []; for (let i = 0; i <= 12; i++) q.push([z0 + dir * SIDE * i / 12, side(i / 12, z0 + dir * SIDE)]); this.cable(o, q, .62, s, orange, 40); }
      for (let z = -SIDE + 15.2; z < L + SIDE - 5; z += 15.24) { if (Math.abs(z) < 9 || Math.abs(z - L) < 9) continue; const top = z < 0 ? side(-z / SIDE, -SIDE) : z > L ? side((z - L) / SIDE, L + SIDE) : sag(z), y = road(z); if (top - y > 1) for (const q of [-.25, .25]) p.push(box(.16, top - y, .16, s, (top + y) / 2, z + q)); }
      for (let z = -SIDE; z < L + SIDE; z += 45.7) p.push(box(.3, 9, .3, s * .93, road(z) + 4.5, z), box(2.4, .3, .4, s * .86, road(z) + 9, z));
    }
    this.add(p, orange, o);
    const c = []; for (const z of [-SIDE, -SIDE - 98]) for (const s of [-1, 1]) c.push(box(9, road(z) + 10, 15, s * 18, (road(z) + 10) / 2 - 4, z)); for (const z of [L + SIDE]) for (const s of [-1, 1]) c.push(box(9, 40, 15, s * 18, 60, z));
    c.push(new THREE.CylinderGeometry(1, 1, 9, 40).scale(29, 1, 50).rotateY(Math.PI / 2).translate(0, 2, 0), box(56, 14, 28, 0, 2, L));
    this.add(c, concrete, o);
    const a = []; for (let i = 0; i < 16; i++) { const t0 = i / 16, t1 = (i + 1) / 16, y = t => 14 + 46 * (1 - (2 * t - 1) ** 2), z = t => -SIDE - t * 98; for (const s of [-10, 10]) { a.push(beam(V(s, y(t0), z(t0)), V(s, y(t1), z(t1)), 1.6)); a.push(box(.7, 62 - y(t0), .7, s, (62 + y(t0)) / 2, z(t0))); } } this.add(a, orange, o);
    this.deck(o, 26.4, -SIDE - 330, L + SIDE + 150, z => z < -SIDE ? road(-SIDE) - (-SIDE - z) * .012 : z > L + SIDE ? road(L + SIDE) + (z - L - SIDE) * .01 : road(z));
    const cols = []; for (let z = -SIDE - 120; z > -SIDE - 320; z -= 26) for (const s of [-10, 10]) cols.push(box(2, 62, 2, s, 34, z)); this.add(cols, orange, o);
    this.traffic(o, [-9, -5.6, -2.2, 2.2, 5.6, 9], -SIDE - 300, L + SIDE + 100, z => z < -SIDE ? road(-SIDE) - (-SIDE - z) * .012 : z > L + SIDE ? road(L + SIDE) : road(z), 120);
    this.gg = { o, L };
  }

  bayBridge() {
    const grey = steel(0x8f979c, .6), T = [[4780, 1929], [5235, 1379], [5484, 1097], [5730, 803], [6177, 268]], A = [4612, 2087], B = [6445, -77];
    const o = this.frame(...A, ...B), inv = o.matrixWorld.clone().invert(), zs = T.map(t => V(t[0], 0, t[1]).applyMatrix4(inv).z), L = V(B[0], 0, B[1]).applyMatrix4(inv).z, p = [], road = z => 58 + 6 * Math.sin(Math.min(Math.max(z / L, 0), 1) * Math.PI), W = 10.5;
    zs.forEach((z, i) => { if (i === 2) { p.push(box(28, 84, 58, 0, 38, z)); this.solid(o, 28, 84, 58, 0, 38, z); return; }
      for (const s of [-1, 1]) { p.push(beam(V(s * W * 1.18, -2, z), V(s * W * .95, 158, z), 4.4, 7)); this.solid(o, 6, 160, 8, s * W * 1.05, 78, z); }
      for (const [a, b] of [[6, 50], [72, 100], [100, 128], [128, 152]]) for (const s of [-1, 1]) p.push(beam(V(-W * s, a, z), V(W * s, b, z), 1.6, 2.4)); p.push(box(W * 2, 4, 6, 0, 154, z), box(34, 10, 26, 0, 1, z)); });
    for (const s of [-W, W]) for (let z = 0; z < L; z += 9.4) { const k = Math.round(z / 9.4) % 2; p.push(box(.9, .9, 9.6, s, road(z) + .3, z + 4.7), box(.9, .9, 9.6, s, road(z) - 9, z + 4.7), beam(V(s, k ? road(z) : road(z) - 9, z), V(s, k ? road(z) - 9 : road(z), z + 9.4), .6)); if (s < 0) p.push(box(W * 2, .7, 9.4, 0, road(z) - 7, z + 4.7)); }
    const spans = [[0, 62, zs[0], 160], [zs[0], 160, zs[1], 160], [zs[1], 160, zs[2], 78], [zs[2], 78, zs[3], 160], [zs[3], 160, zs[4], 160], [zs[4], 160, L, 64]];
    for (const [a, ya, b, yb] of spans) { const both = ya > 150 && yb > 150, y = t => both ? 68 + (160 - 68) * (2 * t - 1) ** 2 : ya + (yb - ya) * t - 24 * t * (1 - t) * 2; for (const s of [-W, W]) { const q = []; for (let i = 0; i <= 24; i++) q.push([a + (b - a) * i / 24, y(i / 24)]); this.cable(o, q, .5, s, grey, 60);
        for (let z = a + 12; z < b - 6; z += 12.5) { const h = y((z - a) / (b - a)) - road(z); if (h > 1) p.push(box(.22, h, .22, s, road(z) + h / 2, z)); } } }
    this.add(p, grey, o); this.deck(o, 19, -520, L + 60, z => z < 0 ? 58 + z * .055 : road(z)); this.traffic(o, [-7, -3.6, 0.01, 3.6, 7], -480, L, z => z < 0 ? 58 + z * .055 : road(z), 90);
    const c = []; for (let z = -20; z > -520; z -= 36) for (const s of [-7, 7]) c.push(box(2.4, 58, 2.4, s, 28 + z * .055, z)); this.add(c, steel(0xa39d92, .95), o);
    // east span: single white tower
    const w = this.frame(7176, -806, 8160, -1160), white = steel(0xe4e6e6, .5), q = []; for (const s of [-1, 1]) for (const d of [-3, 3]) q.push(beam(V(s * 3.4, 0, d), V(s * 1.6, 160, d * .5), 3.2)); q.push(box(66, 3, 1400, 0, 44, 380));
    for (const s of [-30, 30]) for (let i = 1; i < 14; i++) { q.push(beam(V(s, 46, i * 27), V(0, 158 - i * 3, i * 1.2), .4)); if (i < 8) q.push(beam(V(s, 46, -i * 24), V(0, 158 - i * 4, 0), .4)); } this.add(q, white, w); this.solid(w, 10, 160, 10, 0, 80, 0);
  }

  sutro() {
    const x = -1126, z = 5860, y0 = this.city.terrain(x, z), red = [], white = [], leg = (k, h) => { const a = k * Math.PI * 2 / 3 + .5, r = h < 170 ? 23 - h * .072 : 10.8 + (h - 170) * .06; return V(Math.cos(a) * r, h, Math.sin(a) * r); }, hs = [0, 30, 60, 90, 118, 145, 170, 200, 228];
    for (let i = 0; i < hs.length - 1; i++) for (let k = 0; k < 3; k++) { const to = i % 2 ? white : red; to.push(beam(leg(k, hs[i]), leg(k, hs[i + 1]), 4.2)); if (i) to.push(beam(leg(k, hs[i]), leg((k + 1) % 3, hs[i]), 2.6)); if (i > 1) to.push(beam(leg(k, hs[i]), leg((k + 1) % 3, hs[i + 1]), 1)); }
    for (let k = 0; k < 3; k++) { const t = leg(k, 228); red.push(beam(t, V(t.x, 262, t.z), 2.4)); white.push(beam(V(t.x, 262, t.z), V(t.x, k ? 285 : 297, t.z), 1.4)); red.push(beam(t, leg((k + 1) % 3, 228), 3)); }
    const o = new THREE.Group(); o.position.set(x, y0 - 2, z); o.updateMatrixWorld(); this.group.add(o); this.add(red, steel(0xb23a2a, .7), o); this.add(white, steel(0xe8e6e0, .7), o); this.solid(o, 24, 228, 24, 0, 114, 0); this.sutroTop = V(x, y0 + 228, z);
  }
  ferryClock() {
    const o = new THREE.Group(); o.position.set(4068, 2, 1388); o.rotation.y = .62; o.updateMatrixWorld(); this.group.add(o);
    this.add([box(10, 48, 10, 0, 24, 0), box(8.6, 9, 8.6, 0, 52, 0), box(6.8, 7, 6.8, 0, 60, 0), box(5, 5, 5, 0, 66, 0), new THREE.ConeGeometry(2.8, 8, 8).toNonIndexed().translate(0, 72, 0), box(11, 1, 11, 0, 48, 0)], steel(0xcfc8b8, .9), o); this.solid(o, 10, 70, 10, 0, 35, 0);
    const face = new THREE.CylinderGeometry(3.3, 3.3, .4, 32).rotateX(Math.PI / 2), f = []; for (let k = 0; k < 4; k++) f.push(face.clone().translate(0, 41, 5.1).rotateY(k * Math.PI / 2)); this.add(f, steel(0xf4f2ea, .6), o);
  }
  boats() {
    const sail = new THREE.BufferGeometry(); sail.setAttribute('position', new THREE.Float32BufferAttribute([0, 2, -.6, 0, 17, -.4, .8, 2, -7, 0, 2, .2, 0, 14, -.1, .5, 2, 5], 3)); sail.computeVertexNormals();
    const hull = mergeGeometries([box(2.6, 1.5, 11, 0, .7, 0), box(1.6, 1, 4, 0, 1.8, -.5), box(.2, 17, .2, 0, 9, 0)].map(g => { const n = g.toNonIndexed(); n.deleteAttribute('uv'); return n; }));
    const sm = atmos(new THREE.MeshStandardMaterial({ color: 0xf4f3ee, side: THREE.DoubleSide, roughness: .8 }), 'sail'), hm = atmos(new THREE.MeshStandardMaterial({ color: 0xdfe3e4, roughness: .4 }), 'plain');
    const wakeM = atmos(new THREE.MeshBasicMaterial({ color: 0xdfe8ea, transparent: true, opacity: .34, depthWrite: false }), 'wake', sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', `diffuseColor.a*=texture2D(uNoise,vAtW.xz*.05).r*1.3;`); });
    const wake = l => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, .35, 2, -l * .11, .35, -l, l * .11, .35, -l], 3)); g.setIndex([0, 1, 2]); g.computeVertexNormals(); const m = new THREE.Mesh(g, wakeM); m.renderOrder = 2; return m; };
    const spots = [[-1500, -900], [-900, -1500], [-2300, -1300], [-400, -700], [500, -1100], [900, -1500], [2100, -900], [2500, -1600], [-2700, -700], [1700, -500], [3300, -800], [-1900, -2100]];
    spots.forEach(([x, z], i) => { const g = new THREE.Group(); g.add(new THREE.Mesh(sail, sm), new THREE.Mesh(hull, hm), wake(26)); g.position.set(x, 0, z); g.rotation.set(0, i * 1.9, .16); this.group.add(g); g.children.forEach(c => c.castShadow = c.material !== wakeM); let r = 260 + i * 20, a = i * 1.9; this.movers.push((dt, t) => { a += dt * 4 / r; g.position.set(x + Math.sin(a) * r, Math.sin(t + i) * .2, z + Math.cos(a) * r); g.rotation.y = a + Math.PI / 2; }); });
    const ferry = () => { const g = new THREE.Group(); g.add(new THREE.Mesh(mergeGeometries([box(11, 5, 42, 0, 2, 0), box(9, 3.2, 33, 0, 6, -1), box(8, 2.8, 22, 0, 9, -2), box(6, 2.4, 6, 0, 11.4, 6)]), hm), wake(150)); g.children[0].castShadow = true; this.group.add(g); return g; };
    for (const [a, b, sp] of [[[4300, 1150], [1750, -1750], 11], [[-300, -5200], [3900, 700], 13]]) { const g = ferry(), A = V(a[0], 0, a[1]), B = V(b[0], 0, b[1]), l = A.distanceTo(B); let s = Math.random() * l, d = 1; this.movers.push(dt => { s += sp * d * dt; if (s > l || s < 0) { d *= -1; s = Math.min(Math.max(s, 0), l); } g.position.lerpVectors(A, B, s / l); g.rotation.y = Math.atan2((B.x - A.x) * d, (B.z - A.z) * d); }); }
    // cargo ship heading under the bridge
    const s = new THREE.Group(), cols = [0x8f3b2c, 0x2f5b7c, 0xb08a3c, 0x5d6d5b, 0x8a8f92]; const H = new THREE.Mesh(mergeGeometries([box(34, 16, 230, 0, 6, 0), box(30, 26, 14, 0, 26, -88)]), steel(0x26343f, .7)); H.castShadow = true; s.add(H);
    cols.forEach((c, i) => { const p = []; for (let z = -70; z < 100; z += 13) for (let x = -12; x <= 12; x += 6) if ((x * 7 + z * 3 + 900 | 0) % 5 === i) p.push(box(5.6, 6 + ((x + z + 400 | 0) % 3) * 4, 12.4, x, 18, z)); if (p.length) this.add(p, steel(c, .8), s); });
    s.add(wake(520)); this.group.add(s); let q = .1; this.movers.push(dt => { q = (q + dt * 6 / 7000) % 1; s.position.set(-6800 + q * 7000, 0, -1250 - 160 * Math.sin(q * 3)); s.rotation.y = Math.PI / 2; });
  }
  update(dt, t) { for (const m of this.movers) m(dt, t); }
  deckAt(p, v = V(0, 0, 0)) { let y = -1e9; for (const d of this.decks) { v.copy(p).applyMatrix4(d.inv); if (Math.abs(v.x) < d.w && v.z > d.z0 && v.z < d.z1) { const h = d.f(v.z); if (p.y > h - 4) y = Math.max(y, h); } } return y; }
  // Push a sphere out of landmark boxes; returns the contact normal or null.
  collide(p, r) {
    const v = V(0, 0, 0); for (const s of this.solids) { v.copy(p).applyMatrix4(s.inv); if (v.x < s.min.x - r || v.x > s.max.x + r || v.y < s.min.y - r || v.y > s.max.y + r || v.z < s.min.z - r || v.z > s.max.z + r) continue;
      const e = [[s.max.x + r - v.x, 1, 0, 0], [v.x - s.min.x + r, -1, 0, 0], [s.max.y + r - v.y, 0, 1, 0], [s.max.z + r - v.z, 0, 0, 1], [v.z - s.min.z + r, 0, 0, -1]].sort((a, b) => a[0] - b[0])[0], n = V(e[1], e[2], e[3]); v.addScaledVector(n, e[0]); p.copy(v.applyMatrix4(s.m)); return n.transformDirection(s.m); }
    for (const d of this.decks) { v.copy(p).applyMatrix4(d.inv); if (Math.abs(v.x) > d.w + r || v.z < d.z0 || v.z > d.z1) continue; const h = d.f(v.z); if (v.y < h - 3.5 && v.y > h - 9 - r) { p.y = h - 9 - r; return V(0, -1, 0); } }
    return null;
  }
}
