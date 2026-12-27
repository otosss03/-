// 공 물리: 회전이 있는 속이 빈 공(농구공)과 바닥, 백보드, 림, 그물의 충돌
export const G = 9.81;
export const BALL_R = 0.12;
export const COURT = { hx: 7.62, hz: 14.325 };          // NBA 규격 28.65m x 15.24m의 절반
export const RIM_Y = 3.048;                              // 10피트
export const RIM_IN = 0.2286;                            // 림 안쪽 반지름 (지름 18인치)
export const TUBE = 0.009;
export const RIM_R = RIM_IN + TUBE;
export const FACE = 0.381;                               // 림 중심에서 백보드 앞면까지
export const HOOPS = [-1, 1].map((s) => ({ s, x: 0, y: RIM_Y, z: s * (COURT.hz - 1.6) }));
export const BOARD = { hw: 0.9145, hh: 0.5335, t: 0.025, cy: 2.8956 + 0.5335 };
export const WALL = { x: 9.3, z: 17.2 };

const IM = (2 / 3) * BALL_R * BALL_R;                    // 관성모멘트 / 질량
const BOXES = [];
for (const h of HOOPS) {
  const z = (d) => h.z + h.s * d;
  BOXES.push({ k: 'board', x: 0, y: BOARD.cy, z: z(FACE + BOARD.t), hx: BOARD.hw, hy: BOARD.hh, hz: BOARD.t, e: 0.74, mu: 0.32 });
  BOXES.push({ k: 'rim', x: 0, y: RIM_Y - 0.03, z: z((RIM_R + FACE) / 2 + 0.01), hx: 0.055, hy: 0.022, hz: (FACE - RIM_R) / 2 - 0.01, e: 0.45, mu: 0.4 });
  BOXES.push({ k: 'pad', x: 0, y: 3.35, z: z(1.75), hx: 0.1, hy: 0.12, hz: 1.28, e: 0.4, mu: 0.5 });
  BOXES.push({ k: 'pad', x: 0, y: 1.05, z: z(3.85), hx: 0.42, hy: 1.05, hz: 1.0, e: 0.35, mu: 0.5 });
  BOXES.push({ k: 'pad', x: 0, y: 0.17, z: z(3.95), hx: 0.75, hy: 0.17, hz: 0.85, e: 0.35, mu: 0.5 });
}
// 선수가 다닐 수 있는 범위: 공이 갈 수 있는 곳(WALL)은 어디든 주우러 갈 수 있어야 한다
export const ROAM = { x: 9, z: 16.9 };
const BODY = 0.3, POST = [[0.42, HOOPS[1].z + 2.85], [0.75, HOOPS[1].z + 3.1]]; // 골대 기둥 패드와 받침대 [반폭, 앞면 z]
export function pushOut(p) { // 선수가 경기장 밖이나 골대 기둥 속으로 못 들어가게
  p.x = Math.max(-ROAM.x, Math.min(ROAM.x, p.x)); p.z = Math.max(-ROAM.z, Math.min(ROAM.z, p.z));
  for (const [hx, z] of POST) {
    const dx = hx + BODY - Math.abs(p.x), dz = Math.abs(p.z) - (z - BODY); if (dx <= 0 || dz <= 0) continue;
    if (dx < dz) p.x = (p.x < 0 ? -1 : 1) * (hx + BODY); else p.z = Math.sign(p.z) * (z - BODY);
  }
}

export function newBall() {
  return { x: 0, y: 1, z: 0, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0, into: -1, up: false, hitRim: false, hitBoard: false };
}

// n: 표면 바깥 방향, pen: 파고든 깊이. 표면은 (sx,sy,sz) 속도로 움직일 수 있다.
export function contact(b, nx, ny, nz, pen, e, mu, sx = 0, sy = 0, sz = 0) {
  b.x += nx * pen; b.y += ny * pen; b.z += nz * pen;
  const rx = -nx * BALL_R, ry = -ny * BALL_R, rz = -nz * BALL_R;
  const ux = b.vx - sx, uy = b.vy - sy, uz = b.vz - sz;
  const vn = ux * nx + uy * ny + uz * nz;
  if (vn >= 0) return 0;
  const jn = -(1 + (vn > -0.3 ? 0 : e)) * vn;
  // 접촉점의 미끄러지는 속도
  const tx = ux - nx * vn + (b.wy * rz - b.wz * ry);
  const ty = uy - ny * vn + (b.wz * rx - b.wx * rz);
  const tz = uz - nz * vn + (b.wx * ry - b.wy * rx);
  const tl = Math.hypot(tx, ty, tz);
  b.vx += nx * jn; b.vy += ny * jn; b.vz += nz * jn;
  if (tl > 1e-6) {
    const jt = Math.min(mu * jn, tl / 2.5);
    const fx = (-tx / tl) * jt, fy = (-ty / tl) * jt, fz = (-tz / tl) * jt;
    b.vx += fx; b.vy += fy; b.vz += fz;
    b.wx += (ry * fz - rz * fy) / IM; b.wy += (rz * fx - rx * fz) / IM; b.wz += (rx * fy - ry * fx) / IM;
  }
  return -vn;
}

