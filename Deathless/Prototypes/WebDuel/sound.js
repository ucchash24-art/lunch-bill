// All sound is synthesised here; nothing is recorded or downloaded.
// Heavy hits are built once, sample by sample, in layers: a crack for the first instant, a body
// that is driven hard enough to be heard on a phone's small speaker, a sub drop for headphones,
// and a tail in the room. Music and wind get out of their way.
let ac, bus, soft, duckGain, room, noise, rainGain, beat = 0, nextBeat = 0, mood = 0;
const SR = 48000, raw = {}, bank = {}, exp = Math.exp, sin = Math.sin, TAU = Math.PI * 2, rnd = () => Math.random() * 2 - 1;
const make = (len, f) => { const d = new Float32Array(len * SR | 0); f(d); let p = 0; for (const v of d) p = Math.max(p, Math.abs(v)); const e = Math.min(d.length, 480); for (let i = 0; i < d.length; i++) d[i] *= .98 / p * (i > d.length - e ? (d.length - i) / e : 1); return d; };
// weight 0 to 1: a cut, up to a blow that ends the exchange
const blow = weight => make(.45 + weight * .9, d => {
  const top = 230 - weight * 60, low = 62 - weight * 24, k = 1 + Math.random() * .08; let sub = 0, knock = 0, lp = 0, lp2 = 0, last = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / SR, n = rnd(), hp = n - last; last = n; sub += TAU * (low + (top - low) * exp(-t * (26 - weight * 12))) * k / SR; knock += TAU * (190 + 620 * exp(-t * 60)) * k / SR; lp += (n - lp) * .22; lp2 += (n - lp2) * .035;
    const body = Math.tanh(sin(sub) * (2.6 + weight * 2.4)) * exp(-t * (9 - weight * 5.6)), punch = Math.tanh(sin(knock) * 2.2) * exp(-t * 24), crack = hp * exp(-t * 190) * 1.1, crunch = Math.tanh(lp * 5) * exp(-t * (30 - weight * 12)), tail = lp2 * 3.4 * exp(-t * (6 - weight * 3.4)) * weight;
    d[i] = Math.tanh((body * (.8 + weight * .3) + punch * .75 + crack + crunch * .8 + tail) * 1.25);
  } });
