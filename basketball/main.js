import * as THREE from 'three';
import * as P from './physics.js?5';
import { Player } from './player.js?5';
import { buildArena, ballMesh } from './arena.js?5';
import { initSound, play, setVolume } from './sound.js';
import { Link, newCode } from './net.js';

const $ = (id) => document.getElementById(id), RAD = Math.PI / 180, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const store = { get(k, d) { try { return localStorage.getItem('hoops.' + k) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('hoops.' + k, v); } catch {} } };
const WIN = 21, WINDUP = 0.13, V0 = 4.5, V1 = 13.5, ELEV = 46;
const query = new URLSearchParams(location.search), DEBUG = query.has('debug');
const set = { sens: +store.get('sens', 1), vol: +store.get('vol', 0.7), assist: store.get('assist', '1') === '1', full: store.get('full', '1') === '1', arc: true };

await Promise.race([document.fonts.load('40px "Black Han Sans"', '현황 0123 ABC').catch(() => {}), new Promise((r) => setTimeout(r, 2500))]);

// ───── 화면 준비
let renderer, why = '';
for (const o of [{ antialias: true, powerPreference: 'high-performance' }, { antialias: false }, { antialias: false, powerPreference: 'low-power', precision: 'mediump' }]) { // 안 되면 더 가벼운 옵션으로 다시 시도
  const c = $('view').cloneNode(); $('view').replaceWith(c); c.addEventListener('webglcontextcreationerror', (e) => { why = e.statusMessage || why; });
  try { renderer = new THREE.WebGLRenderer({ canvas: c, ...o }); break; } catch (e) { why = why || e.message; }
}
if (!renderer) {
  const L = $('loading'), add = (t, cls) => { const p = document.createElement('p'); p.textContent = t; p.className = cls; L.append(p); };
  L.textContent = ''; const d = document.createElement('div'); L.append(d);
  add('이 브라우저에서 3D 그래픽이 꺼져 있어요', 'big'); add('1. 새 탭 주소창에 chrome://settings/system 을 입력하세요 (엣지는 edge://settings/system)', ''); add('2. "가능한 경우 그래픽 가속 사용"을 켜세요', ''); add('3. "다시 시작"을 누르고 이 페이지를 다시 여세요', ''); add('원인: ' + why.slice(0, 300), 'why');
  d.append(...L.querySelectorAll('p')); throw new Error('WebGL: ' + why);
}
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75)); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.95;
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(62, 1, 0.08, 120), arena = buildArena(scene, renderer);
const fit = () => { renderer.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); }; addEventListener('resize', fit); fit();
const ballM = ballMesh(); scene.add(ballM);
const models = [
  new Player({ skin: 0xc98d62, hair: 0x17110e, main: 0xc8201b, trim: 0xfbf6ec, num: '1', shoe: 0xc8201b }),
  new Player({ skin: 0x8d5a3b, hair: 0x100c0a, main: 0x1f3f8f, trim: 0xffd9a0, num: '7', shoe: 0x1c2c55 }),
];
models.forEach((m) => scene.add(m.root));
const dots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.026, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffe2b0, transparent: true, opacity: 0.85, fog: false }), 64); dots.frustumCulled = false; dots.count = 0; scene.add(dots);
const tag = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthTest: false })); tag.scale.set(1.1, 0.275, 1); tag.visible = false; scene.add(tag);
function setTag(name) { const c = document.createElement('canvas'); c.width = 512; c.height = 128; const x = c.getContext('2d'); x.font = '64px "Black Han Sans", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineWidth = 12; x.strokeStyle = 'rgba(0,0,0,.75)'; x.strokeText(name, 256, 66, 490); x.fillStyle = '#fff'; x.fillText(name, 256, 66, 490); tag.material.map?.dispose(); tag.material.map = new THREE.CanvasTexture(c); tag.material.map.colorSpace = THREE.SRGBColorSpace; tag.material.needsUpdate = true; }

// ───── 게임 상태
const mk = () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, charge: 0, charging: false, air: false, act: '', actT: 0, dr: 0, drOn: false, aim: false, carry: 0, stealT: 0, mode: 'idle', step: 0 });
let mode = 'menu', me = 0, pl = [mk(), mk()], b = P.newBall(), owner = 0, power = 45, pdir = 1, time = 0, paused = true;
let shot = null, noPick = [0, 0], lastOwner = 0, scoreT = -9, sc = [0, 0], phase = 'play', phaseT = 0, clock = 24, names = ['나', '상대'], prac = { a: 0, m: 0, st: 0, best: +store.get('best', 0), pts: 0 };
let link = null, isHost = true, seq = 0, seen = 0, netFoe = null, sendT = 0, code = '';
const off = new THREE.Vector3(), key = {}, tmp = new THREE.Vector3();
const auth = () => mode !== 'match' || isHost, inMatch = () => mode === 'match';
const fwd = (yaw) => [-Math.sin(yaw), -Math.cos(yaw)];
const has = (i) => owner === i;

function spawn(i, poss) {
  const p = pl[i], s = i === 0 ? 1 : -1; Object.assign(p, mk(), { yaw: i === 0 ? 0 : Math.PI, z: s * (poss === i ? 9.6 : -1.5) });
  if (mode !== 'match') { p.z = P.HOOPS[0].z + 5.2; p.yaw = 0; }
}
function giveBall(i) { owner = i; lastOwner = i; shot = null; clock = 24; b.into = -1; b.up = false; b.vx = b.vy = b.vz = b.wx = b.wy = b.wz = 0; }
function resetRound(poss) { spawn(0, poss); spawn(1, poss); netFoe = null; giveBall(poss); phase = 'play'; arena.lamp(false); off.set(0, 0, 0); }

