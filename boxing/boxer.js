// 복서 모델: 기술마다 허리 회전, 무게 이동, 주먹 궤적이 다르다. 발은 링 바닥에 딛고 스텝을 밟는다.
// 로컬 좌표: 앞 = -z, 오른쪽 = +x (오소독스: 왼발·왼손이 앞)
import * as THREE from 'three';
import { limb, aim, ik } from '../basketball/player.js';
import { MOVES, EVADE } from './fight.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), L = { ua: 0.31, fa: 0.27, th: 0.455, sh: 0.435 };
const sat = (v) => Math.max(0, Math.min(1, v)), sm = (v) => { v = sat(v); return v * v * (3 - 2 * v); }, mix = (a, b, t) => a + (b - a) * t;
const BASE = -0.62; // 옆으로 선 자세
// 펀치별: [당길 때 허리, 뻗을 때 허리], 주먹 시작점, 경유점, 팔꿈치 방향(오른손 기준), 몸 낮추기
const P = {
  jab: { tw: [-0.5, -0.98], s: [-0.13, 1.47, -0.3], c: [-0.08, 1.52, -0.6], pole: [-0.4, -1, 0.1], dip: 0.0 },
  cross: { tw: [-0.82, 0.62], s: [0.16, 1.45, -0.1], c: [0.12, 1.52, -0.5], pole: [0.45, -1, 0.1], dip: 0.03 },
  lhook: { tw: [-0.1, -1.25], s: [-0.4, 1.4, -0.08], c: [-0.66, 1.56, -0.5], pole: [-1, 0.25, 0.25], dip: 0.05 },
  rhook: { tw: [-1.0, 0.75], s: [0.42, 1.4, 0.02], c: [0.68, 1.56, -0.42], pole: [1, 0.25, 0.25], dip: 0.05 },
  lupper: { tw: [-0.2, -0.95], s: [-0.24, 0.98, -0.14], c: [-0.2, 1.05, -0.62], pole: [-0.35, -1, 0.5], dip: 0.15 },
  rupper: { tw: [-0.95, 0.5], s: [0.26, 0.98, -0.04], c: [0.2, 1.05, -0.6], pole: [0.35, -1, 0.5], dip: 0.16 },
  over: { tw: [-1.0, 0.7], s: [0.34, 1.62, 0.12], c: [0.36, 2.12, -0.42], pole: [0.9, 0.5, 0.3], dip: 0.06 },
};

