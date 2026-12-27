// 키 190cm 선수 모델: 관절 위치를 직접 계산(IK)해서 손과 발이 공과 바닥에 정확히 닿는다.
// 로컬 좌표: 앞 = -z, 오른쪽 = +x, 바닥 = y 0
import * as THREE from 'three';
export const HEIGHT = 1.9;
const L = { ua: 0.32, fa: 0.285, hand: 0.19, th: 0.465, sh: 0.445, ankle: 0.09 };
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const DOWN = V(0, -1, 0);

function limb(profile, mat, sx = 1, sz = 1) { // 위쪽 끝이 원점, -y로 뻗는 회전체
  const pts = profile.map(([t, r]) => new THREE.Vector2(Math.max(r, 0.0001), -t));
  const g = new THREE.LatheGeometry(new THREE.SplineCurve(pts).getPoints(22).reverse().map((p) => (p.x = Math.max(p.x, 0.0001), p)), 18);
  g.scale(sx, 1, sz); g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat); m.castShadow = true; return m;
}
const _d = V(), _q = new THREE.Quaternion(), _x = V(), _y = V(), _z = V(), _m = new THREE.Matrix4();
function aim(m, a, b, front) { // a에서 b로 향하게 (front: 앞면이 볼 방향)
  m.position.copy(a);
  _y.subVectors(a, b).normalize();
  if (front) {
    _x.crossVectors(_y, _z.copy(front).negate()); if (_x.lengthSq() < 1e-5) _x.set(1, 0, 0); _x.normalize();
    _z.crossVectors(_x, _y).normalize(); m.quaternion.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
  } else m.quaternion.setFromUnitVectors(DOWN, _d.copy(_y).negate());
}
function ik(root, target, l1, l2, pole, mid, end) {
  const dir = _d.subVectors(target, root); let d = dir.length(); dir.divideScalar(d || 1);
  d = Math.min(Math.max(d, Math.abs(l1 - l2) + 0.02), l1 + l2 - 0.004);
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  const p = _x.copy(pole).addScaledVector(dir, -pole.dot(dir)).normalize();
  mid.copy(root).addScaledVector(dir, a).addScaledVector(p, h);
  end.copy(root).addScaledVector(dir, d);
}

// 걸음 궤적: 딛는 구간(발목이 뒤로 일정하게 이동)과 뜬 구간(실제 걷기·조깅·전력질주의 발목 위치)
// 값 = [시점 0~1, 앞(+)뒤(-) 거리, 발목 높이, 발끝 각도]
const GAITS = [
  { duty: 0.6, x0: 0.33, x1: -0.35, y1: 0.17, p0: 0.22, p1: -0.6, roll: 0.1, hip: 0.95, bob: -0.016,
    sw: [[0, -0.35, 0.17, -0.6], [0.28, -0.2, 0.235, -0.75], [0.6, 0.1, 0.15, -0.15], [0.86, 0.32, 0.135, 0.2], [1, 0.33, 0.1, 0.22]] },
  { duty: 0.37, x0: 0.32, x1: -0.42, y1: 0.19, p0: 0.1, p1: -0.8, roll: 0.1, hip: 0.935, bob: 0.03,
    sw: [[0, -0.42, 0.19, -0.8], [0.2, -0.47, 0.37, -1.25], [0.42, -0.3, 0.43, -1.2], [0.62, 0.0, 0.31, -0.6], [0.82, 0.3, 0.2, -0.05], [0.94, 0.37, 0.14, 0.12], [1, 0.32, 0.1, 0.1]] },
  { duty: 0.265, x0: 0.36, x1: -0.5, y1: 0.21, p0: 0.03, p1: -0.95, roll: 0.13, hip: 0.945, bob: 0.04,
    sw: [[0, -0.5, 0.21, -0.95], [0.16, -0.53, 0.44, -1.5], [0.36, -0.27, 0.6, -1.6], [0.54, 0.02, 0.5, -0.95], [0.72, 0.34, 0.37, -0.25], [0.88, 0.49, 0.24, 0.1], [1, 0.36, 0.1, 0.03]] },
];
function keyed(k, t) { // 끊김 없는 곡선 보간
  let i = 0; while (i < k.length - 2 && t > k[i + 1][0]) i++;
  const a = k[Math.max(0, i - 1)], b = k[i], c = k[i + 1], d = k[Math.min(k.length - 1, i + 2)], h = c[0] - b[0], u = (t - b[0]) / h, u2 = u * u, u3 = u2 * u, o = [0, 0, 0];
  for (let n = 1; n < 4; n++) { const m0 = ((c[n] - a[n]) / (c[0] - a[0])) * h, m1 = ((d[n] - b[n]) / (d[0] - b[0])) * h; o[n - 1] = (2 * u3 - 3 * u2 + 1) * b[n] + (u3 - 2 * u2 + u) * m0 + (-2 * u3 + 3 * u2) * c[n] + (u3 - u2) * m1; }
  return o;
}
function step(g, p, duty) { // 한 발의 위치 [앞뒤, 높이, 발끝 각도]
  if (p >= duty) return keyed(g.sw, (p - duty) / (1 - duty));
  const u = p / duty, e = Math.max(0, (u - 0.5) / 0.5), q = Math.max(0, 1 - u / 0.22); return [g.x0 - (g.x0 - g.x1 + g.roll) * u + g.roll * e * e, L.ankle + (g.y1 - L.ankle) * e * e, g.p0 * q + g.p1 * e * e];
}
const mix = (a, b, t) => a + (b - a) * t, sat = (v) => Math.max(0, Math.min(1, v));

