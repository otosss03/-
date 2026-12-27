// 복싱 규칙: 기술 표, 움직임, 판정, AI. 화면과 무관한 순수 계산만 있다.
// 좌표: 링 중앙이 원점, 앞 = yaw 방향. 거리는 m, 시간은 초
export const RING = 2.72;
// h: 0 왼손 1 오른손 / kind: s 직선 h 훅 u 어퍼 o 오버핸드 / wind: 맞는 순간 / end: 동작 끝 / reach: 중심 간 거리
// near: 치면서 파고들어 멈추는 거리 (주먹이 실제로 얼굴에 닿는 거리)
export const MOVES = {
  jab:    { n: '잽',           h: 0, kind: 's', wind: 0.22, end: 0.44, reach: 1.36, near: 1.0,  dmg: 3.6,  cost: 2.6, stun: 0.14, push: 0.07 },
  cross:  { n: '스트레이트',    h: 1, kind: 's', wind: 0.33, end: 0.68, reach: 1.4,  near: 1.0,  dmg: 7.2,  cost: 6,   stun: 0.3,  push: 0.22 },
  lhook:  { n: '레프트 훅',     h: 0, kind: 'h', wind: 0.36, end: 0.74, reach: 1.16, near: 0.86, dmg: 8.6,  cost: 7.5, stun: 0.36, push: 0.2 },
  rhook:  { n: '라이트 훅',     h: 1, kind: 'h', wind: 0.38, end: 0.78, reach: 1.16, near: 0.86, dmg: 9.4,  cost: 8,   stun: 0.38, push: 0.22 },
  lupper: { n: '레프트 어퍼컷', h: 0, kind: 'u', wind: 0.38, end: 0.78, reach: 1.1,  near: 0.8,  dmg: 9.6,  cost: 8.5, stun: 0.4,  push: 0.14 },
  rupper: { n: '라이트 어퍼컷', h: 1, kind: 'u', wind: 0.4,  end: 0.82, reach: 1.1,  near: 0.8,  dmg: 10.6, cost: 9,   stun: 0.44, push: 0.16 },
  over:   { n: '오버핸드',      h: 1, kind: 'o', wind: 0.54, end: 1.04, reach: 1.36, near: 0.98, dmg: 14,   cost: 13,  stun: 0.55, push: 0.34 },
};
export const BODY = { jab: '바디 잽', cross: '바디 스트레이트', lhook: '레프트 바디 훅', rhook: '라이트 바디 훅', lupper: '레프트 바디 어퍼', rupper: '라이트 바디 어퍼', over: '오버핸드' };
// a~b: 피할 수 있는 구간 / ok: 피하는 펀치 종류 / weak: 오히려 크게 맞는 종류
export const EVADE = {
  duck:   { n: '더킹',             a: 0.04, b: 0.55, end: 0.64, cost: 3.5, ok: 'sho',  weak: 'u' },
  weaveL: { n: '위빙 (왼쪽)',       a: 0.04, b: 0.6,  end: 0.68, cost: 5,   ok: 'sho',  weak: 'u', side: -1, body: true },
  weaveR: { n: '위빙 (오른쪽)',     a: 0.04, b: 0.6,  end: 0.68, cost: 5,   ok: 'sho',  weak: 'u', side: 1, body: true },
  slipL:  { n: '슬리핑 (왼쪽)',     a: 0.03, b: 0.42, end: 0.5,  cost: 2.5, ok: 'suo',  side: -1 },
  slipR:  { n: '슬리핑 (오른쪽)',   a: 0.03, b: 0.42, end: 0.5,  cost: 2.5, ok: 'suo',  side: 1 },
  sway:   { n: '스웨이백',          a: 0.04, b: 0.54, end: 0.66, cost: 4,   ok: 'shuo', body: true },
};
const GUARD = { s: 0.12, h: 0.25, u: 0.45, o: 0.35 }, DUCK_MAX = 1.1, PARRY = 0.22;
export const HP = 100, GETUP = [45, 32, 22], BODY_MUL = 0.62, DMG = 0.72; // DMG: 전체 데미지 배율
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), TAU = Math.PI * 2;
export const fwd = (y) => [-Math.sin(y), -Math.cos(y)];
export const wrap = (a) => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };

export function fighter(i) {
  return { i, x: 0, z: 0, vx: 0, vz: 0, yaw: 0, hp: HP, st: 100, max: 100, spent: 0, act: '', t: 0, sp: 1, body: false, hit: true, tgt: -1, cnt: false,
    guard: false, low: false, gT: 9, dur: 0, dir: 0, ct: 0, inv: 0, wait: 0, q: null, dash: null, dashT: 0, kd: 0, clCD: 0, mate: -1, hold: 0, mash: 0, dealt: 0, ai: null };
}
// 지칠수록 느려진다: 지금 스태미나와, 경기 내내 쌓인 피로(max가 줄어든 만큼) 둘 다 반영
export const speed = (f) => 0.52 + 0.3 * Math.min(1, f.st / 45) + 0.18 * clamp((f.max - 45) / 55, 0, 1);
export function spend(f, n) { f.st = Math.max(0, f.st - n); f.spent += n; f.max = Math.max(45, f.max - n * 0.045); f.st = Math.min(f.st, f.max); f.wait = 0.35; }
export const alive = (f) => f.act !== 'out', up = (f) => f.act !== 'out' && f.act !== 'down';
const free = (f) => !f.act || f.act === 'step';
const pending = (f) => !!f.thr && !f.thr.hit && !!MOVES[f.thr.act] && f.thr.tgt === f.i; // 아직 피하는 중인 상대 펀치
function canPunch(f, k) { // 반대 손이면 앞 펀치를 다 거두기 전에 이어 칠 수 있다 (콤비네이션)
  if (free(f)) return true; const m = MOVES[f.act], e = EVADE[f.act];
  if (m) return f.hit && f.t >= (MOVES[k].h !== m.h ? m.wind + 0.13 : m.end - 0.06);
  if (e) return !pending(f) && (f.ct > 0 || f.t >= e.b - 0.12); return false; // 피한 순간 바로 카운터를 칠 수 있다
}
const canEvade = (f) => free(f) || (MOVES[f.act] && f.hit && f.t >= MOVES[f.act].wind + 0.12);

export function punch(f, k, body) { // 성공하면 다른 사람에게 알릴 정보
  const sp = speed(f) * (f.slow || 1), cnt = f.ct > 0; f.act = k; f.t = 0; f.sp = sp; f.body = !!body && k !== 'over'; f.hit = false; f.cnt = cnt; f.ct = 0; f.guard = false; f.dashT = 0; f.pow = 0.7 + 0.3 * Math.min(1, f.st / 40); if (f.bot) f.pow *= f.bot; spend(f, MOVES[k].cost * (f.body ? 1.1 : 1));
  return { k, b: f.body, g: f.tgt, s: sp, c: cnt, w: f.pow };
}
export function evade(f, k) { f.hold = 0; f.thr = null; f.act = k; f.t = 0; f.sp = Math.max(0.8, speed(f)); f.guard = false; spend(f, EVADE[k].cost); return k; }

