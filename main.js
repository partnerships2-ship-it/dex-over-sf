// Dex over San Francisco: game loop, flight, camera, HUD.
import * as THREE from 'three';
import { shared, SUN, makeSky, makeWater, makeEnvironment } from './atmosphere.js';
import { City } from './city.js';
import { Landmarks } from './landmarks.js';
import { Hero } from './hero.js';
import { Course, makeCourses } from './missions.js';

const $ = id => document.getElementById(id), V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = THREE.MathUtils.clamp, damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const TEST = location.hash === '#test', TOUCH = matchMedia('(pointer:coarse)').matches;

let renderer; try { renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: TEST }); } catch (e) { $('load').textContent = 'This browser can\'t show 3D right now. Turn on hardware acceleration in its settings, or open the game in desktop Chrome.'; throw e; }
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = .92; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
let dpr = Math.min(devicePixelRatio, TOUCH ? 1.25 : 1.5);
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(62, 1, 1.2, 45000); scene.fog = new THREE.FogExp2(0xffffff, 1e-5);
const sky = makeSky(); scene.add(sky); scene.environment = makeEnvironment(renderer); scene.environmentIntensity = .85;
const sun = new THREE.DirectionalLight(0xffe0b8, 3.7); sun.castShadow = true; sun.shadow.mapSize.set(TOUCH ? 1024 : 4096, TOUCH ? 1024 : 4096); sun.shadow.bias = -.0004; sun.shadow.normalBias = .9; scene.add(sun, sun.target);
const SH = 420; Object.assign(sun.shadow.camera, { left: -SH, right: SH, top: SH, bottom: -SH, near: 10, far: 2600 });

// ---------------------------------------------------------------- state
const START = { p: [-1650, 178, -120], yaw: 1.06, pitch: -.07 };
const S = { p: V(...START.p), v: V(), yaw: START.yaw, pitch: START.pitch, mode: 'air', roll: 0, tilt: 0, damage: 0, goal: 0, t: 0, shake: 0, playing: false, face: START.yaw, walk: 0, hp: 100, energy: 1, tired: false, inv: 0, cd: 0, spin: 0, dodge: 0, hold: 0, dead: 0, over: false, cam: V(), camYaw: START.yaw, camPitch: START.pitch, fov: 62, dist: 7 };
const keys = new Set(), hero = new Hero(), city = new City(renderer); let marks, water, ready = false, course, courses = [], cur = null, hard = false;
// ---------------------------------------------------------------- input
const canvas = $('view'); let drag = false, last = [0, 0];
const steer = (dx, dy, k = .0021) => { S.yaw -= dx * k; S.pitch = clamp(S.pitch - dy * k, -1.45, 1.35); };
const locked = () => document.pointerLockElement === canvas;
addEventListener('keydown', e => { if (e.repeat) return; if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault(); keys.add(e.code);
  if (e.code === 'KeyR' && S.playing) cur ? startCourse(cur) : reset(); if ((e.code === 'KeyQ' || e.code === 'KeyE') && S.playing) roll(e.code === 'KeyE' ? 1 : -1); if (e.code === 'KeyM') sound.toggle(); if (e.code === 'Escape' && S.playing && !locked()) pause(true); });
addEventListener('keyup', e => keys.delete(e.code)); addEventListener('blur', () => keys.clear());
canvas.addEventListener('pointerdown', e => { if (!S.playing) return; drag = true; last = [e.clientX, e.clientY]; canvas.setPointerCapture?.(e.pointerId); if (e.pointerType === 'touch') keys.add('KeyW'); else if (!locked()) lock(); });
canvas.addEventListener('pointerup', e => { drag = false; if (e.pointerType === 'touch') keys.delete('KeyW'); });
canvas.addEventListener('pointermove', e => { if (!S.playing) return; if (locked()) steer(e.movementX, e.movementY); else if (drag) { steer(e.clientX - last[0], e.clientY - last[1], .0042); last = [e.clientX, e.clientY]; } });
let hadLock = false; document.addEventListener('pointerlockchange', () => { if (locked()) hadLock = true; else if (hadLock && S.playing) { hadLock = false; pause(true); } });
function lock() { try { canvas.requestPointerLock?.()?.catch?.(() => { }); } catch { } }
$('boost').addEventListener('pointerdown', () => keys.add('ShiftLeft')); for (const n of ['pointerup', 'pointercancel', 'pointerleave']) $('boost').addEventListener(n, () => keys.delete('ShiftLeft'));
function play() { if (!ready) return; S.playing = true; document.body.className = 'playing' + (cur ? ' run' : ''); sound.start(); if (!TOUCH) lock(); document.activeElement?.blur?.(); }
function screen(name, title, text, stats = []) { S.playing = false; keys.clear(); hadLock = false; if (locked()) document.exitPointerLock(); document.body.className = name; sound.wind(0); $('ptitle').textContent = title; $('ptext').textContent = text; $('stats').replaceChildren(...stats.flatMap(([a, b]) => { const x = document.createElement('dt'), y = document.createElement('dd'); x.textContent = a; y.textContent = b; return [x, y]; })); }
function pause() { if (S.over || S.dead) return; screen('paused', 'Paused', cur ? cur.name : 'Free flight'); buttons(['Keep flying', play], cur && ['Restart', () => startCourse(cur)], ['All courses', home]); }
function buttons(...l) { $('acts').replaceChildren(...l.filter(Boolean).map(([n, f], i) => { const b = document.createElement('button'); b.textContent = n; if (!i) b.className = 'main'; b.onclick = f; return b; })); }