// A blade through cloth: a tearing burst that falls in pitch
const slice = () => make(.3, d => { let a = 0, b = 0, ph = 0; for (let i = 0; i < d.length; i++) { const t = i / SR, f = .55 * exp(-t * 11) + .06; const n = rnd() * (.55 + .45 * Math.sign(sin(t * TAU * (150 - t * 250)))); a += (n - a) * f; b += (a - b) * f * .5; ph += TAU * (2600 * exp(-t * 14) + 420) / SR; d[i] = (a - b) * Math.min(1, t * 900) * exp(-t * 15) * 2.4 + sin(ph) * .22 * exp(-t * 34); } });
// Steel on steel: uneven partials that beat against each other, with a hard strike in front
const clang = (base, len, bite) => make(len, d => { const P = [[1, 1, 2.6], [1.483, .8, 3.2], [2.006, .55, 3.8], [2.741, .75, 4.6], [3.76, .5, 6], [5.17, .42, 8], [6.83, .3, 11], [1.007, .7, 2.5], [2.752, .5, 4.4]].map(([r, v, k]) => [TAU * base * r * (1 + rnd() * .012) / SR, v, k * 1.7 / len, Math.random() * 6]); let last = 0, ph = 0; for (let i = 0; i < d.length; i++) { const t = i / SR, n = rnd(), hp = n - last; last = n; let v = 0; for (const [w, a, k, p] of P) v += sin(i * w + p) * a * exp(-t * k); ph += TAU * (120 + 420 * exp(-t * 50)) / SR; d[i] = Math.tanh(v * .42 + hp * exp(-t * 240) * 1.2 + Math.tanh(sin(ph) * 3) * exp(-t * 17) * bite); } });
// Air moving: no edge at the front, so a swing is light and the hit is not
const air = (len, lo, hi, peak) => make(len, d => { let a = 0, b = 0, c = 0; for (let i = 0; i < d.length; i++) { const u = i / d.length, e = u < peak ? (u / peak) ** 2 : ((1 - u) / (1 - peak)) ** 1.8, f = Math.min(.9, TAU * (lo + (hi - lo) * e) / SR), n = rnd(); a += f * b; const h = n - a - b * .55; b += f * h; c = b; d[i] = c * e; } });
const suck = () => make(.4, d => { let a = 0, ph = 0; for (let i = 0; i < d.length; i++) { const u = i / d.length; a += (rnd() - a) * (.02 + .3 * u * u); ph += TAU * (70 + 190 * u * u) / SR; d[i] = (a * 1.6 + sin(ph) * .5) * u ** 2.4; } });
const RECIPES = { cut: [3, () => blow(.12)], hit: [3, () => blow(.42)], slam: [2, () => blow(.72)], boom: [2, () => blow(1)], slice: [3, slice], clang: [3, () => clang(860, .95, .8)], ring: [2, () => clang(1240, 1.7, 1)], clank: [2, () => clang(430, .4, 1.1)], air: [3, () => air(.34, 260, 2300, .34)], gust: [2, () => air(.55, 150, 1300, .3)], suck: [1, suck] };
const jobs = Object.entries(RECIPES).flatMap(([k, [n, f]]) => Array.from({ length: n }, () => () => (raw[k] ||= []).push(f()))), forge = () => { if (jobs.length) { jobs.shift()(); setTimeout(forge, 8); } }; setTimeout(forge, 300);
export function wake(given) {
  if (ac && !given) { ac.resume(); return; }
  try { ac = given || new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' }); } catch { return; }
  while (jobs.length) jobs.shift()();
  // Only true peaks are held back, so a loud hit is really louder than a quiet one.
  const lim = ac.createDynamicsCompressor(); lim.threshold.value = -5; lim.knee.value = 3; lim.ratio.value = 20; lim.attack.value = .002; lim.release.value = .09; const clip = ac.createWaveShaper(); clip.curve = Float32Array.from({ length: 1025 }, (_, i) => { const x = (i - 512) / 512, a = Math.abs(x); return Math.sign(x) * (a < .7 ? a : .7 + .2 * Math.tanh((a - .7) / .2)); }); lim.connect(clip).connect(ac.destination);
  bus = ac.createGain(); bus.gain.value = .8; bus.connect(lim); duckGain = ac.createGain(); duckGain.connect(lim); soft = ac.createGain(); soft.gain.value = .6; soft.connect(duckGain);
  room = ac.createConvolver(); const HZ = ac.sampleRate, ir = ac.createBuffer(2, HZ * 1.3 | 0, HZ); /* the echo must match the device's own rate */ for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); let a = 0; for (let i = 0; i < d.length; i++) { const t = i / HZ; a += (rnd() - a) * (.5 * exp(-t * 3) + .05); d[i] = a * exp(-t * 5) * (t < .012 ? 0 : 1); } } room.buffer = ir; const wet = ac.createGain(); wet.gain.value = .5; room.connect(wet).connect(bus);
  for (const k in raw) bank[k] = raw[k].map(d => { const b = ac.createBuffer(1, d.length, SR); b.copyToChannel(d, 0); return b; });
  noise = ac.createBuffer(1, SR * 2, SR); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = rnd();
  const bed = (freq, type, vol) => { const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noise; s.loop = true; f.type = type; f.frequency.value = freq; g.gain.value = vol; s.connect(f).connect(g).connect(soft); s.start(); return g; };
  bed(240, 'lowpass', .09); rainGain = bed(3200, 'highpass', 0);
}
export const sleep = () => ac?.suspend();
export const rain = on => rainGain?.gain.setTargetAtTime(on ? .05 : 0, ac.currentTime, .8);
export function tone(freq, len, vol, type = 'sine', to = freq, at = 0, out = bus) { if (!ac) return; const t = ac.currentTime + at, o = ac.createOscillator(), a = ac.createGain(); o.type = type; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + len); a.gain.setValueAtTime(vol, t); a.gain.exponentialRampToValueAtTime(.0001, t + len); o.connect(a).connect(out); o.start(t); o.stop(t + len); }
export function hiss(freq, len, vol, to = freq, q = 1, type = 'bandpass', at = 0, out = bus) { if (!ac) return; const t = ac.currentTime + at, s = ac.createBufferSource(), f = ac.createBiquadFilter(), a = ac.createGain(); s.buffer = noise; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(to, t + len); a.gain.setValueAtTime(vol, t); a.gain.exponentialRampToValueAtTime(.0001, t + len); s.connect(f).connect(a).connect(out); s.start(t, Math.random()); s.stop(t + len + .02); }
// Never the same take twice running, never at quite the same pitch.
const lastTake = {};
function play(name, vol = 1, rate = 1, wet = 0, at = 0) { if (!ac || !bank[name]) return; const L = bank[name]; let i = Math.random() * L.length | 0; if (L.length > 1 && i === lastTake[name]) i = (i + 1) % L.length; lastTake[name] = i; const s = ac.createBufferSource(), g = ac.createGain(), t = ac.currentTime + at; s.buffer = L[i]; s.playbackRate.value = rate * (.96 + Math.random() * .08); g.gain.value = vol * (.93 + Math.random() * .07); s.connect(g).connect(bus); if (wet) { const w = ac.createGain(); w.gain.value = wet; g.connect(w).connect(room); } s.start(t); return { s, g }; }
// Music and wind drop away, then drift back.
function duck(to, hold, back = .35) { if (!ac) return; const p = duckGain.gain, t = ac.currentTime; p.cancelScheduledValues(t); p.setTargetAtTime(to, t, .012); p.setTargetAtTime(1, t + hold, back); }
export const sfx = {
  // How hard a cut lands: 0 a quick cut, 1 a strong one, 2 the opening blow, 3 the finisher
  hit(level) { const L = Math.min(3, level); play(['cut', 'hit', 'slam', 'boom'][L], [.62, .78, .92, 1.1][L], 1, [.05, .1, .25, .5][L]); play('slice', [.5, .5, .55, .6][L], [1.12, 1, .9, .78][L], .1); if (L > 1) play('clang', L > 2 ? .4 : .22, .7, .3); duck([.7, .5, .3, .12][L], [.05, .09, .18, .45][L]); },
  blocked(level) { play('clank', .38 + level * .14, 1.1 - level * .1, .15); if (level > 1) { play('hit', .6, .9, .2); duck(.4, .15); } },
  perfect() { play('ring', .85, 1, .5); play('slam', .7, 1.12, .3); duck(.18, .3); },
  good() { play('clang', .6, 1.08, .2); play('cut', .4, 1.1); duck(.55, .08); },
  guard() { play('clank', .7, .8, .1); play('cut', .55, .8); duck(.5, .1); },
  hurt() { play('slam', .95, .82, .2); play('slice', .6, .7); duck(.15, .4, .6); },
  // The world holds its breath for as long as the finisher takes to fall
  breath(len) { play('suck', .55, .4 / Math.max(.08, len)); duck(.06, len + .02); },
  swing(f = 700) { play('air', .26, f / 700, .04); }, gust(v = .4) { play('gust', v, 1, .12); },
  glint(red) { tone(red ? 1500 : 3300, .16, red ? .2 : .1, 'sine', red ? 1450 : 3500); if (red) tone(1590, .2, .16, 'sine', 1500); },
  feint() { hiss(1500, .08, .2, 900, 2); },
  sealed() { [330, 392, 494].forEach((f, i) => tone(f, .7, .1, 'triangle', f, i * .05)); hiss(400, .8, .25, 1600, 1.5); },
  shatter() { [1800, 2300, 2900, 3700].forEach((f, i) => tone(f, .7, .13, 'triangle', f * .7, i * .025)); hiss(6000, .4, .5, 1500, .5); play('boom', .9, 1.1, .4); duck(.12, .4); },
  broken() { play('boom', 1, .85, .6); [900, 1340, 2020].forEach(f => tone(f, .8, .1, 'triangle', f * .6)); duck(.08, .7, .7); },
  death() { play('boom', 1.15, .7, .8); play('slice', .8, .6, .4); play('ring', .4, .55, .7, .05); duck(.03, 1.3, 1); },
  thunder() { hiss(260, 2.2, .7, 60, .4, 'lowpass', .25); tone(50, 1.8, .4, 'sine', 25, .3); },
  drum(at = 0, v = .55, out = bus) { tone(92, .4, v, 'sine', 44, at, out); tone(184, .14, v * .4, 'triangle', 90, at, out); hiss(300, .05, v * .4, 120, .7, 'bandpass', at, out); },
  // Each cut in a flurry is a note higher, under the sound of the blade.
  link(n, hard) { const f = SCALE[Math.min(5, n)] * 2; tone(f, .32, .055, 'triangle', f); play('air', .3 + (hard ? .12 : 0), .9 + n * .09, .05); },
  step() { play('air', .34, 1.25, .1); play('cut', .16, .62); }
};
// Drums and a plucked string, busier each phase.
const SCALE = [146.8, 155.6, 196, 220, 233.1, 293.7], PLUCK = [0, , 3, , , 2, , 1, 4, , 3, , , 1, , ,];
export const setMood = m => { mood = m; };
export function music(playing) {
  if (!ac || !playing || !mood) { nextBeat = 0; return; }
  if (!nextBeat || nextBeat < ac.currentTime - .5) nextBeat = ac.currentTime + .05;
  while (nextBeat < ac.currentTime + .12) {
    const at = nextBeat - ac.currentTime, i = beat++ % 16, bar = beat >> 4;
    if (i % 8 === 0) sfx.drum(at, .45, soft); if (mood > 1 && (i === 3 || i === 6 || i === 14)) sfx.drum(at, .26, soft); if (mood > 2 && i % 2) hiss(5000, .03, .06, 3000, 1, 'bandpass', at, soft);
    const n = PLUCK[(i + (bar % 3) * 3) % 16]; if (n !== undefined && bar % 4 !== 3) { tone(SCALE[n] * (mood > 1 ? 1 : .5), .5, .07, 'sawtooth', SCALE[n] * (mood > 1 ? .99 : .497), at, soft); tone(SCALE[n] * 2, .25, .04, 'triangle', SCALE[n] * 2, at, soft); }
    nextBeat += 60 / (84 + mood * 14) / 4 * (mood > 2 ? 1 : 1.25);
  }
}