// ───── 입력
const GAME_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight', 'Space', 'KeyC', 'KeyR', 'KeyT', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Tab'];
const active = () => mode !== 'menu' && !paused;
addEventListener('keydown', (e) => {
  if (!active()) return;
  if (GAME_KEYS.includes(e.code) || e.ctrlKey) e.preventDefault();
  if (e.repeat) return; key[e.code] = true;
  if (mode === 'practice') {
    if (e.code === 'KeyR') { giveBall(0); play('catch'); }
    if (e.code === 'KeyT') { set.arc = !set.arc; toast(set.arc ? '궤적 보기 켜짐' : '궤적 보기 꺼짐', '', 1); }
    const s = { Digit1: [0, 4.35], Digit2: [0, 7.6], Digit3: [2.3, 2.1], Digit4: [6.95, 0.2] }[e.code];
    if (s) { Object.assign(pl[0], mk(), { x: s[0], z: P.HOOPS[0].z + s[1] }); pl[0].yaw = Math.atan2(s[0], s[1]); giveBall(0); }
  }
});
addEventListener('keyup', (e) => { key[e.code] = false; if (active() && (e.code === 'Space' || e.code.startsWith('Alt'))) e.preventDefault(); });
const mouse = { l: false, r: false };
addEventListener('blur', () => { for (const k in key) key[k] = false; mouse.l = mouse.r = false; });
let quiet = 0; for (const n of ['pointerlockchange', 'fullscreenchange']) document.addEventListener(n, () => { quiet = performance.now() + 250; }); addEventListener('resize', () => { quiet = performance.now() + 250; }); // 화면 전환 순간의 가짜 움직임 무시
addEventListener('mousemove', (e) => {
  if (performance.now() < quiet) return;
  if (!active() || (document.pointerLockElement !== $('view') && !DEBUG)) return;
  const p = pl[me], k = 0.0021 * set.sens * (mouse.r ? 0.55 : 1); if (Math.abs(e.movementX) > 400 || p.act === 'dunk' || p.act === 'hang') return;
  p.yaw -= e.movementX * k; p.pitch = clamp(p.pitch - e.movementY * k, -48 * RAD, 36 * RAD);
});
addEventListener('mousedown', (e) => { if (!active()) return; if (e.button === 0) { mouse.l = true; click(); } if (e.button === 2) { mouse.r = true; power = 0; pdir = 1; } });
addEventListener('mouseup', (e) => { if (e.button === 0) mouse.l = false; if (e.button === 2) mouse.r = false; });
addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('wheel', (e) => { if (active()) power = clamp(Math.round(power) - Math.sign(e.deltaY), 0, 100); }, { passive: true });
addEventListener('beforeunload', (e) => { if (mode !== 'menu') { e.preventDefault(); e.returnValue = ''; } });
addEventListener('pagehide', () => link?.send({ t: 'bye' }));

function grab() { // 마우스 고정 + 전체화면 + Ctrl+W 막기
  initSound(); setVolume(set.vol);
  if (DEBUG) { paused = false; ui(); return; }
  try { const r = $('view').requestPointerLock(); r?.catch?.(() => {}); } catch {}
  if (set.full && !document.fullscreenElement) document.documentElement.requestFullscreen?.().then(() => navigator.keyboard?.lock?.(GAME_KEYS)).catch(() => {});
}
document.addEventListener('pointerlockchange', () => { paused = document.pointerLockElement !== $('view'); if (paused) { for (const k in key) key[k] = false; mouse.l = mouse.r = false; } ui(); });

