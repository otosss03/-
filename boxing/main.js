import * as THREE from 'three';
import * as B from './fight.js';
import { Boxer } from './boxer.js';
import { buildRing } from './ring.js';
import { initSound, play, setVolume } from './sound.js';
import { Host, Guest, Finder, setGame } from '../basketball/net.js';
setGame('hyeonhwang-boxing-', 2);
const { MOVES, EVADE, BODY, LEVELS } = B;

const $ = (id) => document.getElementById(id), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const store = { get(k, d) { try { return localStorage.getItem('hoops.' + k) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('hoops.' + k, v); } catch {} } };
const ROUNDS = 3, ROUND = 60, BREAK = 6, query = new URLSearchParams(location.search), DEBUG = query.has('debug');
const set = { sens: +store.get('sens', 1), cue: store.get('cue', '1') === '1', vol: +store.get('vol', 0.7), full: store.get('boxfull', '0') === '1', first: store.get('first', '0') === '1' };
await Promise.race([document.fonts.load('40px "Black Han Sans"', '현황복싱 0123 AI').catch(() => {}), new Promise((r) => setTimeout(r, 2500))]);

// ───── 화면 준비
let renderer, why = '';
for (const o of [{ antialias: true, powerPreference: 'high-performance' }, { antialias: false }, { antialias: false, powerPreference: 'low-power', precision: 'mediump' }]) {
  const c = $('view').cloneNode(); $('view').replaceWith(c); c.addEventListener('webglcontextcreationerror', (e) => { why = e.statusMessage || why; });
  try { renderer = new THREE.WebGLRenderer({ canvas: c, ...o }); break; } catch (e) { why = why || e.message; }
}
if (!renderer) {
  const d = document.createElement('div'); for (const [t, c] of [['이 브라우저에서 3D 그래픽이 꺼져 있어요', 'big'], ['1. 새 탭 주소창에 chrome://settings/system 을 입력하세요 (엣지는 edge://settings/system)', ''], ['2. "가능한 경우 그래픽 가속 사용"을 켜세요', ''], ['3. "다시 시작"을 누르고 이 페이지를 다시 여세요', ''], ['원인: ' + why.slice(0, 300), 'why']]) { const p = document.createElement('p'); p.textContent = t; p.className = c; d.append(p); }
  $('loading').replaceChildren(d); throw new Error('WebGL: ' + why);
}
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75)); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(58, 1, 0.06, 90), ring = buildRing(scene, renderer);
const fit = () => { renderer.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); }; addEventListener('resize', fit); fit();
const RED = { main: 0xc8201b, trim: 0xfbf6ec, glove: 0xc8201b }, BLUE = { main: 0x2146a8, trim: 0xffd9a0, glove: 0x2750b8 };
const models = [new Boxer({ skin: 0xd09a70, hair: 0x17110e, ...RED }), new Boxer({ skin: 0x8d5a3b, hair: 0x100c0a, ...BLUE }), new Boxer({ skin: 0xe6b893, hair: 0x4a2f1b, ...RED }), new Boxer({ skin: 0x6b4129, hair: 0x0c0908, ...BLUE })]; models.forEach((m) => scene.add(m.root));
const tags = models.map(() => { const t = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthTest: false })); t.scale.set(0.5, 0.156, 1); t.visible = false; scene.add(t); return t; });
function drawTag(i) { // 머리 위 이름과 작은 피바 (2대2)
  const t = tags[i], f = F[i], key = `${names[i]}|${Math.round(f.hp)}`; if (t.key === key) return; t.key = key; t.cv ??= Object.assign(document.createElement('canvas'), { width: 320, height: 100 }); const x = t.cv.getContext('2d'); x.clearRect(0, 0, 320, 100);
  x.font = '44px "Black Han Sans", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineWidth = 9; x.strokeStyle = 'rgba(0,0,0,.85)'; x.strokeText(names[i], 160, 32, 300); x.fillStyle = team(i) ? '#a9ccff' : '#ffb3a6'; x.fillText(names[i], 160, 32, 300); x.fillStyle = 'rgba(0,0,0,.8)'; x.fillRect(40, 66, 240, 24); x.fillStyle = team(i) ? '#3f74ea' : '#ef4637'; x.fillRect(44, 70, 232 * clamp(f.hp / 100, 0, 1), 16);
  if (!t.material.map) { t.material.map = new THREE.CanvasTexture(t.cv); t.material.map.colorSpace = THREE.SRGBColorSpace; t.material.needsUpdate = true; } t.material.map.needsUpdate = true;
}

// ───── 경기 상태. 자리 i: 짝수 = 레드, 홀수 = 블루. me = -1 이면 관전
let mode = 'menu', me = 0, size = 2, names = ['나', '', '', ''], F = [0, 1, 2, 3].map(B.fighter), phase = 'fight', phaseT = 0, round = 1, clock = ROUND, winT = 0, overMsg = '', paused = true, time = 0, level = 'normal', bag = false, isHost = true, link = null, finder = null, lastResult = '', view = -1, shake = 0, look = 0, tilt = 0, lock = false, stop = [0, 0, 0, 0], freeze = 0, kick = 0, slowmo = 0, tut = -1, tutN = 0;
const inp = { mx: 0, mz: 0, guard: false, low: false, duck: false }, key = {}, tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3(), team = (i) => i % 2, TEAM = ['레드', '블루'];
const inGame = () => mode === 'match' || mode === 'practice', on = (i) => i < size && !!names[i], seats = () => [0, 1, 2, 3].filter(on), auth = () => mode === 'practice' || isHost;
const isBot = (i) => (mode === 'practice' ? i === 1 : String(room.seats[i]).startsWith('bot')), local = (i) => i === me || (auth() && isBot(i)), MAXKD = () => (size === 4 ? 2 : 3), needMash = (f) => 8 + f.kd * 9;
const teamName = (t) => (size === 2 ? names[t] || TEAM[t] : TEAM[t]), lagOf = (i) => (isHost ? (link?.mem?.get(room.seats[i])?.rtt ?? 0) / 2 : (link?.rtt ?? 0.06) / 2 + (i === room.hostSeat || String(room.seats?.[i]).startsWith('bot') ? 0 : 0.02));

function place(full) { // 코너에서 시작
  for (const i of [0, 1, 2, 3]) {
    const s = team(i) ? 1 : -1, two = size === 4, o = F[i], f = B.fighter(i), p = !two ? [1.05, 1.05] : i < 2 ? [1.75, 0.7] : [0.7, 1.75]; f.x = s * p[0]; f.z = s * p[1]; f.yaw = Math.atan2(f.x, f.z);
    if (!full) { Object.assign(f, { hp: Math.min(100, o.hp + 15), max: Math.min(100, o.max + 15), kd: o.kd, dealt: o.dealt, spent: o.spent }); f.st = f.max; if (o.act === 'out') { f.act = 'out'; f.hp = 0; f.x = o.x; f.z = o.z; } } F[i] = f;
  } if (me >= 0) look = F[me].yaw; tilt = 0;
}
function retarget(f) { // 가까운 상대를 노린다. 나는 보고 있는 쪽 상대를 우선한다
  const e = seats().filter((j) => team(j) !== team(f.i)), up = e.filter((j) => B.up(F[j])), c = up.length ? up : e; let best = -1, bd = 1e9;
  for (const j of c) { const x = F[j].x - f.x, z = F[j].z - f.z, d = Math.hypot(x, z) - (j === f.tgt ? 0.4 : 0) + (f.i === me ? Math.abs(B.wrap(Math.atan2(-x, -z) - look)) * 1.4 : 0); if (d < bd) { bd = d; best = j; } } f.tgt = best;
}

