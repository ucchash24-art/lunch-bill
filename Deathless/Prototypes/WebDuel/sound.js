// All sound is synthesised here; nothing is recorded or downloaded.
let ac, bus, noise, amb, rainGain, beat = 0, nextBeat = 0, mood = 0;
export function wake() {
  if (ac) { ac.resume(); return; }
  try { ac = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' }); } catch { return; }
  bus = ac.createDynamicsCompressor(); const v = ac.createGain(); v.gain.value = .85; bus.connect(v).connect(ac.destination);
  noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const bed = (freq, type, vol) => { const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noise; s.loop = true; f.type = type; f.frequency.value = freq; g.gain.value = vol; s.connect(f).connect(g).connect(bus); s.start(); return g; };
  amb = bed(240, 'lowpass', .06); rainGain = bed(3200, 'highpass', 0);
}
export const sleep = () => ac?.suspend();
export const rain = on => rainGain?.gain.setTargetAtTime(on ? .035 : 0, ac.currentTime, .8);
export function tone(freq, len, vol, type = 'sine', to = freq, at = 0) { if (!ac) return; const t = ac.currentTime + at, o = ac.createOscillator(), a = ac.createGain(); o.type = type; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + len); a.gain.setValueAtTime(vol, t); a.gain.exponentialRampToValueAtTime(.0001, t + len); o.connect(a).connect(bus); o.start(t); o.stop(t + len); }
export function hiss(freq, len, vol, to = freq, q = 1, type = 'bandpass', at = 0) { if (!ac) return; const t = ac.currentTime + at, s = ac.createBufferSource(), f = ac.createBiquadFilter(), a = ac.createGain(); s.buffer = noise; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(to, t + len); a.gain.setValueAtTime(vol, t); a.gain.exponentialRampToValueAtTime(.0001, t + len); s.connect(f).connect(a).connect(bus); s.start(t, Math.random()); s.stop(t + len + .02); }
export const sfx = {
  perfect() { const k = 1 + Math.random() * .06; [[2100, 1.1, .22], [3170, .9, .16], [4630, .7, .12], [6240, .45, .08], [1240, .5, .12]].forEach(([f, l, v]) => tone(f * k, l, v, 'sine', f * k * .995)); hiss(5200, .06, .8, 2500, .6); tone(150, .18, .5, 'sine', 60); },
  good() { const k = 1 + Math.random() * .1; [[1480, .32, .16], [2290, .26, .12], [3510, .16, .08]].forEach(([f, l, v]) => tone(f * k, l, v)); hiss(3200, .07, .5, 1400, .8); },
  guard() { tone(210, .16, .4, 'triangle', 90); hiss(900, .09, .5, 400, .8); },
  hurt() { tone(130, .28, .8, 'sine', 42); hiss(700, .16, .8, 180, .7); },
  cut() { hiss(2600, .14, .6, 700, .9); tone(240, .14, .4, 'triangle', 70); },
  heavy() { hiss(1500, .3, .9, 200, .6); tone(110, .5, .9, 'sine', 30); },
  counter() { hiss(4200, .18, .8, 600, .9); tone(320, .2, .5, 'sawtooth', 60); tone(90, .3, .6, 'sine', 40); },
  swing(f = 700) { hiss(f, .16, .3, f * 3.4, 1.4); },
  glint(red) { tone(red ? 1500 : 3300, .16, red ? .16 : .07, 'sine', red ? 1450 : 3500); if (red) tone(1590, .2, .13, 'sine', 1500); },
  feint() { hiss(1500, .08, .2, 900, 2); },
  sealed() { [330, 392, 494].forEach((f, i) => tone(f, .7, .1, 'triangle', f, i * .05)); hiss(400, .8, .25, 1600, 1.5); },
  shatter() { [1800, 2300, 2900, 3700].forEach((f, i) => tone(f, .7, .13, 'triangle', f * .7, i * .025)); hiss(6000, .4, .8, 1500, .5); },
  broken() { tone(70, .9, .9, 'sine', 34); [900, 1340, 2020].forEach(f => tone(f, .8, .12, 'triangle', f * .6)); hiss(1800, .5, .6, 200, .6); },
  death() { tone(58, 1.6, 1, 'sine', 26); hiss(6000, .9, .7, 150, .5); [1760, 2640].forEach(f => tone(f, 2, .09, 'sine', f, .12)); },
  thunder() { hiss(260, 2.2, .9, 60, .4, 'lowpass', .25); tone(50, 1.8, .5, 'sine', 25, .3); },
  drum(at = 0, v = .55) { tone(92, .4, v, 'sine', 44, at); hiss(300, .05, v * .4, 120, .7, 'bandpass', at); },
  // Each cut in a flurry is a note higher; the finisher lands on a drum.
  link(n, hard) { const f = SCALE[Math.min(5, n)] * 2; tone(f, .32, .1, 'triangle', f); hiss(1100 + n * 260, .11, .34 + (hard ? .15 : 0), 5200, 1.1); if (n > 4) { sfx.drum(.02, .8); tone(f * 1.5, .6, .09, 'triangle', f * 1.5, .05); } },
  step() { hiss(500, .07, .12, 200, .7); }
};
// Drums and a plucked string, busier each phase.
const SCALE = [146.8, 155.6, 196, 220, 233.1, 293.7], PLUCK = [0, , 3, , , 2, , 1, 4, , 3, , , 1, , ,];
export const setMood = m => { mood = m; };
export function music(playing) {
  if (!ac || !playing || !mood) { nextBeat = 0; return; }
  if (!nextBeat || nextBeat < ac.currentTime - .5) nextBeat = ac.currentTime + .05;
  while (nextBeat < ac.currentTime + .12) {
    const at = nextBeat - ac.currentTime, i = beat++ % 16, bar = beat >> 4;
    if (i % 8 === 0) sfx.drum(at, .3); if (mood > 1 && (i === 3 || i === 6 || i === 14)) sfx.drum(at, .16); if (mood > 2 && i % 2) hiss(5000, .03, .06, 3000, 1, 'bandpass', at);
    const n = PLUCK[(i + (bar % 3) * 3) % 16]; if (n !== undefined && bar % 4 !== 3) { tone(SCALE[n] * (mood > 1 ? 1 : .5), .5, .07, 'sawtooth', SCALE[n] * (mood > 1 ? .99 : .497), at); tone(SCALE[n] * 2, .25, .04, 'triangle', SCALE[n] * 2, at); }
    nextBeat += 60 / (84 + mood * 14) / 4 * (mood > 2 ? 1 : 1.25);
  }
}