export { limb, aim, ik }; // 복싱 선수 모델에서도 쓴다
export class Player {
  constructor({ skin, hair, main, trim, num, shoe }) {
    this.root = new THREE.Group();
    const S = (color, roughness = 0.6, o = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...o });
    const sk = S(skin, 0.52), jr = S(main, 0.78), tr = S(trim, 0.75), hr = S(hair, 0.95), so = S(shoe, 0.45), wh = S(0xf4f1ea, 0.6), dk = S(0x15130f, 0.4);
    const add = (m, p = this.root) => (p.add(m), m);
    const sph = (r, mat, p, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) => { const m = add(new THREE.Mesh(new THREE.SphereGeometry(r, 20, 14), mat), p); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.castShadow = true; return m; };

    // 몸통 (원점 = 골반, 위로 뻗음)
    const T = (this.torso = add(new THREE.Group())), Hp = (this.pelvis = add(new THREE.Group()));
    const body = limb([[-0.6, 0.075], [-0.575, 0.125], [-0.53, 0.178], [-0.44, 0.193], [-0.34, 0.186], [-0.2, 0.162], [-0.06, 0.163], [0.02, 0.17]], jr, 1, 0.66); add(body, T);
    add(limb([[-0.7, 0.056], [-0.62, 0.06], [-0.56, 0.085], [-0.53, 0.1]], sk, 1, 0.95), T);
    for (const s of [-1, 1]) { // 어깨끈과 옆선
      sph(0.074, sk, T, s * 0.195, 0.512, 0, 1, 1, 0.95);
      sph(0.075, jr, T, s * 0.135, 0.545, 0, 1.1, 0.75, 1.05);
    }
    const waist = add(new THREE.Mesh(new THREE.CylinderGeometry(0.172, 0.176, 0.05, 24, 1, true), tr), Hp); waist.scale.z = 0.7; waist.position.y = 0.0;
    const hips = limb([[-0.03, 0.17], [0.06, 0.186], [0.14, 0.19], [0.2, 0.15], [0.215, 0.01]], jr, 1, 0.74); add(hips, Hp);
    // 등번호 (앞뒤로 휜 면)
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 256; const c = cv.getContext('2d');
    c.font = '900 190px "Black Han Sans", "Arial Black", Impact, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineWidth = 16; c.lineJoin = 'round';
    c.strokeStyle = '#' + new THREE.Color(main).multiplyScalar(0.35).getHexString(); c.strokeText(num, 128, 136); c.fillStyle = '#' + new THREE.Color(trim).getHexString(); c.fillText(num, 128, 136);
    const nt = new THREE.CanvasTexture(cv); nt.colorSpace = THREE.SRGBColorSpace; nt.anisotropy = 8;
    const nm = new THREE.MeshStandardMaterial({ map: nt, transparent: true, roughness: 0.75, polygonOffset: true, polygonOffsetFactor: -2 });
    for (const [a, y] of [[0, 0.33], [Math.PI, 0.35]]) { const g = new THREE.CylinderGeometry(0.198, 0.19, a ? 0.2 : 0.25, 16, 1, true, a - 0.62, 1.24); const m = add(new THREE.Mesh(g, nm), T); m.position.y = y; m.scale.z = 0.69; }