// ───── 입력
const KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'KeyR', 'KeyF', 'KeyG', 'KeyT', 'KeyH', 'Space', 'Tab', 'ShiftLeft', 'ShiftRight'], DIR = { KeyW: [0, 1], KeyS: [0, -1], KeyA: [-1, 0], KeyD: [1, 0] }, tap = {}; let spaceT = -9, slipS = 1;
const active = () => inGame() && !paused && me >= 0, throwP = (k, body = false) => { inp.punch = { k, body, until: 0.32 }; };
const hand = (l, r, first) => { const c = chain[chain.length - 1], h = time - chainT < 1 && MOVES[c] ? MOVES[c].h : -1; return h < 0 ? first : h ? l : r; }; // 방금 친 손의 반대 손으로 자동 선택
function dodge(c) { inp.evade = key.KeyA ? 'weaveL' : key.KeyD ? 'weaveR' : key.KeyS ? 'sway' : key.KeyW ? ((slipS = -slipS) > 0 ? 'slipR' : 'slipL') : 'duck'; spaceT = time; }
addEventListener('keydown', (e) => {
  if (!active()) return; if (KEYS.includes(e.code) || e.ctrlKey || e.altKey) e.preventDefault(); if (e.repeat) return; key[e.code] = true; const f = F[me], c = e.code;
  if (c === 'Space') { if (f.act === 'down') { f.mash++; play('step'); if (f.mash >= needMash(f) && f.cn >= 2) { if (auth()) getUp(me); else link.send({ t: 'up' }); } } else dodge(); return; }
  if (c === 'KeyQ') throwP(hand('lhook', 'rhook', 'lhook')); if (c === 'KeyE') throwP(hand('lupper', 'rupper', 'rupper')); if (c === 'KeyR') throwP('over'); if (c === 'KeyF') throwP(hand('lhook', 'rhook', 'lhook'), true); if (c === 'KeyG') inp.clinch = true;
  if (DIR[c] && key.Space && f.act === 'duck' && time - spaceT < 0.22) f.act = c === 'KeyA' ? 'weaveL' : c === 'KeyD' ? 'weaveR' : c === 'KeyS' ? 'sway' : 'slipR'; // Space를 먼저 눌러도 방향대로 피한다
  else if (DIR[c]) { const n = performance.now(); if (n - (tap[c] || 0) < 240 && !key.Space) { inp.dash = [...DIR[c]]; tap[c] = 0; } else tap[c] = n; }
  if (c === 'KeyT') { set.first = !set.first; store.set('first', set.first ? '1' : '0'); camInit = true; } if (c === 'KeyH') $('keys').hidden = !$('keys').hidden;
  if (c === 'Tab') { lock = !lock; call(lock ? '상대 고정 켜짐' : '상대 고정 꺼짐'); }
});
let quiet = 0; for (const n of ['pointerlockchange', 'fullscreenchange']) document.addEventListener(n, () => { quiet = performance.now() + 250; });
addEventListener('mousemove', (e) => { // 시야는 마우스로만 움직인다. 좌우는 360도
  if (!active() || performance.now() < quiet || (document.pointerLockElement !== $('view') && !DEBUG) || Math.abs(e.movementX) > 400) return; look = B.wrap(look - e.movementX * 0.0022 * set.sens); tilt = clamp(tilt - e.movementY * 0.0018 * set.sens, -0.5, 0.42);
});
addEventListener('keyup', (e) => { key[e.code] = false; if (active() && KEYS.includes(e.code)) e.preventDefault(); });
const clear = () => { for (const k in key) key[k] = false; }; addEventListener('blur', clear);
addEventListener('mousedown', (e) => { if (mode === 'match' && me < 0 && e.target.id === 'view') { nextView(); return; } if (!active()) return; if (e.button === 0) throwP('jab'); if (e.button === 2) throwP('cross'); });
addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('beforeunload', (e) => { if (link || inGame()) { e.preventDefault(); e.returnValue = ''; } }); addEventListener('pagehide', () => { link?.bye(); finder?.close(); });
function grab() {
  initSound(); setVolume(set.vol); if (DEBUG) { paused = false; ui(); return; } try { $('view').requestPointerLock()?.catch?.(() => {}); } catch {}
  if (set.full && !document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
}
document.addEventListener('pointerlockchange', () => { paused = document.pointerLockElement !== $('view'); if (paused) clear(); ui(); });

// ───── 알림과 효과
let toastT, callT, moveT; const flash = (id, t, cls, ms, tm) => { const e = $(id); e.textContent = t; e.className = cls; void e.offsetWidth; e.classList.add('on'); clearTimeout(tm); return setTimeout(() => e.classList.remove('on'), ms); };
function toast(big, small = '', sec = 1.8) { $('toastBig').textContent = big; $('toastSmall').textContent = small; const t = $('toast'); t.classList.remove('on'); void t.offsetWidth; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), sec * 1000); }
const call = (t, cls = '') => { callT = flash('call', t, cls, 750, callT); }, seqs = { 'jab,cross': '원투', 'jab,jab': '더블 잽', 'jab,cross,lhook': '원투 훅', 'jab,jab,cross': '더블 잽 스트레이트', 'lhook,rhook': '양훅', 'cross,lhook': '스트레이트 훅', 'jab,cross,lhook,rupper': '원투 훅 어퍼' }; let chain = [], chainT = -9;
function label(k, body) { let t = body ? BODY[k] : (MOVES[k] || EVADE[k]).n; if (MOVES[k]) { chain = time - chainT < 0.95 ? [...chain, k].slice(-4) : [k]; chainT = time; for (let n = 0; n < chain.length - 1; n++) { const s = seqs[chain.slice(n).join()]; if (s) { t = `${t} · ${s}`; break; } } } moveT = flash('move', t, '', 1100, moveT); }
function hitFx(d) { // 모든 화면에서 결과를 보여준다
  const { v, a, k, b, o, c } = d, V = F[v], A = F[a], m = MOVES[k]; if (!m || !V || !A) return; models[a].glove(m.h, tmp);
  if (o === 'hit') { // 타격감: 잠깐 멈춤, 섬광, 땀, 몸 번쩍임, 화면 밀림
    const pw = clamp(d.d / 9, 0.25, 1.5), mine = a === me || v === me, [dx, dz] = B.fwd(A.yaw), sx = m.kind === 'h' ? (m.h ? -1 : 1) : 0, st = 0.045 + pw * 0.06 + (c ? 0.05 : 0);
    if (!b) { models[v].headW(tmp2); tmp.lerp(tmp2, 0.45); tmp.x -= dx * 0.06; tmp.z -= dz * 0.06; } play(b ? 'body' : 'hit', pw * 0.85 + (c ? 0.25 : 0)); ring.flash(tmp, 0.34 + pw * 0.42 + (c ? 0.2 : 0), c ? 0xffd070 : 0xfff3dd); ring.spark(tmp, 10 + pw * 20, 0xdfefff, 1.5 + pw, dx * (1 + pw * 1.6) - dz * sx * 1.6, dz * (1 + pw * 1.6) + dx * sx * 1.6); if (c) ring.spark(tmp, 14, 0xffc040, 3.4);
    models[v].flash = 0.55 + pw * 0.4; stop[a] = stop[v] = st; if (mode === 'practice') freeze = Math.max(freeze, st); if (mine) { shake = Math.max(shake, pw * (v === me ? 0.85 : 0.5)); kick = Math.max(kick, pw * (v === me ? 0.5 : 1)); } if (d.d > 6.5) { play('cheer', 0.35 + pw * 0.25); ring.cheer(0.3 + pw * 0.2); }
    const cd = $('card' + v); if (cd) { cd.classList.remove('jolt'); void cd.offsetWidth; cd.classList.add('jolt'); }
    if (v === me) { const h = $('hurt'); h.style.opacity = Math.min(0.9, 0.3 + pw * 0.45); setTimeout(() => (h.style.opacity = 0), 90); hits = 0; if (c) call('카운터 맞음', 'bad'); }
    if (a === me) { hits = time - hitT < 1.5 ? hits + 1 : 1; hitT = time; call(c ? `카운터! ${d.d}` : `${d.d}`, c ? 'gold' : pw > 0.7 ? 'big' : 'dmg'); if (hits > 1) comboT = flash('combo', `${hits}연타`, '', 1200, comboT); }
  }
  else if (o === 'guard') { play('guard'); ring.spark(tmp, 6, 0x9fb4ff, 1.4); if (v === me || a === me) shake = Math.max(shake, 0.16); if (a === me) call('막힘', 'dim'); else if (v === me) call('막았다', 'dim'); }
  else if (o === 'parry') { play('parry'); ring.flash(tmp, 0.4, 0x8fe0ff); ring.spark(tmp, 10, 0x8fe0ff, 2); if (v === me) call('패링!', 'gold'); else if (a === me) call('패링당함', 'bad'); }
  else if (o === 'dodge') { play('dodge'); if (v === me) call(`${EVADE[d.by]?.n.split(' ')[0] || '회피'} 성공!`, 'gold'); else if (a === me) call('피했어요', 'dim'); }
  if (tut >= 0) learn(d);
}
let hits = 0, hitT = -9, comboT;
function send(d) { if (mode === 'match' && link) link.send(d); }
function fx(k, ...a) { effect(k, ...a); if (mode === 'match' && isHost) send({ t: 'fx', k, a }); }
function effect(k, ...a) {
  if (k === 'x') hitFx(a[0]);
  if (k === 'kd') { const [i, out] = a, f = F[i]; f.act = out ? 'out' : 'down'; f.t = 0; f.mash = 0; f.cn = 0; f.hp = 0; f.guard = false; play('fall'); play('cheer', 1); ring.cheer(1); shake = 0.9; kick = 1.6; slowmo = mode === 'practice' ? 0.8 : 0; toast(out ? 'KO!' : '다운!', names[i]); if (!out && isBot(i)) f.riseT = 2.4 + f.kd * 1.3 + Math.random() * 3.2 + (level === 'easy' ? 1.5 : 0); }
  if (k === 'out') { F[a[0]].act = 'out'; play('bell', 3); toast('KO!', `${names[a[0]]} 못 일어났어요`); }
  if (k === 'up') { const f = F[a[0]]; Object.assign(f, { act: '', t: 0, hp: a[1], inv: 1.4, st: Math.max(f.st, 45) }); f.st = Math.min(f.st, f.max); toast('일어났다!', names[a[0]], 1.1); }
  if (k === 'cn') { play('count'); toast(String(a[1]), '', 0.8); F[a[0]].cn = a[1]; }
  if (k === 'cl') { const [i, j] = a; for (const [p, q] of [[i, j], [j, i]]) Object.assign(F[p], { act: 'clinch', t: 0, sp: 1, mate: q, guard: false, hit: true }); play('body', 0.3); if (i === me || j === me) call('클린치', ''); }
  if (k === 'ready') { toast(String(a[0]), a[1] ? `${a[1]}라운드` : '', 0.9); play('count'); }
  if (k === 'go') { play('bell', 1); toast('파이트!', '', 0.9); }
  if (k === 'end') { play('bell', 3); toast(`${a[0]}라운드 끝`, '코너에서 숨을 고르는 중', 2.5); }
  if (k === 'left') toast(`${a[0]} 님이 나갔어요`, '', 1.4);
  if (k === 'over') { winT = a[0]; overMsg = a[1]; phase = 'over'; play('bell', 3); play('cheer', 1); ring.cheer(2); setTimeout(ui, 1500); }
}

