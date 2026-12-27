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

export class Player {
  constructor({ skin, hair, main, trim, num, shoe }) {
    this.root = new THREE.Group();
    const S = (color, roughness = 0.6, o = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...o });
    const sk = S(skin, 0.52), jr = S(main, 0.78), tr = S(trim, 0.75), hr = S(hair, 0.95), so = S(shoe, 0.45), wh = S(0xf4f1ea, 0.6), dk = S(0x15130f, 0.4);
    const add = (m, p = this.root) => (p.add(m), m);
    const sph = (r, mat, p, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) => { const m = add(new THREE.Mesh(new THREE.SphereGeometry(r, 20, 14), mat), p); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.castShadow = true; return m; };

    // 몸통 (원점 = 골반, 위로 뻗음)
    const T = (this.torso = add(new THREE.Group()));
    const body = limb([[-0.6, 0.075], [-0.575, 0.125], [-0.53, 0.178], [-0.44, 0.193], [-0.34, 0.186], [-0.2, 0.162], [-0.06, 0.163], [0.02, 0.17]], jr, 1, 0.66); add(body, T);
    add(limb([[-0.7, 0.056], [-0.62, 0.06], [-0.56, 0.085], [-0.53, 0.1]], sk, 1, 0.95), T);
    for (const s of [-1, 1]) { // 어깨끈과 옆선
      sph(0.074, sk, T, s * 0.195, 0.512, 0, 1, 1, 0.95);
      sph(0.075, jr, T, s * 0.135, 0.545, 0, 1.1, 0.75, 1.05);
    }
    const waist = add(new THREE.Mesh(new THREE.CylinderGeometry(0.172, 0.176, 0.05, 24, 1, true), tr), T); waist.scale.z = 0.7; waist.position.y = 0.0;
    const hips = limb([[-0.03, 0.17], [0.06, 0.186], [0.14, 0.19], [0.2, 0.15], [0.215, 0.01]], jr, 1, 0.74); add(hips, T);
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
    this.ph = 0; this.py = 1; this.lean = 0; this.leanX = 0; this.ball = V(0, 1.2, -0.35); this.gait = 0; this.time = Math.random() * 9;
  }

  // s: {x,y,z,vx,vz,vy,yaw,pitch,charge,air,mode,actT,dr}
  // mode: idle hold aim dribble shoot dunk hang block steal win
  update(s, dt) {
    this.time += dt;
    const k = (r) => 1 - Math.exp(-r * dt), R = this.root;
    R.position.set(s.x, s.y, s.z); R.rotation.y = s.yaw;
    const cs = Math.cos(s.yaw), sn = Math.sin(s.yaw);
    const lx = s.vx * cs - s.vz * sn, lz = s.vx * sn + s.vz * cs; // 로컬 속도
    const sp = Math.hypot(lx, lz), run = Math.min(1, Math.max(0, (sp - 3) / 3.2)), mv = Math.min(1, sp / 1.2);
    const mode = s.mode, hold = mode === 'hold' || mode === 'aim' || mode === 'dribble';
    this.gait += (mv - this.gait) * k(12);

    // 골반
    let py = 0.965 - 0.035 * this.gait - 0.03 * run - 0.27 * s.charge;
    if (mode === 'dribble') py -= 0.055; if (mode === 'aim') py -= 0.03;
    if (!s.air) py += Math.sin(this.ph * Math.PI * 4) * 0.018 * this.gait; else py = 0.965;
    this.py += (py - this.py) * k(18);
    let lean = 0.07 * this.gait + 0.2 * run * (lz < 0 ? 1 : -0.4) + 0.42 * s.charge + (mode === 'dribble' ? 0.14 : 0);
    if (s.air) lean = mode === 'dunk' ? 0.2 : mode === 'hang' ? -0.12 : 0.02;
    if (mode === 'steal') lean += 0.3;
    this.lean += (lean - this.lean) * k(12); this.leanX += (lx * -0.018 - this.leanX) * k(10);
    const T = this.torso; T.position.set(0, this.py, 0.03 * s.charge); T.rotation.set(-this.lean, Math.sin(this.ph * Math.PI * 2) * 0.12 * this.gait * (hold ? 0.4 : 1), this.leanX); T.updateMatrix();
    const up = mode === 'shoot' || mode === 'block' || mode === 'dunk' || mode === 'hang' || mode === 'win' || mode === 'aim';
    this.head.position.set(0, 0.755, -0.012).applyMatrix4(T.matrix);
    this.head.rotation.set(Math.max(-0.5, Math.min(0.6, s.pitch * 0.8 + (mode === 'aim' || mode === 'shoot' ? 0.18 : 0))) - this.lean * 0.15, 0, 0);

    // 다리
    const S = 0.3 + 0.3 * run, duty = 0.58 - 0.24 * run;
    if (!s.air && sp > 0.15) this.ph = (this.ph + dt * Math.max(0.9, (sp * duty) / (2 * S)) * Math.min(1, sp / 0.6)) % 1;
    const ux = sp > 0.05 ? lx / sp : 0, uz = sp > 0.05 ? lz / sp : 0;
    for (const g of this.leg) {
      const p = (this.ph + (g.s > 0 ? 0.5 : 0)) % 1; let al, lift = 0, tilt = 0;
      if (p < duty) { al = S * (1 - (2 * p) / duty); tilt = p > duty * 0.7 ? ((p / duty - 0.7) / 0.3) * -0.55 : 0; if (tilt) lift = 0.05 * (tilt / -0.55); }
      else { const q = (p - duty) / (1 - duty), e = q * q * (3 - 2 * q); al = -S + 2 * S * e; lift = Math.sin(q * Math.PI) * (0.1 + 0.24 * run) + 0.05 * (1 - q); tilt = -0.55 * (1 - q) * (1 + run) + 0.25 * q; }
      const w = this.gait, st = 0.115 + (hold ? 0.035 : 0) + 0.05 * s.charge;
      let tx = g.s * (st - 0.03 * w * run) + ux * al * w, tz = uz * al * w + (g.s > 0 ? 0.05 : -0.07) * (1 - w) * (hold ? 1.4 : 0.6), ty = L.ankle + lift * w;
      let tp = tilt * w * (uz <= 0.3 ? 1 : -0.4);
      if (s.air) {
        const rise = Math.max(-1, Math.min(1, s.vy / 3)), tuck = mode === 'dunk' || mode === 'hang' ? 1 : 0;
        ty = this.py - 0.965 + L.ankle + (g.s < 0 ? 0.16 : 0.05) * Math.max(0, rise) + tuck * (g.s < 0 ? 0.3 : 0.12) + 0.03;
        tz = 0.05 + (g.s < 0 ? -0.12 : 0.14) * (0.4 + tuck); tx = g.s * 0.125; tp = -0.55 * (ty - s.y < 0.2 && s.vy < -1.5 && s.y < 0.25 ? 0.2 : 1);
      }
      g.t.lerp(_y.set(tx, ty, tz), k(s.air ? 14 : 45)); g.pitch += (tp - g.pitch) * k(25);
      g.hip.set(g.s * 0.095, -0.03, 0).applyMatrix4(T.matrix);
      ik(g.hip, g.t, L.th, L.sh, _z.set(g.s * 0.12, 0.05, -1).clone(), g.kn, g.an);
      aim(g.th, g.hip, g.kn, V(0, 0, -1)); aim(g.sn, g.kn, g.an, V(0, 0, -1));
      g.foot.position.copy(g.an); g.foot.rotation.set(g.pitch, -g.s * 0.12, 0);
    }

    // 공 목표 위치 (로컬)
    const b = _y, sw = Math.sin(this.ph * Math.PI * 2);
    if (mode === 'dribble') {
      const u = Math.abs(2 * s.dr - 1), y = 0.12 + 0.8 * (1 - (1 - u) * (1 - u));
      b.set(0.36, y, -0.42 - 0.12 * run); this.ball.x += (b.x - this.ball.x) * k(14); this.ball.z += (b.z - this.ball.z) * k(14); this.ball.y = y - s.y * 0;
    } else {
      if (mode === 'dunk') b.set(0.14, 2.42 + 0.1 * s.actT, -0.3 - 0.12 * s.actT);
      else if (mode === 'aim' || s.air) b.set(0.05, (s.air ? 2.16 : 1.86) - 0.2 * s.charge, -0.24);
      else b.set(0.08, 1.16 - 0.24 * s.charge + 0.015 * sw * this.gait, -0.37);
      this.ball.lerp(b, k(mode === 'dunk' ? 26 : 15));
    }

    // 손
    const tm = this.time;
    for (const a of this.arm) {
      const r = a.s > 0, w = V(), t = V();
      let rate = 20;
      const B = this.ball;
      if (mode === 'dribble') {
        if (r) { const hy = Math.max(B.y, 0.72); w.set(B.x + 0.02, hy + 0.15, B.z + 0.13); t.set(B.x, hy + 0.125, B.z - 0.06); rate = 60; }
        else { w.set(-0.36, 1.02, -0.26); t.set(-0.4, 1.12, -0.42); }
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
      else if (mode === 'steal' && r) { w.set(0.16, 0.98, -0.62); t.set(0.02, 0.98, -0.78); rate = 30; }
      else { // 달리기 팔 흔들기
        const f = sw * a.s * this.gait, e = run;
        w.set(a.s * (0.3 - 0.04 * e), 0.93 + 0.13 * e + 0.1 * e * Math.abs(f) + 0.008 * Math.sin(tm * 1.6), -0.06 - 0.1 * e - f * (0.16 + 0.2 * e)); t.copy(w).add(_d.set(a.s * -0.02, -0.17 + 0.17 * e, -0.05 - 0.13 * e)); rate = 25;
        if (s.charge) { w.set(a.s * 0.34, 0.8, 0.3 * s.charge); t.set(a.s * 0.36, 0.64, 0.36 * s.charge); }
        w.y += this.py - 0.965; t.y += this.py - 0.965;
      }
      a.w.lerp(w, k(rate)); a.t.lerp(t, k(rate));
      a.sh.set(a.s * 0.205, 0.52 + (up ? 0.05 : 0), 0).applyMatrix4(T.matrix);
      const pole = up && (r || mode !== 'dunk') ? V(a.s * 0.6, 0.1, -0.5) : V(a.s * 0.55, -0.7, 0.7);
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