    // 머리
    const H = (this.head = add(new THREE.Group()));
    sph(0.098, sk, H, 0, 0.03, 0.005, 0.86, 1.12, 1.0); sph(0.07, sk, H, 0, -0.055, -0.03, 0.88, 0.85, 0.95);
    const cap = add(new THREE.Mesh(new THREE.SphereGeometry(0.104, 22, 12, 0, Math.PI * 2, 0, 1.45), hr), H); cap.scale.set(0.88, 1.05, 1.03); cap.position.set(0, 0.034, 0.012); cap.rotation.x = 0.22; cap.castShadow = true;
    const band = add(new THREE.Mesh(new THREE.TorusGeometry(0.094, 0.011, 8, 28), tr), H); band.rotation.x = Math.PI / 2 + 0.1; band.scale.set(0.93, 1.07, 1.7); band.position.set(0, 0.063, 0.004);
    sph(0.017, sk, H, 0, 0.0, -0.1, 0.9, 1.3, 1.1);
    for (const s of [-1, 1]) { sph(0.0135, wh, H, s * 0.034, 0.026, -0.086); sph(0.0075, dk, H, s * 0.034, 0.026, -0.0965); sph(0.02, sk, H, s * 0.086, 0.01, 0.008, 0.5, 1.3, 0.9); const b = sph(0.016, hr, H, s * 0.034, 0.05, -0.09, 1.25, 0.28, 0.5); b.castShadow = false; }
    sph(0.022, S(new THREE.Color(skin).multiplyScalar(0.72).getHex(), 0.6), H, 0, -0.052, -0.09, 1.0, 0.24, 0.4);

