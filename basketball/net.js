// 멀티 접속: 방장 브라우저에 모두가 WebRTC로 직접 연결한다 (PeerJS 공개 서버는 서로를 찾을 때만 사용)
// 공개 방은 정해진 번호(R1~R8)를 하나 차지하고, 방 목록은 그 번호들에 말을 걸어 대답하는 방을 보여준다.
let PREFIX = 'hyeonhwang-hoops-', PROTO = 7; const SLOTS = 8, MAX = 10;
export function setGame(prefix, proto) { PREFIX = prefix; PROTO = proto; } // 다른 게임이 같은 접속 코드를 쓸 때
const opts = () => window.__PEER_OPTS || {}, CONN = (k, name) => ({ reliable: true, serialization: 'json', metadata: { k, v: PROTO, name } });
function load() {
  return window.Peer ? Promise.resolve() : new Promise((ok, no) => { const s = document.createElement('script'); s.src = new URL('./vendor/peerjs.min.js', import.meta.url); s.onload = ok; s.onerror = () => no(new Error('load')); document.head.append(s); });
}
function newCode() { const a = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', r = crypto.getRandomValues(new Uint8Array(6)); return [...r].map((v) => a[v % a.length]).join(''); }
const now = () => performance.now(), ok = (d) => d && typeof d === 'object';
const send = (c, d) => { try { if (c?.open) c.send(d); } catch {} };
const kill = (p, ms = 150) => setTimeout(() => { try { p?.destroy(); } catch {} }, ms);
function pong(o, d) { // 왕복 시간 재기. 처리했으면 true
  if (d.t === 'ping') { send(o.c, { t: 'pong', a: d.a }); return true; }
  if (d.t === 'pong') { const r = (now() - d.a) / 1000; if (r >= 0 && r < 3) o.rtt += (r - o.rtt) * 0.3; return true; } return false;
}

// 방장. on: ready(code) join(m) leave(m) data(m, d) error(type)
export class Host {
  constructor(on) { this.on = on; this.mem = new Map(); this.look = new Set(); this.info = null; this.closed = false; }
  async open(open) { await load(); if (!this.closed) this.claim(open ? 1 : 0); }
  claim(k) {
    const code = k ? 'R' + k : newCode(), p = (this.peer = new window.Peer(PREFIX + code, opts())); let up = false;
    clearTimeout(this.to); this.to = setTimeout(() => { if (!up) this.fail('network'); }, 15000);
    p.on('open', () => { if (this.closed) return; if (!up) { up = true; clearTimeout(this.to); this.code = code; this.on.ready(code); this.iv ??= setInterval(() => this.beat(), 1000); } });
    p.on('connection', (c) => this.accept(c));
    p.on('disconnected', () => { if (!this.closed && up && !p.destroyed) setTimeout(() => { try { if (!this.closed) p.reconnect(); } catch {} }, 1500); });
    p.on('error', (e) => {
      if (this.closed || up) return;
      if (e.type === 'unavailable-id' && k) { kill(p, 0); if (k < SLOTS) this.claim(k + 1); else this.fail('slots'); } else this.fail(e.type || 'network');
    });
  }
  fail(t) { if (!this.closed) { this.close(); this.on.error(t); } }
  accept(c) {
    const md = c.metadata || {}, m = { id: c.connectionId, c, name: md.name, rtt: 0.08, last: now() };
    c.on('open', () => {
      if (this.closed) return; const bye = (t) => { send(c, { t }); setTimeout(() => c.close(), 500); };
      if (md.v !== PROTO) return bye('ver');
      if (md.k === 'look') { if (this.look.size > 30) return c.close(); this.look.add(m); if (this.info) send(c, this.info); return; }
      if (this.mem.size >= MAX) return bye('full');
      this.mem.set(m.id, m); this.on.join(m);
    });
    c.on('data', (d) => { if (this.closed || !ok(d)) return; m.last = now(); if (pong(m, d)) return; if (d.t === 'bye') this.drop(m); else if (this.mem.has(m.id)) this.on.data(m, d); });
    c.on('close', () => this.drop(m));
  }
  beat() { for (const m of [...this.mem.values(), ...this.look]) { send(m.c, { t: 'ping', a: now() }); if (now() - m.last > 9000) this.drop(m); } }
  drop(m) { this.look.delete(m); if (this.mem.delete(m.id) && !this.closed) this.on.leave(m); setTimeout(() => { try { m.c.close(); } catch {} }, 300); }
  kick(id) { const m = this.mem.get(id); if (m) { send(m.c, { t: 'kick' }); this.drop(m); } }
  send(d, skip) { for (const m of this.mem.values()) if (!skip?.(m)) send(m.c, d); }
  to1(m, d) { send(m.c, d); }
  setInfo(i) { this.info = { t: 'info', ...i }; for (const m of this.look) send(m.c, this.info); }
  bye() { this.send({ t: 'bye' }); for (const m of this.look) send(m.c, { t: 'bye' }); }
  close() { if (this.closed) return; this.bye(); this.closed = true; clearInterval(this.iv); clearTimeout(this.to); kill(this.peer); }
}

// 참가자·관전자. on: open() data(d) left() error(type)
export class Guest {
  constructor(on) { this.on = on; this.rtt = 0.08; this.last = 0; this.closed = false; this.o = { c: null, rtt: 0.08 }; }
  async join(code, name) {
    await load(); if (this.closed) return; const p = (this.peer = new window.Peer(undefined, opts()));
    p.on('open', () => {
      if (this.o.c || this.closed) return; const c = (this.o.c = p.connect(PREFIX + code, CONN('join', name)));
      c.on('open', () => { if (this.closed) return; clearTimeout(this.to); this.up = true; this.last = now(); this.on.open(); this.iv = setInterval(() => { send(c, { t: 'ping', a: now() }); if (now() - this.last > 9000) this.drop(); }, 1000); });
      c.on('data', (d) => { if (this.closed || !ok(d)) return; this.last = now(); if (pong(this.o, d)) { this.rtt = this.o.rtt; return; } if (d.t === 'bye') this.drop(); else this.on.data(d); });
      c.on('close', () => this.drop());
    });
    p.on('error', (e) => { if (!this.closed && !this.up) { this.close(); this.on.error(e.type || 'network'); } });
    this.to = setTimeout(() => { if (!this.up && !this.closed) { this.close(); this.on.error('timeout'); } }, 20000);
  }
  send(d) { send(this.o.c, d); }
  drop() { if (this.closed) return; const was = this.up; this.close(); if (was) this.on.left(); else this.on.error('timeout'); }
  bye() { this.send({ t: 'bye' }); }
  close() { if (this.closed) return; this.bye(); this.closed = true; clearInterval(this.iv); clearTimeout(this.to); kill(this.peer); }
}

// 방 목록. on: update(rooms[], searching) error()
export class Finder {
  constructor(on) { this.on = on; this.rooms = new Map(); this.con = new Map(); this.closed = false; this.busy = true; }
  async start() {
    await load(); if (this.closed) return; const p = (this.peer = new window.Peer(undefined, opts()));
    p.on('open', () => { this.scan(); this.iv ??= setInterval(() => this.scan(), 12000); this.pi ??= setInterval(() => { for (const c of this.con.values()) send(c, { t: 'ping', a: now() }); }, 3000); });
    p.on('disconnected', () => { if (!this.closed && !p.destroyed) setTimeout(() => { try { p.reconnect(); } catch {} }, 1500); });
    p.on('error', (e) => {
      if (this.closed) return;
      if (e.type === 'peer-unavailable') { const id = /R\d+$/.exec(e.message || '')?.[0]; if (id) this.gone(id); } else if (e.type !== 'webrtc') { this.busy = false; this.on.error(); }
    });
  }
  scan() {
    if (this.closed || !this.peer?.open) return; this.busy = true; this.emit(); clearTimeout(this.bt); this.bt = setTimeout(() => { this.busy = false; this.emit(); }, 7000);
    for (let k = 1; k <= SLOTS; k++) {
      const id = 'R' + k; if (this.con.has(id)) continue; const c = this.peer.connect(PREFIX + id, CONN('look')); if (!c) continue; this.con.set(id, c);
      const t = setTimeout(() => { if (!this.rooms.has(id) && this.con.get(id) === c) this.gone(id); }, 11000);
      c.on('data', (d) => { if (!ok(d) || this.closed) return; if (d.t === 'info') { clearTimeout(t); this.rooms.set(id, { ...d, code: id }); this.emit(); } else if (d.t === 'ping') send(c, { t: 'pong', a: d.a }); else if (d.t === 'bye' || d.t === 'ver') this.gone(id); });
      c.on('close', () => { if (this.con.get(id) === c) this.gone(id); });
    }
  }
  gone(id) { const c = this.con.get(id); this.con.delete(id); this.rooms.delete(id); try { c?.close(); } catch {} if (![...this.con.keys()].some((k) => !this.rooms.has(k))) this.busy = false; this.emit(); }
  emit() { if (!this.closed) this.on.update([...this.rooms.values()].sort((a, b) => (a.code < b.code ? -1 : 1)), this.busy); }
  close() { this.closed = true; clearInterval(this.iv); clearInterval(this.pi); clearTimeout(this.bt); for (const c of this.con.values()) try { c.close(); } catch {} kill(this.peer, 0); }
}