// ---------------------------------------------------------------- courses: start, fail, win
let best = {}; try { best = JSON.parse(localStorage.getItem('dex-best') || '{}'); } catch { }
const key = m => m.id + (hard ? '-brutal' : ''), clock = s => Math.floor(s / 60) + ':' + (s % 60).toFixed(1).padStart(4, '0'), money = v => '$' + (v >= 1e6 ? (v / 1e6).toFixed(1) + 'M' : Math.round(v / 1e3) * 1e3).toLocaleString();
function home() { S.playing = false; S.over = false; S.dead = 0; cur = null; course.end(); setStorm(0); document.body.className = 'ready'; if (locked()) { hadLock = false; document.exitPointerLock(); } reset(); sound.wind(0); list(); }
function list() { $('list').replaceChildren(...courses.map((m, i) => { const b = document.createElement('button'), n = document.createElement('b'), d = document.createElement('span'), r = document.createElement('em'), z = best[key(m)]; n.textContent = `${i + 1}. ${m.name}`; d.textContent = m.brief; r.textContent = z ? clock(z) : 'Not beaten'; b.append(n, r, d); b.onclick = () => startCourse(m); return b; })); $('hard').textContent = hard ? 'Difficulty: Brutal' : 'Difficulty: Hard'; }
$('hard').onclick = () => { hard = !hard; list(); }; $('free').onclick = () => { cur = null; course.end(); setStorm(0); reset(); Object.assign(S, { hp: 100, energy: 1, dead: 0, over: false, hold: 0, damage: 0 }); play(); };
let stormT = 0; function setStorm(v) { stormT = v; }
function startCourse(m) { cur = m; Object.assign(S, { hp: 100, energy: 1, tired: false, inv: 0, cd: 0, spin: 0, dodge: 0, dead: 0, over: false, hold: 2.4, damage: 0, mode: 'air', roll: 0, tilt: 0, shake: 0, walk: 0 }); S.p.copy(m.start); S.v.set(0, 0, 0); const d = m.gates[0].p.clone().sub(m.start); S.yaw = S.camYaw = S.face = lastYaw = Math.atan2(-d.x, -d.z); S.pitch = S.camPitch = clamp(Math.asin(d.y / d.length()), -.6, .6); setStorm(m.storm ? 1 : 0); course.begin(m, hard); count = 4; flash = 0; play(); }
let count = 0;
function fail(why) { if (S.over || S.dead) return; S.over = true; const m = cur; setTimeout(() => { if (cur !== m || !S.over) return; screen('ended bad', why, `${m.name}: you got through ${course.i} of ${m.gates.length} gates.`, [['Hits taken', course.hits], ['Damage bill', money(S.damage)]]); buttons(['Try again', () => startCourse(m)], ['All courses', home]); }, TEST ? 0 : 500); sound.play('fail'); }
function die(why) { if (S.dead || S.over) return; S.dead = .01; S.why = why; course.boom(S.p, 2); S.shake = 1.4; }
function win() { if (S.over) return; S.over = true; const m = cur, t = course.used, k = key(m), rec = !best[k] || t < best[k]; if (rec) { best[k] = t; try { localStorage.setItem('dex-best', JSON.stringify(best)); } catch { } } sound.play('win'); say('Course beaten'); const i = courses.indexOf(m);
  setTimeout(() => { if (cur !== m || !S.over) return; screen('ended good', course.hits ? 'Course beaten' : 'Beaten without a scratch', rec ? `${m.name}: new best time.` : `${m.name}: your best is ${clock(best[k])}.`, [['Time', clock(t)], ['Hits taken', course.hits], ['Gates missed', course.miss], ['Damage bill', money(S.damage)]]); buttons(courses[i + 1] ? ['Next: ' + courses[i + 1].name, () => startCourse(courses[i + 1])] : ['Run it again', () => startCourse(m)], ['Run it again', () => startCourse(m)], ['All courses', home]); }, TEST ? 0 : 1300); }
