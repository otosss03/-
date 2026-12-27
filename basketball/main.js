import * as THREE from 'three';
import * as P from './physics.js';
import { Player } from './player.js';
import { buildArena, ballMesh } from './arena.js';
import { initSound, play, setVolume } from './sound.js';
import { Host, Guest, Finder } from './net.js';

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
const RED = { main: 0xc8201b, trim: 0xfbf6ec }, BLUE = { main: 0x1f3f8f, trim: 0xffd9a0 }; // 0,2번 자리 = 레드 / 1,3번 자리 = 블루
const models = [
  new Player({ skin: 0xc98d62, hair: 0x17110e, ...RED, num: '1', shoe: 0xc8201b }),
  new Player({ skin: 0x8d5a3b, hair: 0x100c0a, ...BLUE, num: '7', shoe: 0x1c2c55 }),
  new Player({ skin: 0xe0b08a, hair: 0x3a2415, ...RED, num: '3', shoe: 0xf4f1ea }),
  new Player({ skin: 0x6b4129, hair: 0x0c0908, ...BLUE, num: '11', shoe: 0xf4f1ea }),
];
models.forEach((m) => scene.add(m.root));
const dots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.026, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffe2b0, transparent: true, opacity: 0.85, fog: false }), 64); dots.frustumCulled = false; dots.count = 0; scene.add(dots);
const tags = models.map(() => { const t = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthTest: false })); t.scale.set(1.1, 0.275, 1); t.visible = false; scene.add(t); return t; });
function setTag(i, name) { const t = tags[i]; if (t.name === name) return; t.name = name; const c = document.createElement('canvas'); c.width = 512; c.height = 128; const x = c.getContext('2d'); x.font = '64px "Black Han Sans", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineWidth = 12; x.strokeStyle = 'rgba(0,0,0,.8)'; x.strokeText(name, 256, 66, 490); x.fillStyle = i % 2 ? '#a9ccff' : '#ffb3a6'; x.fillText(name, 256, 66, 490); t.material.map?.dispose(); t.material.map = new THREE.CanvasTexture(c); t.material.map.colorSpace = THREE.SRGBColorSpace; t.material.needsUpdate = true; }

// ───── 게임 상태
// 자리 번호 i: 짝수 = 레드(골대 0번 공격), 홀수 = 블루(골대 1번 공격). me = -1 이면 관전
const mk = () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, charge: 0, charging: false, air: false, act: '', actT: 0, dr: 0, drOn: false, aim: false, carry: 0, stealT: 0, mode: 'idle', st: 100, wait: 0, tired: false });
// 스태미나(0~100): 초당 소모·회복량, 동작별 소모량. 바닥나면 back까지 찰 때 못 달린다
const STA = { run: 16, jog: 10, rest: 22, delay: 0.5, jump: 8, high: 10, steal: 5, dunk: 10, back: 30, round: 40, weak: 0.62 };
function spend(p, n) { p.st = Math.max(0, p.st - n); p.wait = STA.delay; if (p.st <= 0) p.tired = true; }
let mode = 'menu', me = 0, pl = [mk(), mk(), mk(), mk()], b = P.newBall(), owner = 0, power = 45, pdir = 1, time = 0, paused = true;
let shot = null, noPick = [0, 0, 0, 0], lastOwner = 0, scoreT = -9, sc = [0, 0], phase = 'play', phaseT = 0, clock = 24, names = ['나', '', '', ''], prac = { a: 0, m: 0, st: 0, best: +store.get('best', 0), pts: 0 };
let link = null, isHost = true, seq = 0, seen = [0, 0, 0, 0], net = [null, null, null, null], size = 2, turn = [0, 0], winT = 0, blkT = 0;
const off = new THREE.Vector3(), key = {}, tmp = new THREE.Vector3();
const auth = () => mode !== 'match' || isHost, inMatch = () => mode === 'match', inGame = () => mode === 'match' || mode === 'practice';
const fwd = (yaw) => [-Math.sin(yaw), -Math.cos(yaw)], team = (i) => i % 2, TEAM = ['레드', '블루'];
const has = (i) => i >= 0 && owner === i, on = (i) => i < size && !!names[i], seats = () => (inMatch() ? [0, 1, 2, 3].filter(on) : [0]), foes = (i) => seats().filter((j) => team(j) !== team(i));
const teamName = (t) => (size === 2 ? names[t] || TEAM[t] : TEAM[t]);

function spawn(i, h) { // h: 공을 갖고 시작하는 자리
  const p = pl[i], s = team(i) ? -1 : 1, off2 = size === 4 && seats().filter((j) => team(j) === team(i)).length > 1; Object.assign(p, mk(), { yaw: team(i) ? Math.PI : 0, st: Math.min(100, p.st + STA.round) }); // 골이 들어가면 조금 회복
  if (!inMatch()) { p.z = P.HOOPS[0].z + 5.2; p.yaw = 0; return; }
  if (i === h) p.z = s * 9.6; else if (team(i) === team(h)) { p.z = s * 5; p.x = 4.5 * s; } else { p.z = s * -1.5; if (off2) { p.x = i < 2 ? 0 : 4.5 * -s; if (i >= 2) p.z = s * 1; } }
}
function giveBall(i) { owner = i; lastOwner = i; shot = null; clock = 24; b.into = -1; b.up = false; b.vx = b.vy = b.vz = b.wx = b.wy = b.wz = 0; }
function resetRound(h) { for (let i = 0; i < 4; i++) spawn(i, h); net = [null, null, null, null]; giveBall(h); phase = 'play'; arena.lamp(false); off.set(0, 0, 0); }
function handler(t) { const c = seats().filter((i) => team(i) === t); return c[turn[t]++ % c.length] ?? 0; } // 팀 안에서 번갈아 공격 시작