// ───── 방장(또는 혼자 연습)이 판정하는 것
function result(d) { // 맞은 쪽이 알려온 결과를 HP에 반영
  const V = F[d.v], A = F[d.a]; if (!auth() || phase !== 'fight' || !B.up(V) || !A) return; if (d.o === 'hit' || d.o === 'guard') { d.d = clamp(+d.d || 0, 0, 26); V.hp = Math.max(0, V.hp - d.d); A.dealt += d.d; }
  if (bag) V.hp = Math.max(V.hp, 1); fx('x', d); if (V.hp <= 0) { V.kd++; A.dealt += 12; const out = V.kd >= MAXKD(); fx('kd', d.v, out ? 1 : 0, V.kd); if (out) checkOver(); } else if (bag) { V.bagT = time; }
}
function getUp(i) { const f = F[i]; if (f.act !== 'down') return; f.cnT = 0; fx('up', i, B.GETUP[Math.min(2, f.kd - 1)]); }
function clinch(i, j) { const a = F[i], v = F[j]; if (!v || phase !== 'fight' || !B.up(a) || !B.up(v) || team(i) === team(j) || Math.hypot(a.x - v.x, a.z - v.z) > 1.4 || EVADE[v.act] || v.act === 'clinch') return; fx('cl', i, j); }
function checkOver() { for (const t of [0, 1]) { const s = seats().filter((i) => team(i) === t); if (!s.length || s.every((i) => F[i].act === 'out')) { finish(1 - t, s.length ? 'KO' : '상대가 나갔어요'); return true; } } return false; }
function finish(w, why) { if (phase === 'over') return; const p = [0, 1].map((t) => Math.round(seats().filter((i) => team(i) === t).reduce((a, i) => a + F[i].dealt, 0))); lastResult = w < 0 ? '무승부' : `${teamName(w)} 승리 (${why})`; phaseT = 7; fx('over', w, `${why} · 점수 ${p[0]} : ${p[1]}`); }
function referee(h) {
  if (bag) { for (const f of [F[0], F[1]]) if (time - (f.bagT || 0) > 2) f.hp = Math.min(100, f.hp + 60 * h); if (tut >= 0) { F[0].st = Math.max(F[0].st, 55); F[0].max = 100; } return; }
  if (phase === 'ready') { const o = Math.ceil(phaseT); phaseT -= h; if (phaseT <= 0) { phase = 'fight'; fx('go'); } else if (Math.ceil(phaseT) !== o) fx('ready', Math.ceil(phaseT), round); }
  else if (phase === 'fight') {
    let down = false; for (const i of seats()) { const f = F[i]; if (f.act !== 'down') continue; down = true; f.cnT = (f.cnT || 0) + h; const n = Math.floor(f.cnT / 0.9); if (n > (f.cn || 0)) { if (n >= 10) { f.cnT = 0; fx('out', i); if (checkOver()) return; } else fx('cn', i, n); } if (isBot(i) && f.act === 'down' && f.cnT > f.riseT) { if (f.riseT < 9) getUp(i); } }
    if (!(down && size === 2)) clock -= h; if (clock <= 0 && !down) { clock = 0; if (round >= ROUNDS) { const p = [0, 1].map((t) => seats().filter((i) => team(i) === t).reduce((a, i) => a + F[i].dealt, 0)), d = p[0] - p[1]; finish(Math.abs(d) < 1 ? -1 : d > 0 ? 0 : 1, '판정'); } else { fx('end', round); phase = 'break'; phaseT = BREAK; } }
  } else if (phase === 'break') { phaseT -= h; if (phaseT <= 0) { round++; newRound(); send({ t: 'rd', r: round }); } }
  else if (phase === 'over') { phaseT -= h; if (phaseT <= 0 && mode === 'match') toRoom(); }
}
function newRound() { place(false); clock = ROUND; phase = 'ready'; phaseT = 3; }