function hurt(n, why) { if (!cur || S.inv > 0 || S.dead || S.over) return; S.hp -= n * (hard ? 1.35 : 1); S.inv = .6; S.shake = Math.max(S.shake, .5 + n / 40); flash = 1; sound.play('hurt'); if (S.hp <= 0) { S.hp = 0; die(why); } else if (n > 9) say(why); }
let flash = 0;
function roll(d) { if (S.cd > 0 || S.mode !== 'air' || S.dead || S.hold > 0) return; S.cd = 1.15; S.dodge = .4; S.spin = d; S.spinT = 0; S.inv = Math.max(S.inv, .42); S.v.addScaledVector(right.set(Math.cos(S.yaw), 0, -Math.sin(S.yaw)), d * 62); for (const q of course.missiles) if (q.p.distanceTo(S.p) < 170) q.lost = 1.3; sound.play('roll'); }
function reset() { S.p.set(...START.p); S.v.set(0, 0, 0); S.yaw = START.yaw; S.pitch = START.pitch; S.face = S.camYaw = lastYaw = START.yaw; Object.assign(S, { mode: 'air', roll: 0, tilt: 0, spin: 0, shake: 0, walk: 0 }); }

// ---------------------------------------------------------------- sound: wind and impacts
const sound = { on: true, start() { if (this.ctx) return this.ctx.resume(); try { const c = this.ctx = new AudioContext(), n = c.sampleRate * 3, b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0); let l = 0; for (let i = 0; i < n; i++) { l = l * .97 + (Math.random() * 2 - 1) * .03; d[i] = l * 6 * Math.min(1, i / 4e3, (n - i) / 4e3) || 0; }
      const s = c.createBufferSource(); s.buffer = b; s.loop = true; this.f = c.createBiquadFilter(); this.f.type = 'lowpass'; this.g = c.createGain(); this.g.gain.value = 0; s.connect(this.f).connect(this.g).connect(c.destination); s.start(); this.noise = b; } catch { } },
  wind(v) { if (!this.g) return; const c = this.ctx.currentTime; this.g.gain.setTargetAtTime(this.on ? Math.min(.55, .02 + v / 420) : 0, c, .15); this.f.frequency.setTargetAtTime(160 + v * 7, c, .15); },
  hit(k) { if (!this.g || !this.on) return; const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; f.type = 'lowpass'; f.frequency.setValueAtTime(900, c.currentTime); f.frequency.exponentialRampToValueAtTime(60, c.currentTime + .5); g.gain.setValueAtTime(1.6 * k, c.currentTime); g.gain.exponentialRampToValueAtTime(.001, c.currentTime + .8); s.connect(f).connect(g).connect(c.destination); s.start(0, Math.random()); s.stop(c.currentTime + .9); },
  tone(f0, f1, d, type = 'sine', g = .2, at = 0) { if (!this.g || !this.on) return; const c = this.ctx, o = c.createOscillator(), a = c.createGain(), t = c.currentTime + at; o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + d); a.gain.setValueAtTime(g, t); a.gain.exponentialRampToValueAtTime(.001, t + d); o.connect(a).connect(c.destination); o.start(t); o.stop(t + d + .02); },
  play(n, v = 0) { const T = (...a) => this.tone(...a); if (n === 'gate') { const f = 520 * 2 ** ((v % 12) / 12); T(f, f, .16, 'triangle', .22); T(f * 1.5, f * 1.5, .22, 'triangle', .18, .06); } else if (n === 'bad') T(210, 90, .35, 'sawtooth', .12); else if (n === 'alarm') for (const k of [0, .16, .32]) T(880, 700, .11, 'square', .07, k); else if (n === 'launch') { this.hit(.35); T(140, 520, .5, 'sawtooth', .06); } else if (n === 'beep') T(1250, 1250, .05, 'square', .06); else if (n === 'zap') T(1800, 120, .22, 'sawtooth', .14); else if (n === 'hurt') this.hit(.6); else if (n === 'roll') T(260, 620, .2, 'sine', .14); else if (n === 'smash') { this.hit(.5); T(300, 900, .15, 'triangle', .15); } else if (n === 'heal') { T(440, 660, .15, 'triangle', .2); T(660, 990, .25, 'triangle', .2, .12); } else if (n === 'count') T(440, 440, .12, 'triangle', .25); else if (n === 'go') T(880, 880, .35, 'triangle', .28); else if (n === 'thunder') { this.hit(1.3); setTimeout(() => this.hit(.7), 180); } else if (n === 'win') [523, 659, 784, 1047].forEach((f, i) => T(f, f, .3, 'triangle', .22, i * .11)); else if (n === 'fail') { T(330, 160, .5, 'triangle', .22); T(247, 110, .8, 'triangle', .22, .18); } },
  toggle() { this.on = !this.on; say(this.on ? 'Sound on' : 'Sound off'); } };