export class Boxer {
  constructor({ skin, hair, main, trim, glove }) {
    const R = (this.root = new THREE.Group()), B = (this.pose = new THREE.Group()); R.add(B);
    const S = (color, roughness = 0.6, o = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...o });
    const sk = S(skin, 0.42), tk = S(main, 0.5), tr = S(trim, 0.55), hr = S(hair, 0.95), wh = S(0xf4f1ea, 0.6), dk = S(0x15130f, 0.4), dksk = S(new THREE.Color(skin).multiplyScalar(0.7).getHex(), 0.6);
    const add = (m, p = B) => (p.add(m), m), sph = (r, mat, p, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) => { const m = add(new THREE.Mesh(new THREE.SphereGeometry(r, 20, 14), mat), p); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.castShadow = true; return m; };
    // 상체 (맨몸)
    const T = (this.torso = add(new THREE.Group())); add(limb([[-0.6, 0.07], [-0.575, 0.12], [-0.53, 0.182], [-0.44, 0.2], [-0.34, 0.188], [-0.2, 0.155], [-0.06, 0.152], [0.04, 0.16]], sk, 1, 0.64), T); add(limb([[-0.7, 0.062], [-0.62, 0.066], [-0.56, 0.095], [-0.53, 0.11]], sk, 1, 0.95), T);
    for (const s of [-1, 1]) { sph(0.077, sk, T, s * 0.195, 0.503, 0, 1, 1.05, 1); sph(0.092, sk, T, s * 0.088, 0.435, -0.07, 1.05, 0.72, 0.62); for (let i = 0; i < 3; i++) sph(0.036, sk, T, s * 0.038, 0.3 - i * 0.075, -0.09 + i * 0.002, 1, 0.85, 0.5); sph(0.08, sk, T, s * 0.115, 0.4, 0.052, 0.95, 1.5, 0.62); sph(0.007, dksk, T, s * 0.1, 0.415, -0.125); }
    // 하의
    const Hp = (this.pelvis = add(new THREE.Group())); add(limb([[-0.05, 0.158], [0.04, 0.176], [0.12, 0.186], [0.2, 0.16], [0.215, 0.01]], tk, 1, 0.76), Hp);
    const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 96; const c = cv.getContext('2d'); c.fillStyle = '#' + new THREE.Color(trim).getHexString(); c.fillRect(0, 0, 1024, 96); c.fillStyle = '#' + new THREE.Color(main).getHexString(); c.font = '70px "Black Han Sans", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; for (const x of [0, 512, 1024]) c.fillText('현황', x, 52);
    const bt = new THREE.CanvasTexture(cv); bt.colorSpace = THREE.SRGBColorSpace; const belt = add(new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.186, 0.085, 32, 1, true), S(0xffffff, 0.6, { map: bt })), Hp); belt.scale.z = 0.79; belt.position.y = 0.03;
    // 머리
    const H = (this.head = add(new THREE.Group())); sph(0.098, sk, H, 0, 0.03, 0.005, 0.86, 1.12, 1.0); sph(0.07, sk, H, 0, -0.055, -0.03, 0.92, 0.85, 0.95);
    const cap = add(new THREE.Mesh(new THREE.SphereGeometry(0.106, 24, 14, 0, Math.PI * 2, 0, 1.42), hr), H); cap.scale.set(0.89, 1.1, 1.03); cap.position.set(0, 0.034, 0.013); cap.rotation.x = 0.24; cap.castShadow = true; sph(0.018, sk, H, 0, 0, -0.1, 1, 1.2, 1.1);
    for (const s of [-1, 1]) { sph(0.0135, wh, H, s * 0.034, 0.026, -0.086); sph(0.0075, dk, H, s * 0.034, 0.026, -0.0965); sph(0.02, sk, H, s * 0.086, 0.01, 0.008, 0.5, 1.3, 0.9); sph(0.017, hr, H, s * 0.034, 0.048, -0.09, 1.3, 0.3, 0.5).rotation.z = s * 0.25; }
    sph(0.022, dksk, H, 0, -0.052, -0.09, 1, 0.24, 0.4);
    // 팔, 글러브
    this.arm = []; this.leg = [];
    for (const s of [-1, 1]) {
      const ua = add(limb([[-0.03, 0.01], [-0.01, 0.055], [0.06, 0.069], [0.15, 0.064], [0.25, 0.046], [0.31, 0.044], [0.34, 0.02]], sk)), fa = add(limb([[-0.03, 0.02], [0, 0.044], [0.07, 0.053], [0.18, 0.04], [0.26, 0.034], [0.28, 0.02]], sk)), g = add(new THREE.Group());
      const gl = S(glove, 0.28); gl.emissive.set(0xff7a1a); gl.emissiveIntensity = 0; const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.046, 0.085, 18), tr); cuff.position.y = 0.01; cuff.castShadow = true; g.add(cuff); sph(0.078, gl, g, 0, -0.1, -0.005, 0.95, 1.12, 0.98); sph(0.062, gl, g, 0, -0.145, 0.018, 1.1, 0.8, 0.9); sph(0.034, gl, g, -s * 0.062, -0.085, 0.022, 0.85, 1.55, 0.95);
      this.arm.push({ s, ua, fa, g, gl, w: V(s * 0.14, 1.45, -0.25), t: V(0, 1.6, -0.3), sh: V(), el: V(), wr: V(), pole: V(s * 0.4, -1, 0.2) });
      const th = add(limb([[-0.05, 0.03], [0, 0.088], [0.12, 0.09], [0.3, 0.07], [0.42, 0.057], [0.48, 0.03]], sk)), st = limb([[-0.07, 0.05], [0, 0.112], [0.12, 0.12], [0.25, 0.121], [0.31, 0.12]], tk, 1, 1.02); st.material = tk.clone(); st.material.side = THREE.DoubleSide; th.add(st);
      const hem = new THREE.Mesh(new THREE.CylinderGeometry(0.1255, 0.1255, 0.022, 24, 1, true), tr); hem.position.y = -0.297; th.add(hem); const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.3, 0.035), tr); stripe.position.set(s * 0.116, -0.15, 0); th.add(stripe);
      const sn = add(limb([[-0.04, 0.03], [0, 0.057], [0.1, 0.066], [0.24, 0.046], [0.36, 0.036], [0.435, 0.038]], sk)); sn.add(limb([[0.19, 0.056], [0.2, 0.059], [0.32, 0.047], [0.43, 0.047]], tk)); const lace = new THREE.Mesh(new THREE.CylinderGeometry(0.061, 0.061, 0.018, 18), tr); lace.position.y = -0.2; sn.add(lace);
      const ft = add(new THREE.Group()); for (const [r, l, mat, y, sy] of [[0.05, 0.18, wh, -0.071, 0.32], [0.047, 0.165, tk, -0.044, 0.76]]) { const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, l, 6, 16), mat); m.rotation.x = Math.PI / 2; m.scale.set(0.95, 1, sy); m.position.set(0, y, -0.052); m.castShadow = true; ft.add(m); }
      this.leg.push({ s, th, sn, ft, hip: V(), kn: V(), an: V(), w: null, from: V(), to: V(), u: 1, yaw: 0, l: V() });
    }
    this.v = { py: 0.93, lean: 0.12, leanX: 0, tw: BASE, sx: 0, sz: 0, hy: 0, hp: 0, hr: 0 }; this.time = Math.random() * 9; this.fall = 0; this.strike = false; this.sk = sk; sk.emissive.set(0xff5a3c); sk.emissiveIntensity = 0; this.flash = 0;
  }

  // f: 규칙 상태, o: { td: 상대까지 거리, win, first: 1인칭이면 머리 숨김 }
  // 닿기 직전인 글러브를 빛나게, 맞은 몸을 번쩍이게
  glow(dt, hand, on) { this.flash = Math.max(0, this.flash - dt * 7); this.sk.emissiveIntensity = this.flash * 0.75; this.arm.forEach((a, i) => { const w = on && i === hand ? 1.1 : 0; a.gl.emissiveIntensity += (w - a.gl.emissiveIntensity) * (1 - Math.exp(-22 * dt)); }); }
  update(f, dt, o = {}) {
    dt = Math.max(0, dt); this.time += dt; const tm = this.time, k = (r) => 1 - Math.exp(-r * dt), v = this.v, tired = 1 - sat((f.st ?? 100) / 45), m = MOVES[f.act], e = EVADE[f.act], t = f.t;
    this.root.position.set(f.x, 0, f.z); this.root.rotation.y = f.yaw;
    const moving = Math.hypot(f.vx, f.vz), br = Math.sin(tm * (2.2 + tired * 4)) * (0.006 + 0.012 * tired), bob = Math.sin(tm * 7.5) * 0.009 * (1 - tired * 0.8);
    const T = { py: 0.925 + bob - tired * 0.02, lean: 0.13 + tired * 0.1 + br, leanX: 0, tw: BASE, sx: 0, sz: 0, hy: 0, hp: 0, hr: 0 };
    const G = [V(-0.12, 1.475 + bob - tired * 0.05, -0.36), V(0.1, 1.45 + bob - tired * 0.06, -0.23)], dirT = [V(0.12, 0.9, -0.42), V(-0.08, 0.95, -0.3)], pole = [V(-0.45, -1, 0.15), V(0.45, -1, 0.15)]; let rate = 16, hr = 20;
    if (f.guard) { if (f.low) { G[0].set(-0.13, 1.2, -0.3); G[1].set(0.13, 1.18, -0.27); T.lean = 0.24; T.py -= 0.05; } else { G[0].set(-0.075, 1.55, -0.27); G[1].set(0.075, 1.54, -0.25); T.lean = 0.2; T.hp = 0.18; } dirT[0].set(0.05, 1, -0.12); dirT[1].set(-0.05, 1, -0.12); pole[0].set(-0.2, -1, -0.2); pole[1].set(0.2, -1, -0.2); hr = 32; }
    if (m) {
      const q = P[f.act], i = m.h, u = t / m.wind, r = (t - m.wind) / (m.end - m.wind), CH = 0.5, ch = u < CH ? sm(u / CH) : u < 1 ? 1 : 0, x = u < CH ? 0 : u < 1 ? ((u - CH) / (1 - CH)) ** 1.55 : 1 - sm((r - 0.2) / 0.62), body = f.body; // 당겼다가 점점 빨라지며 꽂는다
      const dy = body ? (m.kind === 'u' ? -0.42 : -0.43) : 0, far = Math.min(m.kind === 's' ? 1.02 : m.kind === 'o' ? 0.95 : 0.8, Math.max(0.44, (o.td ?? 1) - 0.13));
      const s = V(...q.s).add(V(0, dy * 0.8, 0)), c = V(...q.c).add(V(0, dy, 0)), en = V(m.kind === 'h' ? (i ? -0.06 : 0.06) : 0, (m.kind === 'u' ? 1.6 : 1.57) + dy, -far); if (m.kind === 's') c.lerpVectors(s, en, 0.5); else c.z = -Math.min(0.62, far * 0.72);
      const w = u < CH ? V().lerpVectors(G[i], s, ch) : u < 1 ? V().set((1 - x) ** 2 * s.x + 2 * (1 - x) * x * c.x + x * x * en.x, (1 - x) ** 2 * s.y + 2 * (1 - x) * x * c.y + x * x * en.y, (1 - x) ** 2 * s.z + 2 * (1 - x) * x * c.z + x * x * en.z) : V().lerpVectors(G[i], en, x);
      G[i].copy(w); pole[i].set(...q.pole); const act = u < 1 ? sat(u * 2.5) : x;
      if (m.kind === 's') dirT[i].set(0, 0.02, -1); else if (m.kind === 'h') dirT[i].set(i ? -0.9 : 0.9, 0.05, -0.55); else if (m.kind === 'u') dirT[i].set(0, 1, -0.35); else dirT[i].set(-0.15, -0.35, -1);
      dirT[i].lerp(V(0, 0.9, -0.4), 1 - act); G[1 - i].set(i ? -0.1 : 0.09, 1.5, -0.2); // 안 쓰는 손은 턱을 지킨다
      T.tw = u < CH ? mix(BASE, q.tw[0], ch) : mix(u < 1 ? q.tw[0] : BASE, q.tw[1], x); T.py -= q.dip * (m.kind === 'u' ? (u < 1 ? 1 - x * 1.25 : -0.25 * x) : act) + (body ? 0.17 * act : 0); T.lean += (body ? 0.3 : m.kind === 's' ? 0.2 : 0.1) * act; T.sz = 0.05 * ch * (u < 1 ? 1 - x : 0) - 0.17 * x; T.leanX = m.kind === 'o' ? -0.22 * x : m.kind === 'h' ? (i ? -0.08 : 0.08) * x : 0; rate = 46; hr = 95;
    } else if (e) {
      const on = f.act === 'duck' ? sm(t / 0.13) * (1 - sm((t - 0.42) / 0.13)) : sm(t / 0.12) * (1 - sm((t - e.b) / (e.end - e.b))); G[0].set(-0.1, 1.5, -0.25); G[1].set(0.1, 1.48, -0.22); rate = 30; hr = 34;
      if (f.act === 'duck') { T.py -= 0.27 * on; T.lean += 0.42 * on; T.hp = 0.28 * on; }
      else if (f.act[0] === 'w') { const u = sat(t / e.end), arcx = Math.sin(u * Math.PI * 2 - Math.PI / 2); T.py -= 0.25 * Math.sin(u * Math.PI); T.lean += 0.36 * on; T.leanX = -e.side * 0.42 * arcx * on; T.sx = e.side * 0.14 * arcx * on; T.tw = BASE + e.side * 0.35 * arcx * on; T.hp = 0.22 * on; }
      else if (f.act[1] === 'l') { T.leanX = -e.side * 0.42 * on; T.tw = BASE - e.side * -0.3 * on; T.sx = e.side * 0.07 * on; T.py -= 0.05 * on; T.hr = -e.side * 0.15 * on; }
      else { T.lean -= 0.62 * on; T.sz = 0.1 * on; T.hp = -0.05 * on; T.py -= 0.04 * on; }
      const dy = T.py - 0.925; for (const g of G) { g.y += dy * 1.15 - Math.max(0, T.lean - 0.2) * 0.35; g.x += T.sx - T.leanX * 0.6; g.z -= Math.max(-0.3, T.lean - 0.15) * 0.5; }
    } else if (f.act === 'hurt' || f.act === 'stun') {
      const on = (1 - sm(t / Math.max(0.1, f.dur))) * (f.hs || 1); if (f.hb) { T.lean += 0.4 * on; T.py -= 0.08 * on; G[0].set(-0.1, 1.25, -0.26); G[1].set(0.1, 1.25, -0.24); } else if (f.act === 'stun') { G[0].set(-0.42, 1.3, -0.3); T.tw = BASE + 0.35 * on; T.lean -= 0.1 * on; } else if (f.dir === 2) { T.lean -= 0.4 * on; T.hp = -0.8 * on; T.py += 0.03 * on; } else if (f.dir) { T.hy = f.dir * 1.05 * on; T.hr = f.dir * 0.3 * on; T.tw += f.dir * 0.5 * on; T.leanX = f.dir * -0.22 * on; } else { T.lean -= 0.36 * on; T.hp = -0.58 * on; T.sz = 0.07 * on; } rate = 60;
    } else if (f.act === 'clinch') { G[0].set(-0.3, 1.38, -0.5); G[1].set(0.3, 1.38, -0.5); dirT[0].set(0.8, 0, -0.5); dirT[1].set(-0.8, 0, -0.5); pole[0].set(-1, -0.2, 0); pole[1].set(1, -0.2, 0); T.lean = 0.26; T.hy = 0.5; }
    else if (o.win) { G[0].set(-0.38, 1.98 + bob * 4, -0.05); G[1].set(0.38, 1.98 - bob * 4, -0.05); dirT[0].set(-0.1, 1, 0); dirT[1].set(0.1, 1, 0); pole[0].set(-1, 0.1, 0); pole[1].set(1, 0.1, 0); T.lean = -0.04; T.tw = 0; rate = 9; hr = 9; }
    for (const n in T) v[n] += (T[n] - v[n]) * k(rate);

    // 다운: 뒤로 넘어진다
    const dn = f.act === 'down' || f.act === 'out'; this.fall += ((dn ? 1 : 0) - this.fall) * k(dn ? (this.fall < 0.25 ? 4.5 : 9) : 4); if (this.fall < 0.002) this.fall = 0; const F = this.fall;
    this.pose.rotation.x = F * 1.5; this.pose.position.set(0, F * 0.15, F * -0.5); if (F > 0.02) { G[0].lerp(V(-0.55, 1.5, 0.02), F); G[1].lerp(V(0.6, 1.25, 0.02), F); dirT[0].lerp(V(-0.6, 0.6, 0), F); dirT[1].lerp(V(0.7, -0.3, 0), F); v.tw += (0 - v.tw) * F * 0.3; v.lean += (0 - v.lean) * F * 0.3; if (f.act === 'down' && F > 0.9) this.pose.rotation.x -= Math.min(0.5, (f.mash || 0) * 0.035); }

    // 골반과 상체
    const Hp = this.pelvis, To = this.torso; Hp.position.set(v.sx * 0.6, v.py, v.sz + v.lean * 0.12); Hp.rotation.set(-v.lean * 0.35, v.tw * 0.62, v.leanX * 0.35, 'YXZ'); Hp.updateMatrix();
    // 기울기는 상대 방향 기준, 회전은 몸통 축 기준
    To.position.copy(Hp.position); To.quaternion.setFromEuler(new THREE.Euler(-v.lean, 0, v.leanX)).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), v.tw)); To.updateMatrix();
    this.head.position.set(0, 0.75, 0).applyMatrix4(To.matrix); this.head.position.z -= 0.045; this.head.rotation.set(-v.lean * 0.25 - v.hp, v.hy + v.tw * 0.12, v.leanX * 0.4 + v.hr, 'YXZ'); this.head.visible = !o.first;

    // 다리: 발을 바닥에 딛고, 몸이 멀어지면 한 발씩 옮긴다
    const cs = Math.cos(f.yaw), sn = Math.sin(f.yaw), toW = (x, z) => V(f.x + x * cs + z * sn, 0, f.z - x * sn + z * cs), wide = e && f.act !== 'sway' ? 0.05 : 0; this.strike = false;
    this.leg.forEach((g, i) => {
      const lx = g.s < 0 ? -0.13 - wide : 0.17 + wide, lz = g.s < 0 ? -0.23 : 0.25, want = toW(lx, lz).add(V(f.vx * 0.11, 0, f.vz * 0.11)), ot = this.leg[1 - i];
      if (!g.w) { g.w = want.clone(); g.yaw = f.yaw; } const d = Math.hypot(want.x - g.w.x, want.z - g.w.z), yd = Math.abs(Math.atan2(Math.sin(f.yaw - g.yaw), Math.cos(f.yaw - g.yaw)));
      if (g.u >= 1 && (d > 0.9 || F > 0.5)) { g.w.copy(want); g.yaw = f.yaw; }
      if (g.u >= 1 && (ot.u >= 1 || ot.u > 0.75) && (d > (moving > 0.3 ? 0.12 : 0.05) || yd > 0.35) && (d >= Math.hypot(toW(ot.s < 0 ? -0.13 : 0.17, ot.s < 0 ? -0.23 : 0.25).x - ot.w?.x || 0, 0) * 0.4)) { g.u = 0; g.from.copy(g.w); g.y0 = g.yaw; }
      if (g.u < 1) { g.u = Math.min(1, g.u + dt / 0.13); const a = sm(g.u), to = toW(lx, lz).add(V(f.vx * 0.13, 0, f.vz * 0.13)); g.w.lerpVectors(g.from, to, a); g.yaw = g.y0 + Math.atan2(Math.sin(f.yaw - g.y0), Math.cos(f.yaw - g.y0)) * a; if (g.u >= 1) this.strike = moving > 0.5; }
      const wx = g.w.x - f.x, wz = g.w.z - f.z; let px = wx * cs - wz * sn, pz = wx * sn + wz * cs; const pivot = g.s > 0 ? sat((v.tw + 0.4) / 0.9) : sat((-v.tw - 0.75) / 0.5) * 0.7; let py = 0.088 + Math.sin(sat(g.u) * Math.PI) * 0.05 + pivot * 0.05; if (F) { px = mix(px, lx * 1.5, F); pz = mix(pz, g.s < 0 ? -0.1 : 0.0, F); py = mix(py, g.s < 0 ? 0.3 : 0.1, F); }
      g.l.set(px, py, pz); g.hip.set(g.s * 0.092, -0.03, 0).applyMatrix4(Hp.matrix); const fy = Math.atan2(Math.sin(g.yaw - f.yaw), Math.cos(g.yaw - f.yaw)) + (g.s < 0 ? -0.35 : -0.75) + pivot * (g.s > 0 ? 0.75 : -0.45);
      ik(g.hip, g.l, L.th, L.sh, V(-Math.sin(fy) * 0.9 + g.s * 0.15, 0.1, -Math.cos(fy)), g.kn, g.an); const fr = V(-Math.sin(fy), 0, -Math.cos(fy)); aim(g.th, g.hip, g.kn, fr); aim(g.sn, g.kn, g.an, fr); g.ft.position.copy(g.an); g.ft.rotation.set(-pivot * 0.6 - Math.sin(sat(g.u) * Math.PI) * 0.2, fy, 0, 'YXZ');
    });
    // 팔
    for (const a of this.arm) { const i = a.s < 0 ? 0 : 1; a.w.lerp(G[i], k(hr)); a.t.lerp(dirT[i], k(hr)); a.pole.lerp(pole[i], k(hr)); a.sh.set(a.s * 0.205, 0.515, 0).applyMatrix4(To.matrix); ik(a.sh, a.w, L.ua, L.fa, a.pole.clone(), a.el, a.wr); aim(a.ua, a.sh, a.el); aim(a.fa, a.el, a.wr); aim(a.g, a.wr, V().copy(a.wr).add(a.t), V(-a.s * 0.5, 0.1, -1)); }
  }
  glove(i, o) { const a = this.arm[i]; o.copy(a.t).normalize().multiplyScalar(0.14).add(a.wr); return this.root.localToWorld(this.pose.localToWorld ? o.applyMatrix4(this.pose.matrix) : o); }
  headW(o) { return this.root.localToWorld(o.copy(this.head.position).applyMatrix4(this.pose.matrix)); }
}