// ───── 입력
const GAME_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight', 'Space', 'KeyC', 'KeyE', 'KeyR', 'KeyT', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Tab'];
const active = () => inGame() && !paused && me >= 0;
addEventListener('keydown', (e) => {
  if (!active()) return;
  if (GAME_KEYS.includes(e.code) || e.ctrlKey) e.preventDefault();
  if (e.repeat) return; key[e.code] = true;
  if (e.code === 'KeyE') pass();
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
addEventListener('mousedown', (e) => { if (inMatch() && me < 0 && e.target.id === 'view') { nextView(); return; } if (!active()) return; if (e.button === 0) { mouse.l = true; click(); } if (e.button === 2) { mouse.r = true; power = 0; pdir = 1; } });
addEventListener('mouseup', (e) => { if (e.button === 0) mouse.l = false; if (e.button === 2) mouse.r = false; });
addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('wheel', (e) => { if (active()) power = clamp(Math.round(power) - Math.sign(e.deltaY), 0, 100); }, { passive: true });
addEventListener('beforeunload', (e) => { if (link || inGame()) { e.preventDefault(); e.returnValue = ''; } });
addEventListener('pagehide', () => { link?.bye(); finder?.close(); });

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
const DUNK = { range: 1.6, peak: 0.8, min: 0.3, time: 0.5, miss: 0.35 }; // 거리, 필요한 점프 높이, 걸리는 시간, 수비가 붙었을 때 실패 확률
function canDunk(p) {
  if (!p.air || p.act) return -1; const hi = p.z < 0 ? 0 : 1, h = P.HOOPS[hi], dx = h.x - p.x, dz = h.z - p.z, d = Math.hypot(dx, dz), [fx, fz] = fwd(p.yaw);
  const peak = p.y + (Math.max(0, p.vy) ** 2) / (2 * P.G);
  return d < DUNK.range && dz * h.s > -0.25 && peak > DUNK.peak && p.y > DUNK.min && (d < 0.7 || (dx * fx + dz * fz) / d > 0.3) ? hi : -1;
}
function click() {
  const p = pl[me]; if (!p || phase !== 'play') return;
  if (has(me) && !p.act) {
    const h = canDunk(p);
    if (h >= 0) {
      const H = P.HOOPS[h]; let ux = p.x - H.x, uz = p.z - H.z; if (uz * H.s > -0.12) uz = -0.12 * H.s; const l = Math.hypot(ux, uz) || 1; ux /= l; uz /= l;
      const yaw = Math.atan2(ux, uz), c = Math.cos(yaw), s = Math.sin(yaw);
      p.act = 'dunk'; p.actT = 0; spend(p, STA.dunk); p.drOn = false; p.yaw = yaw + Math.PI * 2 * Math.round((p.yaw - yaw) / (Math.PI * 2)); p.from = [p.x, p.y, p.z]; p.to = [H.x - (0.14 * c - 0.42 * s), 0.86, H.z - (-0.14 * s - 0.42 * c)]; p.hi = h; p.charging = false; p.charge = 0; play('throw');
    } else { p.act = 'shoot'; p.actT = 0; p.rel = false; p.drOn = false; }
  } else if (!has(me) && !p.act && time > p.stealT && inMatch()) {
    p.act = 'steal'; p.actT = 0; spend(p, STA.steal); p.stealT = time + 0.9; play('throw'); if (isHost) trySteal(me); else link.send({ t: 'steal' });
  }
}
const SHOT = 0, SLAM = 1, PASS = 2;
function release(q, kind = SHOT) {
  const p = pl[me]; seq++; freeBall(me, q, kind);
  if (inMatch() && !isHost) link.send({ t: 'shoot', q: [q.x, q.y, q.z, q.vx, q.vy, q.vz, q.wx, q.wy, q.wz].map(r3), d: kind, n: seq, f: [p.x, p.z] });
}
function freeBall(i, q, kind = SHOT) {
  off.copy(ballM.position).sub(tmp.set(q.x, q.y, q.z)); if (off.length() > 1.2) off.set(0, 0, 0);
  Object.assign(b, q, { into: -1, up: false, hitRim: false, hitBoard: false }); owner = -1; noPick[i] = time + (kind === SLAM ? 1 : kind === PASS ? 0.45 : 0.7);
  shot = { by: i, t: time, dunk: kind === SLAM, pass: kind === PASS, three: [0, 1].map((h) => P.isThree(pl[i].x, pl[i].z, h)), done: kind === PASS }; if (kind !== SLAM) play('throw');
  if (mode === 'practice' && kind !== PASS) prac.a++;
}
function pass() { // E: 같은 팀에게 패스. 받는 사람이 달리는 앞쪽으로 던진다
  const p = pl[me]; if (!p || !inMatch() || !has(me) || p.act || phase !== 'play') return; const [fx, fz] = fwd(p.yaw);
  const m = seats().filter((j) => j !== me && team(j) === team(me)).map((j) => { const o = pl[j], d = Math.hypot(o.x - p.x, o.z - p.z) || 1; return { o, d, a: ((o.x - p.x) * fx + (o.z - p.z) * fz) / d }; }).sort((u, v) => v.a - u.a)[0]; if (!m) return;
  let t = Math.max(0.18, m.d / 13), X = 0, Z = 0; for (let i = 0; i < 3; i++) { X = clamp(m.o.x + m.o.vx * t, -9, 9); Z = clamp(m.o.z + m.o.vz * t, -16.5, 16.5); t = Math.max(0.18, Math.hypot(X - p.x, Z - p.z) / 13); }
  const l = Math.hypot(X - p.x, Z - p.z) || 1, ux = (X - p.x) / l, uz = (Z - p.z) / l, y = p.y + 1.4, D = Math.max(0.1, l - 0.45), v = D / t;
  p.act = 'pass'; p.actT = 0; p.drOn = false; release(Object.assign(P.newBall(), { x: p.x + ux * 0.45, y, z: p.z + uz * 0.45, vx: ux * v, vy: (1.35 - y + 0.5 * P.G * t * t) / t, vz: uz * v, wx: -uz * 8, wz: ux * 8 }), PASS);
}
function trySteal(i) { // 방장만 판정
  const v = owner, a = pl[i], o = pl[v]; if (v < 0 || team(v) === team(i) || o.act === 'dunk' || phase !== 'play') return;
  const dx = o.x - a.x, dz = o.z - a.z, d = Math.hypot(dx, dz), [fx, fz] = fwd(a.yaw); if (d > 1.5 || (dx * fx + dz * fz) / (d || 1) < 0.4 || o.y > 0.4) return;
  if (Math.random() < (o.drOn ? 0.42 : 0.2)) {
    const q = P.newBall(); models[v].ballWorld(tmp); Object.assign(q, { x: tmp.x, y: Math.max(0.3, tmp.y), z: tmp.z, vx: -(dx / d) * 2.6 + (Math.random() - 0.5), vy: 2.2, vz: -(dz / d) * 2.6 + (Math.random() - 0.5) });
    freeBall(v, q, PASS); noPick[v] = time + 0.8; noPick[i] = time + 0.12; fx1('steal', i);
  }
}
// 블록: 막는 사람 화면을 기준으로 판정한다 (지연 때문에 못 막는 일이 없게)
const BLOCK = { r: 0.6, lo: 1.0, hi: 2.72 }; // 공중에서 손이 닿는 범위: 앞쪽 반경과 높이
function inBlock(p, x, y, z) {
  const [fx, fz] = fwd(p.yaw), h = y - p.y; if (p.air) return Math.hypot(x - p.x - fx * 0.28, z - p.z - fz * 0.28) < BLOCK.r && h > BLOCK.lo && h < BLOCK.hi;
  return Math.hypot(x - p.x, z - p.z) < 0.34 && h > 0 && h < 1.95;
}
let live = -1; // 아직 막을 수 있는 슛을 던진 자리 (방장이 정하고 모두에게 알림)
const isLive = () => (owner < 0 && shot && !shot.done && !b.hitRim && !b.hitBoard && time - shot.t < 1.2 ? shot.by : -1);
function tryBlock() {
  const p = pl[me]; if (!inMatch() || phase !== 'play' || !p || p.act || has(me) || time < blkT) return; let v = -1;
  if (owner >= 0 && team(owner) !== team(me) && p.air && (pl[owner].act === 'dunk' || (pl[owner].act === 'shoot' && !pl[owner].rel))) { models[owner].ballWorld(tmp); v = owner; }
  else if (owner < 0 && (isHost ? isLive() : live) >= 0 && b.vy > -1) { v = isHost ? isLive() : live; if (team(v) === team(me)) return; tmp.set(b.x, b.y, b.z); } // 떨어지는 공은 못 막음 (골텐딩)
  if (v < 0 || !inBlock(p, tmp.x, tmp.y, tmp.z)) return;
  blkT = time + 0.5; if (isHost) applyBlock(me); else link.send({ t: 'blk' });
}
function applyBlock(i) { // 방장만 실행
  const v = owner >= 0 ? owner : isLive(), p = pl[i]; if (phase !== 'play' || v < 0 || team(v) === team(i)) return;
  if (owner >= 0) { if (pl[v].act !== 'dunk' && pl[v].act !== 'shoot') return; models[v].ballWorld(tmp); } else tmp.set(b.x, b.y, b.z);
  if (Math.hypot(tmp.x - p.x, tmp.z - p.z) > 2.6) return; const [fx, fz] = fwd(p.yaw), k = 3.6 + Math.random() * 1.4, s = (Math.random() - 0.5) * 2.4;
  freeBall(v, Object.assign(P.newBall(), { x: tmp.x, y: Math.max(0.3, tmp.y), z: tmp.z, vx: fx * k - fz * s, vy: 1.2, vz: fz * k + fx * s }), PASS); noPick[v] = time + 0.9; noPick[i] = time + 0.2; if (pl[v].act === 'shoot' || pl[v].act === 'dunk') pl[v].act = ''; fx1('block', i);
}

// ───── 알림
let toastT; function toast(big, small = '', sec = 1.8) { $('toastBig').textContent = big; $('toastSmall').textContent = small; const t = $('toast'); t.classList.remove('on'); void t.offsetWidth; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), sec * 1000); }
function fx1(k, ...a) { effect(k, ...a); if (inMatch() && isHost) link.send({ t: 'fx', k, a }); }
function effect(k, ...a) {
  if (k === 'score') { const [, by, pts, how] = a; play('net'); play('cheer', 1); arena.cheer(1); arena.lamp(true); setTimeout(() => arena.lamp(false), 900); toast(pts ? `${pts}점!` : '덩크!', inMatch() ? `${by >= 0 ? names[by] : TEAM[a[0]]} · ${how}` : pts ? how : ''); }
  if (k === 'steal') toast('스틸!', names[a[0]], 1.1); if (k === 'block') { toast('블록!', names[a[0]], 1.2); play('board', 5); play('cheer', 0.6); arena.cheer(0.6); }
  if (k === 'miss') toast('덩크 실패', '수비에 막혔어요', 1.2);
  if (k === 'stuck') toast('공이 걸렸어요', `${teamName(a[0])} 공격권`);
  if (k === 'clock') { play('buzz'); toast('24초 초과', `${teamName(a[0])} 공격권`); }
  if (k === 'count') { play('floor', 2); toast(String(a[0]), me < 0 ? '' : `${TEAM[team(me)]} 팀 · 앞에 보이는 골대에 넣으세요`, 1); }
  if (k === 'start') { play('buzz'); toast('시작!', `먼저 ${WIN}점`, 1.2); }
  if (k === 'left') toast(`${a[0]} 님이 나갔어요`, '', 1.4);
  if (k === 'over') { winT = a[0]; overMsg = a[1] || ''; phase = 'over'; play('buzz'); play('cheer', 1); arena.cheer(2); ui(); }
}
let overMsg = '';
const onBall = (k, i, h) => {
  if (k === 'score') { score(h); return; } play(k, i);
  if (k === 'rim') { const H = arena.hoops[b.z < 0 ? 0 : 1]; H.kick = Math.min(1, i / 5); if (inMatch() && isHost && clock < 14) clock = 14; }
  if (k === 'floor' && shot && !shot.done) { shot.done = true; if (mode === 'practice') prac.st = 0; }
};
function score(h) {
  if (time - scoreT < 0.6) return;
  if (!auth()) { play('net'); return; }
  if (phase !== 'play') return; scoreT = time;
  const s = shot || { dunk: false, three: [false, false], by: lastOwner }, pts = s.dunk ? 2 : s.three[h] ? 3 : 2, how = s.dunk ? '덩크슛' : s.pass ? '골인' : b.hitBoard && !s.dunk ? '백보드 맞고 골인' : b.hitRim ? '골인' : '클린 슛'; if (shot) shot.done = true;
  if (mode === 'practice') { prac.m++; prac.pts += pts; prac.st++; if (prac.st > prac.best) { prac.best = prac.st; store.set('best', prac.best); } effect('score', h, 0, s.dunk ? 0 : pts, how); return; }
  sc[h] += pts; fx1('score', h, team(s.by) === h ? s.by : -1, pts, how); pushInfo(); phaseT = 2.4; phase = 'scored'; next = 1 - h;
}
let next = 0;