// ---------------------------------------------------------------- debris and dust
const debris = (() => { const N = 160, m = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0xb5aca0, roughness: .95, fog: false }), N), P = Array.from({ length: N }, () => ({ p: V(0, -999, 0), v: V(), r: V(), s: 0, life: 0 })), M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(); m.frustumCulled = false; m.castShadow = true; let i = 0;
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 2, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,.7)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const tx = new THREE.CanvasTexture(c), dust = Array.from({ length: 40 }, () => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tx, color: 0xb9ae9e, transparent: true, opacity: 0, depthWrite: false, fog: false })); s.visible = false; s.d = { v: V(), life: 0 }; scene.add(s); return s; }); let j = 0; scene.add(m);
  return { burst(p, n, k) { for (let a = 0; a < 26 * k; a++) { const b = P[i++ % N]; b.p.copy(p).add(V(Math.random() - .5, Math.random() - .5, Math.random() - .5).multiplyScalar(3)); b.v.copy(n).multiplyScalar(6 + Math.random() * 22 * k).add(V((Math.random() - .5) * 22, Math.random() * 16, (Math.random() - .5) * 22)); b.r.set(Math.random() * 9, Math.random() * 9, Math.random() * 9); b.s = .15 + Math.random() ** 2 * 1.1; b.life = 4; }
      for (let a = 0; a < 9 * k; a++) { const s = dust[j++ % 40]; s.visible = true; s.position.copy(p).add(V((Math.random() - .5) * 4, (Math.random() - .5) * 4, (Math.random() - .5) * 4)); s.d.v.copy(n).multiplyScalar(5 + Math.random() * 8).add(V(Math.random() * 6 - 3, Math.random() * 4, Math.random() * 6 - 3)); s.d.life = 1; s.scale.setScalar(4); } },
    update(dt) { P.forEach((b, k) => { if (b.life > 0) { b.life -= dt; b.v.y -= 20 * dt; b.p.addScaledVector(b.v, dt); q.setFromEuler(e.set(b.r.x * b.life, b.r.y * b.life, b.r.z * b.life)); M.compose(b.p, q, V(b.s, b.s * .7, b.s * 1.2)); } else M.makeScale(0, 0, 0); m.setMatrixAt(k, M); }); m.instanceMatrix.needsUpdate = true;
      for (const s of dust) if (s.visible) { s.d.life -= dt * .55; s.position.addScaledVector(s.d.v, dt); s.d.v.multiplyScalar(1 - dt); s.scale.addScalar(dt * 13); s.material.opacity = Math.max(0, s.d.life) * .5; if (s.d.life <= 0) s.visible = false; } } }; })();

// Faint streaks of air at speed
const streaks = (() => { const N = 90, a = new Float32Array(N * 6), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(a, 3)); const m = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, fog: false, depthWrite: false })); m.frustumCulled = false; scene.add(m); const P = Array.from({ length: N }, () => V(1e9)), t = V();
  return dt => { const v = S.v.length(), k = clamp((v - 90) / 200, 0, 1); m.material.opacity = k * .22; m.visible = k > .01; if (!m.visible) return; const d = t.copy(S.v).normalize(); P.forEach((p, i) => { const r = p.clone().sub(camera.position); if (r.lengthSq() > 3600 || r.dot(d) < -6) p.copy(camera.position).addScaledVector(d, 20 + Math.random() * 38).add(V((Math.random() - .5) * 44, (Math.random() - .5) * 30, (Math.random() - .5) * 44)); a.set([p.x, p.y, p.z, p.x - d.x * v * .018, p.y - d.y * v * .018, p.z - d.z * v * .018], i * 6); }); g.attributes.position.needsUpdate = true; }; })();

// ---------------------------------------------------------------- flight
const fwd = V(), right = V(), want = V(), n = V(), old = V();
function floorAt(p) { // highest thing he could stand on from here
  let y = Math.max(city.terrain(p.x, p.z), 0); const b = city.hit(p)?.b; if (b && p.y > b.top - 2.5) y = Math.max(y, b.top); return Math.max(y, marks.deckAt(p)); }
function impact(normal, into) { if (into < 26) return; hurt((into - 16) * .27, 'Flew into something solid'); if (into < 34) return; const k = clamp(into / 190, .2, 1); S.damage += Math.round((into * into * 14 + Math.random() * 9e3) / 1e3) * 1e3; S.shake = Math.max(S.shake, k * 1.3); debris.burst(S.p, normal, k); sound.hit(k); }
function bump(normal) { const into = -S.v.dot(normal); if (into > 0) { impact(normal, into); S.v.addScaledVector(normal, into * (into > 90 ? 1.25 : 1.02)); if (into > 34) S.v.multiplyScalar(.55); } }

