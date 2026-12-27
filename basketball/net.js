// 1대1 접속: 두 브라우저를 WebRTC로 직접 연결한다 (PeerJS 공개 서버는 처음 연결할 때만 사용)
const PREFIX = 'hyeonhwang-hoops-';
const opts = () => window.__PEER_OPTS || {};
function load() {
  return window.Peer ? Promise.resolve() : new Promise((ok, no) => { const s = document.createElement('script'); s.src = new URL('./vendor/peerjs.min.js', import.meta.url); s.onload = ok; s.onerror = () => no(new Error('load')); document.head.append(s); });
}
export function newCode() { const a = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', r = crypto.getRandomValues(new Uint8Array(6)); return [...r].map((v) => a[v % a.length]).join(''); }

export class Link {
  constructor(on) { this.on = on; this.conn = null; this.rtt = 0.06; this.last = 0; this.closed = false; }
  async host(code) {
    await load(); if (this.closed) return;
    const p = (this.peer = new window.Peer(PREFIX + code, opts()));
    this.to = setTimeout(() => this.err({ type: 'network' }), 15000);
    p.on('open', () => { clearTimeout(this.to); this.on.ready?.(); });
    p.on('connection', (c) => { if (this.conn) { c.on('open', () => { c.send({ t: 'full' }); setTimeout(() => c.close(), 400); }); return; } this.use(c); });
    p.on('disconnected', () => { if (!this.closed && !p.destroyed) setTimeout(() => { try { p.reconnect(); } catch {} }, 1500); });
    p.on('error', (e) => this.err(e));
  }
  async join(code) {
    await load(); if (this.closed) return;
    const p = (this.peer = new window.Peer(undefined, opts()));
    p.on('open', () => { this.use(p.connect(PREFIX + code, { reliable: true, serialization: 'json' })); });
    p.on('error', (e) => this.err(e));
    this.to = setTimeout(() => { if (!this.open) this.err({ type: 'timeout' }); }, 20000);
  }
  err(e) { if (this.closed || (this.open && e.type !== 'webrtc')) return; this.on.error?.(e.type || 'unknown'); }
  use(c) {
    this.conn = c;
    c.on('open', () => {
      if (this.closed) return; clearTimeout(this.to); this.open = true; this.last = performance.now(); this.on.open?.();
      this.iv = setInterval(() => { this.send({ t: 'ping', a: performance.now() }); if (performance.now() - this.last > 9000) this.drop(); }, 1000);
    });
    c.on('data', (d) => {
      if (this.closed || !d || typeof d !== 'object') return; this.last = performance.now();
      if (d.t === 'ping') this.send({ t: 'pong', a: d.a });
      else if (d.t === 'pong') { const r = (performance.now() - d.a) / 1000; if (r >= 0 && r < 3) this.rtt += (r - this.rtt) * 0.3; }
      else if (d.t === 'bye') this.drop(); else this.on.data?.(d);
    });
    c.on('close', () => this.drop());
  }
  send(d) { try { if (this.conn?.open) this.conn.send(d); } catch {} }
  drop() { if (this.closed) return; const was = this.open; this.close(); if (was) this.on.left?.(); }
  close() { if (this.closed) return; this.send({ t: 'bye' }); this.closed = true; clearInterval(this.iv); clearTimeout(this.to); const p = this.peer; setTimeout(() => { try { p?.destroy(); } catch {} }, 150); }
}