// ───── 한 단계 진행 (1/120초)
let jumpUp = true;
function tickMe(h) {
  const p = pl[me], act = active() && phase !== 'over' && phase !== 'ready'; p.actT += h;
  const mx = act ? (key.KeyD ? 1 : 0) - (key.KeyA ? 1 : 0) : 0, mz = act ? (key.KeyW ? 1 : 0) - (key.KeyS ? 1 : 0) : 0, ml = Math.hypot(mx, mz) || 1;
  const [fx, fz] = fwd(p.yaw), rx = -fz, rz = fx, shift = act && (key.ShiftLeft || key.ShiftRight) && mz >= 0, run = shift && !p.tired;
  if (p.act === 'dunk') {
    if (!has(me)) { p.act = ''; return; } // 덩크 중에 블록당함
    const T = DUNK.time, u = Math.min(1, p.actT / T), e = u * u * (3 - 2 * u); p.x = p.from[0] + (p.to[0] - p.from[0]) * e; p.z = p.from[2] + (p.to[2] - p.from[2]) * e; p.y = p.from[1] + (p.to[1] - p.from[1]) * Math.sin((u * Math.PI) / 2); p.vx = p.vz = p.vy = 0;
    if (u >= 1) {
      const H = P.HOOPS[p.hi], near = inMatch() && foes(me).some((j) => Math.hypot(pl[j].x - p.x, pl[j].z - p.z) < 1.1); arena.hoops[p.hi].kick = 2.2; shake = 0.5; p.actT = 0;
      if (near && Math.random() < DUNK.miss) { const a = Math.random() * 6.28; release(Object.assign(P.newBall(), { x: H.x + Math.cos(a) * 0.12, y: P.RIM_Y + 0.2, z: H.z - H.s * 0.2, vx: Math.cos(a) * 1.4, vy: 3.2, vz: -H.s * (1.6 + Math.random() * 1.4) })); play('rim', 7); if (isHost) fx1('miss'); else { effect('miss'); link.send({ t: 'miss' }); } }
      else { release(Object.assign(P.newBall(), { x: H.x, y: P.RIM_Y + 0.16, z: H.z, vy: -6.5 }), SLAM); play('dunk'); }
      p.act = 'hang';
    }
    return;
  }
  if (p.act === 'hang') { if (p.actT > 0.3 && (!mouse.l || p.actT > 1.3)) p.act = ''; return; }
  if (p.act === 'shoot') { if (!p.rel && p.actT >= (inMatch() ? 0.22 : WINDUP)) { p.rel = true; if (has(me)) release(bestLaunch(p)); else p.act = ''; } if (p.actT > 0.55) p.act = ''; }
  if ((p.act === 'steal' || p.act === 'pass') && p.actT > 0.3) p.act = '';

  const mine = has(me); p.aim = mine && (mouse.r || p.act === 'shoot');
  if (mouse.r && act) { power += pdir * h * 62; if (power >= 100) { power = 100; pdir = -1; } if (power <= 0) { power = 0; pdir = 1; } }
  // 드리블
  const dk = act && (key.ControlLeft || key.ControlRight || key.KeyC);
  if (mine && !p.act && !p.air && !p.charging && dk && !p.drOn) { p.drOn = true; p.dr = 0; }
  if (!mine || p.air) p.drOn = false;
  if (p.drOn) { const o = p.dr; p.dr += h / (run ? 0.46 : 0.56); if (o < 0.5 && p.dr >= 0.5) play('floor', 3.4); if (p.dr >= 1) { if (dk && !p.charging) p.dr -= 1; else { p.drOn = false; p.dr = 0; } } p.carry = 0; }
  const moving = mx || mz; if (mine && !p.drOn && !p.air && moving) p.carry += h; else if (!moving && !mine) p.carry = 0;
  const trav = inMatch() && mine && !p.drOn && p.carry > 1.2;
  if (run && moving && !p.air && !p.aim && !trav) spend(p, STA.run * h);
  else if ((p.wait -= h) <= 0 && !p.air) { p.st = Math.min(100, p.st + (moving ? STA.jog : STA.rest) * h); if (p.st >= STA.back) p.tired = false; }
  let sp = run ? 6.6 : 3.6; if (mz < 0) sp = 3; if (p.aim) sp = 1.7; if (trav) sp = 1.5; sp *= 1 - (mine ? 0.5 : 0.3) * p.charge; if (mine && run) sp *= 0.94;
  const tx = ((fx * mz + rx * mx) / ml) * sp, tz = ((fz * mz + rz * mx) / ml) * sp, k = p.air ? 2.2 : ml && (mx || mz) && Math.hypot(tx, tz) >= Math.hypot(p.vx, p.vz) - 0.2 ? 15 : 21, dx = tx - p.vx, dz = tz - p.vz, dl = Math.hypot(dx, dz), ac = Math.min(1, (k * h) / (dl || 1));
  if (!p.air && dl > 5.5 && Math.random() < 0.06) play('squeak'); p.vx += dx * ac; p.vz += dz * ac;
  // 점프 (누르고 있으면 힘을 모음)
  const guard = inMatch() && !mine; // 수비할 때는 누르는 즉시 뛰고, 계속 누르고 있으면 더 높이 뜬다
  if (!key.Space) jumpUp = true;
  if (guard && act && key.Space && !p.air && jumpUp) { jumpUp = false; p.charging = false; p.charge = 0; p.vy = Math.sqrt(2 * P.G * 0.6 * (p.tired ? STA.weak : 1)); spend(p, STA.jump); p.air = true; p.y = 0.001; play('squeak'); }
  else if (!guard && act && key.Space && !p.air && p.act !== 'shoot') { p.charging = true; p.charge = Math.min(1, p.charge + h / 0.7); }
  else if (p.charging) { p.charging = false; if (!p.air && act && !guard) { p.vy = Math.sqrt(2 * P.G * (0.42 + 0.73 * p.charge) * (p.tired ? STA.weak : 1)); spend(p, STA.jump * 0.5 + STA.high * p.charge); p.air = true; p.y = 0.001; play('squeak'); } }
  else p.charge = Math.max(0, p.charge - h * 6);
  if (p.air) { p.vy -= P.G * (guard && key.Space && p.vy > 0 ? 0.6 : 1) * h; p.y += p.vy * h; if (p.y <= 0) { p.y = 0; p.vy = 0; p.air = false; play('floor', 0.8); } }
  p.x += p.vx * h; p.z += p.vz * h; P.pushOut(p);
  if (inMatch()) for (const j of seats()) { if (j === me) continue; const o = pl[j], ex = p.x - o.x, ez = p.z - o.z, d = Math.hypot(ex, ez); if (d < 0.62 && d > 1e-4 && Math.abs(p.y - o.y) < 1.5) { p.x += (ex / d) * (0.62 - d); p.z += (ez / d) * (0.62 - d); } }
}
function modeOf(i) {
  const p = pl[i]; if (inMatch() && phase === 'over') return team(i) === winT ? 'win' : 'idle';
  if (p.act === 'dunk' || p.act === 'hang' || p.act === 'steal' || p.act === 'pass') return p.act; if (p.act === 'shoot') return p.rel ? 'shoot' : 'aim';
  if (has(i)) return p.drOn ? 'dribble' : p.aim ? 'aim' : 'hold'; return p.air && inMatch() ? 'block' : 'idle';
}
function tickFoe(h, i) {
  const n = net[i], p = pl[i]; if (!n) return; n.age += h; const e = Math.min(0.15, n.age + rttOf(i) / 2), k = 1 - Math.exp(-20 * h);
  const tx = n.x + n.vx * e, tz = n.z + n.vz * e, ty = n.air ? Math.max(0, n.y + (n.act ? 0 : n.vy * e - 0.5 * P.G * e * e)) : 0;
  if (Math.hypot(tx - p.x, tz - p.z) > 3) { p.x = tx; p.z = tz; } p.x += (tx - p.x) * k; p.z += (tz - p.z) * k; p.y += (ty - p.y) * (1 - Math.exp(-30 * h)); p.vx = n.vx; p.vy = n.vy; p.vz = n.vz;
  let d = (n.yaw - p.yaw) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; p.yaw += d * k; p.pitch += (n.pitch - p.pitch) * k; p.charge += (n.charge - p.charge) * k; p.air = n.air; p.actT += h;
  if (p.drOn) { const o = p.dr; p.dr = (p.dr + h / 0.52) % 1; if (o < 0.5 && p.dr >= 0.5) play('floor', 2.4); }
}
let freeT = 0, stuckT = 0; // 공이 풀린 시각, 손이 안 닿는 곳에 걸려 있는 시간
function unstick(h) { // 골대 위 같은 곳에 걸려 멈추면 돌려준다
  stuckT = (b.y > 0.6 || b.y < 0) && Math.hypot(b.vx, b.vy, b.vz) < 0.25 ? stuckT + h : 0; if (stuckT < 1.5 && time - freeT < 25) return false;
  stuckT = 0; freeT = time; if (mode === 'practice') { giveBall(0); toast('공이 걸려서 가져왔어요', '', 1.4); return true; }
  const n = 1 - team(lastOwner); fx1('stuck', n); phase = 'scored'; phaseT = 1.5; next = n; return true;
}
function tickBall(h) {
  if (owner >= 0) { freeT = time; stuckT = 0; return; }
  for (let i = 0; i < 4; i++) P.stepBall(b, h / 4, onBall);
  off.multiplyScalar(Math.exp(-14 * h)); if (!auth() || phase !== 'play') return;
  if (unstick(h)) return;
  const lv = isLive(), ps = shot?.pass ? shot.by : -1;
  for (const i of seats()) {
    const p = pl[i], d = Math.hypot(b.x - p.x, b.z - p.z), y = b.y - p.y; if (time < noPick[i] || p.act === 'hang' || p.act === 'dunk') continue;
    if (lv >= 0 && team(i) !== team(lv) && time - shot.t < 0.9) continue; // 막 던진 슛은 블록으로만 막을 수 있다
    const r = ps < 0 ? 0.66 : team(i) === team(ps) ? 0.85 : 0.5; // 패스는 같은 팀이 더 쉽게 받는다
    if (d < r && y > -0.1 && y < (p.air ? 2.5 : 2.2) && b.into < 0) { giveBallTo(i); return; }
  }
}
function giveBallTo(i) { const same = team(lastOwner) === team(i), c = clock; giveBall(i); if (same) clock = Math.max(c, 0.5); play('catch'); }
let shake = 0;
function tick(h) {
  time += h; if (me >= 0) tickMe(h); if (inMatch()) for (const i of seats()) if (i !== me) tickFoe(h, i); tickBall(h); if (me >= 0) tryBlock();
  if (inMatch() && isHost) {
    if (phase === 'ready') { const o = Math.ceil(phaseT); phaseT -= h; if (phaseT <= 0) { phase = 'play'; fx1('start'); } else if (Math.ceil(phaseT) !== o) fx1('count', Math.ceil(phaseT)); }
    else if (phase === 'play') { clock -= h; if (clock <= 0 && owner >= 0 && pl[owner].act !== 'dunk') { const n = 1 - team(owner); fx1('clock', n); phase = 'scored'; phaseT = 1.5; next = n; } }
    else if (phase === 'scored') { phaseT -= h; if (phaseT <= 0) { if (Math.max(...sc) >= WIN) finish(sc[0] > sc[1] ? 0 : 1); else { const s = handler(next); resetRound(s); link.send({ t: 'r', p: s }); } } }
    else if (phase === 'over') { phaseT -= h; if (phaseT <= 0) toRoom(); }
  }
  if (owner < 0 && auth()) if (Math.abs(b.x) > 30 || !isFinite(b.x + b.y + b.z)) giveBall(seats()[0]);
}
function finish(w, why) { fx1('over', w, why || ''); phaseT = 6; lastResult = `${TEAM[w]} 승리 · ${sc[0]} : ${sc[1]}${why ? ' (상대 퇴장)' : ''}`; }
let lastResult = '';