// ───── 슛
const elev = (p) => clamp(p.pitch + ELEV * RAD, 4 * RAD, 82 * RAD);
function launch(p, pw, dyaw = 0, ks = 1) {
  const [fx, fz] = fwd(p.yaw + dyaw), el = elev(p), v = (V0 + ((V1 - V0) * pw) / 100) * ks, c = Math.cos(el) * v, [rx, rz] = fwd(p.yaw), sp = 12;
  return Object.assign(P.newBall(), { x: p.x + rx * 0.34, y: p.y + 2.32, z: p.z + rz * 0.34, vx: fx * c + p.vx * 0.25, vy: Math.sin(el) * v, vz: fz * c + p.vz * 0.25, wx: -fz * sp, wy: 0, wz: fx * sp });
}
function willScore(q) { const t = { ...q }; let r = -1; for (let i = 0; i < 1300 && r < 0; i++) { P.stepBall(t, 1 / 480, (k, _, h) => { if (k === 'score') r = h; else if (k === 'floor') r = 9; }); } return r === 0 || r === 1; }
const TRY = []; for (const y of [0, 0.5, -0.5, 1, -1]) for (let s = 0; s <= 3; s += 0.5) for (const g of s ? [1, -1] : [1]) TRY.push([y * RAD, 1 + (g * s) / 100, Math.abs(y) * 1.3 + s]); TRY.sort((a, c) => a[2] - c[2]);
function bestLaunch(p) { // 조준이 거의 맞았을 때만 살짝 보정 (백보드 슛 포함)
  const raw = launch(p, power); if (!set.assist || Math.abs(p.z) < 1 && power < 60) return raw;
  for (const [y, s] of TRY) { const q = launch(p, power, y, s); if (willScore(q)) return q; } return raw;
}
function canDunk(p) {
  if (!p.air || p.act) return -1; const hi = p.z < 0 ? 0 : 1, h = P.HOOPS[hi], dx = h.x - p.x, dz = h.z - p.z, d = Math.hypot(dx, dz), [fx, fz] = fwd(p.yaw);
  const peak = p.y + (Math.max(0, p.vy) ** 2) / (2 * P.G);
  return d < 2.4 && dz * h.s > -0.25 && peak > 0.6 && p.y > 0.18 && (d < 0.7 || (dx * fx + dz * fz) / d > 0.2) ? hi : -1;
}
function click() {
  const p = pl[me]; if (phase !== 'play') return;
  if (has(me) && !p.act) {
    const h = canDunk(p);
    if (h >= 0) {
      const H = P.HOOPS[h]; let ux = p.x - H.x, uz = p.z - H.z; if (uz * H.s > -0.12) uz = -0.12 * H.s; const l = Math.hypot(ux, uz) || 1; ux /= l; uz /= l;
      const yaw = Math.atan2(ux, uz), c = Math.cos(yaw), s = Math.sin(yaw);
      p.act = 'dunk'; p.actT = 0; p.drOn = false; p.yaw = yaw + Math.PI * 2 * Math.round((p.yaw - yaw) / (Math.PI * 2)); p.from = [p.x, p.y, p.z]; p.to = [H.x - (0.14 * c - 0.42 * s), 0.86, H.z - (-0.14 * s - 0.42 * c)]; p.hi = h; p.charging = false; p.charge = 0; play('throw');
    } else { p.act = 'shoot'; p.actT = 0; p.rel = false; p.drOn = false; }
  } else if (!has(me) && !p.act && time > p.stealT && inMatch()) {
    p.act = 'steal'; p.actT = 0; p.stealT = time + 0.9; play('throw'); if (isHost) trySteal(0); else link.send({ t: 'steal' });
  }
}
function release(q, dunk = false) {
  const p = pl[me]; seq++; freeBall(me, q, dunk);
  if (inMatch() && !isHost) link.send({ t: 'shoot', q: [q.x, q.y, q.z, q.vx, q.vy, q.vz, q.wx, q.wy, q.wz], d: dunk ? 1 : 0, n: seq, f: [p.x, p.z] });
}
function freeBall(i, q, dunk) {
  off.copy(ballM.position).sub(tmp.set(q.x, q.y, q.z)); if (off.length() > 1.2) off.set(0, 0, 0);
  Object.assign(b, q, { into: -1, up: false, hitRim: false, hitBoard: false }); owner = -1; noPick[i] = time + (dunk ? 1 : 0.7);
  shot = { by: i, t: time, dunk, three: [0, 1].map((h) => P.isThree(pl[i].x, pl[i].z, h)), done: false, air: pl[i].y > 0.1 }; if (!dunk) play('throw');
  if (mode === 'practice') prac.a++;
}
function trySteal(i) { // 방장만 판정
  const v = 1 - i, a = pl[i], o = pl[v]; if (owner !== v || o.act === 'dunk' || phase !== 'play') return;
  const dx = o.x - a.x, dz = o.z - a.z, d = Math.hypot(dx, dz), [fx, fz] = fwd(a.yaw); if (d > 1.5 || (dx * fx + dz * fz) / (d || 1) < 0.4 || o.y > 0.4) return;
  if (Math.random() < (o.drOn ? 0.42 : 0.2)) {
    const q = P.newBall(); models[v].ballWorld(tmp); Object.assign(q, { x: tmp.x, y: Math.max(0.3, tmp.y), z: tmp.z, vx: -(dx / d) * 2.6 + (Math.random() - 0.5), vy: 2.2, vz: -(dz / d) * 2.6 + (Math.random() - 0.5) });
    freeBall(v, q, false); shot = null; noPick[v] = time + 0.8; noPick[i] = time + 0.12; fx1('steal', i);
  }
}

// ───── 알림
let toastT; function toast(big, small = '', sec = 1.8) { $('toastBig').textContent = big; $('toastSmall').textContent = small; const t = $('toast'); t.classList.remove('on'); void t.offsetWidth; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), sec * 1000); }
function fx1(k, ...a) { effect(k, ...a); if (inMatch() && isHost) link.send({ t: 'fx', k, a }); }
function effect(k, ...a) {
  if (k === 'score') { const [hi, by, pts, how] = a; play('net'); play('cheer', 1); arena.cheer(1); arena.lamp(true); setTimeout(() => arena.lamp(false), 900); toast(pts ? `${pts}점!` : '덩크!', inMatch() ? `${names[by]} · ${how}` : pts ? how : ''); }
  if (k === 'steal') toast('스틸!', names[a[0]], 1.1); if (k === 'block') { toast('블록!', names[a[0]], 1.1); play('catch'); play('cheer', 0.5); arena.cheer(0.5); }
  if (k === 'stuck') toast('공이 걸렸어요', `${names[a[0]]} 공격권`);
  if (k === 'clock') { play('buzz'); toast('24초 초과', `${names[a[0]]} 공격권`); }
  if (k === 'over') { play('buzz'); play('cheer', 1); arena.cheer(2); ui(); }
}
const onBall = (k, i, h) => {
  if (k === 'score') { score(h); return; } play(k, i);
  if (k === 'rim') { const H = arena.hoops[b.z < 0 ? 0 : 1]; H.kick = Math.min(1, i / 5); if (inMatch() && isHost && clock < 14) clock = 14; }
  if (k === 'floor' && shot && !shot.done) { shot.done = true; if (mode === 'practice') prac.st = 0; }
};
function score(h) {
  if (time - scoreT < 0.6) return;
  if (!auth()) { play('net'); return; }
  if (phase !== 'play') return; scoreT = time;
  const s = shot || { dunk: false, three: [false, false], by: lastOwner }, pts = s.dunk ? 2 : s.three[h] ? 3 : 2, how = s.dunk ? '덩크슛' : b.hitBoard && !s.dunk ? '백보드 맞고 골인' : b.hitRim ? '골인' : '클린 슛'; if (shot) shot.done = true;
  if (mode === 'practice') { prac.m++; prac.pts += pts; prac.st++; if (prac.st > prac.best) { prac.best = prac.st; store.set('best', prac.best); } effect('score', h, 0, s.dunk ? 0 : pts, how); return; }
  sc[h] += pts; fx1('score', h, h, pts, how); phaseT = 2.4; phase = 'scored'; next = 1 - h;
}
let next = 0;