    // 팔다리
    this.arm = []; this.leg = [];
    for (const s of [-1, 1]) {
      const ua = add(limb([[-0.03, 0.01], [-0.01, 0.052], [0.05, 0.063], [0.15, 0.057], [0.26, 0.044], [0.32, 0.043], [0.35, 0.02]], sk));
      const fa = add(limb([[-0.03, 0.02], [0, 0.043], [0.07, 0.049], [0.18, 0.037], [0.27, 0.028], [0.3, 0.02]], sk));
      if (s > 0) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.034, 0.055, 16), tr); w.position.y = -0.225; fa.add(w); }
      const hand = add(new THREE.Group());
      const palm = sph(0.05, sk, hand, 0, -0.05, 0, 0.88, 1.15, 0.42); palm.castShadow = true;
      for (let i = 0; i < 4; i++) { const f = new THREE.Mesh(new THREE.CapsuleGeometry(0.0105, 0.066 - Math.abs(i - 1.4) * 0.006, 3, 8), sk); f.position.set((i - 1.5) * 0.023, -0.142 + Math.abs(i - 1.4) * 0.005, -0.004); f.rotation.z = (i - 1.5) * 0.09; f.castShadow = true; hand.add(f); }
      const th = new THREE.Mesh(new THREE.CapsuleGeometry(0.012, 0.045, 3, 8), sk); th.position.set(-s * 0.05, -0.066, -0.012); th.rotation.z = -s * 0.7; hand.add(th);
      this.arm.push({ s, ua, fa, hand, w: V(s * 0.3, 0.9, 0), t: V(s * 0.3, 0.75, 0), sh: V(), el: V(), wr: V() });

      const tg = add(limb([[-0.05, 0.03], [0, 0.088], [0.12, 0.09], [0.3, 0.07], [0.43, 0.058], [0.49, 0.03]], sk));
      const st = limb([[-0.07, 0.05], [0, 0.112], [0.15, 0.118], [0.33, 0.114], [0.4, 0.112]], jr, 1, 1.02); st.material = jr.clone(); st.material.side = THREE.DoubleSide; tg.add(st);
      const hem = new THREE.Mesh(new THREE.CylinderGeometry(0.1185, 0.1185, 0.022, 24, 1, true), tr); hem.position.y = -0.387; tg.add(hem);
      const sn = add(limb([[-0.04, 0.03], [0, 0.057], [0.1, 0.066], [0.25, 0.046], [0.37, 0.034], [0.445, 0.036]], sk));
      const sock = limb([[0.24, 0.047], [0.25, 0.05], [0.33, 0.041], [0.43, 0.041]], wh); sn.add(sock);
      const foot = add(new THREE.Group());
      const sole = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.19, 6, 16), wh); sole.rotation.x = Math.PI / 2; sole.scale.set(0.98, 1, 0.34); sole.position.set(0, -0.071, -0.055); sole.castShadow = true; foot.add(sole);
      const up = new THREE.Mesh(new THREE.CapsuleGeometry(0.049, 0.17, 6, 16), so); up.rotation.x = Math.PI / 2; up.scale.set(0.95, 1, 0.78); up.position.set(0, -0.042, -0.052); up.castShadow = true; foot.add(up);
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.055, 0.1, 18), so); col.position.set(0, 0.0, 0.01); col.castShadow = true; foot.add(col);
      for (const k of [-1, 1]) { const stp = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.02, 0.09), tr); stp.position.set(k * 0.049, -0.035, -0.04); stp.rotation.x = 0.5; foot.add(stp); }
      this.leg.push({ s, th: tg, sn, foot, hip: V(), kn: V(), an: V(), t: V(s * 0.12, 0.09, 0), pitch: 0 });
    }
    this.ph = 0; this.py = 1; this.lean = 0; this.leanX = 0; this.ball = V(0, 1.2, -0.35); this.gait = 0; this.tw = 0; this.sp = 0; this.dip = 0; this.wasAir = false; this.acc = 0; this.lz = 0; this.time = Math.random() * 9;
  }

  // s: {x,y,z,vx,vz,vy,yaw,pitch,charge,air,mode,actT,dr}
  // mode: idle hold aim dribble shoot dunk hang block steal win
  update(s, dt) {
    dt = Math.max(0, dt); this.time += dt;
    const k = (r) => 1 - Math.exp(-r * dt), R = this.root;
    const mode = s.mode, hold = mode === 'hold' || mode === 'aim' || mode === 'dribble';
    // 몸을 움직이는 방향으로 돌린다 (조준·슛·수비 동작 중에는 정면)
    let cs = Math.cos(s.yaw), sn = Math.sin(s.yaw), lx = s.vx * cs - s.vz * sn, lz = s.vx * sn + s.vz * cs;
    const rs = Math.hypot(lx, lz); let tw = 0;
    if (!s.air && rs > 0.4 && (mode === 'idle' || mode === 'hold' || mode === 'dribble')) {
      tw = Math.atan2(-lx, -lz); if (Math.abs(tw) > 1.75) tw -= Math.sign(tw) * Math.PI;
      tw *= sat(rs / 1.5) * mix(0.6, 0.95, sat((rs - 3.8) / 1.6));
    }
    this.tw += (tw - this.tw) * k(mode === 'dunk' || mode === 'aim' ? 30 : 11);
    R.position.set(s.x, s.y, s.z); R.rotation.y = s.yaw + this.tw;
    cs = Math.cos(R.rotation.y); sn = Math.sin(R.rotation.y); lx = s.vx * cs - s.vz * sn; lz = s.vx * sn + s.vz * cs;
    this.sp += (rs - this.sp) * k(14); const sp = this.sp, jog = sat((sp - 1.7) / 1.3), run = sat((sp - 3.5) / 2.3), mv = sat(rs / 0.9);
    this.gait += (mv - this.gait) * k(11); const w = this.gait;
    this.acc += (((this.lz - lz) / Math.max(dt, 0.004)) - this.acc) * k(7); this.lz = lz;
    if (this.wasAir && !s.air) this.dip = 0.13; this.wasAir = s.air; this.dip *= Math.exp(-8 * dt);

    // 걷기 → 조깅 → 전력질주를 속도에 따라 섞는다
    const A = GAITS[jog < 1 ? 0 : 1], C = GAITS[jog < 1 ? 1 : 2], m = jog < 1 ? jog : run, G = (n) => mix(A[n], C[n], m);
    const duty = G('duty'), old = this.ph;
    if (!s.air && rs > 0.12) this.ph = (this.ph + dt * Math.max(0.75, (rs * duty) / (G('x0') - G('x1') + G('roll')))) % 1;
    this.strike = !s.air && rs > 0.5 && Math.floor(old * 2) !== Math.floor(this.ph * 2);
    const rf = Math.cos(2 * Math.PI * (this.ph + 0.57)) * w, amp = mix(0.35, 1, Math.max(jog * 0.6, run)); // rf: 오른발이 앞이면 +1

    // 골반
    let py = mix(0.955, G('hip') - G('bob') * Math.cos(4 * Math.PI * (this.ph - duty / 2)), w) - 0.27 * s.charge - this.dip;
    if (mode === 'dribble') py -= mix(0.075, 0.035, run); if (mode === 'aim') py -= 0.03; if (s.air) py = 0.965;
    this.py += (py - this.py) * k(s.air || s.charge ? 18 : 40);
    const fw = lz < 0 ? 1 : -0.5;
    let lean = (0.03 + 0.07 * jog + 0.1 * run) * w * fw + Math.max(-0.16, Math.min(0.16, this.acc * 0.012)) + 0.42 * s.charge + (mode === 'dribble' ? 0.12 : 0) + this.dip * 1.2;
    if (s.air) lean = mode === 'dunk' ? 0.2 : mode === 'hang' ? -0.12 : 0.02;
    if (mode === 'steal') lean += 0.3; if (s.tired && !s.air) lean += 0.13 + 0.04 * Math.sin(this.time * 7); // 지치면 숙이고 헐떡인다
    this.lean += (lean - this.lean) * k(12); this.leanX += (lx * -0.02 - this.leanX) * k(10);
    const T = this.torso, Hp = this.pelvis, sway = -0.018 * rf * (1 - run * 0.4), bx = mode === 'dribble' || !hold ? 1 : 0.5;
    Hp.position.set(sway, this.py, 0.03 * s.charge); Hp.rotation.set(-this.lean * 0.45, 0.17 * rf * amp, this.leanX * 0.5 + 0.05 * rf * amp); Hp.updateMatrix();
    T.position.copy(Hp.position); T.rotation.set(-this.lean, -0.3 * rf * amp * bx, this.leanX - 0.03 * rf * amp); T.updateMatrix();
    const up = mode === 'shoot' || mode === 'block' || mode === 'dunk' || mode === 'hang' || mode === 'win' || mode === 'aim';
    this.head.position.set(0, 0.755, -0.012).applyMatrix4(T.matrix);
    this.head.rotation.set(Math.max(-0.5, Math.min(0.6, s.pitch * 0.8 + (mode === 'aim' || mode === 'shoot' ? 0.18 : 0))) - this.lean * 0.15, -Math.max(-1.1, Math.min(1.1, this.tw)) * 0.9, 0, 'YXZ');

    // 다리
    const ux = rs > 0.05 ? lx / rs : 0, uz = rs > 0.05 ? lz / rs : -1, back = sat(uz * 1.6), side = Math.abs(ux);
    for (const g of this.leg) {
      const p = (this.ph + (g.s > 0 ? 0.5 : 0)) % 1, a = step(A, p, duty), c = step(C, p, duty);
      const al = mix(a[0], c[0], m) * (1 - 0.25 * side - 0.2 * back); let ay = mix(a[1], c[1], m), tp = mix(a[2], c[2], m);
      ay = L.ankle + (ay - L.ankle) * (1 - 0.6 * back) * (1 - 0.35 * side); tp *= 1 - 1.25 * back - 0.4 * side; tp *= w;
      const st = 0.115 + (hold ? 0.035 : 0) + 0.05 * s.charge, wide = mix(st, mix(0.085, 0.06, run) + (mode === 'dribble' ? 0.02 : 0), w);
      let tx = g.s * wide + ux * al * w, tz = uz * al * w + (g.s > 0 ? 0.05 : -0.07) * (1 - w) * (hold ? 1.4 : 0.6), ty = mix(L.ankle, ay, w);
      ty = Math.max(ty, tp < 0 ? 0.089 * Math.cos(tp) + 0.17 * Math.sin(-tp) : 0.089 * Math.cos(tp) + 0.06 * Math.sin(tp)); // 발끝이 바닥을 뚫지 않게
      if (s.air) {
        const rise = Math.max(-1, Math.min(1, s.vy / 3)), tuck = mode === 'dunk' || mode === 'hang' ? 1 : 0;
        ty = this.py - 0.965 + L.ankle + (g.s < 0 ? 0.16 : 0.05) * Math.max(0, rise) + tuck * (g.s < 0 ? 0.3 : 0.12) + 0.03;
        tz = 0.05 + (g.s < 0 ? -0.12 : 0.14) * (0.4 + tuck); tx = g.s * 0.125; tp = -0.55 * (ty - s.y < 0.2 && s.vy < -1.5 && s.y < 0.25 ? 0.2 : 1);
      }
      const kf = s.air ? 14 : 45 + 75 * w; g.t.lerp(_y.set(tx, ty, tz), k(kf)); g.pitch += (tp - g.pitch) * k(s.air ? 25 : 60);
      g.hip.set(g.s * 0.095, -0.03, 0).applyMatrix4(Hp.matrix);
      ik(g.hip, g.t, L.th, L.sh, V(g.s * 0.1 * (1 - 0.7 * w), 0.05, -1), g.kn, g.an);
      aim(g.th, g.hip, g.kn, V(0, 0, -1)); aim(g.sn, g.kn, g.an, V(0, 0, -1));
      g.foot.position.copy(g.an); g.foot.rotation.set(g.pitch, -g.s * mix(0.12, 0.04, w), 0);
    }

    // 공 목표 위치 (로컬)
    const b = _y;
    if (mode === 'dribble') {
      const u = Math.abs(2 * s.dr - 1), y = 0.12 + 0.8 * (1 - (1 - u) * (1 - u));
      b.set(0.35, y, -0.42 - 0.2 * run); this.ball.x += (b.x - this.ball.x) * k(14); this.ball.z += (b.z - this.ball.z) * k(14); this.ball.y = y - s.y * 0;
    } else {
      if (mode === 'dunk') b.set(0.14, 2.42 + 0.1 * s.actT, -0.3 - 0.12 * s.actT);
      else if (mode === 'aim' || s.air) b.set(0.05, (s.air ? 2.16 : 1.86) - 0.2 * s.charge, -0.24);
      else b.set(0.06 - 0.11 * rf * amp, 1.14 - 0.24 * s.charge - 0.03 * run + this.py - 0.955, -0.36);
      this.ball.lerp(b, k(mode === 'dunk' ? 26 : 15));
    }

    // 손
    const tm = this.time, gaitW = w;
    for (const a of this.arm) {
      const r = a.s > 0, w = V(), t = V();
      a.sh.set(a.s * 0.205, 0.52 + (up ? 0.05 : 0), 0).applyMatrix4(T.matrix);
      let rate = 20, pole = up && (r || mode !== 'dunk') ? V(a.s * 0.6, 0.1, -0.5) : V(a.s * 0.55, -0.7, 0.7);
      const swing = (k2) => { // 팔꿈치를 굽히고 반대쪽 다리와 엇갈려 흔든다
        const f = -a.s * rf, jr = Math.max(jog * 0.75, run), th = mix(0.03 + 0.3 * f, -0.2 + 0.88 * f, jr) * k2 - 0.05, el = mix(0.28 + 0.12 * f, 1.62 + 0.3 * f, jr * gaitW), e2 = th + el;
        const ex = a.s * mix(0.05, 0.075, jr), ey = -Math.cos(th) * L.ua, ez = -Math.sin(th) * L.ua, ix = a.s * mix(0.01, -0.1 - 0.05 * f, jr * gaitW);
        pole = V(ex, ey, ez); w.set(a.sh.x + ex + ix, a.sh.y + ey - Math.cos(e2) * L.fa, a.sh.z + ez - Math.sin(e2) * L.fa); t.copy(w).add(V(ix * 0.4, -Math.cos(e2 + 0.15) * 0.17, -Math.sin(e2 + 0.15) * 0.17)); rate = 45;
      };
      const B = this.ball;
      if (mode === 'dribble') {
        if (r) { const hy = Math.max(B.y, 0.72); w.set(B.x + 0.02, hy + 0.15, B.z + 0.13); t.set(B.x, hy + 0.125, B.z - 0.06); rate = 60; }
        else if (sp > 2.6) swing(0.7); else { w.set(-0.36, 1.02, -0.26); t.set(-0.4, 1.12, -0.42); }
      } else if (mode === 'hold' || mode === 'aim') {
        if (r && (mode === 'aim' || s.air)) { w.set(B.x + 0.06, B.y - 0.13, B.z + 0.13); t.set(B.x + 0.03, B.y + 0.02, B.z + 0.13); }
        else { w.set(B.x + a.s * 0.135, B.y - 0.05, B.z + 0.1); t.set(B.x + a.s * 0.125, B.y + 0.03, B.z - 0.05); }
        rate = 40;
      } else if (mode === 'shoot') {
        if (r) { w.set(0.12, 2.12, -0.36); t.set(0.12, 2.06 + 0.12 * Math.max(0, 1 - s.actT * 6), -0.54); } else { w.set(-0.14, 1.95, -0.26); t.set(-0.12, 2.12, -0.3); }
        rate = 26;
      } else if (mode === 'dunk') { if (r) { w.set(B.x + 0.02, B.y - 0.12, B.z + 0.12); t.set(B.x + 0.02, B.y + 0.07, B.z + 0.1); rate = 45; } else { w.set(-0.42, 1.55, -0.2); t.set(-0.55, 1.62, -0.3); } }
      else if (mode === 'hang') { if (r) { w.set(0.14, 2.13, -0.1); t.set(0.14, 2.26, -0.2); } else { w.set(-0.36, 1.2, -0.2); t.set(-0.42, 1.1, -0.34); } }
      else if (mode === 'block') { w.set(a.s * 0.2, 2.16, -0.2); t.set(a.s * 0.23, 2.36, -0.24); }
      else if (mode === 'win') { w.set(a.s * 0.42, 2.0 + 0.05 * Math.sin(tm * 9), -0.05); t.set(a.s * 0.48, 2.18 + 0.05 * Math.sin(tm * 9), -0.08); }
      else if (mode === 'pass') { w.set(a.s * 0.13, 1.34, -0.5); t.set(a.s * 0.17, 1.36, -0.68); rate = 40; }
      else if (mode === 'steal' && r) { w.set(0.16, 0.98, -0.62); t.set(0.02, 0.98, -0.78); rate = 30; }
      else { // 달리기 팔 흔들기
        swing(1);
        if (s.charge) { w.set(a.s * 0.34, 0.8, 0.3 * s.charge); t.set(a.s * 0.36, 0.64, 0.36 * s.charge); }
      }
      a.w.lerp(w, k(rate)); a.t.lerp(t, k(rate));
      ik(a.sh, a.w, L.ua, L.fa, pole, a.el, a.wr);
      aim(a.ua, a.sh, a.el); aim(a.fa, a.el, a.wr);
      // 손바닥이 공을 향하게
      const pn = hold || mode === 'dunk' ? _d.subVectors(B, a.wr).normalize().clone() : V(-a.s * 0.6, 0, -0.8);
      aim(a.hand, a.wr, V().copy(a.wr).add(V().subVectors(a.t, a.w)), pn);
    }
  }
  ballWorld(o) { return o.copy(this.ball).applyAxisAngle(THREE.Object3D.DEFAULT_UP, this.root.rotation.y).add(this.root.position); }
  hand(i, o) { const a = this.arm[i]; return o.copy(a.wr).add(V().subVectors(a.t, a.w).multiplyScalar(0.6)).applyAxisAngle(THREE.Object3D.DEFAULT_UP, this.root.rotation.y).add(this.root.position); }
}