// ───── 통신
const r3 = (v) => Math.round(v * 1000) / 1000;
const pack = (p, i) => [p.x, p.y, p.z, p.vx, p.vy, p.vz, p.yaw, p.pitch, p.charge, p.dr].map(r3).concat([p.air ? 1 : 0, p.drOn ? 1 : 0, p.aim ? 1 : 0, p.act, r3(p.actT), p.rel ? 1 : 0, p.tired ? 1 : 0]);
const rttOf = (i) => (isHost ? link?.mem.get(room.seats[i])?.rtt : link?.rtt) ?? 0.08;
function unpack(i, a) {
  if (!Array.isArray(a) || a.length < 16 || !a.slice(0, 10).every(Number.isFinite)) return; const p = pl[i];
  net[i] = { x: clamp(a[0], -P.ROAM.x, P.ROAM.x), y: clamp(a[1], 0, 2), z: clamp(a[2], -P.ROAM.z, P.ROAM.z), vx: clamp(a[3], -9, 9), vy: clamp(a[4], -9, 9), vz: clamp(a[5], -9, 9), yaw: a[6], pitch: a[7], charge: clamp(a[8], 0, 1), air: !!a[10], act: a[13], age: 0 };
  const d = !!a[11]; if (!p.drOn || !d || Math.abs(p.dr - a[9]) > 0.3) p.dr = clamp(a[9], 0, 1); p.drOn = d; p.aim = !!a[12]; if (p.act !== a[13]) p.actT = 0; p.act = ['shoot', 'dunk', 'hang', 'steal', 'pass'].includes(a[13]) ? a[13] : ''; p.rel = !!a[15]; p.tired = !!a[16];
}
let sendN = 0;
function sendState() {
  if (!inMatch() || !link) return; sendN++;
  if (!isHost) { if (me >= 0) link.send({ t: 's', p: pack(pl[me]) }); return; }
  const w = { t: 'w', p: [0, 1, 2, 3].slice(0, size).map((i) => (on(i) ? pack(pl[i]) : 0)), o: owner, b: [b.x, b.y, b.z, b.vx, b.vy, b.vz, b.wx, b.wy, b.wz].map(r3), i: b.into, s: sc, ph: phase, c: Math.ceil(clock), n: seen, k: isLive() };
  link.send(w, sendN % 2 ? (m) => seatOf(m.id) < 0 : null); // 관전자에게는 절반만 보낸다
}
const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, 10) || '선수', nums = (a, n) => Array.isArray(a) && a.length === n && a.every(Number.isFinite);
function hostData(m, d) { // 방장이 받는 메시지
  const i = seatOf(m.id);
  if (d.t === 'sit' && mode === 'room') { sit(m.id, d.s | 0); return; }
  if (!inMatch() || i < 0) return; const p = pl[i];
  if (d.t === 's') unpack(i, d.p);
  if (d.t === 'steal' && time > p.stealT) { p.stealT = time + 0.7; trySteal(i); }
  if (d.t === 'blk' && time > (p.blk || 0)) { p.blk = time + 0.4; applyBlock(i); }
  if (d.t === 'miss' && time > (p.miss || 0)) { p.miss = time + 1; effect('miss'); }
  if (d.t === 'shoot' && nums(d.q, 9)) {
    seen[i] = d.n | 0; if (owner !== i || phase !== 'play') return; const [x, y, z, vx, vy, vz, wx, wy, wz] = d.q; if (Math.hypot(vx, vy, vz) > 18 || y > 4.5 || Math.hypot(x - p.x, z - p.z) > 3.5) return;
    const s = [p.x, p.z]; if (nums(d.f, 2)) { p.x = d.f[0]; p.z = d.f[1]; } freeBall(i, { x, y, z, vx, vy, vz, wx, wy, wz }, d.d | 0); [p.x, p.z] = s; if (d.d === SLAM) play('dunk');
    for (let t = Math.min(0.2, m.rtt / 2); t > 0; t -= 1 / 120) { tickBall(1 / 120); if (me >= 0) tryBlock(); }
  }
}
function guestData(d) { // 참가자·관전자가 받는 메시지
  if (d.t === 'full') return leave('방에 자리가 없어요. 다른 방에 들어가거나 새로 만들어 보세요.'); if (d.t === 'ver') { const c = joinCode; leave(); wait('새 버전으로 바꾸는 중…'); window.hoopsUpdate?.(false).then((old) => { if (old) { back.set(c); window.hoopsUpdate(); } else leave('방장이 예전 버전으로 게임을 켜 둔 상태예요. 방장이 방을 나갔다가 다시 만들면 돼요.'); }); return; } if (d.t === 'kick') return leave('방장이 내보냈어요.');
  if (d.t === 'ro') { applyRoster(d); return; }
  if (d.t === 'go') { startMatch(clamp(d.p | 0, 0, 3)); return; }
  if (!inMatch()) return;
  if (d.t === 'w' && Array.isArray(d.p)) {
    d.p.forEach((a, i) => { if (i !== me && i < 4 && a) unpack(i, a); }); if (Array.isArray(d.s)) sc = [d.s[0] | 0, d.s[1] | 0]; if (phase !== d.ph && phase !== 'over') { phase = d.ph; ui(); } clock = +d.c || 0; live = d.k ?? -1;
    if (me >= 0 && (d.n?.[me] | 0) < seq) return; // 내 슛을 방장이 아직 못 받음
    if (d.o >= 0 && d.o < 4) { if (owner !== d.o) { play('catch'); owner = d.o; lastOwner = owner; b.into = -1; off.set(0, 0, 0); if (owner === me && pl[me].act === 'shoot') pl[me].act = ''; } }
    else if (nums(d.b, 9)) {
      const o = [b.x, b.y, b.z], was = owner; if (was >= 0) { models[was].ballWorld(tmp); o[0] = tmp.x; o[1] = tmp.y; o[2] = tmp.z; } owner = -1; ['x', 'y', 'z', 'vx', 'vy', 'vz', 'wx', 'wy', 'wz'].forEach((k, i) => (b[k] = d.b[i])); b.into = d.i ?? -1;
      for (let t = Math.min(0.2, link.rtt / 2); t > 0; t -= 1 / 480) P.stepBall(b, 1 / 480); off.x += o[0] - b.x; off.y += o[1] - b.y; off.z += o[2] - b.z; if (off.length() > 1.5) off.set(0, 0, 0);
    }
  }
  if (d.t === 'r') resetRound(clamp(d.p | 0, 0, 3)); if (d.t === 'fx' && Array.isArray(d.a)) effect(d.k, ...d.a);
}
setInterval(sendState, 33);

