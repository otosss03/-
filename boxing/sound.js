// 복싱 효과음 (전부 코드로 만든다)
let ac, out, nb, crowd;
export function initSound() {
  if (ac) { ac.resume(); return; } try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
  out = ac.createGain(); out.gain.value = 0.7; out.connect(ac.destination); nb = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const n = noise('bandpass', 480, 0.5); crowd = ac.createGain(); crowd.gain.value = 0.02; n.f.connect(crowd); crowd.connect(out); n.s.loop = true; n.s.start();
}
export function setVolume(v) { if (out) out.gain.value = v; }
function noise(type, f, q) { const s = ac.createBufferSource(); s.buffer = nb; const fl = ac.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; s.connect(fl); return { s, f: fl }; }
function env(node, v, a, d) { const g = ac.createGain(), t = ac.currentTime; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); node.connect(g); g.connect(out); return t + a + d; }
function tone(f, f2, v, d, type = 'sine') { const o = ac.createOscillator(), t = ac.currentTime; o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f2, t + d); const e = env(o, v, 0.002, d); o.start(); o.stop(e); }
function puff(type, f, q, v, a, d) { const n = noise(type, f, q); const e = env(n.f, v, a, d); n.s.start(0, Math.random()); n.s.stop(e); }
export function play(k, i = 1) {
  if (!ac || ac.state !== 'running') return; const g = Math.min(1, i);
  if (k === 'hit') { tone(150 - 50 * g, 48, 0.55 + 0.4 * g, 0.1 + 0.08 * g); puff('lowpass', 1500, 0.8, 0.45 + 0.4 * g, 0.001, 0.05 + 0.04 * g); if (g > 0.6) puff('bandpass', 2600, 1, 0.3, 0.001, 0.05); }
  else if (k === 'body') { tone(105, 42, 0.9, 0.17); puff('lowpass', 520, 0.8, 0.6, 0.001, 0.09); }
  else if (k === 'guard') { puff('lowpass', 900, 0.8, 0.4, 0.001, 0.06); tone(210, 130, 0.18, 0.06, 'triangle'); }
  else if (k === 'parry') { puff('bandpass', 2100, 1.5, 0.5, 0.001, 0.05); tone(520, 380, 0.14, 0.07, 'triangle'); }
  else if (k === 'swing') puff('bandpass', 700 + 500 * g, 0.9, 0.07 + 0.07 * g, 0.04, 0.12);
  else if (k === 'step') puff('lowpass', 480, 0.8, 0.035, 0.002, 0.04);
  else if (k === 'fall') { tone(80, 34, 1, 0.35); puff('lowpass', 300, 0.7, 0.8, 0.002, 0.25); }
  else if (k === 'count') tone(660, 640, 0.16, 0.12, 'triangle');
  else if (k === 'bell') for (let n = 0; n < i; n++) setTimeout(() => { for (const [f, v] of [[830, 0.3], [1662, 0.16], [2480, 0.1], [3390, 0.05]]) tone(f, f * 0.998, v, 1.3); }, n * 230);
  else if (k === 'cheer') { const t = ac.currentTime; puff('bandpass', 850, 0.4, 0.32 * g, 0.2, 1.7); puff('bandpass', 1600, 0.6, 0.15 * g, 0.25, 1.3); crowd.gain.setTargetAtTime(0.06, t, 0.2); crowd.gain.setTargetAtTime(0.02, t + 1.6, 0.9); }
}