// inp: {mx, mz, guard, low, duck, punch:{k,body,until}, evade, dash:[x,z], clinch}. 반환: 일어난 일 목록
export function step(f, inp, h, all) {
  const ev = []; f.t += h * f.sp; f.ct = Math.max(0, f.ct - h); f.inv = Math.max(0, f.inv - h); f.clCD = Math.max(0, f.clCD - h); f.gT += h;
  if (!up(f)) { f.vx = f.vz = 0; f.guard = false; return ev; }
  const m = MOVES[f.act], e = EVADE[f.act], s = speed(f);
  if (m && f.t >= m.end) f.act = ''; else if (f.act === 'duck' && inp.duck && f.t >= 0.4 && f.hold < DUCK_MAX) { f.t = 0.4; f.hold += h; spend(f, 3 * h); } // 누르고 있으면 계속 숙인다
  else if (e && f.t >= e.end) { f.act = ''; } else if ((f.act === 'hurt' || f.act === 'stun') && f.t >= f.dur) f.act = ''; else if (f.act === 'clinch' && f.t >= 1.3) { f.act = ''; f.mate = -1; ev.push({ e: 'break' }); }
  const T = all[f.tgt], tx = T ? T.x - f.x : 0, tz = T ? T.z - f.z : 0, d = Math.hypot(tx, tz) || 1;
  // 사람은 마우스가 보는 쪽(inp.look)을 보고, 펀치를 낼 때만 근처 상대 쪽으로 몸을 맞춰준다. AI는 항상 상대를 본다
  const LK = inp.look, face = T ? Math.atan2(-tx, -tz) : f.yaw, assist = LK === undefined || (T && up(T) && d < 2.1 && Math.abs(wrap(face - LK)) < 1.15 && (MOVES[f.act] || inp.punch || f.act === 'clinch'));
  if (f.act !== 'hurt') { const w = wrap((assist ? face : LK) - f.yaw), r = (LK === undefined ? (MOVES[f.act] ? 3.4 : 7.5) * s : 18) * h; f.yaw = wrap(f.yaw + clamp(w, -r, r)); }
  // 입력
  if (inp.punch && inp.punch.until > 0) { if (!(EVADE[f.act] && pending(f))) inp.punch.until -= h; if (canPunch(f, inp.punch.k)) { ev.push({ e: 'punch', ...punch(f, inp.punch.k, inp.punch.body) }); inp.punch = null; } } else inp.punch = null;
  if (inp.evade) { if (canEvade(f)) { ev.push({ e: 'evade', k: evade(f, inp.evade) }); inp.evade = null; inp.evT = 0; for (const o of all) { const q = o && MOVES[o.act]; if (!q || o.hit || o.tgt !== f.i) continue; f.thr = o; const R = (q.wind - o.t) / (o.sp || 1), b = EVADE[f.act].b - 0.1; if (R * f.sp > b) f.sp = Math.max(0.45, b / R); } } // 일찍 피하면 그 펀치가 닿을 때까지 자세를 이어간다
  else if ((inp.evT = (inp.evT || 0) + h) > 0.3) { inp.evade = null; inp.evT = 0; } } // 조금 일찍 눌러도 받아준다
  if (inp.clinch) { inp.clinch = false; if (free(f) && f.clCD <= 0 && T && up(T) && d < 1.2) { f.clCD = 6; ev.push({ e: 'clinch', g: f.tgt }); } }
  const [fx, fz] = fwd(f.yaw), rx = -fz, rz = fx, [lx, lz] = fwd(LK ?? f.yaw); // l: 이동 기준 방향
  if (inp.dash) { if (free(f) && f.dashT <= -0.25 && f.st > 5) { const l = Math.hypot(...inp.dash) || 1; f.dvx = (-lz * inp.dash[0] + lx * inp.dash[1]) / l; f.dvz = (lx * inp.dash[0] + lz * inp.dash[1]) / l; f.dashT = 0.17; f.act = 'step'; f.t = 0; f.sp = 1; f.guard = false; spend(f, 5); ev.push({ e: 'step' }); } inp.dash = null; }
  if (f.act === 'step' && f.dashT <= 0) f.act = '';
  const g = inp.guard && !f.act; if (g && !f.guard) f.gT = 0; f.guard = g; f.low = !!inp.low;
  // 이동
  let sp = 1.75 * s, mx = inp.mx, mz = inp.mz, ml = Math.hypot(mx, mz) || 1; if (mz < 0) sp *= 0.85; if (f.guard) sp *= 0.6; if (MOVES[f.act]) sp *= 0.35; else if (f.act === 'duck') sp *= 0.45; else if (EVADE[f.act]) sp *= 0.2; else if (f.act && f.act !== 'step') sp = 0;
  let wx = ((-lz * mx + lx * mz) / ml) * sp, wz = ((lx * mx + lz * mz) / ml) * sp;
  const mm = MOVES[f.act], ee = EVADE[f.act];
  if (mm && f.t < mm.wind) { const gap = d - mm.near; if (T && up(T) && gap > 0 && gap < 0.75) { wx += fx * Math.min(2.9, gap / 0.1); wz += fz * Math.min(2.9, gap / 0.1); } } // 파고들며 쳐서 주먹이 실제로 닿게 한다
  if (ee?.side && f.act[0] === 'w' && f.t < 0.5) { wx += rx * ee.side * 0.8; wz += rz * ee.side * 0.8; } if (f.act === 'sway' && f.t < 0.3) { wx -= fx * 0.9; wz -= fz * 0.9; }
  if (f.act === 'clinch' && all[f.mate]) { const o = all[f.mate], a = o.x - f.x, c = o.z - f.z, l = Math.hypot(a, c); if (l > 0.5) { wx = (a / l) * 1.6; wz = (c / l) * 1.6; } } // 서로 끌어안는다
  f.dashT -= h; if (f.dashT > 0) { wx = f.dvx * 4 * s; wz = f.dvz * 4 * s; }
  const ac = f.dashT > 0 ? 60 : f.act === 'hurt' ? 7 : 13, k = 1 - Math.exp(-ac * h); f.vx += (wx - f.vx) * k; f.vz += (wz - f.vz) * k; f.x += f.vx * h; f.z += f.vz * h;
  for (const o of all) { if (!o || o === f || !up(o)) continue; const ox = f.x - o.x, oz = f.z - o.z, l = Math.hypot(ox, oz), min = f.act === 'clinch' && f.mate === o.i ? 0.44 : 0.62; if (l < min) { const p = (min - l) * 0.5; f.x += (l > 1e-3 ? ox / l : 1) * p; f.z += (l > 1e-3 ? oz / l : 0) * p; } }
  f.x = clamp(f.x, -RING, RING); f.z = clamp(f.z, -RING, RING);
  // 스태미나: 움직이면 줄고, 쉬면 찬다
  const v = Math.hypot(f.vx, f.vz); if (v > 0.4 && f.act !== 'clinch') { const c = 3.4 * (v / 1.75) * h; f.st = Math.max(0, f.st - c); f.spent += c; f.max = Math.max(45, f.max - c * 0.045); }
  if ((f.wait -= h) <= 0 && !f.act) f.st = Math.min(f.max, f.st + (v > 0.4 ? 5 : 13) * (f.guard ? 0.6 : 1) * h); if (f.act === 'clinch') f.st = Math.min(f.max, f.st + 9 * h);
  return ev;
}