function step(dt) {
  S.t += dt; S.inv -= dt; S.cd -= dt; S.dodge -= dt;
  if (S.hold > 0) { S.hold -= dt; const n = Math.ceil(S.hold / .8); if (n !== count && n > 0) { count = n; say(String(n)); sound.play('count'); } if (S.hold <= 0) { say('Go'); sound.play('go'); } S.v.set(0, 0, 0); course.update(dt, S.t); steer(0, 0); return; }
  if (S.dead) { S.dead += dt; S.v.multiplyScalar(1 - dt * 1.2); S.v.y -= 42 * dt; S.p.addScaledVector(S.v, dt); const g = floorAt(S.p) + .6; if (S.p.y < g) { S.p.y = g; S.v.multiplyScalar(.4); S.v.y *= -.3; } if (Math.random() < .6) course.puff(S.p, 1.1, 1.1, 2); course.update(dt, S.t); if (S.dead > 1.7) { S.dead = 0; fail(S.why); } return; }
  const k = c => keys.has(c), f = (k('KeyW') ? 1 : 0) - (k('KeyS') ? 1 : 0), s = (k('KeyD') ? 1 : 0) - (k('KeyA') ? 1 : 0), push = k('ShiftLeft') || k('ShiftRight'), boost = push && (!cur || (!S.tired && S.energy > 0)), lift = (k('Space') ? 1 : 0) - (k('KeyC') || k('ControlLeft') ? 1 : 0);
  steer(((k('ArrowRight') ? 1 : 0) - (k('ArrowLeft') ? 1 : 0)) * dt * 800, ((k('ArrowDown') ? 1 : 0) - (k('ArrowUp') ? 1 : 0)) * dt * 520);
  if (cur) { if (boost && f > 0 && S.mode === 'air') { S.energy -= dt / 3.4; if (S.energy <= 0) { S.energy = 0; S.tired = true; } } else S.energy = Math.min(1, S.energy + dt / 8.5); if (S.tired && S.energy > .3) S.tired = false; }
  const cp = Math.cos(S.pitch); fwd.set(-Math.sin(S.yaw) * cp, Math.sin(S.pitch), -Math.cos(S.yaw) * cp); right.set(Math.cos(S.yaw), 0, -Math.sin(S.yaw)); const R = 1;
  if (S.mode === 'ground') {
    want.set(-Math.sin(S.yaw), 0, -Math.cos(S.yaw)).multiplyScalar(f).addScaledVector(right, s); if (want.lengthSq()) want.normalize().multiplyScalar(boost ? 15 : 4.6); S.v.x = damp(S.v.x, want.x, 9, dt); S.v.z = damp(S.v.z, want.z, 9, dt); S.v.y = 0; S.walk = Math.hypot(S.v.x, S.v.z);
    if (S.walk > .4) { let d = Math.atan2(-S.v.x, -S.v.z) - S.face; d = Math.atan2(Math.sin(d), Math.cos(d)); S.face += d * Math.min(1, dt * 10); }
    if (lift > 0) { S.mode = 'air'; S.v.y = 26; S.p.y += .3; debris.burst(S.p.clone().add(V(0, -1, 0)), V(0, .3, 0), .12); }
  } else {
    const top = boost ? 270 : 78; want.copy(fwd).multiplyScalar(f > 0 ? top : f < 0 ? -26 : 0).addScaledVector(right, s * (f > 0 ? 24 : 26)); want.y += lift * (boost ? 60 : 30);
    const rate = f > 0 ? (S.v.length() > top + 5 ? .9 : boost ? 1.15 : 1.7) : 1.5; S.v.x = damp(S.v.x, want.x, rate, dt); S.v.y = damp(S.v.y, want.y, rate * 1.15, dt); S.v.z = damp(S.v.z, want.z, rate, dt); S.walk = 0; if (cur?.storm) { const w = Math.sin(S.t * .7) * Math.sin(S.t * .31 + 1) * (hard ? 40 : 25); S.v.x += w * dt; S.v.z += w * .6 * dt; }
  }
  // move in short hops so he can't tunnel through a wall at speed
  const hops = Math.max(1, Math.ceil(S.v.length() * dt / 2.2));
  for (let h = 0; h < hops; h++) {
    old.copy(S.p); S.p.addScaledVector(S.v, dt / hops); S.p.x = clamp(S.p.x, -8000, 8000); S.p.z = clamp(S.p.z, -7000, 8000); S.p.y = Math.min(S.p.y, 1900);
    const in_ = city.hit(S.p), b = in_?.b;
    if (b && S.p.y - R < b.top - 1.5 && S.p.y + R > b.base) { // came in through a wall: step back out along the nearest edge
      let best = 1e9; const q = in_.ring; for (let i = 0, j = q.length - 2; i < q.length; j = i, i += 2) { const ax = q[j], az = q[j + 1], ex = q[i] - ax, ez = q[i + 1] - az, l = ex * ex + ez * ez || 1, t = clamp(((S.p.x - ax) * ex + (S.p.z - az) * ez) / l, 0, 1), dx = ax + ex * t - S.p.x, dz = az + ez * t - S.p.z, d = dx * dx + dz * dz; if (d < best) { best = d; n.set(dx, 0, dz); } }
      const d = Math.sqrt(best) || .01; n.divideScalar(d); S.p.addScaledVector(n, d + .7); bump(n); }
    const c = marks.collide(S.p, R); if (c) bump(c);
    const g = floorAt(S.p), wet = g <= .01;
    if (S.mode === 'air' && S.p.y - R < g) { S.p.y = g + R; if (wet) { if (S.v.y < 0) { if (S.v.y < -40) { S.shake = .4; } S.v.y *= -.05; } } else { const slow = S.v.length() < 40 || (S.v.y < -4 && Math.hypot(S.v.x, S.v.z) < 42); n.set(0, 1, 0); if (slow) { S.mode = 'ground'; S.face = S.yaw; S.shake = Math.max(S.shake, clamp(-S.v.y / 60, 0, .5)); S.v.y = 0; } else bump(n); } }
    course.hop(old, S.p); if (S.over && cur) { }
    if (S.mode === 'ground') { if (S.p.y - R > g + 2.2) { S.mode = 'air'; } else S.p.y = damp(S.p.y, g + R, 18, dt / hops); }
  }
  course.update(dt, S.t);
}
let sayT; function say(t) { const e = $('say'); e.textContent = t; e.className = 'on'; clearTimeout(sayT); sayT = setTimeout(() => e.className = '', 2600); }