// ───── 따라 배우기: 한 가지씩 해보면 다음으로 넘어간다
const by = (k) => (d) => d.v === me && d.o === 'dodge' && String(d.by).startsWith(k), land = (...k) => (d) => d.a === me && d.o === 'hit' && !d.b && k.includes(d.k);
const TUT = [
  ['시야와 이동', '마우스로 주변을 둘러보고, W A S D로 상대에게 다가가세요.', 1, null, null], ['잽', '마우스 왼쪽 버튼을 눌러 빠르게 뻗으세요.', 3, land('jab')], ['스트레이트', '마우스 오른쪽 버튼으로 세게 뻗으세요.', 2, land('cross')], ['원투', '왼쪽, 오른쪽 버튼을 연달아 누르세요.', 2, (d) => land('cross')(d) && chain.slice(-2).join() === 'jab,cross'],
  ['훅', 'Q를 눌러 옆에서 휘둘러 치세요. 왼손과 오른손은 알아서 바뀌어요.', 2, land('lhook', 'rhook')], ['어퍼컷', '가까이 붙어서 E를 눌러 턱을 올려 치세요.', 2, land('lupper', 'rupper')], ['오버핸드', 'R을 눌러 크게 넘겨 치세요. 느리지만 가장 세요.', 1, land('over')], ['바디', 'F를 눌러 배를 치세요. 상대가 빨리 지쳐요.', 2, (d) => d.a === me && d.o === 'hit' && d.b],
  ['가드', 'Shift를 누르고 있으면 막아요. 상대 잽을 막아 보세요.', 2, (d) => d.v === me && (d.o === 'guard' || d.o === 'parry'), 'jab'], ['더킹', '상대 글러브가 빛나면 Space를 눌러 숙이세요.', 2, by('duck'), 'cross'], ['위빙', 'A나 D를 누른 채 Space를 눌러 옆으로 빠지세요.', 2, by('weave'), 'lhook'], ['스웨이백', '어퍼컷은 숙이면 더 크게 맞아요. S를 누른 채 Space로 젖히세요.', 2, by('sway'), 'rupper'],
  ['카운터', '피한 바로 다음에 아무 펀치나 맞히세요. 훨씬 세게 들어가요.', 2, (d) => d.a === me && d.o === 'hit' && d.c, 'cross'],
];
function learn(d) { const t = TUT[tut]; if (t?.[3]?.(d)) tutStep(); }
function tutStep() { if (++tutN < TUT[tut][2]) { tutUi(); return; } play('bell', 1); tut++; tutN = 0; if (tut >= TUT.length) { tut = -1; $('tut').hidden = true; toast('다 배웠어요!', '이제 AI 쉬움과 붙어 보세요', 3.5); return; } toast('좋아요!', '', 0.8); tutUi(); }
function tutUi() { const t = TUT[tut]; $('tut').hidden = !t; if (!t) return; $('tutN').textContent = `${tut + 1}/${TUT.length}`; $('tutT').textContent = t[0]; $('tutD').textContent = t[1]; $('tutC').textContent = t[2] > 1 ? `${tutN}/${t[2]}` : ''; }
const foe = { mx: 0, mz: 0, wait: 2 }; function teacher(h) { // 배울 기술에 맞춰 천천히 쳐주는 상대
  const t = TUT[tut], f = F[1], d = Math.hypot(F[0].x - f.x, F[0].z - f.z); if (tut === 0 && d < 1.35) tutStep(); f.slow = 0.55; f.bot = 0.35; f.st = 100; f.max = 100; foe.mz = t?.[4] ? (d > 1.12 ? 1 : d < 0.85 ? -1 : 0) : 0; if (!t?.[4]) { foe.wait = 1.8; return foe; } if ((foe.wait -= h) < 0 && d < 1.45 && !F[0].act) { foe.wait = 2.6; foe.punch = { k: t[4], until: 0.3 }; } return foe;
}

// ───── 한 단계 진행 (1/120초)
const BLANK = { mx: 0, mz: 0 };
function tick(h) {
  time += h; const act = active() && phase === 'fight'; inp.mx = act ? (key.KeyD ? 1 : 0) - (key.KeyA ? 1 : 0) : 0; inp.mz = act ? (key.KeyW ? 1 : 0) - (key.KeyS ? 1 : 0) : 0; inp.guard = act && !!(key.ShiftLeft || key.ShiftRight); inp.duck = act && !!key.Space; inp.look = look; if (!act) { inp.punch = null; inp.evade = null; inp.dash = null; inp.clinch = false; }
  const S = seats(); if (lock && me >= 0 && F[F[me].tgt]) { const f = F[me], t = F[f.tgt]; look = B.wrap(look + B.wrap(Math.atan2(f.x - t.x, f.z - t.z) - look) * (1 - Math.exp(-7 * h))); }
  for (const i of S) {
    const f = F[i]; retarget(f); if (!local(i)) { remote(f, h); continue; }
    const I = i === me && !window.__auto ? inp : bag && tut >= 0 ? teacher(h) : phase !== 'fight' || bag ? BLANK : B.think(f, F, h, i === me ? window.__auto : mode === 'practice' ? level : room.botLv?.[i] || 'normal');
    for (const e of B.step(f, I, h, S.map((j) => F[j]).reduce((o, x) => ((o[x.i] = x), o), []))) {
      if (e.e === 'punch') { f.t0 = time; play('swing', MOVES[e.k].dmg / 13); send({ t: 'p', i, k: e.k, b: e.b ? 1 : 0, g: e.g, s: Math.round(e.s * 100) / 100, c: e.c ? 1 : 0, w: Math.round(e.w * 100) / 100 }); if (i === me) label(e.k, e.b); }
      if (e.e === 'evade' && i === me) label(e.k); if (e.e === 'step') play('step'); if (e.e === 'clinch') { if (auth()) clinch(i, e.g); else send({ t: 'cl', g: e.g }); } if (e.e === 'break') { const [x, z] = B.fwd(f.yaw); f.vx = -x * 3.2; f.vz = -z * 3.2; }
    }
  }
  for (const i of S) { // 주먹이 닿는 순간: 맞는 쪽을 조종하는 컴퓨터가 판정한다
    const a = F[i], m = MOVES[a.act]; if (!m || a.hit || a.t < m.wind) continue; a.hit = true; const v = F[a.tgt]; if (!v || !local(a.tgt) || phase !== 'fight') continue;
    const k = a.act, b = a.body, r = B.judge(a, v); if (r.o === 'miss') continue; B.suffer(v, a, k, b, r); if (r.o === 'parry' && local(i)) B.parried(a);
    const d = { v: v.i, a: i, k, b: b ? 1 : 0, o: r.o, c: r.c || 0, d: r.d || 0, by: r.by }; if (auth()) result(d); else send({ t: 'r', d });
  }
  if (auth()) referee(h); else if (phase === 'fight' && !(size === 2 && S.some((i) => F[i].act === 'down'))) clock = Math.max(0, clock - h);
}
function remote(f, h) { // 다른 컴퓨터가 조종하는 선수: 받은 위치로 부드럽게 따라간다
  f.t += h * (f.sp || 1); const n = f.net; if (!n) return; n.age += h; const e = Math.min(0.14, n.age + lagOf(f.i)), k = 1 - Math.exp(-18 * h), tx = n.x + n.vx * e, tz = n.z + n.vz * e; if (Math.hypot(tx - f.x, tz - f.z) > 1.5) { f.x = tx; f.z = tz; } f.x += (tx - f.x) * k; f.z += (tz - f.z) * k; f.vx = n.vx; f.vz = n.vz; f.yaw = B.wrap(f.yaw + B.wrap(n.yaw - f.yaw) * k);
  const m = MOVES[f.act], E = EVADE[f.act]; if (m && f.t >= m.end) f.act = ''; else if (E && f.act !== 'duck' && f.t >= E.end) f.act = ''; else if ((f.act === 'hurt' || f.act === 'stun') && f.t >= f.dur) f.act = ''; else if (f.act === 'clinch' && f.t > 1.35) f.act = '';
}