// ───── 한 단계 진행 (1/120초)
function tickMe(h) {
  const p = pl[me], act = active() && phase !== 'over'; p.actT += h;
  const mx = act ? (key.KeyD ? 1 : 0) - (key.KeyA ? 1 : 0) : 0, mz = act ? (key.KeyW ? 1 : 0) - (key.KeyS ? 1 : 0) : 0, ml = Math.hypot(mx, mz) || 1;
  const [fx, fz] = fwd(p.yaw), rx = -fz, rz = fx, run = act && (key.ShiftLeft || key.ShiftRight) && mz >= 0;
  if (p.act === 'dunk') {
    const T = 0.36, u = Math.min(1, p.actT / T), e = u * u * (3 - 2 * u); p.x = p.from[0] + (p.to[0] - p.from[0]) * e; p.z = p.from[2] + (p.to[2] - p.from[2]) * e; p.y = p.from[1] + (p.to[1] - p.from[1]) * Math.sin((u * Math.PI) / 2); p.vx = p.vz = p.vy = 0;
    if (u >= 1) { const H = P.HOOPS[p.hi]; release(Object.assign(P.newBall(), { x: H.x, y: P.RIM_Y + 0.16, z: H.z, vy: -6.5 }), true); play('dunk'); arena.hoops[p.hi].kick = 2.2; shake = 0.5; p.act = 'hang'; p.actT = 0; }
    return;
  }
  if (p.act === 'hang') { if (p.actT > 0.3 && (!mouse.l || p.actT > 1.3)) p.act = ''; return; }
  if (p.act === 'shoot') { if (!p.rel && p.actT >= WINDUP) { p.rel = true; if (has(me)) release(bestLaunch(p)); else p.act = ''; } if (p.actT > 0.55) p.act = ''; }
  if (p.act === 'steal' && p.actT > 0.3) p.act = '';

  const mine = has(me); p.aim = mine && (mouse.r || p.act === 'shoot');
  if (mouse.r && act) { power += pdir * h * 62; if (power >= 100) { power = 100; pdir = -1; } if (power <= 0) { power = 0; pdir = 1; } }
  // 드리블
  const dk = act && (key.ControlLeft || key.ControlRight || key.KeyC);
  if (mine && !p.act && !p.air && !p.charging && dk && !p.drOn) { p.drOn = true; p.dr = 0; }
  if (!mine || p.air) p.drOn = false;
  if (p.drOn) { const o = p.dr; p.dr += h / (run ? 0.46 : 0.56); if (o < 0.5 && p.dr >= 0.5) play('floor', 3.4); if (p.dr >= 1) { if (dk && !p.charging) p.dr -= 1; else { p.drOn = false; p.dr = 0; } } p.carry = 0; }
  const moving = mx || mz; if (mine && !p.drOn && !p.air && moving) p.carry += h; else if (!moving && !mine) p.carry = 0;
  const trav = inMatch() && mine && !p.drOn && p.carry > 1.2;
  let sp = run ? 6.6 : 3.6; if (mz < 0) sp = 3; if (p.aim) sp = 1.7; if (trav) sp = 1.5; sp *= 1 - 0.3 * p.charge; if (mine && run) sp *= 0.94;
  const tx = ((fx * mz + rx * mx) / ml) * sp, tz = ((fz * mz + rz * mx) / ml) * sp, k = p.air ? 2.2 : ml && (mx || mz) && Math.hypot(tx, tz) >= Math.hypot(p.vx, p.vz) - 0.2 ? 15 : 21, dx = tx - p.vx, dz = tz - p.vz, dl = Math.hypot(dx, dz), ac = Math.min(1, (k * h) / (dl || 1));
  if (!p.air && dl > 5.5 && Math.random() < 0.06) play('squeak'); p.vx += dx * ac; p.vz += dz * ac;
  // 점프 (누르고 있으면 힘을 모음)
  if (act && key.Space && !p.air && p.act !== 'shoot') { p.charging = true; p.charge = Math.min(1, p.charge + h / 0.7); }
  else if (p.charging) { p.charging = false; if (!p.air && act) { p.vy = Math.sqrt(2 * P.G * (0.42 + 0.73 * p.charge)); p.air = true; p.y = 0.001; play('squeak'); } }
  else p.charge = Math.max(0, p.charge - h * 6);
  if (p.air) { p.vy -= P.G * h; p.y += p.vy * h; if (p.y <= 0) { p.y = 0; p.vy = 0; p.air = false; play('floor', 0.8); } }
  p.x += p.vx * h; p.z += p.vz * h; P.pushOut(p);
  if (inMatch()) { const o = pl[1 - me], ex = p.x - o.x, ez = p.z - o.z, d = Math.hypot(ex, ez); if (d < 0.62 && d > 1e-4 && Math.abs(p.y - o.y) < 1.5) { p.x += (ex / d) * (0.62 - d); p.z += (ez / d) * (0.62 - d); } }
}
function modeOf(i) {
  const p = pl[i]; if (phase === 'over') return sc[i] > sc[1 - i] ? 'win' : 'idle';
  if (p.act === 'dunk' || p.act === 'hang' || p.act === 'steal') return p.act; if (p.act === 'shoot') return p.rel ? 'shoot' : 'aim';
  if (has(i)) return p.drOn ? 'dribble' : p.aim ? 'aim' : 'hold'; return p.air && inMatch() ? 'block' : 'idle';
}
function tickFoe(h) {
  const n = netFoe, p = pl[1 - me]; if (!n) return; n.age += h; const e = Math.min(0.15, n.age + link.rtt / 2), k = 1 - Math.exp(-20 * h);
  const tx = n.x + n.vx * e, tz = n.z + n.vz * e, ty = n.air ? Math.max(0, n.y + (n.act ? 0 : n.vy * e - 0.5 * P.G * e * e)) : 0;
  if (Math.hypot(tx - p.x, tz - p.z) > 3) { p.x = tx; p.z = tz; } p.x += (tx - p.x) * k; p.z += (tz - p.z) * k; p.y += (ty - p.y) * (1 - Math.exp(-30 * h)); p.vx = n.vx; p.vy = n.vy; p.vz = n.vz;
  let d = (n.yaw - p.yaw) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; p.yaw += d * k; p.pitch += (n.pitch - p.pitch) * k; p.charge += (n.charge - p.charge) * k; p.air = n.air; p.actT += h;
  if (p.drOn) { const o = p.dr; p.dr = (p.dr + h / 0.52) % 1; if (o < 0.5 && p.dr >= 0.5) play('floor', 2.4); }
}
let freeT = 0, stuckT = 0; // 공이 풀린 시각, 손이 안 닿는 곳에 걸려 있는 시간
function unstick(h) { // 골대 위 같은 곳에 걸려 멈추면 돌려준다
  stuckT = (b.y > 0.6 || b.y < 0) && Math.hypot(b.vx, b.vy, b.vz) < 0.25 ? stuckT + h : 0; if (stuckT < 1.5 && time - freeT < 25) return false;
  stuckT = 0; freeT = time; if (mode === 'practice') { giveBall(0); toast('공이 걸려서 가져왔어요', '', 1.4); return true; }
  const n = 1 - lastOwner; fx1('stuck', n); phase = 'scored'; phaseT = 1.5; next = n; return true;
}
function tickBall(h) {
  if (owner >= 0) { freeT = time; stuckT = 0; return; }
  for (let i = 0; i < 4; i++) P.stepBall(b, h / 4, onBall);
  off.multiplyScalar(Math.exp(-14 * h)); if (!auth() || phase !== 'play') return;
  if (unstick(h)) return;
  const v = Math.hypot(b.vx, b.vy, b.vz), age = shot ? time - shot.t : 9;
  for (const i of inMatch() ? [0, 1] : [0]) {
    const p = pl[i], dx = b.x - p.x, dz = b.z - p.z, d = Math.hypot(dx, dz), y = b.y - p.y; if (time < noPick[i] || p.act === 'hang' || p.act === 'dunk') continue;
    const guard = shot && shot.by !== i && !shot.done && !b.hitRim && !b.hitBoard && age < 0.9;
    if (guard && v > 4) { // 블록: 손이나 몸에 실제로 맞으면 튕긴다
      let hit = 0; if (p.air) for (const q of [0, 1]) { models[i].hand(q, tmp); const ex = b.x - tmp.x, ey = b.y - tmp.y, ez = b.z - tmp.z, l = Math.hypot(ex, ey, ez); if (l < 0.29 && l > 1e-4) hit = P.contact(b, ex / l, ey / l, ez / l, 0.29 - l, 0.35, 0.4, p.vx, p.vy, p.vz) || hit; }
      if (d < 0.32 && y > 0 && y < 1.9 && d > 1e-4) hit = P.contact(b, dx / d, 0, dz / d, 0.32 - d, 0.3, 0.4, p.vx, 0, p.vz) || hit;
      if (hit) { shot.done = true; noPick[i] = time + 0.25; fx1('block', i); } continue;
    }
    if (d < 0.66 && y > -0.1 && y < (p.air ? 2.5 : 2.2) && b.into < 0) { giveBallTo(i); return; }
  }
}
function giveBallTo(i) { const same = lastOwner === i; const c = clock; giveBall(i); if (same) clock = Math.max(c, 0.5); play('catch'); }
let shake = 0;
function tick(h) {
  time += h; tickMe(h); if (inMatch()) tickFoe(h); tickBall(h);
  if (inMatch() && isHost) {
    if (phase === 'play') { clock -= h; if (clock <= 0 && owner >= 0 && pl[owner].act !== 'dunk') { const n = 1 - owner; fx1('clock', n); phase = 'scored'; phaseT = 1.5; next = n; } }
    else if (phase === 'scored') { phaseT -= h; if (phaseT <= 0) { if (Math.max(...sc) >= WIN) { phase = 'over'; fx1('over'); } else { resetRound(next); link.send({ t: 'r', p: next }); } } }
  }
  if (owner < 0 && auth()) if (Math.abs(b.x) > 30 || !isFinite(b.x + b.y + b.z)) giveBall(0);
}