// ───── 방
// room.seats: 자리 주인('me' = 방장, 그 외 = 접속 번호). 방장만 바꾸고 명단(ro)을 모두에게 보낸다
const room = { seats: [null, null, null, null], code: '', open: true, spec: [], host: '' }; let finder = null;
const seatOf = (id) => room.seats.indexOf(id), myName = () => { const n = clean($('name').value); store.set('name', n); return n; };
const nameOf = (id) => (id === 'me' ? room.host : clean(link?.mem.get(id)?.name));
function roster() { // 방장: 명단을 만들어 모두에게 보낸다
  const ids = ['me', ...link.mem.keys()], n = room.seats.map((id) => (id ? nameOf(id) : '')), specs = ids.filter((id) => seatOf(id) < 0), r = { t: 'ro', z: size, n, sp: specs.map(nameOf), h: seatOf('me'), hn: room.host, c: room.code, ph: inMatch() ? 'match' : 'room', res: lastResult };
  for (const m of link.mem.values()) link.to1(m, { ...r, you: seatOf(m.id), ys: specs.indexOf(m.id) }); room.specIds = specs; applyRoster({ ...r, you: seatOf('me'), ys: specs.indexOf('me') });
  pushInfo();
}
function pushInfo() { // 방 목록에 보이는 정보
  const n = names, specs = room.specIds || []; link.setInfo({ name: room.host, z: size, n: n.slice(0, size).filter(Boolean).length, sp: specs.length, ph: inMatch() ? 'play' : 'room', s: sc });
}
function applyRoster(r) {
  if (!Array.isArray(r.n) || !Array.isArray(r.sp)) return; size = r.z === 4 ? 4 : 2; names = [0, 1, 2, 3].map((i) => (r.n[i] ? clean(r.n[i]) : '')); me = clamp(r.you ?? -1, -1, 3); Object.assign(room, { spec: r.sp.map(clean), hostSeat: r.h, host: clean(r.hn), code: String(r.c).slice(0, 8), ys: r.ys }); lastResult = String(r.res || '').slice(0, 40);
  names.forEach((n, i) => n && setTag(i, n));
  if (r.ph === 'match') { if (!inMatch()) { sc = [0, 0]; begin('match'); phase = 'play'; } else bodies(); } else { if (mode !== 'room') enterRoom(); renderRoom(); }
}
function bodies() { models.forEach((m, i) => { m.root.visible = inMatch() ? on(i) : i === 0; tags[i].visible = inMatch() && on(i) && i !== me; }); }
function sit(id, s) { if (mode !== 'room' || s >= size || (s >= 0 && room.seats[s])) return; const o = seatOf(id); if (o >= 0) room.seats[o] = null; if (s >= 0) room.seats[s] = id; roster(); }
function freeSeat() { const c = [0, 1].map((t) => [t, t + 2].filter((i) => i < size && room.seats[i]).length), t = c[0] <= c[1] ? 0 : 1; for (const i of [t, t + 2, 1 - t, 3 - t]) if (i < size && !room.seats[i]) return i; return -1; }
function setSize(z) { if (mode !== 'room' || !isHost || z === size) return; size = z; if (z === 2) for (const i of [2, 3]) { const id = room.seats[i]; room.seats[i] = null; if (id) { const s = [0, 1].find((k) => !room.seats[k]); if (s !== undefined) room.seats[s] = id; } } else for (const id of ['me', ...link.mem.keys()]) if (seatOf(id) < 0) { const s = freeSeat(); if (s >= 0) room.seats[s] = id; } roster(); }
function memberLeft(m) {
  const i = seatOf(m.id); if (i < 0) { roster(); return; } const nm = names[i]; room.seats[i] = null;
  if (!inMatch()) { roster(); return; }
  if (owner === i) { models[i].ballWorld(tmp); freeBall(i, Object.assign(P.newBall(), { x: tmp.x, y: Math.max(0.3, tmp.y), z: tmp.z }), PASS); }
  net[i] = null; roster(); fx1('left', nm); if (phase !== 'over' && !seats().some((j) => team(j) === team(i))) finish(1 - team(i), '상대 팀이 모두 나갔어요');
}
const canStart = () => [0, 1].every((t) => [t, t + 2].some((i) => i < size && names[i]));
function hostStart() { if (!isHost || mode !== 'room' || !canStart()) return; turn = [0, 0]; mode = 'match'; const h = handler(Math.random() < 0.5 ? 0 : 1); mode = 'room'; if (me >= 0) grab(); else initSound(); lastResult = ''; link.send({ t: 'go', p: h }); startMatch(h); phase = 'ready'; phaseT = 4; roster(); }
function toRoom() { enterRoom(); roster(); } // 경기가 끝나면 모두 대기실로
function enterRoom() { mode = 'room'; phase = 'play'; owner = 0; spawn(0, 0); bodies(); if (document.pointerLockElement) document.exitPointerLock(); show('room'); }
const el = (t, cls, txt) => { const e = document.createElement(t); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; return e; };
function renderRoom() {
  $('roomTitle').textContent = `${room.host}의 방`; $('roomResult').textContent = lastResult ? `지난 경기: ${lastResult}` : ''; $('roomResult').hidden = !lastResult;
  $('invite').value = `${location.origin}${location.pathname}?room=${room.code}`; $('roomOpen').textContent = room.code.length < 4 ? '방 목록에 보이는 공개 방이에요. 링크로도 들어올 수 있어요.' : '비공개 방이에요. 이 링크로만 들어올 수 있어요.';
  for (const z of [2, 4]) { const e = $('size' + z); e.setAttribute('aria-pressed', size === z); e.disabled = !isHost; }
  for (const t of [0, 1]) {
    const box = $('team' + t); box.replaceChildren(el('h3', '', TEAM[t]));
    for (const i of [t, t + 2]) { if (i >= size) continue; const row = el('div', 'seat' + (names[i] ? '' : ' empty') + (i === me ? ' mine' : ''));
      if (names[i]) { row.append(el('b', '', names[i] + (i === me ? ' (나)' : ''))); if (i === room.hostSeat) row.append(el('small', '', '방장')); else if (isHost) row.append(kickBtn(room.seats[i])); }
      else { const btn = el('button', 'ghost', '여기 앉기'); btn.onclick = () => (isHost ? sit('me', i) : link.send({ t: 'sit', s: i })); row.append(btn); } box.append(row); }
  }
  const sp = $('spec'); sp.replaceChildren(); room.spec.forEach((n, k) => { const s = el('span', '', n + (me < 0 && k === room.ys ? ' (나)' : '')); if (isHost && room.specIds?.[k] !== 'me') s.append(kickBtn(room.specIds?.[k])); sp.append(s); }); if (!room.spec.length) sp.append(el('span', 'dim', '없음'));
  $('toSpec').hidden = me < 0; $('startMatch').hidden = !isHost; $('startMatch').disabled = !canStart(); const lone = size === 4 && names.filter(Boolean).length < 4;
  $('roomHint').textContent = !canStart() ? '양 팀에 한 명씩은 있어야 시작할 수 있어요.' : isHost ? (lone ? '빈자리가 있어도 시작할 수 있어요.' : '모두 모였어요.') : '방장이 시작하면 경기가 열려요.';
}
const kickBtn = (id) => { const k = el('button', 'kick', '내보내기'); k.onclick = () => link.kick(id); return k; };
function makeRoom(open) {
  leave(); isHost = true; me = 0; size = +$('newSize').value === 4 ? 4 : 2; room.host = myName(); room.seats = ['me', null, null, null]; lastResult = ''; wait('방을 만드는 중…');
  link = new Host({ ready: (c) => { room.code = c; roster(); }, join: (m) => { m.name = clean(m.name); if (mode === 'room') { const s = freeSeat(); if (s >= 0) room.seats[s] = m.id; } roster(); }, leave: memberLeft, data: hostData, error: (t) => leave(ERR[t] || ERR.net) }); link.open(open).catch(() => leave(ERR.load));
}
let joinCode = '';
function joinRoom(code) {
  leave(); joinCode = code; isHost = false; me = -1; initSound(); wait('입장하는 중…');
  link = new Guest({ open: () => {}, data: guestData, left: () => leave('방장이 나가서 방이 닫혔어요.'), error: (t) => leave(ERR[t] || ERR.net) }); link.join(code, myName()).catch(() => leave(ERR.load));
}
function openLobby() { leave(); mode = 'lobby'; myName(); show('lobby'); $('rooms').replaceChildren(el('p', 'dim', '방을 찾는 중…')); finder = new Finder({ update: renderLobby, error: () => { $('rooms').replaceChildren(el('p', 'dim', ERR.net)); } }); finder.start().catch(() => leave(ERR.load)); }
function renderLobby(list, busy) {
  const box = $('rooms'); box.replaceChildren(); $('refresh').disabled = busy; $('refresh').textContent = busy ? '찾는 중…' : '새로고침';
  for (const r of list) { const z = r.z === 4 ? 4 : 2, playing = r.ph === 'play', full = (r.n | 0) >= z, row = el('div', 'roomrow'), info = el('div'); info.append(el('b', '', `${clean(r.name)}의 방`), el('small', '', `${z === 4 ? '2대2' : '1대1'} · ${r.n | 0}/${z}명${r.sp ? ` · 관전 ${r.sp | 0}` : ''} · ${playing ? `경기 중 ${r.s?.[0] | 0} : ${r.s?.[1] | 0}` : '대기 중'}`));
    const go = el('button', playing || full ? '' : 'primary', playing || full ? '관전' : '참가'); go.onclick = () => joinRoom(r.code); row.append(info, go); box.append(row); }
  if (!list.length) box.append(el('p', 'dim', busy ? '방을 찾는 중…' : '열린 방이 없어요. 하나 만들어 보세요.'));
}