// ───── 통신
const r3 = (v) => Math.round(v * 1000) / 1000, pack = (f) => [r3(f.x), r3(f.z), r3(f.vx), r3(f.vz), r3(f.yaw), f.act, r3(f.t), f.guard ? 1 : 0, f.low ? 1 : 0, Math.round(f.st), Math.round(f.max), f.tgt, r3(f.sp), f.dir, r3(f.dur), f.hb ? 1 : 0, f.mash, Math.round(f.gT * 100) / 100];
function unpack(i, a) {
  if (!Array.isArray(a) || a.length < 18 || ![0, 1, 2, 3, 4, 6].every((n) => Number.isFinite(a[n]))) return; const f = F[i]; f.net = { x: clamp(a[0], -B.RING, B.RING), z: clamp(a[1], -B.RING, B.RING), vx: clamp(a[2], -8, 8), vz: clamp(a[3], -8, 8), yaw: a[4], age: 0 };
  f.guard = !!a[7]; f.low = !!a[8]; f.st = clamp(+a[9] || 0, 0, 100); f.max = clamp(+a[10] || 45, 45, 100); f.mash = a[16] | 0; f.gT = +a[17] || 0; const x = String(a[5]); if (f.act === 'down' || f.act === 'out') return;
  if (MOVES[x]) return; if (MOVES[f.act] && !f.hit && x !== 'hurt' && x !== 'stun' && x !== 'clinch') return; // 아직 닿지 않은 펀치는 끝까지 보여준다
  if (x === '' || EVADE[x] || x === 'step' || x === 'hurt' || x === 'stun' || x === 'clinch') { if (x !== f.act || x === 'duck') { if (x === '' && MOVES[f.act] && f.t < MOVES[f.act].end) return; f.act = x; f.t = a[6] + (x === 'duck' ? 0 : lagOf(i)); f.sp = +a[12] || 1; f.dir = a[13]; f.dur = +a[14] || 0.2; f.hb = !!a[15]; } }
}
function netPunch(i, d) { const f = F[i], m = MOVES[d.k]; if (!m || !B.up(f)) return; Object.assign(f, { act: d.k, body: !!d.b, tgt: clamp(d.g | 0, -1, 3), sp: clamp(+d.s || 1, 0.4, 1.2), cnt: !!d.c, pow: clamp(+d.w || 1, 0.3, 1.1), hit: false, guard: false, t0: time }); f.t = Math.min(m.wind * 0.45, lagOf(i) * f.sp); play('swing', m.dmg / 13); }
let sendN = 0; function sendState() {
  if (mode !== 'match' || !link) return; sendN++; if (!isHost) { if (me >= 0) link.send({ t: 's', p: pack(F[me]) }); return; }
  link.send({ t: 'w', f: [0, 1, 2, 3].map((i) => (on(i) ? pack(F[i]) : 0)), hp: F.map((f) => Math.round(f.hp * 10) / 10), kd: F.map((f) => f.kd), ph: phase, r: round, c: r3(clock) }, sendN % 2 ? (m) => seatOf(m.id) < 0 : null);
}
const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, 10) || '선수';
function hostData(m, d) {
  const i = seatOf(m.id); if (d.t === 'sit' && mode === 'room') { sit(m.id, d.s | 0); return; } if (mode !== 'match' || i < 0) return; const f = F[i];
  if (d.t === 's') unpack(i, d.p);
  if (d.t === 'p' && B.up(f)) { netPunch(i, d); link.send({ ...d, i }, (o) => o === m); }
  if (d.t === 'r' && d.d && d.d.v === i && MOVES[d.d.k]) { const a = clamp(d.d.a | 0, 0, 3); B.suffer(f, F[a], d.d.k, !!d.d.b, d.d); if (d.d.o === 'parry' && local(a)) B.parried(F[a]); result({ ...d.d, a }); }
  if (d.t === 'cl') clinch(i, clamp(d.g | 0, 0, 3)); if (d.t === 'up') getUp(i);
}
function guestData(d) {
  if (d.t === 'full') return leave('방에 자리가 없어요. 다른 방에 들어가거나 새로 만들어 보세요.'); if (d.t === 'kick') return leave('방장이 내보냈어요.');
  if (d.t === 'ver') { const c = joinCode; leave(); wait('새 버전으로 바꾸는 중…'); window.gameUpdate?.(false).then((old) => { if (old) { back.set(c); window.gameUpdate(); } else leave('방장이 예전 버전으로 게임을 켜 둔 상태예요. 방장이 방을 나갔다가 다시 만들면 돼요.'); }); return; }
  if (d.t === 'ro') { applyRoster(d); return; } if (d.t === 'go') { startMatch(); return; } if (mode !== 'match') return;
  if (d.t === 'w' && Array.isArray(d.f)) { d.f.forEach((a, i) => { if (a && i < 4 && i !== me) unpack(i, a); }); d.hp?.forEach?.((v, i) => { if (F[i]) F[i].hp = clamp(+v || 0, 0, 100); }); d.kd?.forEach?.((v, i) => { if (F[i]) F[i].kd = v | 0; }); if (phase !== 'over') phase = d.ph; round = d.r | 0; if (Math.abs(clock - d.c) > 0.3) clock = +d.c || 0; }
  if (d.t === 'p' && d.i !== me && F[d.i]) netPunch(d.i, d); if (d.t === 'rd') { round = d.r | 0; place(false); clock = ROUND; phase = 'ready'; }
  if (d.t === 'fx' && Array.isArray(d.a)) { if (d.k === 'x' && d.a[0] && MOVES[d.a[0].k]) { const x = d.a[0], V = F[x.v], A = F[x.a]; if (!V || !A) return; if (x.v !== me) B.suffer(V, A, x.k, !!x.b, x); if (x.o === 'parry' && x.a === me) B.parried(A); } effect(d.k, ...d.a); }
}
setInterval(sendState, 33);