// ───── 통신
const r3 = (v) => Math.round(v * 1000) / 1000;
const pack = (p, i) => [p.x, p.y, p.z, p.vx, p.vy, p.vz, p.yaw, p.pitch, p.charge, p.dr].map(r3).concat([p.air ? 1 : 0, p.drOn ? 1 : 0, p.aim ? 1 : 0, p.act, r3(p.actT), p.rel ? 1 : 0]);
function unpack(a) {
  if (!Array.isArray(a) || a.length < 16 || !a.slice(0, 10).every(Number.isFinite)) return; const p = pl[1 - me];
  netFoe = { x: clamp(a[0], -P.ROAM.x, P.ROAM.x), y: clamp(a[1], 0, 2), z: clamp(a[2], -P.ROAM.z, P.ROAM.z), vx: clamp(a[3], -9, 9), vy: clamp(a[4], -9, 9), vz: clamp(a[5], -9, 9), yaw: a[6], pitch: a[7], charge: clamp(a[8], 0, 1), air: !!a[10], act: a[13], age: 0 };
  const d = !!a[11]; if (!p.drOn || !d || Math.abs(p.dr - a[9]) > 0.3) p.dr = clamp(a[9], 0, 1); p.drOn = d; p.aim = !!a[12]; if (p.act !== a[13]) p.actT = 0; p.act = ['shoot', 'dunk', 'hang', 'steal'].includes(a[13]) ? a[13] : ''; p.rel = !!a[15];
}
function sendState() {
  if (!inMatch() || !link?.open) return;
  if (isHost) link.send({ t: 'w', p: pack(pl[0]), o: owner, b: [b.x, b.y, b.z, b.vx, b.vy, b.vz, b.wx, b.wy, b.wz].map(r3), i: b.into, s: sc, ph: phase, c: Math.ceil(clock), n: seen });
  else link.send({ t: 's', p: pack(pl[1]) });
}
const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, 10) || '선수';
function onData(d) {
  if (d.t === 'full') { leave('이미 두 명이 경기 중인 방이에요.'); return; }
  if (d.t === 'hi') { names[1 - me] = clean(d.name); setTag(names[1 - me]); if (isHost) { link.send({ t: 'hi', name: names[0] }); $('waitTitle').textContent = `${names[1]} 입장!`; $('waitText').textContent = '준비되면 시작하세요.'; $('startMatch').hidden = false; $('inviteBox').hidden = true; } else { $('waitTitle').textContent = '연결됐어요'; $('waitText').textContent = `${names[0]} 님이 시작하기를 기다리는 중이에요.`; } return; }
  if (d.t === 'go' && !isHost) { startMatch(+d.p === 1 ? 1 : 0); return; }
  if (!inMatch()) return;
  if (isHost) {
    if (d.t === 's') unpack(d.p);
    if (d.t === 'steal' && time > pl[1].stealT) { pl[1].stealT = time + 0.7; trySteal(1); }
    if (d.t === 'again' && phase === 'over') rematch();
    if (d.t === 'shoot' && Array.isArray(d.q) && d.q.length === 9 && d.q.every(Number.isFinite)) {
      seen = d.n | 0; if (owner !== 1 || phase !== 'play') return; const [x, y, z, vx, vy, vz, wx, wy, wz] = d.q; if (Math.hypot(vx, vy, vz) > 17 || y > 4.5 || Math.hypot(x - pl[1].x, z - pl[1].z) > 3.5) return;
      const s = [pl[1].x, pl[1].z]; if (Array.isArray(d.f) && d.f.every(Number.isFinite)) { pl[1].x = d.f[0]; pl[1].z = d.f[1]; } freeBall(1, { x, y, z, vx, vy, vz, wx, wy, wz }, !!d.d); [pl[1].x, pl[1].z] = s; if (d.d) play('dunk');
      for (let t = Math.min(0.2, link.rtt / 2); t > 0; t -= 1 / 120) tickBall(1 / 120);
    }
  } else {
    if (d.t === 'w') {
      unpack(d.p); if (Array.isArray(d.s)) sc = [d.s[0] | 0, d.s[1] | 0]; if (phase !== d.ph) { phase = d.ph; ui(); } clock = +d.c || 0; if ((d.n | 0) < seq) return; // 내 슛을 방장이 아직 못 받음
      if (d.o >= 0) { if (owner !== d.o) { play('catch'); owner = d.o; b.into = -1; off.set(0, 0, 0); if (owner === 1 && pl[1].act === 'shoot') pl[1].act = ''; } }
      else if (Array.isArray(d.b) && d.b.length === 9 && d.b.every(Number.isFinite)) {
        const o = [b.x, b.y, b.z], was = owner; if (was >= 0) { models[was].ballWorld(tmp); o[0] = tmp.x; o[1] = tmp.y; o[2] = tmp.z; } owner = -1; ['x', 'y', 'z', 'vx', 'vy', 'vz', 'wx', 'wy', 'wz'].forEach((k, i) => (b[k] = d.b[i])); b.into = d.i ?? -1;
        for (let t = Math.min(0.2, link.rtt / 2); t > 0; t -= 1 / 480) P.stepBall(b, 1 / 480); off.x += o[0] - b.x; off.y += o[1] - b.y; off.z += o[2] - b.z; if (off.length() > 1.5) off.set(0, 0, 0);
      }
    }
    if (d.t === 'r') { resetRound(+d.p === 1 ? 1 : 0); seq = Math.max(seq, 0); } if (d.t === 'fx' && Array.isArray(d.a)) { if (d.k === 'over') phase = 'over'; effect(d.k, ...d.a); }
  }
}
setInterval(sendState, 33);