// ───── 화면 전환
function show(id) { for (const s of ['menu', 'lobby', 'room', 'wait', 'pause', 'over']) $(s).hidden = s !== id; $('hud').hidden = !inGame(); document.body.classList.toggle('playing', !id && me >= 0); }
function wait(t) { $('waitTitle').textContent = t; show('wait'); }
function ui() {
  if (!inGame()) return; if (inMatch() && phase === 'over') { $('overTitle').textContent = me < 0 ? `${TEAM[winT]} 승리` : team(me) === winT ? '승리!' : '패배'; $('overScore').textContent = `${teamName(0)} ${sc[0]} : ${sc[1]} ${teamName(1)}${overMsg ? ` · ${overMsg}` : ''}`; show('over'); if (document.pointerLockElement) document.exitPointerLock(); return; }
  if (me < 0) { show(null); return; }
  $('pauseTitle').textContent = inMatch() ? '화면을 클릭하세요' : '일시정지'; $('pauseText').textContent = inMatch() ? '클릭하면 바로 조작할 수 있어요. 멈춰 있는 동안에도 경기는 계속돼요.' : '화면을 누르면 이어서 할 수 있어요.'; show(paused ? 'pause' : null);
}
function begin(m) {
  mode = m; $('practice').hidden = m !== 'practice'; $('match').hidden = m !== 'match'; $('keysPractice').hidden = m !== 'practice'; $('keysMatch').hidden = m !== 'match' || me < 0; $('keyPass').hidden = size !== 4; for (const k of ['gauge', 'cross', 'jump']) $(k).hidden = me < 0; $('specbar').hidden = me >= 0;
  seq = 0; seen = [0, 0, 0, 0]; noPick = [0, 0, 0, 0]; scoreT = -9; live = -1; blkT = 0; view = -1; net = [null, null, null, null]; bodies(); ui();
}
function startPractice() { leave(); me = 0; isHost = true; size = 2; names = ['나', '', '', '']; prac = { a: 0, m: 0, st: 0, best: prac.best, pts: 0 }; begin('practice'); resetRound(0); grab(); }
function startMatch(h) { sc = [0, 0]; pl.forEach((p) => { p.st = 100; }); begin('match'); resetRound(h); phase = 'ready'; ui(); if (me >= 0 && paused && !DEBUG) try { $('view').requestPointerLock()?.catch?.(() => {}); } catch {} if (DEBUG) { paused = false; ui(); } }
function leave(msg) { link?.close(); link = null; finder?.close(); finder = null; mode = 'menu'; phase = 'play'; paused = true; if (document.pointerLockElement) document.exitPointerLock(); me = 0; owner = 0; size = 2; names = ['나', '', '', '']; spawn(0, 0); bodies(); show('menu'); $('notice').textContent = msg || ''; $('notice').hidden = !msg; if (msg === undefined) setTimeout(() => autoUpdate(), 300); }
const ERR = { 'peer-unavailable': '방을 찾을 수 없어요. 방장이 방을 열어 둔 상태인지 확인해 주세요.', timeout: '연결이 안 됐어요. 회사나 학교 와이파이라면 휴대폰 핫스팟으로 바꿔 보세요.', load: '접속 기능을 불러오지 못했어요. 새로고침해 주세요.', 'browser-incompatible': '이 브라우저는 멀티를 지원하지 않아요. 크롬으로 열어 주세요.', slots: '공개 방 8개가 모두 찼어요. "비공개"를 켜고 만들면 링크로 할 수 있어요.', net: '접속 서버에 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요.' };
$('name').value = store.get('name', '');
$('goPractice').onclick = startPractice; $('goLobby').onclick = openLobby; $('makeRoom').onclick = () => makeRoom(!$('private').checked); $('refresh').onclick = () => finder?.scan();
$('copy').onclick = async () => { const i = $('invite'); try { await navigator.clipboard.writeText(i.value); } catch { i.select(); document.execCommand('copy'); } $('copy').textContent = '복사됨'; setTimeout(() => ($('copy').textContent = '링크 복사'), 1500); };
$('startMatch').onclick = hostStart; $('toSpec').onclick = () => (isHost ? sit('me', -1) : link.send({ t: 'sit', s: -1 })); $('size2').onclick = () => setSize(2); $('size4').onclick = () => setSize(4);
const invited = (query.get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
if (invited) { $('goJoin').hidden = false; $('goPractice').classList.remove('primary'); $('goLobby').classList.remove('primary'); $('goJoin').onclick = () => joinRoom(invited); }
for (const id of ['waitBack', 'pauseQuit', 'overQuit', 'roomQuit', 'lobbyBack', 'specQuit']) $(id).onclick = () => leave();
$('pause').onclick = (e) => { if (e.target.id !== 'pauseQuit') grab(); };
let view = -1; const nextView = () => { const s = [-1, ...seats()]; view = s[(s.indexOf(view) + 1) % s.length]; }; $('specNext').onclick = nextView;
for (const [id, k] of [['sens', 'sens'], ['vol', 'vol']]) { $(id).value = set[k]; $(id).oninput = () => { set[k] = +$(id).value; store.set(k, set[k]); setVolume(set.vol); }; }
for (const [id, k] of [['assist', 'assist'], ['full', 'full']]) { $(id).checked = set[k]; $(id).onchange = () => { set[k] = $(id).checked; store.set(k, set[k] ? '1' : '0'); }; }
if (matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches) { $('notice').textContent = '키보드와 마우스가 있는 컴퓨터에서 할 수 있어요.'; $('notice').hidden = false; }

// ───── 그리기
const tv = new THREE.Vector3(); let tvSnap = true; const camP = new THREE.Vector3(0, 3, 0), look = new THREE.Vector3(), M = new THREE.Matrix4(); let ideal = -1, hudN = 0, camY = 0;
function hud() {
  const p = pl[Math.max(0, me)], T = (id, v) => { const e = $(id); if (e.textContent !== String(v)) e.textContent = v; };
  $('sta').style.setProperty('--s', p.st / 100); $('sta').className = p.tired ? 'out' : p.st < 35 ? 'low' : '';
  $('gauge').style.setProperty('--p', power / 100); T('pw', Math.round(power)); T('ang', Math.round(elev(p) / RAD) + '°'); $('jump').style.setProperty('--c', p.charge); $('jump').classList.toggle('on', p.charging);
  if (mode === 'practice') { T('pMade', `${prac.m}/${prac.a}`); T('pRate', prac.a ? Math.round((prac.m / prac.a) * 100) + '%' : '-'); T('pStreak', prac.st); T('pBest', prac.best); }
  else { T('n0', teamName(0)); T('n1', teamName(1)); if (me < 0) T('specWho', view < 0 ? '중계 화면' : `${names[view]} 시점`); T('s0', sc[0]); T('s1', sc[1]); T('clk', Math.max(0, Math.ceil(clock))); }
  if (hudN % 3 === 0) { ideal = -1; const hi = fwd(p.yaw)[1] < 0 ? 0 : 1, q = launch(p, power); if (mode === 'practice' && has(me) && set.arc) { const v = P.idealSpeed(q.x, q.y, q.z, elev(p), hi); if (v) ideal = (v - V0) / (V1 - V0); } } hudN++;
  const mk = $('ideal'); mk.hidden = !(ideal >= 0 && ideal <= 1); mk.style.left = ideal * 100 + '%';
  let hint = ''; if (me >= 0 && p.tired && (key.ShiftLeft || key.ShiftRight)) hint = '지쳤어요. 잠깐 멈추거나 걸으면 회복돼요'; else if (has(me)) { if (canDunk(p) >= 0) hint = '좌클릭: 덩크!'; else if (inMatch() && p.carry > 1.2 && !p.drOn) hint = '공을 들고 오래 못 뛰어요. Ctrl로 드리블하세요'; } else if (mode === 'practice' && owner < 0 && time - freeT > 2) hint = 'R: 공 가져오기'; else if (inMatch() && me >= 0 && phase === 'play' && owner >= 0 && team(owner) !== team(me) && (pl[owner].aim || pl[owner].charge > 0.15) && Math.hypot(pl[owner].x - p.x, pl[owner].z - p.z) < 1.9) hint = 'Space: 지금 막으세요!'; T('hint', hint);
  const txt = inMatch() ? String(Math.max(0, Math.ceil(clock))) : '24'; arena.hoops.forEach((h) => h.clock(txt));
  arena.board(inMatch() ? { top: `먼저 ${WIN}점`, a: teamName(0), as: sc[0], b: teamName(1), bs: sc[1] } : mode === 'practice' ? { top: '연습 경기장', a: '성공', as: prac.m, b: '연속', bs: prac.st } : { top: '현황 ARENA', big: '2 ON 2' });
}
function arc() {
  const p = pl[me]; let n = 0; if (inGame() && has(me) && !p.act && (inMatch() || set.arc) && (mouse.r || mode === 'practice')) {
    const q = launch(p, power); let stop = 0, hits = 0; const max = inMatch() ? 0.42 : 2.6;
    for (let t = 0, i = 0; t < max && !stop && n < 60; t += 1 / 240, i++) { P.stepBall(q, 1 / 240, (k) => { if (k === 'floor' || k === 'score' || ++hits > 1) stop = 1; }); if (i % 11 === 10) { const s = 1 - (inMatch() ? t / max : 0) * 0.8; M.makeScale(s, s, s).setPosition(q.x, q.y, q.z); dots.setMatrixAt(n++, M); } }
  } dots.count = n; dots.instanceMatrix.needsUpdate = true;
}
function draw(dt) {
  pl.forEach((p, i) => { if (!models[i].root.visible) return; p.mode = modeOf(i); models[i].update(p, dt); if (models[i].strike) play('step'); }); // 발이 땅에 닿는 순간에 발소리
 
  if (owner >= 0) { models[owner].ballWorld(tmp); b.x = tmp.x; b.y = Math.max(P.BALL_R, tmp.y); b.z = tmp.z; const p = pl[owner], w = p.drOn ? 7 : 0; ballM.rotateX(-w * dt); off.set(0, 0, 0); }
  else { const w = Math.hypot(b.wx, b.wy, b.wz); if (w > 0.01) ballM.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(tmp.set(b.wx / w, b.wy / w, b.wz / w), w * dt)); }
  ballM.position.set(b.x, b.y, b.z).add(off);
  const sv = inMatch() && me < 0, p = pl[sv ? Math.max(0, view) : Math.max(0, me)]; if (sv && view >= 0 && !on(view)) view = -1; const fov = sv && view < 0 ? 40 : 62; if (cam.fov !== fov) { cam.fov = fov; cam.updateProjectionMatrix(); tvSnap = true; }
  if (!inGame()) { const a = performance.now() / 14000; cam.position.set(Math.sin(a) * 7.5, 3.1, P.HOOPS[0].z + 6.5 + Math.cos(a) * 4); cam.lookAt(0, 2.2, P.HOOPS[0].z + 1.5); }
  else if (sv && view < 0) { const k = tvSnap ? 1 : 1 - Math.exp(-3 * dt); tvSnap = false; tv.x += (b.x * 0.45 - tv.x) * k; tv.z += (clamp(b.z, -13, 13) - tv.z) * k; cam.position.set(-17.5, 9.6, tv.z * 0.6); cam.lookAt(tv.x - 1.2, 0.6, tv.z * 0.93); } // 중계 카메라
  else {
    const [fx, fz] = fwd(p.yaw), back = mouse.r && has(me) ? 3.3 : 4.0; camY += (p.y * 0.75 - camY) * (1 - Math.exp(-14 * dt)); // 몸 바로 뒤 위쪽에서 따라감
    camP.set(clamp(p.x - fx * back, -11.2, 11.2), Math.max(0.6, 2.72 + camY - Math.sin(p.pitch) * 1.6), clamp(p.z - fz * back, -19.2, 19.2)); cam.position.copy(camP); shake *= Math.exp(-6 * dt); cam.position.y += (Math.random() - 0.5) * shake * 0.25;
    const c = Math.cos(p.pitch); look.set(cam.position.x + fx * c, cam.position.y + Math.sin(p.pitch), cam.position.z + fz * c); cam.lookAt(look);
  }
  tags.forEach((t, i) => { if (t.visible) t.position.set(pl[i].x, pl[i].y + 2.25, pl[i].z); const z = sv && view < 0 ? 1.5 : 1; t.scale.set(1.1 * z, 0.275 * z, 1); });
  arc(); arena.update(dt, performance.now() / 1000, b, p.x, p.z); hud(); renderer.render(scene, cam);
}
let prev = performance.now(), acc = 0, slow = 0, ratio = renderer.getPixelRatio(); // 느린 컴퓨터에서는 해상도를 자동으로 낮춘다
function adapt(ms) { slow = clamp(slow + (ms > 24 ? 1 : -1.5), 0, 90); if (slow >= 90 && ratio > 0.7 && !document.hidden) { slow = 0; ratio *= 0.82; renderer.setPixelRatio(ratio); fit(); } }
function sim(dt) { acc += dt; while (acc >= 1 / 120) { acc -= 1 / 120; if (inGame() && (inMatch() || !paused)) tick(1 / 120); } }
function frame(now) { adapt(now - prev); const dt = clamp((now - prev) / 1000, 0, 0.06); prev = now; sim(dt); draw(dt); if (!window.__stop) requestAnimationFrame(frame); }
// 방장이 다른 탭을 보고 있어도 경기가 멈추지 않게, 숨은 탭에서는 워커 타이머로 돌린다
try { const wk = new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),33)'], { type: 'text/javascript' }))); wk.onmessage = () => { if (!document.hidden || !inMatch() || window.__stop) return; const n = performance.now(), dt = clamp((n - prev) / 1000, 0, 0.1); prev = n; sim(dt); models.forEach((m, i) => { if (m.root.visible) { pl[i].mode = modeOf(i); m.update(pl[i], dt); } }); sendState(); }; } catch {}
// 업데이트: 경기나 대기실에 있을 때는 건드리지 않고, 메뉴로 돌아오면 바꾼다
const back = { set(v) { try { sessionStorage.setItem('hoops.back', v); } catch {} }, take() { try { const v = sessionStorage.getItem('hoops.back'); sessionStorage.removeItem('hoops.back'); return v; } catch { return null; } } };
let updAt = performance.now(); async function autoUpdate() {
  if (!['menu', 'lobby'].includes(mode) || link || !$('wait').hidden || document.activeElement === $('name') || performance.now() - updAt < 4000) return; updAt = performance.now();
  if (await window.hoopsUpdate?.(false) && ['menu', 'lobby'].includes(mode) && !link) { if (mode === 'lobby') back.set('lobby'); window.hoopsUpdate(); }
}
setInterval(autoUpdate, 30000); document.addEventListener('visibilitychange', () => { if (!document.hidden) autoUpdate(); });
$('name').addEventListener('input', () => store.set('name', $('name').value.trim().slice(0, 10)));
bodies(); spawn(0, 0); show('menu'); $('loading').remove(); { const v = back.take(); if (v === 'lobby') openLobby(); else if (v) joinRoom(v); }
if (DEBUG) window.H = { get s() { return { mode, me, owner, b, pl, sc, phase, power, clock, prac, seq, seen, names, shot, size, room, view, live }; }, key, mouse, click, pass, canDunk, launch, willScore, DUNK, BLOCK, trySteal, set power(v) { power = v; }, set, step(sec) { for (let i = 0; i < sec * 60; i++) { sim(1 / 60); models.forEach((m, j) => { if (m.root.visible) { pl[j].mode = modeOf(j); m.update(pl[j], 1 / 60); } }); } }, draw: () => draw(1 / 60), giveBall, hostData, get link() { return link; }, cam, renderer, scene, nextView };
requestAnimationFrame(frame);