// ───── 방 (농구와 같은 방식. 빈자리에 AI를 넣을 수 있다)
const room = { seats: [null, null, null, null], botLv: {}, code: '', spec: [], host: '' }, seatOf = (id) => room.seats.indexOf(id), myName = () => { const n = clean($('name').value); store.set('name', n); return n; };
const nameOf = (id, i) => (id === 'me' ? room.host : String(id).startsWith('bot') ? `AI ${LEVELS[room.botLv[i]]?.n || '보통'}` : clean(link?.mem.get(id)?.name));
function roster() {
  const ids = ['me', ...link.mem.keys()], n = room.seats.map((id, i) => (id ? nameOf(id, i) : '')), specs = ids.filter((id) => seatOf(id) < 0), r = { t: 'ro', z: size, n, bt: room.seats.map((s) => (String(s).startsWith('bot') ? 1 : 0)), sp: specs.map((id) => nameOf(id)), h: seatOf('me'), hn: room.host, c: room.code, ph: mode === 'match' ? 'match' : 'room', res: lastResult };
  for (const m of link.mem.values()) link.to1(m, { ...r, you: seatOf(m.id), ys: specs.indexOf(m.id) }); room.specIds = specs; applyRoster({ ...r, you: seatOf('me'), ys: specs.indexOf('me') });
  link.setInfo({ name: room.host, z: size, n: n.slice(0, size).filter(Boolean).length, sp: specs.length, ph: mode === 'match' ? 'play' : 'room', r: round });
}
function applyRoster(r) {
  if (!Array.isArray(r.n) || !Array.isArray(r.sp)) return; size = r.z === 4 ? 4 : 2; names = [0, 1, 2, 3].map((i) => (r.n[i] ? clean(r.n[i]) : '')); me = clamp(r.you ?? -1, -1, 3); Object.assign(room, { spec: r.sp.map(clean), hostSeat: r.h, host: clean(r.hn), code: String(r.c).slice(0, 8), ys: r.ys }); if (!isHost) room.seats = [0, 1, 2, 3].map((i) => (r.bt?.[i] ? 'bot' : null)); lastResult = String(r.res || '').slice(0, 60);
  if (r.ph === 'match') { if (mode !== 'match') { place(true); begin('match'); phase = 'fight'; } else { bodies(); bars(); } } else { if (mode !== 'room') enterRoom(); renderRoom(); }
}
function bodies() { models.forEach((m, i) => { m.root.visible = inGame() ? on(i) : i < 2; tags[i].visible = inGame() && size === 4 && on(i) && i !== me; }); }
function sit(id, s) { if (mode !== 'room' || s >= size || (s >= 0 && room.seats[s] && !String(room.seats[s]).startsWith('bot'))) return; const o = seatOf(id); if (o >= 0) room.seats[o] = null; if (s >= 0) room.seats[s] = id; roster(); }
function addBot(i) { if (mode !== 'room' || room.seats[i]) return; room.seats[i] = 'bot' + i; room.botLv[i] = $('botLv').value; roster(); }
function freeSeat() { const c = [0, 1].map((t) => [t, t + 2].filter((i) => i < size && room.seats[i]).length), t = c[0] <= c[1] ? 0 : 1; for (const i of [t, t + 2, 1 - t, 3 - t]) if (i < size && !room.seats[i]) return i; return -1; }
function setSize(z) { if (mode !== 'room' || !isHost || z === size) return; size = z; if (z === 2) for (const i of [2, 3]) { const id = room.seats[i]; room.seats[i] = null; if (id && !String(id).startsWith('bot')) { const s = [0, 1].find((k) => !room.seats[k]); if (s !== undefined) room.seats[s] = id; } } else for (const id of ['me', ...link.mem.keys()]) if (seatOf(id) < 0) { const s = freeSeat(); if (s >= 0) room.seats[s] = id; } roster(); }
function memberLeft(m) { const i = seatOf(m.id), nm = i >= 0 ? names[i] : ''; if (i >= 0) room.seats[i] = null; roster(); if (i >= 0 && mode === 'match') { fx('left', nm); if (phase !== 'over') checkOver(); } }
const canStart = () => [0, 1].every((t) => [t, t + 2].some((i) => i < size && names[i]));
function hostStart() { if (!isHost || mode !== 'room' || !canStart()) return; if (me >= 0) grab(); else initSound(); lastResult = ''; link.send({ t: 'go' }); startMatch(); roster(); }
function toRoom() { enterRoom(); roster(); }
function enterRoom() { mode = 'room'; phase = 'fight'; idle(); if (document.pointerLockElement) document.exitPointerLock(); show('room'); }
const el = (t, cls, txt) => { const e = document.createElement(t); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; return e; }, btn = (cls, txt, f) => { const b = el('button', cls, txt); b.onclick = f; return b; };
function renderRoom() {
  $('roomTitle').textContent = `${room.host}의 방`; $('roomResult').textContent = lastResult ? `지난 경기: ${lastResult}` : ''; $('roomResult').hidden = !lastResult; $('invite').value = `${location.origin}${location.pathname}?room=${room.code}`; $('roomOpen').textContent = room.code.length < 4 ? '방 목록에 보이는 공개 방이에요. 링크로도 들어올 수 있어요.' : '비공개 방이에요. 이 링크로만 들어올 수 있어요.';
  for (const z of [2, 4]) { const e = $('size' + z); e.setAttribute('aria-pressed', size === z); e.disabled = !isHost; }
  for (const t of [0, 1]) { const box = $('team' + t); box.replaceChildren(el('h3', '', TEAM[t] + ' 코너')); for (const i of [t, t + 2]) { if (i >= size) continue; const row = el('div', 'seat' + (names[i] ? '' : ' empty') + (i === me ? ' mine' : '')), bot = String(room.seats[i]).startsWith('bot');
    if (names[i]) { row.append(el('b', '', names[i] + (i === me ? ' (나)' : ''))); if (i === room.hostSeat) row.append(el('small', '', '방장')); else if (isHost) row.append(btn('kick', bot ? '빼기' : '내보내기', () => { if (bot) { room.seats[i] = null; roster(); } else link.kick(room.seats[i]); })); }
    else { row.append(btn('ghost', '여기 앉기', () => (isHost ? sit('me', i) : link.send({ t: 'sit', s: i })))); if (isHost) row.append(btn('ghost', 'AI 넣기', () => addBot(i))); } box.append(row); } }
  const sp = $('spec'); sp.replaceChildren(); room.spec.forEach((n, k) => { const s = el('span', '', n + (me < 0 && k === room.ys ? ' (나)' : '')); if (isHost && room.specIds?.[k] !== 'me') s.append(btn('kick', '내보내기', () => link.kick(room.specIds?.[k]))); sp.append(s); }); if (!room.spec.length) sp.append(el('span', 'dim', '없음'));
  $('toSpec').hidden = me < 0; $('startMatch').hidden = !isHost; $('startMatch').disabled = !canStart(); $('botRow').hidden = !isHost; $('roomHint').textContent = !canStart() ? '양쪽 코너에 한 명씩은 있어야 시작할 수 있어요. 사람이 없으면 AI를 넣어 보세요.' : isHost ? '시작할 수 있어요.' : '방장이 시작하면 경기가 열려요.';
}
function makeRoom(open) {
  leave(); isHost = true; me = 0; size = +$('newSize').value === 4 ? 4 : 2; room.host = myName(); room.seats = ['me', null, null, null]; room.botLv = {}; lastResult = ''; wait('방을 만드는 중…');
  link = new Host({ ready: (c) => { room.code = c; roster(); }, join: (m) => { m.name = clean(m.name); if (mode === 'room') { const s = freeSeat(); if (s >= 0) room.seats[s] = m.id; } roster(); }, leave: memberLeft, data: hostData, error: (t) => leave(ERR[t] || ERR.net) }); link.open(open).catch(() => leave(ERR.load));
}
let joinCode = ''; function joinRoom(code) { leave(); joinCode = code; isHost = false; me = -1; initSound(); wait('입장하는 중…'); link = new Guest({ open: () => {}, data: guestData, left: () => leave('방장이 나가서 방이 닫혔어요.'), error: (t) => leave(ERR[t] || ERR.net) }); link.join(code, myName()).catch(() => leave(ERR.load)); }
function openLobby() { leave(); mode = 'lobby'; myName(); show('lobby'); $('rooms').replaceChildren(el('p', 'dim', '방을 찾는 중…')); finder = new Finder({ update: renderLobby, error: () => { $('rooms').replaceChildren(el('p', 'dim', ERR.net)); } }); finder.start().catch(() => leave(ERR.load)); }
function renderLobby(list, busy) {
  const box = $('rooms'); box.replaceChildren(); $('refresh').disabled = busy; $('refresh').textContent = busy ? '찾는 중…' : '새로고침';
  for (const r of list) { const z = r.z === 4 ? 4 : 2, playing = r.ph === 'play', full = (r.n | 0) >= z, row = el('div', 'roomrow'), info = el('div'); info.append(el('b', '', `${clean(r.name)}의 방`), el('small', '', `${z === 4 ? '2대2' : '1대1'} · ${r.n | 0}/${z}명${r.sp ? ` · 관전 ${r.sp | 0}` : ''} · ${playing ? '경기 중' : '대기 중'}`)); row.append(info, btn(playing || full ? '' : 'primary', playing || full ? '관전' : '참가', () => joinRoom(r.code))); box.append(row); }
  if (!list.length) box.append(el('p', 'dim', busy ? '방을 찾는 중…' : '열린 방이 없어요. 하나 만들어 보세요.'));
}