// ---------------------------------------------------------------- pose, camera, HUD
const qy = new THREE.Quaternion(), qx = new THREE.Quaternion(), qr = new THREE.Quaternion(), X = V(1), Y = V(0, 1), Z = V(0, 0, 1); let lastYaw = S.yaw;
function present(dt) {
  const sp = S.v.length(), air = S.mode === 'air'; let dy = S.yaw - lastYaw; lastYaw = S.yaw; const turn = dt ? clamp(dy / dt, -3, 3) : 0;
  S.roll = damp(S.roll, air ? clamp(turn * .55 - ((keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0)) * .42, -1.1, 1.1) : 0, 5, dt); S.tilt = damp(S.tilt, air ? clamp((sp - 5) / 32, 0, 1) : 0, 6, dt);
  if (air) S.face = S.yaw; const climb = sp > 6 ? Math.asin(clamp(S.v.y / sp, -1, 1)) : 0; const back = S.v.x * -Math.sin(S.yaw) + S.v.z * -Math.cos(S.yaw) < -2;
  qy.setFromAxisAngle(Y, S.face); qx.setFromAxisAngle(X, -(Math.PI / 2 - climb) * S.tilt * (back ? -.18 : .97)); if (S.spin) { S.spinT += dt / .5; if (S.spinT >= 1) S.spin = 0; } qr.setFromAxisAngle(Y, S.roll * S.tilt + (S.spin ? S.spin * Math.PI * 2 * (S.spinT * S.spinT * (3 - 2 * S.spinT)) : 0) + (S.dead ? S.dead * 7 : 0));
  hero.root.quaternion.copy(qy).multiply(qx).multiply(qr); if (S.tilt < .95) hero.root.quaternion.multiply(qr.setFromAxisAngle(Z, S.roll * .3 * (1 - S.tilt)));
  hero.root.position.copy(S.p); if (air && sp < 8) hero.root.position.y += Math.sin(S.t * 1.8) * .12; hero.update(dt, { mode: S.mode, speed: sp, walk: S.walk, t: S.t });
  // chase camera
  S.camYaw += (S.yaw - S.camYaw) * (1 - Math.exp(-14 * dt)); S.camPitch = damp(S.camPitch, S.pitch, 14, dt); const cp = Math.cos(S.camPitch), d = S.dist = damp(S.dist, air ? 4.7 + Math.min(sp, 270) * .008 : 4.6, 4, dt); fwd.set(-Math.sin(S.camYaw) * cp, Math.sin(S.camPitch), -Math.cos(S.camYaw) * cp);
  camera.position.copy(S.p).addScaledVector(fwd, -d); camera.position.y += air ? 1.2 : 1.15;
  const b = city.hit(camera.position)?.b; if (b && camera.position.y < b.top + .8) for (let i = 1; i <= 8; i++) { camera.position.copy(S.p).addScaledVector(fwd, -d * (1 - i / 9)); camera.position.y += .9; const c = city.hit(camera.position)?.b; if (!c || camera.position.y > c.top + .5) break; }
  camera.position.y = Math.max(camera.position.y, Math.max(city.terrain(camera.position.x, camera.position.z), 0) + .7);
  camera.rotation.set(S.camPitch, S.camYaw, S.roll * .10 * S.tilt, 'YXZ'); if (S.dead) { camera.position.y += S.dead * 3; camera.lookAt(S.p); } if (S.shake > .01) { const k = S.shake * .035; camera.rotation.x += (Math.random() - .5) * k; camera.rotation.y += (Math.random() - .5) * k; S.shake *= Math.exp(-5 * dt); }
  S.fov = damp(S.fov, 60 + clamp(sp / 270, 0, 1) * 24, 4, dt); if (Math.abs(camera.fov - S.fov) > .01) { camera.fov = S.fov; camera.updateProjectionMatrix(); }
  // sun shadow follows him, snapped to texels so edges don't crawl
  const tx = SH * 2 / sun.shadow.mapSize.x, L = sun.target.position; L.copy(S.p).addScaledVector(fwd, 210); L.y = Math.min(S.p.y, Math.max(city.terrain(L.x, L.z), 0) + 120); const u = V().crossVectors(SUN, Y).normalize(), w = V().crossVectors(u, SUN), a = L.dot(u), c2 = L.dot(w); L.addScaledVector(u, Math.round(a / tx) * tx - a).addScaledVector(w, Math.round(c2 / tx) * tx - c2); sun.position.copy(L).addScaledVector(SUN, 1300);
  water.position.set(Math.round(camera.position.x / 100) * 100, 0, Math.round(camera.position.z / 100) * 100); shared.uTime.value = S.t; const st = shared.uStorm; st.value = damp(st.value, stormT, 2.5, dt); const L2 = st.value, fl = course.flash; sun.intensity = 3.7 * (1 - .8 * L2) + fl * 5 * L2; scene.environmentIntensity = .85 * (1 - .55 * L2) + fl * .9; renderer.toneMappingExposure = .92 * (1 + .25 * L2) + fl * .5; debris.update(dt); streaks(dt); hud(sp);
}
const mini = $('map').getContext('2d'), pin = $('pin'), pv = V(); let mapImg, hudT = 0, shown = 0;
const arrows = Array.from({ length: 4 }, () => { const e = document.createElement('div'); e.className = 'warn hud'; document.body.append(e); return e; }); let beepT = 0;
function place(e, p, W, H, m) { pv.copy(p).project(camera); const behind = pv.z > 1; let x = behind ? -pv.x : pv.x, y = behind ? -pv.y : pv.y; const off = behind || Math.abs(x) > .94 || Math.abs(y) > .86; if (off) { const k = 1 / Math.max(Math.abs(x) / .92, Math.abs(y) / .8, 1e-3); x *= k; y *= k; } e.style.transform = `translate(${(x * .5 + .5) * W}px,${(-y * .5 + .5) * H}px)`; return off; }
function hud(sp) {
  const g = S.playing && cur ? course.target() : null, W = innerWidth, H = innerHeight; camera.updateMatrixWorld();
  if (g) { place(pin, g, W, H); const d = S.p.distanceTo(g); $('dist').textContent = Math.round(d) + ' m'; pin.hidden = false; } else pin.hidden = true;
  let near = 1e9; arrows.forEach((e, i) => { const q = course.missiles[i]; if (!q || !S.playing) { e.hidden = true; return; } e.hidden = false; const d = q.p.distanceTo(S.p); near = Math.min(near, d); place(e, q.p, W, H); e.textContent = Math.round(d); e.style.opacity = q.lost > 0 ? .35 : 1; }); if (near < 420 && S.t - beepT > clamp(near / 700, .07, .5)) { beepT = S.t; sound.play('beep'); }
  flash = Math.max(0, flash - .03); $('hurt').style.opacity = flash * .8 + (cur && S.hp < 30 ? .25 + .12 * Math.sin(S.t * 7) : 0);
  if (S.t - hudT < .05 && S.t > hudT) return; hudT = S.t; shown += (S.damage - shown) * .3; if (Math.abs(S.damage - shown) < 500) shown = S.damage; const m = cur;
  $('goal').textContent = m ? m.name : 'Free flight'; $('count').textContent = m ? (course.i < m.gates.length ? `Gate ${course.i + 1} of ${m.gates.length}` : m.finish?.text ?? '') + (course.miss ? `, ${course.max - course.miss} miss${course.max - course.miss === 1 ? '' : 'es'} left` : '') : 'No timer, no enemies'; $('time').textContent = m ? course.left.toFixed(1) : ''; $('time').className = 'hud' + (m && course.left < 10 ? ' low' : '');
  $('hp').style.width = S.hp + '%'; $('hp').className = S.hp < 30 ? 'low' : ''; $('en').style.width = S.energy * 100 + '%'; $('en').className = S.tired ? 'low' : '';
  $('dmg').textContent = money(shown); $('spd').textContent = Math.round(sp * 2.237); $('alt').textContent = Math.max(0, Math.round((S.p.y - 1) * 3.281)).toLocaleString();
  if (!mapImg) return; const Q = 300, r = Q / 2, z = cur ? .3 : .155; mini.setTransform(1, 0, 0, 1, 0, 0); mini.clearRect(0, 0, Q, Q); mini.save(); mini.beginPath(); mini.arc(r, r, r - 2, 0, 7); mini.clip(); mini.fillStyle = '#27454c'; mini.fillRect(0, 0, Q, Q); mini.translate(r, r); mini.rotate(S.yaw); mini.scale(z, z); mini.translate(-S.p.x, -S.p.z); mini.drawImage(mapImg, -8192, -7168, 16384, 15360); mini.restore();
  const dot = (p, col, R) => { const dx = (p.x - S.p.x) * z, dz = (p.z - S.p.z) * z, c = Math.cos(S.yaw), s = Math.sin(S.yaw); let x = dx * c - dz * s, y = dx * s + dz * c; const l = Math.hypot(x, y), m = r - 16; if (l > m) { x *= m / l; y *= m / l; } else if (R < 0 && l > m) return; mini.fillStyle = col; mini.strokeStyle = '#15191c'; mini.lineWidth = 3; mini.beginPath(); mini.arc(r + x, r + y, Math.abs(R), 0, 7); mini.stroke(); mini.fill(); };
  if (cur) { for (let i = 3; i > 0; i--) { const q = cur.gates[course.i + i]; if (q) dot(q.p, '#fff', 5); } for (const d of course.drones) dot(d.p, '#ff3b1f', 5); for (const d of course.missiles) dot(d.p, '#ff8a1f', 5); if (g) dot(g, '#ffd23c', 10); }
  mini.fillStyle = '#fff'; mini.strokeStyle = '#15191c'; mini.lineWidth = 4; mini.beginPath(); mini.moveTo(r, r - 16); mini.lineTo(r + 11, r + 12); mini.lineTo(r, r + 6); mini.lineTo(r - 11, r + 12); mini.closePath(); mini.stroke(); mini.fill();
}