// ───── 화면 전환
function show(id) { for (const s of ['menu', 'wait', 'pause', 'over']) $(s).hidden = s !== id; $('hud').hidden = mode === 'menu'; document.body.classList.toggle('playing', !id); }
function ui() {
  if (mode === 'menu') return; if (inMatch() && phase === 'over') { const w = sc[me] > sc[1 - me]; $('overTitle').textContent = w ? '승리!' : '패배'; $('overScore').textContent = `${names[0]} ${sc[0]} : ${sc[1]} ${names[1]}`; show('over'); if (document.pointerLockElement) document.exitPointerLock(); return; }
  $('pauseText').textContent = inMatch() ? '멈춰 있는 동안에도 경기는 계속돼요.' : '화면을 누르면 이어서 할 수 있어요.'; show(paused ? 'pause' : null);
}
function begin(m) { mode = m; $('practice').hidden = m !== 'practice'; $('match').hidden = m !== 'match'; $('keysPractice').hidden = m !== 'practice'; $('keysMatch').hidden = m !== 'match'; seq = seen = 0; noPick = [0, 0]; scoreT = -9; ui(); }
function startPractice() { me = 0; isHost = true; prac = { a: 0, m: 0, st: 0, best: prac.best, pts: 0 }; begin('practice'); resetRound(0); tag.visible = models[1].root.visible = false; grab(); }
function startMatch(poss) { sc = [0, 0]; begin('match'); resetRound(poss); models[1].root.visible = tag.visible = true; ui(); toast('경기 시작', `앞에 보이는 골대가 내 골대 · 먼저 ${WIN}점`, 3); play('buzz'); }
function rematch() { const p = sc[0] > sc[1] ? 1 : 0; sc = [0, 0]; link.send({ t: 'go', p }); startMatch(p); }
function leave(msg) { link?.close(); link = null; mode = 'menu'; phase = 'play'; paused = true; if (document.pointerLockElement) document.exitPointerLock(); models[1].root.visible = tag.visible = false; me = 0; owner = 0; spawn(0, 0); show('menu'); $('notice').textContent = msg || ''; $('notice').hidden = !msg; }
const ERR = { 'peer-unavailable': '방을 찾을 수 없어요. 친구가 방을 열어 둔 상태인지 확인하고 새 링크를 받아 보세요.', timeout: '연결이 안 됐어요. 회사나 학교 와이파이라면 휴대폰 핫스팟으로 바꿔 보세요.', load: '접속 기능을 불러오지 못했어요. 새로고침해 주세요.', 'browser-incompatible': '이 브라우저는 1대1을 지원하지 않아요. 크롬으로 열어 주세요.' };
const netOn = () => ({ data: onData, left: () => leave('상대가 나갔어요.'), error: (t) => leave(ERR[t] || '접속 서버에 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요.') });
const myName = () => { const n = clean($('name').value); store.set('name', n); return n; };
$('name').value = store.get('name', '');
$('goPractice').onclick = startPractice;
$('goHost').onclick = () => {
  code = newCode(); me = 0; isHost = true; names = [myName(), '상대']; $('waitTitle').textContent = '방을 만드는 중…'; $('waitText').textContent = ''; $('inviteBox').hidden = true; $('startMatch').hidden = true; show('wait');
  link = new Link({ ...netOn(), ready: () => { if (link.open) return; $('waitTitle').textContent = '친구를 기다리는 중'; $('waitText').textContent = '이 링크를 친구에게 보내세요. 친구가 들어올 때까지 이 창을 닫지 마세요.'; $('invite').value = `${location.origin}${location.pathname}?room=${code}`; $('inviteBox').hidden = false; } });
  link.host(code).catch(() => leave(ERR.load));
};
$('copy').onclick = async () => { const i = $('invite'); try { await navigator.clipboard.writeText(i.value); } catch { i.select(); document.execCommand('copy'); } $('copy').textContent = '복사됨'; setTimeout(() => ($('copy').textContent = '링크 복사'), 1500); };
$('startMatch').onclick = () => { grab(); const p = Math.random() < 0.5 ? 0 : 1; link.send({ t: 'go', p }); startMatch(p); };
const room = (query.get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
if (room) { $('goJoin').hidden = false; $('goHost').hidden = true; $('goJoin').classList.add('primary'); $('goPractice').classList.remove('primary'); }
$('goJoin').onclick = () => { me = 1; isHost = false; names = ['상대', myName()]; grab(); $('waitTitle').textContent = '입장하는 중…'; $('waitText').textContent = ''; $('inviteBox').hidden = true; $('startMatch').hidden = true; show('wait'); link = new Link({ ...netOn(), open: () => link.send({ t: 'hi', name: names[1] }) }); link.join(room).catch(() => leave(ERR.load)); };
$('waitBack').onclick = $('pauseQuit').onclick = $('overQuit').onclick = () => leave();
$('pause').onclick = (e) => { if (e.target.id !== 'pauseQuit') grab(); };
$('again').onclick = () => { grab(); if (isHost) rematch(); else { link.send({ t: 'again' }); $('again').textContent = '기다리는 중…'; setTimeout(() => ($('again').textContent = '한 판 더'), 2500); } };
for (const [id, k] of [['sens', 'sens'], ['vol', 'vol']]) { $(id).value = set[k]; $(id).oninput = () => { set[k] = +$(id).value; store.set(k, set[k]); setVolume(set.vol); }; }
for (const [id, k] of [['assist', 'assist'], ['full', 'full']]) { $(id).checked = set[k]; $(id).onchange = () => { set[k] = $(id).checked; store.set(k, set[k] ? '1' : '0'); }; }
if (matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches) { $('notice').textContent = '키보드와 마우스가 있는 컴퓨터에서 할 수 있어요.'; $('notice').hidden = false; }

// ───── 그리기
const camP = new THREE.Vector3(0, 3, 0), look = new THREE.Vector3(), M = new THREE.Matrix4(); let ideal = -1, hudN = 0, camY = 0;
function hud() {
  const p = pl[me], T = (id, v) => { const e = $(id); if (e.textContent !== String(v)) e.textContent = v; };
  $('gauge').style.setProperty('--p', power / 100); T('pw', Math.round(power)); T('ang', Math.round(elev(p) / RAD) + '°'); $('jump').style.setProperty('--c', p.charge); $('jump').classList.toggle('on', p.charging);
  if (mode === 'practice') { T('pMade', `${prac.m}/${prac.a}`); T('pRate', prac.a ? Math.round((prac.m / prac.a) * 100) + '%' : '-'); T('pStreak', prac.st); T('pBest', prac.best); }
  else { T('n0', names[0]); T('n1', names[1]); T('s0', sc[0]); T('s1', sc[1]); T('clk', Math.max(0, Math.ceil(clock))); }
  if (hudN % 3 === 0) { ideal = -1; const hi = fwd(p.yaw)[1] < 0 ? 0 : 1, q = launch(p, power); if (mode === 'practice' && has(me) && set.arc) { const v = P.idealSpeed(q.x, q.y, q.z, elev(p), hi); if (v) ideal = (v - V0) / (V1 - V0); } } hudN++;
  const mk = $('ideal'); mk.hidden = !(ideal >= 0 && ideal <= 1); mk.style.left = ideal * 100 + '%';
  let hint = ''; if (has(me)) { if (canDunk(p) >= 0) hint = '좌클릭: 덩크!'; else if (inMatch() && p.carry > 1.2 && !p.drOn) hint = '공을 들고 오래 못 뛰어요. Ctrl로 드리블하세요'; } else if (mode === 'practice' && owner < 0 && time - freeT > 2) hint = 'R: 공 가져오기'; T('hint', hint);
  const txt = inMatch() ? String(Math.max(0, Math.ceil(clock))) : '24'; arena.hoops.forEach((h) => h.clock(txt));
  arena.board(inMatch() ? { top: `먼저 ${WIN}점`, a: names[0], as: sc[0], b: names[1], bs: sc[1] } : mode === 'practice' ? { top: '연습 경기장', a: '성공', as: prac.m, b: '연속', bs: prac.st } : { top: '현황 ARENA', big: '1 ON 1' });
}
function arc() {
  const p = pl[me]; let n = 0; if (has(me) && !p.act && mode !== 'menu' && (inMatch() || set.arc) && (mouse.r || mode === 'practice')) {
    const q = launch(p, power); let stop = 0, hits = 0; const max = inMatch() ? 0.42 : 2.6;
    for (let t = 0, i = 0; t < max && !stop && n < 60; t += 1 / 240, i++) { P.stepBall(q, 1 / 240, (k) => { if (k === 'floor' || k === 'score' || ++hits > 1) stop = 1; }); if (i % 11 === 10) { const s = 1 - (inMatch() ? t / max : 0) * 0.8; M.makeScale(s, s, s).setPosition(q.x, q.y, q.z); dots.setMatrixAt(n++, M); } }
  } dots.count = n; dots.instanceMatrix.needsUpdate = true;
}
function draw(dt) {
  pl.forEach((p, i) => { if (!models[i].root.visible) return; p.mode = modeOf(i); models[i].update(p, dt); if (models[i].strike) play('step'); }); // 발이 땅에 닿는 순간에 발소리
 
  if (owner >= 0) { models[owner].ballWorld(tmp); b.x = tmp.x; b.y = Math.max(P.BALL_R, tmp.y); b.z = tmp.z; const p = pl[owner], w = p.drOn ? 7 : 0; ballM.rotateX(-w * dt); off.set(0, 0, 0); }
  else { const w = Math.hypot(b.wx, b.wy, b.wz); if (w > 0.01) ballM.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(tmp.set(b.wx / w, b.wy / w, b.wz / w), w * dt)); }
  ballM.position.set(b.x, b.y, b.z).add(off);
  const p = pl[me];
  if (mode === 'menu') { const a = performance.now() / 14000; cam.position.set(Math.sin(a) * 7.5, 3.1, P.HOOPS[0].z + 6.5 + Math.cos(a) * 4); cam.lookAt(0, 2.2, P.HOOPS[0].z + 1.5); }
  else {
    const [fx, fz] = fwd(p.yaw), back = mouse.r && has(me) ? 3.3 : 4.0; camY += (p.y * 0.75 - camY) * (1 - Math.exp(-14 * dt)); // 몸 바로 뒤 위쪽에서 따라감
    camP.set(clamp(p.x - fx * back, -11.2, 11.2), Math.max(0.6, 2.72 + camY - Math.sin(p.pitch) * 1.6), clamp(p.z - fz * back, -19.2, 19.2)); cam.position.copy(camP); shake *= Math.exp(-6 * dt); cam.position.y += (Math.random() - 0.5) * shake * 0.25;
    const c = Math.cos(p.pitch); look.set(cam.position.x + fx * c, cam.position.y + Math.sin(p.pitch), cam.position.z + fz * c); cam.lookAt(look);
  }
  if (tag.visible) { const o = pl[1 - me]; tag.position.set(o.x, o.y + 2.25, o.z); }
  arc(); arena.update(dt, performance.now() / 1000, b, p.x, p.z); hud(); renderer.render(scene, cam);
}
let prev = performance.now(), acc = 0, slow = 0, ratio = renderer.getPixelRatio(); // 느린 컴퓨터에서는 해상도를 자동으로 낮춘다
function adapt(ms) { slow = clamp(slow + (ms > 24 ? 1 : -1.5), 0, 90); if (slow >= 90 && ratio > 0.7 && !document.hidden) { slow = 0; ratio *= 0.82; renderer.setPixelRatio(ratio); fit(); } }
function sim(dt) { acc += dt; while (acc >= 1 / 120) { acc -= 1 / 120; if (mode !== 'menu' && (inMatch() || !paused)) tick(1 / 120); } }
function frame(now) { adapt(now - prev); const dt = clamp((now - prev) / 1000, 0, 0.06); prev = now; sim(dt); draw(dt); if (!window.__stop) requestAnimationFrame(frame); }
models[1].root.visible = false; spawn(0, 0); show('menu'); $('loading').remove();
if (DEBUG) window.H = { get s() { return { mode, me, owner, b, pl, sc, phase, power, clock, prac, seq, seen, names, shot }; }, key, mouse, click, canDunk, launch, willScore, set power(v) { power = v; }, set, step(sec) { for (let i = 0; i < sec * 60; i++) { sim(1 / 60); models.forEach((m, j) => { if (m.root.visible) { pl[j].mode = modeOf(j); m.update(pl[j], 1 / 60); } }); } }, draw: () => draw(1 / 60), giveBall, cam, renderer, scene };
requestAnimationFrame(frame);