// ───── 화면 전환
const SCREENS = ['menu', 'solo', 'guide', 'lobby', 'room', 'wait', 'pause', 'over'];
function show(id) { for (const s of SCREENS) $(s).hidden = s !== id; $('hud').hidden = !inGame(); document.body.classList.toggle('playing', !id && me >= 0); }
function wait(t) { $('waitTitle').textContent = t; show('wait'); }
function ui() {
  if (!inGame()) return; if (phase === 'over') { $('overTitle').textContent = winT < 0 ? '무승부' : me < 0 ? `${teamName(winT)} 승리` : team(me) === winT ? '승리!' : '패배'; $('overScore').textContent = overMsg; $('overNote').hidden = mode === 'practice'; $('again').hidden = mode !== 'practice'; show('over'); if (document.pointerLockElement) document.exitPointerLock(); return; }
  if (me < 0) { show(null); return; } $('pauseTitle').textContent = mode === 'match' ? '화면을 클릭하세요' : '일시정지'; $('pauseText').textContent = mode === 'match' ? '클릭하면 바로 조작할 수 있어요. 멈춰 있는 동안에도 경기는 계속돼요.' : '화면을 누르면 이어서 할 수 있어요.'; show(paused ? 'pause' : null);
}
function bars() { // 위쪽 피바: 내 편이 항상 왼쪽
  const mine = me >= 0 ? team(me) : 0; for (const [side, t] of [['L', mine], ['R', 1 - mine]]) { const box = $('side' + side); box.replaceChildren(); for (const i of [t, t + 2]) { if (!on(i)) continue; const c = el('div', `card c${t}`); c.id = 'card' + i; const top = el('div', 'nm'); top.append(el('b', '', names[i] + (i === me && mode === 'match' ? ' (나)' : '')), el('span', 'kd')); const hp = el('div', 'hp'), st = el('div', 'st'); hp.append(el('i', 'lag'), el('i', 'cur')); st.append(el('i', 'cap'), el('i', 'cur')); c.append(top, hp, st); box.append(c); } }
}
function begin(m) { mode = m; view = -1; chain = []; for (const k of ['move', 'keys', 'tip']) $(k).hidden = me < 0; $('specbar').hidden = me >= 0; tutUi(); stop.fill(0); freeze = kick = slowmo = 0; bars(); bodies(); models.forEach((x) => { x.fall = 0; x.leg.forEach((g) => (g.w = null)); }); camInit = true; ui(); }
function startSolo(l) { leave(); bag = l === 'bag' || l === 'learn'; tut = l === 'learn' ? 0 : -1; tutN = 0; foe.wait = 2; if (!bag) level = l; me = 0; isHost = true; size = 2; names = ['나', l === 'learn' ? '코치' : bag ? '샌드백' : `AI ${LEVELS[l].n}`, '', '']; round = 1; clock = ROUND; place(true); phase = bag ? 'fight' : 'ready'; phaseT = 3.2; begin('practice'); grab(); }
function startMatch() { bag = false; tut = -1; round = 1; clock = ROUND; place(true); begin('match'); phase = 'ready'; phaseT = 4; ui(); if (me >= 0 && paused && !DEBUG) try { $('view').requestPointerLock()?.catch?.(() => {}); } catch {} if (DEBUG) { paused = false; ui(); } }
function idle() { size = size || 2; F = [0, 1, 2, 3].map(B.fighter); Object.assign(F[0], { x: -0.55, z: 0.1, yaw: -Math.PI / 2, tgt: 1 }); Object.assign(F[1], { x: 0.55, z: -0.1, yaw: Math.PI / 2, tgt: 0 }); models.forEach((x) => { x.fall = 0; x.leg.forEach((g) => (g.w = null)); }); bodies(); }
function leave(msg) { link?.close(); link = null; finder?.close(); finder = null; mode = 'menu'; phase = 'fight'; paused = true; bag = false; tut = -1; if (document.pointerLockElement) document.exitPointerLock(); me = 0; size = 2; names = ['나', '', '', '']; idle(); show('menu'); $('notice').textContent = msg || ''; $('notice').hidden = !msg; if (msg === undefined) setTimeout(() => autoUpdate(), 300); }
const ERR = { 'peer-unavailable': '방을 찾을 수 없어요. 방장이 방을 열어 둔 상태인지 확인해 주세요.', timeout: '연결이 안 됐어요. 회사나 학교 와이파이라면 휴대폰 핫스팟으로 바꿔 보세요.', load: '접속 기능을 불러오지 못했어요. 새로고침해 주세요.', 'browser-incompatible': '이 브라우저는 멀티를 지원하지 않아요. 크롬으로 열어 주세요.', slots: '공개 방 8개가 모두 찼어요. "비공개"를 켜고 만들면 링크로 할 수 있어요.', net: '접속 서버에 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요.' };
$('name').value = store.get('name', ''); $('name').addEventListener('input', () => store.set('name', $('name').value.trim().slice(0, 10)));
$('goSolo').onclick = () => { mode = 'menu'; show('solo'); }; $('goGuide').onclick = () => show('guide'); $('goLobby').onclick = openLobby; $('makeRoom').onclick = () => makeRoom(!$('private').checked); $('refresh').onclick = () => finder?.scan(); for (const l of ['learn', 'bag', 'easy', 'normal', 'hard']) $('solo-' + l).onclick = () => startSolo(l);
$('copy').onclick = async () => { const i = $('invite'); try { await navigator.clipboard.writeText(i.value); } catch { i.select(); document.execCommand('copy'); } $('copy').textContent = '복사됨'; setTimeout(() => ($('copy').textContent = '링크 복사'), 1500); };
$('startMatch').onclick = hostStart; $('toSpec').onclick = () => (isHost ? sit('me', -1) : link.send({ t: 'sit', s: -1 })); $('size2').onclick = () => setSize(2); $('size4').onclick = () => setSize(4); $('again').onclick = () => startSolo(level);
const invited = (query.get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8); if (invited) { $('goJoin').hidden = false; $('goSolo').classList.remove('primary'); $('goLobby').classList.remove('primary'); $('goJoin').onclick = () => joinRoom(invited); }
for (const id of ['waitBack', 'pauseQuit', 'overQuit', 'roomQuit', 'lobbyBack', 'specQuit', 'soloBack', 'guideBack']) $(id).onclick = () => leave(); $('pause').onclick = (e) => { if (e.target.id !== 'pauseQuit') grab(); };
const nextView = () => { const s = [-1, ...seats()]; view = s[(s.indexOf(view) + 1) % s.length]; camInit = true; }; $('specNext').onclick = nextView;
$('sens').value = set.sens; $('sens').oninput = () => { set.sens = +$('sens').value; store.set('sens', set.sens); }; $('vol').value = set.vol; $('vol').oninput = () => { set.vol = +$('vol').value; store.set('vol', set.vol); setVolume(set.vol); }; for (const [id, k, s] of [['full', 'full', 'boxfull'], ['first', 'first', 'first'], ['cueOn', 'cue', 'cue']]) { $(id).checked = set[k]; $(id).onchange = () => { set[k] = $(id).checked; store.set(s, set[k] ? '1' : '0'); }; }
if (matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches) { $('notice').textContent = '키보드와 마우스가 있는 컴퓨터에서 할 수 있어요.'; $('notice').hidden = false; }