// 맞는 쪽 화면에서 판정한다. a: 때리는 사람, v: 맞는 사람. 결과 o = miss dodge parry guard hit
export function judge(a, v) {
  const m = MOVES[a.act]; if (!m || !up(v) || v.inv > 0 || v.act === 'clinch') return { o: 'miss' };
  const dx = v.x - a.x, dz = v.z - a.z, d = Math.hypot(dx, dz), w = Math.abs(wrap(Math.atan2(-dx, -dz) - a.yaw));
  const E = EVADE[v.act], kind = m.kind, body = a.body, on = E && v.t >= E.a && v.t <= E.b; let mul = 1, o = 'hit', c = 0;
  if (on && d < m.reach + 0.6 && w < 1.2 && (body ? E.body : E.ok.includes(kind))) return { o: 'dodge', by: v.act }; // 피하다가 멀어진 것도 피한 것으로 친다
  if (d > m.reach + 0.06 || w > 0.65) return { o: 'miss' }; if (on && E.weak === kind) mul = 1.4;
  if (v.guard) { if (kind === 's' && !body && v.gT < PARRY) return { o: 'parry' }; o = 'guard'; mul *= v.st <= 1 ? 0.75 : GUARD[kind] * (body ? 1.5 : 1); } // 가드는 얼굴과 배를 함께 막는다. 배는 조금 덜 막힌다
  if (o === 'hit') { if (a.cnt) { mul *= 1.5; c = 1; } else if (MOVES[v.act]) { mul *= 1.3; c = 1; } }
  return { o, c, d: Math.round(m.dmg * mul * (body ? BODY_MUL : 1) * (a.pow ?? 1) * DMG * 10) / 10 };
}
// 맞은 사람의 몸에 결과를 적용 (HP는 방장이 따로 깎는다)
export function suffer(v, a, k, body, r) {
  const m = MOVES[k], [fx, fz] = fwd(a.yaw);
  if (r.o === 'dodge') { v.ct = 1.1; return; }
  if (r.o === 'parry') { v.ct = 1.0; v.st = Math.min(v.max, v.st + 4); return; }
  if (r.o === 'guard') { v.st = Math.max(0, v.st - m.dmg * 0.5); v.wait = Math.max(v.wait, 0.2); v.vx += fx * m.push * 3; v.vz += fz * m.push * 3; return; }
  if (r.o !== 'hit') return; if (body) { v.st = Math.max(0, v.st - r.d * 2); v.max = Math.max(45, v.max - r.d * 0.5); v.st = Math.min(v.st, v.max); }
  v.vx += fx * m.push * 9 * (r.c ? 1.4 : 1); v.vz += fz * m.push * 9 * (r.c ? 1.4 : 1);
  if (k !== 'jab' || !MOVES[v.act]) { v.act = 'hurt'; v.t = 0; v.sp = 1; v.dur = m.stun * (r.c ? 1.4 : 1); v.dir = m.kind === 'h' ? (m.h ? 1 : -1) : m.kind === 'u' ? 2 : 0; v.hb = body; v.hs = clamp((r.d || 3) / 6, 0.6, 1.6); v.guard = false; v.hit = true; v.dashT = 0; }
}
export function parried(a) { a.act = 'stun'; a.t = 0; a.sp = 1; a.dur = 0.55; a.hit = true; a.dir = 0; }