// ---------------------------------------------------------------- loop
function resize() { renderer.setPixelRatio(dpr); renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();
const slow = { n: 0, t: 0 };
function frame(dt) { marks.update(dt, S.t); if (S.p.y < 420) city.traffic(S.p, dt); city.update(S.p, dt, S.playing ? 1 : 3); present(dt); renderer.render(scene, camera); }
let prev = 0; function loop(now) {
  requestAnimationFrame(loop); const raw = (now - prev) / 1000, dt = Math.min(raw, .05); prev = now; if (S.playing) { step(dt); sound.wind(S.v.length()); } else { S.t += dt; S.camYaw = S.yaw; }
  frame(dt); slow.n++; slow.t += raw; if (slow.n === 90) { const fps = 90 / slow.t; slow.n = slow.t = 0; if (document.visibilityState === 'visible' && !city.pending) { if (fps < 42 && dpr > .75) { dpr = Math.max(.75, dpr * .82); resize(); } else if (fps > 58 && dpr < Math.min(devicePixelRatio, 1.5) && fps < 200) { dpr = Math.min(devicePixelRatio, 1.5, dpr * 1.06); resize(); } } }
}
(async () => {
  try {
    const bar = $('bar'); const wn = new THREE.TextureLoader().loadAsync('assets/waternormals.jpg');
    await Promise.all([city.load(p => { bar.style.width = p * 100 + '%'; $('load').textContent = `Loading San Francisco, ${Math.round(p * 100)}%`; }), hero.load()]);
    $('load').textContent = 'Putting up 115,000 buildings'; await new Promise(r => setTimeout(r, 30)); marks = new Landmarks(city); water = makeWater(await wn); scene.add(city.group, marks.group, water, hero.root);
    courses = makeCourses(marks, city, await (await fetch('world/courses.json')).json()); course = new Course(scene, city, marks, S, { camera, hurt, say, win, fail, sfx: (n, v) => sound.play(n, v), boom: (p, s) => { const d = p.distanceTo(S.p); if (d < 260) { sound.hit(s * .6 * (1 - d / 280)); if (d < 40) S.shake = Math.max(S.shake, .4 * s); } }, gate() { S.energy = Math.min(1, S.energy + .1); S.hp = Math.min(100, S.hp + 3); }, heal(n) { S.hp = Math.min(100, S.hp + n); say('Suit repaired'); sound.play('heal'); }, smash() { S.energy = Math.min(1, S.energy + .18); S.shake = .35; say('Smashed it'); sound.play('smash'); }, knock(n, v) { S.v.addScaledVector(n, v); } });
    const c = document.createElement('canvas'); c.width = 1024; c.height = 960; const g = c.getContext('2d'); g.translate(0, 960); g.scale(1, -1); g.drawImage(city.base.image, 0, 0, 1024, 960); mapImg = c;
    if (TEST) { window.G = { shared, S, keys, step, frame, city, marks, hero, camera, renderer, THREE, scene, course, courses, startCourse, roll, home, setHard: v => { hard = v; }, sun, fill(n = 400) { for (let i = 0; i < n; i++) { city.update(S.p, .1, 6); if (!city.pending) break; } } }; ready = true; window.done = 1; return; }
    for (let i = 0; i < 40; i++) { city.update(S.p, .016, 2); bar.style.width = '100%'; if (i % 4 === 0) await new Promise(r => setTimeout(r)); }
    ready = true; home(); prev = performance.now(); requestAnimationFrame(loop);
  } catch (e) { console.error(e); $('load').textContent = 'The city didn\'t load. Refresh the page to try again.'; $('load').title = String(e); }
})();
