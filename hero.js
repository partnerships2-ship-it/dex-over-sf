// Dex: body, suit, helmet, and every pose he has. All movement is computed here, there are no animation files.
import * as THREE from 'three';
import { GLTFLoader } from './lib/loaders/GLTFLoader.js';
import { atmos } from './atmosphere.js';
import { unpack } from './city.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), va = V(0, 0, 0), vb = V(0, 0, 0);
// Limb directions in body space (+y is the top of his head, -z is where his chest faces)
const POSES = {
  hover: { LeftArm: [-.5, -.86, .06], LeftForeArm: [-.24, -.93, -.28], RightArm: [.5, -.86, .06], RightForeArm: [.24, -.93, -.28], LeftUpLeg: [-.1, -.98, -.16], LeftLeg: [-.04, -.93, .36], RightUpLeg: [.1, -.99, .02], RightLeg: [.05, -.97, .22], LeftFoot: [-.1, -.8, -.6], RightFoot: [.1, -.85, -.5], look: 0 },
  cruise: { LeftArm: [-.6, -.79, .1], LeftForeArm: [-.4, -.91, -.06], RightArm: [.6, -.79, .1], RightForeArm: [.4, -.91, -.06], LeftUpLeg: [-.13, -.99, .06], LeftLeg: [-.1, -.98, .16], RightUpLeg: [.13, -.99, -.03], RightLeg: [.1, -.99, .1], LeftFoot: [-.08, -.97, -.2], RightFoot: [.08, -.97, -.2], look: 1 },
  boost: { LeftArm: [-.3, -.95, .05], LeftForeArm: [-.16, -.98, -.06], RightArm: [.3, .94, -.12], RightForeArm: [.06, .99, -.08], LeftUpLeg: [-.07, -.99, .03], LeftLeg: [-.05, -.99, .1], RightUpLeg: [.07, -.98, -.18], RightLeg: [.05, -.95, .28], LeftFoot: [-.04, -.98, -.15], RightFoot: [.04, -.98, -.15], look: 1.1 },
};
const ORDER = ['LeftArm', 'LeftForeArm', 'RightArm', 'RightForeArm', 'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'RightUpLeg', 'RightLeg', 'RightFoot'];
const CHILD = { LeftArm: 'LeftForeArm', LeftForeArm: 'LeftHand', RightArm: 'RightForeArm', RightForeArm: 'RightHand', LeftUpLeg: 'LeftLeg', LeftLeg: 'LeftFoot', LeftFoot: 'LeftToeBase', RightUpLeg: 'RightLeg', RightLeg: 'RightFoot', RightFoot: 'RightToeBase' };
const mix = (a, b, t) => a + (b - a) * t, down = a => [0, -Math.cos(a), -Math.sin(a)]; // a > 0 swings a limb forward

// Standing, walking and running from one stride clock. v is ground speed in m/s.
function stride(ph, v, t) {
  const k = Math.min(1, v / 1.5), r = Math.min(1, Math.max(0, (v - 4) / 6)), o = {}, A = k * mix(.42, .85, r), bend = mix(.3, 1.45, r) * k;
  for (const [n, s, f] of [['Left', -1, 0], ['Right', 1, Math.PI]]) {
    const c = Math.sin(ph + f), lift = Math.max(0, Math.cos(ph + f)), hip = A * c + r * .25 * k, knee = .06 + bend * lift + r * .3 * k * Math.max(0, -c);
    const U = down(hip), L = down(hip - knee), arm = -c * k * mix(.38, .85, r) + .02 * Math.sin(t * 1.6), el = mix(.18, 1.45, r) + .15 * k;
    o[n + 'UpLeg'] = [s * .045, U[1], U[2]]; o[n + 'Leg'] = [s * .02, L[1], L[2]]; const toe = hip - knee + .55 * lift * k * -1 + 1.25; o[n + 'Foot'] = [s * .1, -Math.cos(toe), -Math.sin(toe)];
    const a = down(arm - r * .15), b = down(arm + el - r * .15); o[n + 'Arm'] = [s * mix(.17, .22, r), a[1], a[2]]; o[n + 'ForeArm'] = [s * mix(.08, -.15, r), b[1], b[2]];
  }
  return { o, bob: -k * mix(.022, .05, r) * (1 - Math.abs(Math.cos(ph))) - r * .04, lean: r * .2 * k + k * .03 };
}

export class Hero {
  constructor() { this.root = new THREE.Group(); this.w = { hover: 0, cruise: 1, boost: 0, ground: 0 }; this.ph = 0; }
  async load() {
    const [g, suit] = await Promise.all([new GLTFLoader().parseAsync(await unpack(await (await fetch('assets/dex.json')).blob()), 'assets/'), new THREE.TextureLoader().loadAsync('assets/suit.jpg')]), m = this.model = g.scene;
    suit.colorSpace = THREE.SRGBColorSpace; suit.flipY = false; suit.anisotropy = 8; m.rotation.y = Math.PI; m.position.y = -1; this.root.add(m); this.bones = {};
    const mats = {
      visor: new THREE.MeshStandardMaterial({ color: 0x07090c, roughness: .05, metalness: .9, envMapIntensity: 1.7 }), helmet: new THREE.MeshStandardMaterial({ color: 0x17191b, roughness: .34, metalness: .25 }), rubber: new THREE.MeshStandardMaterial({ color: 0x0c0d0e, roughness: .85 }),
      suit: new THREE.MeshStandardMaterial({ roughness: .68, metalness: .02 }) };
    m.traverse(o => { if (o.isBone) this.bones[o.name] = o; if (!o.isMesh) return; o.castShadow = o.receiveShadow = true; o.frustumCulled = false; const n = Object.keys(mats).find(k => o.material.name.startsWith(k)) || 'suit';
      o.material = n !== 'suit' ? atmos(mats[n], n) : atmos(mats.suit, 'suit', sh => { // two photos, blended where the body turns from front to back
        sh.uniforms.uSuit = { value: suit }; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 uv1; varying vec4 vSU; varying float vFB;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSU=vec4(uv,uv1); vFB=smoothstep(-.3,.3,normal.z);');
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uSuit; varying vec4 vSU; varying float vFB;').replace('#include <map_fragment>', 'diffuseColor.rgb*=mix(texture2D(uSuit,vSU.zw).rgb,texture2D(uSuit,vSU.xy).rgb,vFB);'); }); });
    this.bindQ = {}; for (const k in this.bones) this.bindQ[k] = this.bones[k].quaternion.clone(); this.hip = this.bones.Hips.position.clone();
  }
  // Point a bone along a body-space direction.
  aim(name, dir) {
    const b = this.bones[name], c = this.bones[CHILD[name]]; if (!b || !c) return; b.updateWorldMatrix(true, true);
    va.setFromMatrixPosition(b.matrixWorld); vb.setFromMatrixPosition(c.matrixWorld).sub(va).normalize(); this.root.getWorldQuaternion(qa); va.copy(dir).applyQuaternion(qa).normalize();
    qb.setFromUnitVectors(vb, va); b.parent.getWorldQuaternion(qa); b.quaternion.premultiply(qa.clone().invert().multiply(qb).multiply(qa));
  }
  tilt(name, a) { const b = this.bones[name]; this.root.getWorldQuaternion(qa); const ax = V(1, 0, 0).applyQuaternion(qa); b.parent.updateWorldMatrix(true, false); b.parent.getWorldQuaternion(qb); b.quaternion.premultiply(qa.setFromAxisAngle(ax.applyQuaternion(qb.invert()), a)); }
  update(dt, s) { // s: { mode, speed, walk, t }
    const goal = s.mode === 'ground' ? 'ground' : s.speed > 125 ? 'boost' : s.speed > 14 ? 'cruise' : 'hover', w = this.w; let n = 0; for (const k in w) { w[k] += ((k === goal ? 1 : 0) - w[k]) * Math.min(1, dt * 7); n += w[k]; }
    this.ph += dt * (s.walk < 5 ? s.walk * 1.75 + (s.walk > .3 ? 1.5 : 0) : 8 + s.walk * .42); const g = stride(this.ph, s.walk, s.t), G = w.ground / n, air = 1 - G;
    for (const k in this.bones) this.bones[k].quaternion.copy(this.bindQ[k]); this.bones.Hips.position.copy(this.hip); this.model.position.y = -1 + g.bob * G; let look = 0; const d = V(0, 0, 0), flutter = Math.sin(s.t * 9) * .036 * Math.min(1, s.speed / 60);
    this.tilt('Spine', -g.lean * G); this.tilt('Spine1', .12 * air);
    for (const b of ORDER) { const q = g.o[b], L = b[0] === 'L' ? 1 : -1; d.set(q[0] * G, q[1] * G, q[2] * G); for (const p of ['hover', 'cruise', 'boost']) { const e = POSES[p][b], k = w[p] / n; d.x += e[0] * k; d.y += e[1] * k; d.z += e[2] * k; } if (/Leg/.test(b)) d.z += air * (flutter * L + Math.sin(s.t * 1.7 + (L > 0 ? 0 : 1)) * .03 * w.hover); this.aim(b, d); }
    for (const p of ['hover', 'cruise', 'boost']) look += POSES[p].look * w[p] / n; this.tilt('Neck', .42 * look + g.lean * .4 * G); this.tilt('Head', .5 * look + g.lean * .5 * G);
  }
}