function box(b, o) {
  const dx = b.x - o.x, dy = b.y - o.y, dz = b.z - o.z;
  const cx = Math.max(-o.hx, Math.min(o.hx, dx)), cy = Math.max(-o.hy, Math.min(o.hy, dy)), cz = Math.max(-o.hz, Math.min(o.hz, dz));
  let nx = dx - cx, ny = dy - cy, nz = dz - cz;
  const d = Math.hypot(nx, ny, nz);
  if (d >= BALL_R) return 0;
  if (d < 1e-7) { // 중심이 상자 안: 가장 가까운 면으로
    const px = o.hx - Math.abs(dx), py = o.hy - Math.abs(dy), pz = o.hz - Math.abs(dz);
    nx = ny = nz = 0;
    if (pz <= px && pz <= py) nz = Math.sign(dz) || 1; else if (px <= py) nx = Math.sign(dx) || 1; else ny = Math.sign(dy) || 1;
    return contact(b, nx, ny, nz, Math.min(px, py, pz) + BALL_R, o.e, o.mu);
  }
  return contact(b, nx / d, ny / d, nz / d, BALL_R - d, o.e, o.mu);
}

export function flight(b, dt) { // 중력 + 공기저항
  const sp = Math.hypot(b.vx, b.vy, b.vz), k = Math.max(0, 1 - 0.012 * sp * dt);
  b.vy -= G * dt;
  b.vx *= k; b.vy *= k; b.vz *= k;
  b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
}

// on(종류, 세기, 골대번호): 'floor' 'board' 'rim' 'pad' 'score'
export function stepBall(b, dt, on = () => {}) {
  const py = b.y;
  flight(b, dt);
  if (b.y < BALL_R) {
    const i = contact(b, 0, 1, 0, BALL_R - b.y, 0.835, 0.6);
    b.up = false;
    if (i > 0.35) on('floor', i);
    const k = Math.exp(-0.45 * dt); b.vx *= k; b.vz *= k;
  }
  if (Math.abs(b.x) > WALL.x) contact(b, -Math.sign(b.x), 0, 0, Math.abs(b.x) - WALL.x, 0.45, 0.4);
  if (Math.abs(b.z) > WALL.z) contact(b, 0, 0, -Math.sign(b.z), Math.abs(b.z) - WALL.z, 0.45, 0.4);
  if (Math.abs(b.z) < 11 || b.y > 6) { b.into = -1; return; }

  for (const o of BOXES) {
    if (o.z * b.z < 0) continue;
    const i = box(b, o);
    if (i > 0.2) { on(o.k, i); if (o.k === 'board') b.hitBoard = true; if (o.k === 'rim') b.hitRim = true; }
  }
  const hi = b.z < 0 ? 0 : 1, h = HOOPS[hi];
  const dx = b.x - h.x, dz = b.z - h.z, r = Math.hypot(dx, dz), dy = b.y - RIM_Y;
  if (r > 1e-5) { // 림(원형 관)
    const qx = dx - (dx / r) * RIM_R, qz = dz - (dz / r) * RIM_R, d = Math.hypot(qx, dy, qz), m = BALL_R + TUBE;
    if (d < m && d > 1e-6) {
      const i = contact(b, qx / d, dy / d, qz / d, m - d, 0.56, 0.42);
      if (i > 0.2) { b.hitRim = true; on('rim', i); }
    }
  }
  if (py < RIM_Y && b.y >= RIM_Y && r < RIM_IN && b.into < 0) b.up = true;   // 아래에서 올라온 공은 무효
  if (py >= RIM_Y && b.y < RIM_Y && r < RIM_IN && !b.up) b.into = hi;       // 위에서 아래로 통과 시작
  if (b.into === hi) {
    if (b.y > RIM_Y + 0.05 || r > 0.36) b.into = -1;
    else {
      // 그물이 공을 가운데로 모으고 속도를 줄인다
      const k = Math.exp(-7 * dt); b.vx = b.vx * k - dx * 26 * dt; b.vz = b.vz * k - dz * 26 * dt;
      if (b.vy < -2.4) b.vy += (-b.vy - 2.4) * 9 * dt;
      if (b.y < RIM_Y - 0.3) { b.into = -1; on('score', 1, hi); }
    }
  }
}

export function isThree(x, z, hi) {
  const h = HOOPS[hi], base = COURT.hz - z * h.s;
  return base < 4.27 ? Math.abs(x) > 6.71 : Math.hypot(x - h.x, z - h.z) > 7.24;
}

// 이 위치·각도에서 림 중심으로 들어가려면 필요한 속력 (없으면 0)
export function idealSpeed(x, y, z, elev, hi) {
  const h = HOOPS[hi], d = Math.hypot(h.x - x, h.z - z), c = Math.cos(elev), s = Math.sin(elev);
  let lo = 2, up = 22;
  const f = (v) => {
    const b = { x: 0, y, z: 0, vx: v * c, vy: v * s, vz: 0 };
    for (let i = 0; i < 1500; i++) { const oy = b.y, ox = b.x; flight(b, 1 / 240); if (b.vy < 0 && b.y < RIM_Y) return oy < RIM_Y ? ox - d - 1 : b.x - d; }
    return 9;
  };
  if (f(up) < 0) return 0;
  for (let i = 0; i < 16; i++) { const m = (lo + up) / 2; if (f(m) < 0) lo = m; else up = m; }
  return (lo + up) / 2;
}