// ───── AI
export const LEVELS = { easy: { n: '쉬움', react: 0.2, lag: 0.16, gap: 1.7, combo: 1, smart: 0.2, pow: 0.6, slow: 0.66 }, normal: { n: '보통', react: 0.5, lag: 0.11, gap: 0.85, combo: 2, smart: 0.6, pow: 0.85, slow: 0.82 }, hard: { n: '어려움', react: 0.8, lag: 0.07, gap: 0.5, combo: 3, smart: 0.95, pow: 1, slow: 0.96 } };
const pick = (a) => a[(Math.random() * a.length) | 0], COMBOS = [['jab', 'cross'], ['jab', 'jab', 'cross'], ['jab', 'cross', 'lhook'], ['lhook', 'rupper'], ['cross', 'lhook', 'cross'], ['jab', 'rupper', 'lhook'], ['lupper', 'rhook'], ['jab', 'over']];
export function think(f, all, h, lvl) {
  const L = LEVELS[lvl] || LEVELS.normal; f.bot = L.pow; f.slow = L.slow; const A = (f.ai ??= { cool: 1, circ: 1, circT: 0, seen: null, plan: [], hold: 0, inp: { mx: 0, mz: 0 } }), I = A.inp, T = all[f.tgt]; I.duck = false;
  if (!T || !up(T) || !up(f)) { I.mx = 0; I.mz = T && Math.hypot(T.x - f.x, T.z - f.z) < 1.9 ? -1 : 0; I.guard = false; A.plan = []; return I; } // 다운된 상대에게서 물러난다
  const d = Math.hypot(T.x - f.x, T.z - f.z), tired = (A.tired = f.st < (A.tired ? 40 : 14) + L.smart * 6); A.cool -= h; A.hold -= h;
  if ((A.circT -= h) < 0) { A.circT = 0.7 + Math.random() * 1.5; A.circ = pick([-1, 0, 0, 1]); }
  // 나를 노리는 펀치를 보고 반응
  for (const o of all) {
    const m = o && MOVES[o.act]; if (!m || o.hit || o.tgt !== f.i || Math.hypot(o.x - f.x, o.z - f.z) > m.reach + 0.35 || o.t < L.lag) continue; const id = o.i + o.act + Math.round((o.t0 || 0) * 100); if (A.seen === id) continue; A.seen = id;
    if (Math.random() > L.react * (tired ? 0.6 : 1)) continue; const smart = Math.random() < L.smart, kd = m.kind;
    if (o.body) { if (smart && Math.random() < 0.4) I.evade = 'sway'; else { A.hold = 0.45; A.low = smart; } }
    else { const c = !smart ? ['guard', 'guard', 'duck', 'slipL'] : kd === 's' ? ['guard', 'slipL', 'slipR', 'weaveL', 'weaveR', 'duck'] : kd === 'h' ? ['guard', 'duck', 'weaveL', 'weaveR'] : kd === 'u' ? ['sway', 'slipL', 'slipR', 'guard'] : ['weaveL', 'weaveR', 'sway']; const x = pick(c); if (x === 'guard') { A.hold = 0.45; A.low = false; } else I.evade = x; }
  }
  I.guard = A.hold > 0; if (tired && d < 0.98 && f.clCD <= 0 && Math.random() < L.smart * 2.5 * h) I.clinch = true; I.low = A.hold > 0 && A.low;
  // 반격과 공격
  if (f.ct > 0.2 && d < 1.2 && !I.punch && Math.random() < L.smart * 6 * h) { A.plan = [pick(['cross', 'lhook', 'rhook', 'rupper'])]; A.cool = 0; }
  if (A.cool <= 0 && !A.plan.length && d < 1.42 && !tired && A.hold <= 0 && (f.st > 24 || Math.random() > L.smart)) { A.plan = L.combo < 2 || f.st < 45 || Math.random() < 0.3 ? [pick(d > 1.1 ? ['jab', 'jab', 'cross'] : ['jab', 'cross', 'lhook', 'rhook', 'rupper'])] : pick(COMBOS).slice(0, L.combo); A.body = Math.random() < (T.guard && !T.low ? 0.25 + L.smart * 0.4 : 0.18); A.cool = L.gap * (0.6 + Math.random() * 0.9); }
  if (A.plan.length && !I.punch && !I.evade && !I.guard) { I.punch = { k: A.plan.shift(), body: A.body, until: 0.5 }; if (Math.random() < 0.4) A.body = false; }
  if (f.act === 'hurt') A.plan = [];
  const want = tired ? 1.8 : A.cool < 0.25 || A.plan.length ? 1.05 : 1.4; I.mz = d > want + 0.12 ? 1 : d < want - 0.18 ? -1 : 0; I.mx = A.circ * (d < 2.2 ? 0.8 : 0.2);
  const edge = Math.max(Math.abs(f.x), Math.abs(f.z)) > RING - 0.25; if (edge && I.mz < 0) { I.mz = 0; I.mx = A.circ || 1; }
  return I;
}
