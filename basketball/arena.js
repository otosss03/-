// NBA 규격 코트와 경기장 (전부 3D 도형으로 생성)
import * as THREE from 'three';
import { COURT, HOOPS, RIM_Y, RIM_R, TUBE, FACE, BOARD, BALL_R } from './physics.js?5';
const RED = '#c8201b', DARK = '#17110e';
const FONT = '"Black Han Sans", "Arial Black", sans-serif';
const tex = (cv, o = {}) => { const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; Object.assign(t, o); return t; };
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
const std = (color, roughness = 0.7, o = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...o });
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

export const FLOOR = { x: 10.4, z: 18.2 };
function courtTexture() {
  const S = 112, W = FLOOR.x * 2 * S, H = FLOOR.z * 2 * S; const [cv, c] = canvas(W, H);
  const X = (x) => (x + FLOOR.x) * S, Y = (z) => (z + FLOOR.z) * S;
  c.fillStyle = '#d3a267'; c.fillRect(0, 0, W, H);
  const pw = 0.0572 * 2 * S; // 단풍나무 마루 널
  for (let x = 0; x < W; x += pw) for (let y = -rnd() * 260; y < H;) {
    const l = 150 + rnd() * 260, v = rnd();
    c.fillStyle = `hsla(${29 + v * 8},${46 + v * 12}%,${54 + rnd() * 15}%,.62)`; c.fillRect(x, y, pw - 0.7, l - 0.7);
    if (v > 0.55) { c.fillStyle = 'rgba(110,62,20,.07)'; c.fillRect(x + rnd() * pw * 0.7, y, 1.6, l); }
    y += l;
  }
  // 코트 바깥쪽 도색
  c.fillStyle = RED; c.globalAlpha = 0.93; c.beginPath(); c.rect(0, 0, W, H); c.rect(X(-COURT.hx), Y(-COURT.hz), COURT.hx * 2 * S, COURT.hz * 2 * S); c.fill('evenodd'); c.globalAlpha = 1;
  const lw = 0.0508 * S, line = (a) => { c.lineWidth = lw; c.strokeStyle = '#fbf6ec'; c.beginPath(); a(); c.stroke(); };
  for (const h of HOOPS) {
    const s = h.s, B = s * COURT.hz, k = 2.44, ft = s * (COURT.hz - 5.79);
    c.fillStyle = RED; c.globalAlpha = 0.9; c.fillRect(X(-k), Math.min(Y(B), Y(ft)), 2 * k * S, 5.79 * S); c.globalAlpha = 1;
    line(() => { c.rect(X(-k), Math.min(Y(B), Y(ft)), 2 * k * S, 5.79 * S); });
    line(() => c.arc(X(0), Y(ft), 1.83 * S, 0, Math.PI, s > 0));                    // 자유투 원 (바깥 반원)
    c.setLineDash([0.39 * S, 0.39 * S]); line(() => c.arc(X(0), Y(ft), 1.83 * S, 0, Math.PI, s < 0)); c.setLineDash([]);
    line(() => { c.arc(X(0), Y(h.z), 1.22 * S, 0, Math.PI, s > 0); });               // 노차지 구역
    const a = Math.asin((COURT.hz - 4.27 - Math.abs(h.z)) / 7.24), dz = Math.sqrt(7.24 ** 2 - 6.71 ** 2); // 3점 라인
    line(() => { c.moveTo(X(-6.71), Y(B)); c.lineTo(X(-6.71), Y(h.z - s * dz)); const t = Math.atan2(dz, 6.71); if (s < 0) c.arc(X(0), Y(h.z), 7.24 * S, Math.PI - t, t, true); else c.arc(X(0), Y(h.z), 7.24 * S, Math.PI + t, -t, false); c.lineTo(X(6.71), Y(B)); });
    for (const sx of [-1, 1]) for (const d of [2.13, 2.44, 3.35, 4.27]) line(() => { c.moveTo(X(sx * k), Y(s * (COURT.hz - d))); c.lineTo(X(sx * (k + 0.2)), Y(s * (COURT.hz - d))); });
    c.save(); c.translate(X(0), Y(s * (COURT.hz + 1.35))); if (s > 0) c.rotate(Math.PI); c.fillStyle = '#fbf6ec'; c.font = `${1.25 * S}px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('HYEONHWANG', 0, 0); c.restore();
  }
  line(() => c.rect(X(-COURT.hx), Y(-COURT.hz), COURT.hx * 2 * S, COURT.hz * 2 * S));
  // 센터 로고
  c.fillStyle = RED; c.beginPath(); c.arc(X(0), Y(0), 1.83 * S, 0, 7); c.fill();
  c.save(); c.translate(X(0), Y(0)); c.rotate(Math.PI / 2); c.fillStyle = '#fbf6ec'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `${1.65 * S}px ${FONT}`; c.fillText('현황', 0, 0.06 * S); c.restore();
  line(() => { c.moveTo(X(-COURT.hx), Y(0)); c.lineTo(X(-1.83), Y(0)); c.moveTo(X(1.83), Y(0)); c.lineTo(X(COURT.hx), Y(0)); });
  line(() => c.arc(X(0), Y(0), 1.83 * S, 0, 7));
  return tex(cv);
}

class Net { // 천처럼 움직이는 그물
  constructor(h, scene) {
    this.h = h; this.N = 12; this.R = 7; const N = this.N; this.p = []; this.links = [];
    const rad = [RIM_R, 0.212, 0.186, 0.163, 0.146, 0.136, 0.134];
    for (let r = 0; r < this.R; r++) for (let i = 0; i < N; i++) { const a = ((i + (r % 2) * 0.5) / N) * Math.PI * 2, x = h.x + Math.cos(a) * rad[r], z = h.z + Math.sin(a) * rad[r], y = RIM_Y - 0.012 - r * 0.071; this.p.push({ x, y, z, ox: x, oy: y, oz: z, hx: x, hy: y, hz: z, f: r === 0 }); }
    for (let r = 0; r < this.R - 1; r++) for (let i = 0; i < N; i++) { const a = r * N + i, j = r % 2 ? [i, (i + 1) % N] : [(i + N - 1) % N, i]; for (const q of j) { const b = (r + 1) * N + q, A = this.p[a], B = this.p[b]; this.links.push([a, b, Math.hypot(A.x - B.x, A.y - B.y, A.z - B.z)]); } }
    const g = new THREE.CylinderGeometry(0.0042, 0.0042, 1, 5, 1); g.translate(0, 0.5, 0);
    this.m = new THREE.InstancedMesh(g, std(0xffffff, 0.85), this.links.length); this.m.castShadow = true; this.m.frustumCulled = false; scene.add(this.m); this.live = 1;
    this.draw();
  }
  step(dt, b) {
    const near = Math.hypot(b.x - this.h.x, b.y - RIM_Y + 0.2, b.z - this.h.z) < 0.6; if (near) this.live = 3; if (this.live <= 0) return; this.live -= dt;
    for (let n = 0; n < 2; n++) {
      for (const p of this.p) { if (p.f) continue; const vx = (p.x - p.ox) * 0.975, vy = (p.y - p.oy) * 0.975, vz = (p.z - p.oz) * 0.975; p.ox = p.x; p.oy = p.y; p.oz = p.z; p.x += vx + (p.hx - p.x) * 0.012; p.y += vy + (p.hy - p.y) * 0.012 - 0.00004; p.z += vz + (p.hz - p.z) * 0.012; }
      for (let it = 0; it < 4; it++) {
        for (const [i, j, l] of this.links) { const A = this.p[i], B = this.p[j], dx = B.x - A.x, dy = B.y - A.y, dz = B.z - A.z, d = Math.hypot(dx, dy, dz) || 1e-6, k = ((d - l) / d) * (A.f ? 1 : 0.5); if (!A.f) { A.x += dx * k; A.y += dy * k; A.z += dz * k; } B.x -= dx * k; B.y -= dy * k; B.z -= dz * k; }
        if (near) for (const p of this.p) { if (p.f) continue; const dx = p.x - b.x, dy = p.y - b.y, dz = p.z - b.z, d = Math.hypot(dx, dy, dz), m = BALL_R + 0.006; if (d < m && d > 1e-5) { const k = m / d; p.x = b.x + dx * k; p.y = b.y + dy * k; p.z = b.z + dz * k; } }
      }
    }
    this.draw();
  }
  draw() {
    const m = new THREE.Matrix4(), a = new THREE.Vector3(), d = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1), u = new THREE.Vector3(0, 1, 0);
    this.links.forEach(([i, j], n) => { const A = this.p[i], B = this.p[j]; a.set(A.x, A.y, A.z); d.set(B.x - A.x, B.y - A.y, B.z - A.z); s.y = d.length(); q.setFromUnitVectors(u, d.normalize()); this.m.setMatrixAt(n, m.compose(a, q, s)); });
    this.m.instanceMatrix.needsUpdate = true;
  }
}

function hoop(h, scene) {
  const g = new THREE.Group(), s = h.s, Z = (d) => h.z + s * d; scene.add(g);
  const add = (geo, mat, x, y, z, sh = true) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = sh; m.receiveShadow = true; g.add(m); return m; };
  const steel = std(0x2b2a2c, 0.45, { metalness: 0.6 }), pad = std(0xb51d18, 0.65), orange = std(0xf2511b, 0.4, { metalness: 0.35, emissive: 0x5a1400, emissiveIntensity: 0.5 });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0xdfeef2, transparent: true, opacity: 0.2, roughness: 0.05, metalness: 0, depthWrite: false, clearcoat: 1 });
  add(new THREE.BoxGeometry(BOARD.hw * 2, BOARD.hh * 2, BOARD.t * 2), glass, 0, BOARD.cy, Z(FACE + BOARD.t), false).renderOrder = 2;
  const [cv, c] = canvas(1024, 598), px = 1024 / (BOARD.hw * 2); c.strokeStyle = '#fff'; c.lineWidth = 0.05 * px; c.strokeRect(0.025 * px, 0.025 * px, 1024 - 0.05 * px, 598 - 0.05 * px); c.strokeRect((BOARD.hw - 0.28) * px, 598 - (0.1524 + 0.457 - 0.025) * px, 0.56 * px, 0.41 * px);
  const mk = new THREE.Mesh(new THREE.PlaneGeometry(BOARD.hw * 2, BOARD.hh * 2), new THREE.MeshStandardMaterial({ map: tex(cv), transparent: true, side: THREE.DoubleSide, roughness: 0.5, emissive: 0xffffff, emissiveMap: tex(cv), emissiveIntensity: 0.25 })); mk.position.set(0, BOARD.cy, Z(FACE - 0.002)); if (s > 0) mk.rotation.y = Math.PI; mk.renderOrder = 3; g.add(mk);
  for (const x of [-1, 1]) add(new THREE.BoxGeometry(0.03, BOARD.hh * 2 + 0.03, 0.06), steel, x * (BOARD.hw + 0.012), BOARD.cy, Z(FACE + 0.025));
  for (const y of [-1, 1]) add(new THREE.BoxGeometry(BOARD.hw * 2 + 0.05, y < 0 ? 0.06 : 0.03, y < 0 ? 0.08 : 0.06), y < 0 ? pad : steel, 0, BOARD.cy + y * (BOARD.hh + 0.015), Z(FACE + 0.03));
  const lamp = add(new THREE.BoxGeometry(BOARD.hw * 2, 0.02, 0.012), new THREE.MeshBasicMaterial({ color: 0x3a0a08 }), 0, BOARD.cy + BOARD.hh - 0.01, Z(FACE + 0.055), false); g.lamp = lamp;
  const rim = add(new THREE.TorusGeometry(RIM_R, TUBE, 12, 56), orange, 0, RIM_Y, h.z); rim.rotation.x = Math.PI / 2; g.rim = rim;
  add(new THREE.BoxGeometry(0.11, 0.035, FACE - RIM_R), orange, 0, RIM_Y - 0.022, Z((RIM_R + FACE) / 2)); add(new THREE.BoxGeometry(0.17, 0.15, 0.02), orange, 0, RIM_Y - 0.05, Z(FACE - 0.012));
  // 샷클락
  const [sc, sx] = canvas(256, 150), st = tex(sc); const clock = add(new THREE.BoxGeometry(0.62, 0.36, 0.14), [steel, steel, steel, steel, ...(s > 0 ? [steel, 0] : [0, steel]).map((v) => v || new THREE.MeshBasicMaterial({ map: st }))], 0, 4.42, Z(FACE + 0.35)); clock.castShadow = false;
  g.clock = (t) => { if (g._t === t) return; g._t = t; sx.fillStyle = '#0a0606'; sx.fillRect(0, 0, 256, 150); sx.fillStyle = '#ff3524'; sx.font = `120px ${FONT}`; sx.textAlign = 'center'; sx.textBaseline = 'middle'; sx.fillText(t, 128, 82); st.needsUpdate = true; }; g.clock('24');
  add(new THREE.BoxGeometry(0.08, 1.0, 0.08), steel, 0, 3.9, Z(FACE + 0.35));
  // 지지대
  const bar = (y1, z1, y2, z2, w, m) => { const dy = y2 - y1, dz = z2 - z1, b = add(new THREE.BoxGeometry(w, Math.hypot(dy, dz), w), m, 0, (y1 + y2) / 2, (z1 + z2) / 2); b.rotation.x = Math.atan2(dz, dy); return b; };
  bar(3.4, Z(FACE + 0.06), 3.4, Z(3.1), 0.17, steel); bar(1.9, Z(3.3), 3.5, Z(2.9), 0.24, steel); bar(2.0, Z(3.2), 3.35, Z(1.1), 0.09, steel);
  add(new THREE.BoxGeometry(0.84, 2.1, 2.0), pad, 0, 1.05, Z(3.85)); add(new THREE.BoxGeometry(1.5, 0.34, 1.7), steel, 0, 0.17, Z(3.95));
  const [lc, l] = canvas(256, 512); l.fillStyle = RED; l.fillRect(0, 0, 256, 512); l.fillStyle = '#fff'; l.font = `130px ${FONT}`; l.textAlign = 'center'; l.fillText('현', 128, 230); l.fillText('황', 128, 370);
  const lp = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 1.6), std(0xffffff, 0.7, { map: tex(lc) })); lp.position.set(0, 1.1, Z(3.35 - 0.503)); if (s > 0) lp.rotation.y = Math.PI; g.add(lp);
  return g;
}

export function buildArena(scene, renderer) {
  scene.background = new THREE.Color(0x0b0807); scene.fog = new THREE.Fog(0x0b0807, 32, 78);
  // 반사용 환경
  const es = new THREE.Scene(); es.background = new THREE.Color(0x2a1f1a);
  for (let i = -2; i <= 2; i++) for (let j = -1; j <= 1; j++) { const p = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.1, 1.1), new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 8.4, 7.6) })); p.position.set(j * 5, 8, i * 4); es.add(p); }
  const fl = new THREE.Mesh(new THREE.BoxGeometry(40, 0.1, 40), new THREE.MeshBasicMaterial({ color: 0x8a5a30 })); fl.position.y = -3; es.add(fl);
  const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(es, 0.03).texture; scene.environmentIntensity = 0.55; pm.dispose();
  scene.add(new THREE.HemisphereLight(0xfff3e2, 0x6b4425, 0.75));
  const sun = new THREE.DirectionalLight(0xfff4e4, 2.5); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); const sc = sun.shadow.camera; sc.left = sc.bottom = -8; sc.right = sc.top = 8; sc.near = 4; sc.far = 24; sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.015; sun.shadow.radius = 4; scene.add(sun, sun.target);

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(FLOOR.x * 2, FLOOR.z * 2), new THREE.MeshPhysicalMaterial({ map: courtTexture(), roughness: 0.42, clearcoat: 0.55, clearcoatRoughness: 0.16 })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
  const under = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), std(0x171210, 0.95)); under.rotation.x = -Math.PI / 2; under.position.y = -0.02; scene.add(under);
  const hoops = HOOPS.map((h) => hoop(h, scene)), nets = HOOPS.map((h) => new Net(h, scene));

  // 광고판 LED
  const [ac, a] = canvas(2048, 64); const ledT = tex(ac); ledT.wrapS = THREE.RepeatWrapping; const words = ['현황 ARENA', 'SHOOT YOUR SHOT', '1 ON 1', 'DEFENSE!', '덩크 가자'];
  a.fillStyle = '#140504'; a.fillRect(0, 0, 2048, 64); a.font = `36px ${FONT}`; a.textBaseline = 'middle'; words.forEach((w, i) => { a.fillStyle = i % 2 ? '#ffd9a0' : '#ff4a38'; a.fillText(w, 30 + i * 410, 35); });
  const led = (len, h, x, y, z, ry) => { const t = ledT.clone(); t.repeat.set(len / (h * 32), 1); const m = new THREE.Mesh(new THREE.BoxGeometry(len, h, 0.12), [0, 0, 0, 0, 1, 0].map((v) => (v ? new THREE.MeshBasicMaterial({ map: t }) : std(0x0d0a0a, 0.6)))); m.position.set(x, y, z); m.rotation.y = ry; scene.add(m); leds.push(t); }; const leds = [];
  for (const s of [-1, 1]) { led(26, 0.8, s * 10.7, 0.4, 0, -s * Math.PI / 2); for (const q of [-1, 1]) led(7, 0.8, q * 6, 0.4, s * 18.5, s > 0 ? Math.PI : 0); }

  // 관중석: 1층과 2층
  const seatG = new THREE.BoxGeometry(0.48, 0.5, 0.12), bodyG = new THREE.CapsuleGeometry(0.21, 0.42, 2, 6), headG = new THREE.SphereGeometry(0.125, 6, 4);
  const spots = [], steps = std(0x231b19, 0.95);
  const rows = (n, d0, y0, rise, tread, halfX, halfZ) => {
    for (let r = 0; r < n; r++) {
      const y = y0 + r * rise, dx = halfX + d0 + r * tread, dz = halfZ + d0 + r * tread;
      for (const s of [-1, 1]) {
        const b1 = new THREE.Mesh(new THREE.BoxGeometry(tread, y + 0.01, dz * 2 + tread), steps); b1.position.set(s * dx, y / 2, 0); scene.add(b1);
        const b2 = new THREE.Mesh(new THREE.BoxGeometry(dx * 2 - tread, y + 0.01, tread), steps); b2.position.set(0, y / 2, s * dz); scene.add(b2);
        for (let z = -dz + 1; z < dz - 1; z += 0.72) if (Math.abs((z + 60) % 9.3 - 4.6) > 0.55) spots.push([s * dx, y, z, -s * Math.PI / 2]);
        for (let x = -dx + 1; x < dx - 1; x += 0.72) if (Math.abs((x + 60) % 9.3 - 4.6) > 0.55) spots.push([x, y, s * dz, s > 0 ? Math.PI : 0]);
      }
    }
  };
  rows(11, 1.1, 0.35, 0.36, 0.95, 10.6, 18.4); rows(9, 13.2, 6.6, 0.55, 0.95, 10.6, 18.4);
  led(48, 0.9, 23.2, 6.6, 0, -Math.PI / 2); led(48, 0.9, -23.2, 6.6, 0, Math.PI / 2); led(46, 0.9, 0, 6.6, 31, Math.PI); led(46, 0.9, 0, 6.6, -31, 0);
  const seats = new THREE.InstancedMesh(seatG, std(0x7a1512, 0.8), spots.length), m4 = new THREE.Matrix4(), e = new THREE.Euler(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), v = new THREE.Vector3();
  const pal = ['#c8201b', '#c8201b', '#8f1712', '#efe6d8', '#efe6d8', '#1e1c22', '#33415e', '#d99a2b', '#6c6f76', '#2c2320'], skins = ['#e9bd98', '#d9a47b', '#b97c50', '#8a5535', '#5d3823'], hairs = ['#17110e', '#2b1c12', '#4a2f1b', '#c8201b', '#d8c9ae'];
  const people = spots.filter(() => rnd() < 0.88), G = 5, crowds = [];
  spots.forEach(([x, y, z, ry], i) => { q.setFromEuler(e.set(0, ry, 0)); v.set(0, 0.55, 0.28).applyQuaternion(q); seats.setMatrixAt(i, m4.compose(v.add(new THREE.Vector3(x, y, z)), q, one)); }); scene.add(seats);
  for (let g = 0; g < G; g++) {
    const list = people.filter((_, i) => i % G === g), grp = new THREE.Group(), b = new THREE.InstancedMesh(bodyG, std(0xffffff, 0.9), list.length), h = new THREE.InstancedMesh(headG, std(0xffffff, 0.8), list.length), hr = new THREE.InstancedMesh(headG, std(0xffffff, 0.95), list.length);
    list.forEach(([x, y, z, ry], i) => {
      const k = 0.92 + rnd() * 0.16, jx = (rnd() - 0.5) * 0.1; q.setFromEuler(e.set(0, ry + (rnd() - 0.5) * 0.5, 0)); const s = new THREE.Vector3(k, k, k);
      v.set(jx, 0.68, 0.06).applyQuaternion(q); b.setMatrixAt(i, m4.compose(new THREE.Vector3(x + v.x, y + v.y, z + v.z), q, s)); b.setColorAt(i, new THREE.Color(pal[(rnd() * pal.length) | 0]));
      v.set(jx, 1.18 * k, 0.02).applyQuaternion(q); h.setMatrixAt(i, m4.compose(new THREE.Vector3(x + v.x, y + v.y, z + v.z), q, s)); h.setColorAt(i, new THREE.Color(skins[(rnd() * 5) | 0]));
      v.set(jx, 1.215 * k, 0.05).applyQuaternion(q); hr.setMatrixAt(i, m4.compose(new THREE.Vector3(x + v.x, y + v.y, z + v.z), q, s.multiplyScalar(1.03))); hr.setColorAt(i, new THREE.Color(hairs[(rnd() * 5) | 0]));
    });
    grp.add(b, h, hr); scene.add(grp); crowds.push(grp);
  }

  // 천장 조명과 트러스
  const tr = std(0x1c1a1d, 0.7, { metalness: 0.4 }), lm = new THREE.MeshBasicMaterial({ color: 0xfff6e6, fog: false });
  for (const x of [-9, 9]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.35, 44), tr); b.position.set(x, 16.5, 0); scene.add(b); }
  for (let z = -20; z <= 20; z += 5) { const b = new THREE.Mesh(new THREE.BoxGeometry(44, 0.3, 0.3), tr); b.position.set(0, 16.8, z); scene.add(b); for (const x of [-13, -9, 9, 13]) { const l = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.12, 0.7), lm); l.position.set(x, 16.2, z); scene.add(l); } }

  // 중앙 전광판
  const [jc, j] = canvas(1024, 512), jt = tex(jc), jb = new THREE.Group(), jm = new THREE.MeshBasicMaterial({ map: jt, fog: false }), blk = std(0x100c0c, 0.6);
  const cube = new THREE.Mesh(new THREE.BoxGeometry(6, 3, 6), [jm, jm, blk, blk, jm, jm]); jb.add(cube);
  for (const y of [-1.7, 1.7]) { const r = new THREE.Mesh(new THREE.BoxGeometry(6.3, 0.4, 6.3), std(0x2a0806, 0.5, { emissive: 0xc8201b, emissiveIntensity: 0.55 })); r.position.y = y; jb.add(r); }
  const cab = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 5), tr); cab.position.y = 4; jb.add(cab); jb.position.set(0, 11.2, 0); scene.add(jb);
  let last = '';
  const board = (d) => {
    const k = JSON.stringify(d); if (k === last) return; last = k; j.fillStyle = '#0c0707'; j.fillRect(0, 0, 1024, 512); j.textAlign = 'center'; j.textBaseline = 'middle';
    j.fillStyle = '#c8201b'; j.fillRect(0, 0, 1024, 96); j.fillStyle = '#fff'; j.font = `64px ${FONT}`; j.fillText(d.top, 512, 52);
    if (d.big) { j.font = `150px ${FONT}`; j.fillStyle = '#ffd9a0'; j.fillText(d.big, 512, 310); }
    else { [[256, d.a, d.as, '#ff5a48'], [768, d.b, d.bs, '#7fb4ff']].forEach(([x, n, s, col]) => { j.fillStyle = col; j.font = `54px ${FONT}`; j.fillText(n, x, 158, 470); j.fillStyle = '#fff'; j.font = `250px ${FONT}`; j.fillText(s, x, 345); }); }
    jt.needsUpdate = true;
  };

  let hype = 0;
  return {
    hoops, nets, sun, board, cheer: (n = 1) => { hype = Math.max(hype, n); },
    lamp: (on) => hoops.forEach((h) => h.lamp.material.color.set(on ? 0xff2a18 : 0x3a0a08)),
    update(dt, t, ball, fx, fz) {
      hype = Math.max(0, hype - dt * 0.4);
      crowds.forEach((g, i) => { g.position.y = Math.abs(Math.sin(t * (5 + i * 0.6) + i * 1.7)) * (0.02 + 0.3 * Math.min(1, hype)); });
      leds.forEach((l) => { l.offset.x = (t * 0.03) % 1; });
      nets.forEach((n) => n.step(dt, ball));
      hoops.forEach((h) => { h.kick = (h.kick || 0) * Math.exp(-5 * dt); h.rim.position.y = RIM_Y - 0.03 * h.kick * Math.abs(Math.cos(t * 30)); });
      sun.position.set(fx - 1.5, 14, fz + 2); sun.target.position.set(fx, 0, fz);
    },
  };
}

export function ballMesh() {
  const [cv, c] = canvas(1024, 512); c.fillStyle = '#c9602a'; c.fillRect(0, 0, 1024, 512);
  for (let i = 0; i < 26000; i++) { c.fillStyle = rnd() > 0.5 ? 'rgba(70,24,6,.24)' : 'rgba(255,170,110,.16)'; c.fillRect(rnd() * 1024, rnd() * 512, 2.6, 2); }
  c.strokeStyle = '#1b100b'; c.lineWidth = 9; c.beginPath(); c.moveTo(0, 256); c.lineTo(1024, 256); for (const x of [0, 512, 1024]) { c.moveTo(x, 0); c.lineTo(x, 512); } c.stroke();
  for (const x of [256, 768]) { c.beginPath(); c.ellipse(x, 256, 140, 168, 0, 0, 7); c.stroke(); }
  const m = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 40, 28), new THREE.MeshStandardMaterial({ map: tex(cv), roughness: 0.62, bumpMap: tex(cv), bumpScale: 0.6 })); m.castShadow = true; return m;
}