// ───── 그리기
const base = new THREE.Vector3(0, 1, 0); let viewYaw = 0; const camP = new THREE.Vector3(), camL = new THREE.Vector3(), wantP = new THREE.Vector3(), wantL = new THREE.Vector3(); let camInit = true, orbit = 0; const T = (id, v) => { const e = $(id); if (e.textContent !== String(v)) e.textContent = v; };
function hud() {
  if (!inGame()) return; for (const i of seats()) { const c = $('card' + i), f = F[i]; if (!c) continue; c.style.setProperty('--hp', clamp(f.hp / 100, 0, 1)); c.style.setProperty('--st', f.st / 100); c.style.setProperty('--max', f.max / 100); c.classList.toggle('low', f.st < 20); c.classList.toggle('gone', f.act === 'out'); const k = c.querySelector('.kd'), t = f.kd ? `다운 ${f.kd}` : ''; if (k.textContent !== t) k.textContent = t; }
  T('rd', bag ? '연습' : `${round}라운드`); T('clk', bag ? '∞' : `${Math.floor(Math.ceil(clock) / 60)}:${String(Math.ceil(clock) % 60).padStart(2, '0')}`);
  if (me < 0) { T('specWho', view < 0 ? '중계 화면' : `${names[view]} 시점`); $('mash').hidden = true; return; }
  const f = F[me], dn = f.act === 'down'; $('mash').hidden = !dn; if (dn) $('mash').style.setProperty('--m', Math.min(1, f.mash / needMash(f)));
  // 나를 노리는 펀치가 오면 뭘 누를지 알려준다
  const th = B.up(f) && foes().find((o) => threat(o)); const q = $('cue'); if (th && set.cue) { const u = MOVES[th.act].kind === 'u', bd = th.body; T('cue', bd ? 'Shift 막기' : u ? 'S + Space 젖히기' : 'Space 피하기'); q.classList.add('on'); } else q.classList.remove('on');
  T('tip', dn ? 'Space를 빠르게 연타해서 일어나세요!' : f.act === 'out' ? '쓰러졌어요. 동료를 응원하세요' : f.st < 12 ? '지쳤어요. 물러나서 숨을 고르거나 G로 클린치하세요' : f.ct > 0 ? '지금 반격하면 카운터!' : '');
}
const foes = () => (me < 0 ? [] : seats().filter((j) => team(j) !== team(me)).map((j) => F[j])), threat = (o) => MOVES[o.act] && !o.hit && o.tgt === me && Math.hypot(o.x - F[me].x, o.z - F[me].z) < MOVES[o.act].reach + 0.5;
function camera(dt, S) {
  if (!inGame()) { const a = performance.now() / 9000; cam.position.set(Math.sin(a) * 3.1, 1.95, Math.cos(a) * 3.1); cam.lookAt(0, 1.15, 0); return; }
  kick *= Math.exp(-9 * dt); const w = me >= 0 && !(size === 4 && F[me].act === 'out') ? me : view, first = w === me && w >= 0 && set.first && B.up(F[w]), fov = (first ? 78 : 60) - kick * 5; if (Math.abs(cam.fov - fov) > 0.02) { cam.fov = fov; cam.updateProjectionMatrix(); }
  if (w >= 0) { // 선수 뒤 오른쪽 어깨 너머. 방향은 마우스(look)만 따르고, 위치만 부드럽게 따라간다
    const f = F[w], ly = w === me ? look : f.yaw, lt = w === me ? tilt : 0; viewYaw = w === me || camInit ? ly : B.wrap(viewYaw + B.wrap(ly - viewYaw) * (1 - Math.exp(-6 * dt))); const [fx, fz] = B.fwd(viewYaw), rx = -fz, rz = fx, k = camInit ? 1 : 1 - Math.exp(-(first ? 30 : 12) * dt); base.x += (f.x - base.x) * k; base.z += (f.z - base.z) * k; base.y += ((B.up(f) ? 1 : 0.62) - base.y) * k;
    if (first) { models[w].headW(tmp); camP.set(tmp.x - fx * 0.12, tmp.y + 0.09, tmp.z - fz * 0.12); camL.set(camP.x + fx, camP.y - 0.1 + Math.tan(lt), camP.z + fz); }
    else { camP.set(base.x - fx * 1.28 + rx * 1.2, Math.max(0.35, 1.9 * base.y - lt * 1.5), base.z - fz * 1.28 + rz * 1.2); camL.set(base.x + fx * 1.7 + rx * 0.02, 1.22 * base.y + lt * 1.4, base.z + fz * 1.7 + rz * 0.02); }
  }
  else { let cx = 0, cz = 0; for (const i of S) { cx += F[i].x / S.length; cz += F[i].z / S.length; } const a = F[S[0]], b = F[S[1] ?? S[0]], base = Math.atan2(b.x - a.x, b.z - a.z) + Math.PI / 2; orbit += B.wrap(base - orbit) * (camInit ? 1 : 1 - Math.exp(-0.9 * dt)); const r = size === 4 ? 5.2 : 4.1; wantP.set(cx * 0.5 + Math.sin(orbit) * r, 2.35, cz * 0.5 + Math.cos(orbit) * r); wantL.set(cx, 1.0, cz); camP.lerp(wantP, camInit ? 1 : 1 - Math.exp(-3 * dt)); camL.lerp(wantL, camInit ? 1 : 1 - Math.exp(-5 * dt)); }
  camInit = false; cam.position.copy(camP); shake *= Math.exp(-7 * dt); cam.position.x += (Math.random() - 0.5) * shake * 0.12; cam.position.y += (Math.random() - 0.5) * shake * 0.12; cam.lookAt(camL);
}
function pose(dt) { // 맞는 순간엔 때린 선수와 맞은 선수의 동작을 잠깐 멈춘다
  models.forEach((m, i) => {
    if (!m.root.visible) return; const f = F[i], t = F[f.tgt], mv = MOVES[f.act]; m.glow(dt, mv ? mv.h : 0, !!mv && inGame() && set.cue && me >= 0 && f.i !== me && threat(f)); if (stop[i] > 0) { stop[i] -= dt; return; }
    m.update(f, dt, { td: t ? Math.hypot(t.x - f.x, t.z - f.z) : 1.1, win: phase === 'over' && inGame() && winT === team(i) && B.up(f), first: i === me && set.first && inGame() && B.up(f) }); if (m.strike && inGame()) play('step');
    if (mv && inGame() && f.t > mv.wind * 0.5 && f.t < mv.wind * 1.15) { m.glove(mv.h, tmp2); ring.trail(tmp2, team(i) ? 0x5f8cff : 0xff7058); }
  });
}
function draw(dt) { const S = seats(); pose(dt); tags.forEach((t, i) => { if (!t.visible) return; drawTag(i); models[i].headW(tmp2); t.position.set(tmp2.x, tmp2.y + 0.3, tmp2.z); }); camera(dt, S); ring.update(dt, performance.now() / 1000); hud(); renderer.render(scene, cam); }
let prev = performance.now(), acc = 0, slow = 0, ratio = renderer.getPixelRatio(); function adapt(ms) { slow = clamp(slow + (ms > 24 ? 1 : -1.5), 0, 90); if (slow >= 90 && ratio > 0.7 && !document.hidden) { slow = 0; ratio *= 0.82; renderer.setPixelRatio(ratio); fit(); } }
function sim(dt) { if (freeze > 0) { freeze -= dt; return; } if (slowmo > 0) { slowmo -= dt; dt *= 0.3; } acc += dt; while (acc >= 1 / 120) { acc -= 1 / 120; if (inGame() && (mode === 'match' || !paused || phase === 'over')) tick(1 / 120); } }
function frame(now) { adapt(now - prev); const dt = clamp((now - prev) / 1000, 0, 0.06); prev = now; sim(dt); draw(dt); if (!window.__stop) requestAnimationFrame(frame); }
try { const wk = new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),33)'], { type: 'text/javascript' }))); wk.onmessage = () => { if (!document.hidden || mode !== 'match' || window.__stop) return; const n = performance.now(), dt = clamp((n - prev) / 1000, 0, 0.1); prev = n; sim(dt); sendState(); }; } catch {}
// 업데이트: 경기나 대기실에서는 건드리지 않고 메뉴에서만 바꾼다
const back = { set(v) { try { sessionStorage.setItem('box.back', v); } catch {} }, take() { try { const v = sessionStorage.getItem('box.back'); sessionStorage.removeItem('box.back'); return v; } catch { return null; } } }; let updAt = performance.now();
async function autoUpdate() { if (!['menu', 'lobby'].includes(mode) || link || !$('wait').hidden || !$('guide').hidden || document.activeElement === $('name') || performance.now() - updAt < 4000) return; updAt = performance.now(); if (await window.gameUpdate?.(false) && ['menu', 'lobby'].includes(mode) && !link) { if (mode === 'lobby') back.set('lobby'); window.gameUpdate(); } }
setInterval(autoUpdate, 30000); document.addEventListener('visibilitychange', () => { if (!document.hidden) autoUpdate(); });
idle(); show('menu'); $('loading').remove(); { const v = back.take(); if (v === 'lobby') openLobby(); else if (v) joinRoom(v); }
if (DEBUG) window.H = { get s() { return { mode, me, F, phase, round, clock, names, size, room, winT, view }; }, key, inp, set, B, models, cam, scene, renderer, throwP, startSolo, nextView, get look() { return look; }, set look(v) { look = v; }, get tut() { return tut; }, set clock(v) { clock = v; }, set phase(v) { phase = v; }, step(sec) { for (let i = 0; i < Math.round(sec * 60); i++) { sim(1 / 60); pose(1 / 60); } }, draw: (dt = 1 / 60) => draw(dt) };
requestAnimationFrame(frame);
