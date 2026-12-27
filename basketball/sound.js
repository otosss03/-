// 효과음은 전부 코드로 만든다 (음원 파일 없음)
let ac, out, noiseBuf, crowd;
export function initSound() {
  if (ac) { ac.resume(); return; }
  try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
  out = ac.createGain(); out.gain.value = 0.7; out.connect(ac.destination);
  noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const n = noise('bandpass', 520, 0.5); crowd = ac.createGain(); crowd.gain.value = 0.022; n.f.connect(crowd); crowd.connect(out); n.s.loop = true; n.s.start();
}
export function setVolume(v) { if (out) out.gain.value = v; }
function noise(type, f, q) { const s = ac.createBufferSource(); s.buffer = noiseBuf; const fl = ac.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; s.connect(fl); return { s, f: fl }; }
function env(node, v, a, d) { const g = ac.createGain(), t = ac.currentTime; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); node.connect(g); g.connect(out); return t + a + d; }
function tone(f, f2, v, d, type = 'sine') { const o = ac.createOscillator(), t = ac.currentTime; o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f2, t + d); const e = env(o, v, 0.003, d); o.start(); o.stop(e); }
function puff(type, f, q, v, a, d) { const n = noise(type, f, q); const e = env(n.f, v, a, d); n.s.start(0, Math.random()); n.s.stop(e); }
export function play(k, i = 1) {
  if (!ac || ac.state !== 'running') return;
  const g = Math.min(1, i / 6);
  if (k === 'floor') { tone(150, 62, 0.75 * g + 0.05, 0.13); puff('lowpass', 900, 0.7, 0.28 * g, 0.002, 0.05); }
  else if (k === 'rim') { for (const f of [418, 667, 1130, 1710]) tone(f, f * 0.99, (0.16 * g + 0.02) * (420 / f) ** 0.5, 0.34, 'triangle'); puff('bandpass', 1800, 1, 0.16 * g, 0.001, 0.05); }
  else if (k === 'board') { tone(205, 120, 0.55 * g + 0.05, 0.16, 'triangle'); puff('bandpass', 700, 1.2, 0.3 * g, 0.001, 0.09); }
  else if (k === 'pad') tone(100, 60, 0.4 * g, 0.12);
  else if (k === 'net') { puff('bandpass', 3400, 0.8, 0.5, 0.03, 0.24); }
  else if (k === 'dunk') { tone(95, 40, 0.9, 0.3); play('rim', 7); }
  else if (k === 'step') puff('lowpass', 420, 0.8, 0.05, 0.002, 0.05);
  else if (k === 'squeak') tone(2300 + Math.random() * 500, 2700, 0.03, 0.07, 'triangle');
  else if (k === 'throw') puff('bandpass', 1200, 0.7, 0.09, 0.02, 0.1);
  else if (k === 'catch') { puff('lowpass', 700, 1, 0.3, 0.001, 0.06); tone(180, 110, 0.18, 0.06); }
  else if (k === 'buzz') { tone(233, 231, 0.16, 0.8, 'sawtooth'); tone(311, 309, 0.12, 0.8, 'sawtooth'); }
  else if (k === 'cheer') { const t = ac.currentTime; puff('bandpass', 900, 0.4, 0.3 * i, 0.25, 1.9); puff('bandpass', 1700, 0.6, 0.14 * i, 0.3, 1.5); crowd.gain.setTargetAtTime(0.06, t, 0.2); crowd.gain.setTargetAtTime(0.022, t + 2, 0.9); }
}
