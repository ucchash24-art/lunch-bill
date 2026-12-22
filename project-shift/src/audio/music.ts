const hz = (m: number) => 440 * 2 ** ((m - 69) / 12);
/** Four chords, eight bars. Both worlds share tempo and harmony, so crossing over never breaks the groove: only the players change. */
const CHORDS = [[45, 57, 60, 64], [41, 57, 60, 65], [48, 55, 60, 64], [43, 55, 59, 62]];
const LEAD = [76, 0, 0, 74, 0, 0, 72, 0, 74, 0, 76, 0, 0, 0, 69, 0, 72, 0, 0, 71, 0, 0, 69, 0, 67, 0, 0, 69, 0, 0, 0, 0, 76, 0, 0, 79, 0, 0, 76, 0, 74, 0, 72, 0, 0, 0, 72, 0, 74, 0, 0, 76, 0, 0, 74, 0, 71, 0, 0, 67, 0, 0, 0, 0];
const BPM = 122, STEP = 60 / BPM / 4;

/** Present: warm synthwave, open hats, a singing lead. Echo: the same bar lines with a distorted bass and glassy arpeggio. */
export class Music {
  private next = 0; private i = 0; private day: GainNode; private night: GainNode; private both: GainNode; private echo: DelayNode; private bassN: WaveShaperNode; private pump: GainNode; private heat = 0.3; private dim = 0;
  constructor(private c: AudioContext, out: AudioNode, private noise: AudioBuffer) {
    const g = (v: number, to: AudioNode) => { const n = c.createGain(); n.gain.value = v; n.connect(to); return n; }; this.both = g(0.8, out); this.pump = g(1, this.both); this.day = g(1, this.pump); this.night = g(0, this.pump);
    this.echo = c.createDelay(1); this.echo.delayTime.value = STEP * 3; const fb = g(0.36, this.echo), lp = c.createBiquadFilter(); lp.frequency.value = 3200; this.echo.connect(lp).connect(fb); g(0.4, out).gain.value = 0.4; const wet = g(0.42, this.both); lp.connect(wet);
    this.bassN = c.createWaveShaper(); const a = new Float32Array(512); for (let i = 0; i < 512; i++) a[i] = Math.tanh(((i / 511) * 2 - 1) * 5); this.bassN.curve = a; g(0.34, this.night); const bg = g(0.36, this.night); this.bassN.connect(bg);
  }
  private note(type: OscillatorType, m: number, t: number, d: number, v: number, cut: number, to: AudioNode, det = 0, send = 0, q = 2) { const c = this.c, o = c.createOscillator(), g = c.createGain(), f = c.createBiquadFilter(); o.type = type; o.frequency.value = hz(m); o.detune.value = det; f.type = 'lowpass'; f.Q.value = q; f.frequency.setValueAtTime(cut, t); f.frequency.exponentialRampToValueAtTime(Math.max(120, cut * 0.28), t + d); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.006); g.gain.setTargetAtTime(0, t + d * 0.6, d * 0.18); o.connect(f).connect(g).connect(to); if (send) { const s = c.createGain(); s.gain.value = send; g.connect(s).connect(this.echo); } o.start(t); o.stop(t + d * 1.8); }
  private hit(f: number, type: BiquadFilterType, t: number, d: number, v: number, to: AudioNode) { const c = this.c, s = c.createBufferSource(), g = c.createGain(), q = c.createBiquadFilter(); s.buffer = this.noise; q.type = type; q.frequency.value = f; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0008, t + d); s.connect(q).connect(g).connect(to); s.start(t, Math.random()); s.stop(t + d + 0.02); }
  private kick(t: number, v: number) { const c = this.c, o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(155, t); o.frequency.exponentialRampToValueAtTime(43, t + 0.09); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.26); o.connect(g).connect(this.both); o.start(t); o.stop(t + 0.3); this.pump.gain.setValueAtTime(0.5, t); this.pump.gain.linearRampToValueAtTime(1, t + STEP * 2.6); }
  frame(dim: number, heat: number) {
    const now = this.c.currentTime; this.heat += (heat - this.heat) * 0.02; if (dim !== this.dim) { this.dim = dim; this.day.gain.setTargetAtTime(dim ? 0 : 1, now, 0.03); this.night.gain.setTargetAtTime(dim ? 1 : 0, now, 0.03); }
    if (this.next < now - 0.3) { this.next = now + 0.06; } while (this.next < now + 0.22) { this.step(this.i, this.next); this.i = (this.i + 1) % 256; this.next += STEP; }
  }
  private step(i: number, t: number) {
    const H = this.heat, bar = Math.floor(i / 16), s = i % 16, ch = CHORDS[Math.floor(bar / 2) % 4], full = H > 0.4, part = Math.floor(bar / 8) % 2;
    if (full ? s % 4 === 0 : s === 0 || s === 8) this.kick(t, full ? 0.85 : 0.5); if (full && s % 8 === 4) { this.hit(1700, 'bandpass', t, 0.2, 0.5, this.both); this.hit(5200, 'highpass', t, 0.12, 0.2, this.both); }
    // Present
    if (s % 4 === 2) this.note('sawtooth', ch[0] - 12 + 12 * (s % 8 === 6 ? 1 : 0), t, STEP * 1.7, 0.42, 620 + 500 * H, this.day); else if (full && s % 2 === 0) this.note('sawtooth', ch[0] - 12, t, STEP * 1.2, 0.3, 420 + 400 * H, this.day);
    if (full && s % 4 === 2) this.hit(7800, 'highpass', t, 0.09, 0.13, this.day); if (full && H > 0.55 && s % 2) this.hit(9500, 'highpass', t, 0.03, 0.07, this.both);
    if (s === 0 && bar % 2 === 0) for (const n of ch.slice(1)) for (const d of [-9, 8]) this.note('sawtooth', n, t, STEP * 30, 0.055, 900 + 900 * H, this.day, d, 0.15, 0.7);
    if (s % 8 === 3 || s % 8 === 6) for (const n of ch.slice(1)) this.note('square', n + 12, t, STEP * 1.1, 0.038, 2200, this.day, 0, 0.5);
    const l = LEAD[i % 64]; if (l && (full || part)) { this.note('sawtooth', l, t, STEP * 3, part ? 0.12 : 0.07, 2600, this.day, 6, 0.6); this.note('sawtooth', l, t, STEP * 3, part ? 0.1 : 0.05, 2600, this.day, -7, 0.4); }
    // Echo
    const pat = [1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 1]; if (pat[s]) this.note('sawtooth', ch[0] - 12, t, STEP * 0.95, 0.4, 260 + 1500 * (0.5 + 0.5 * Math.sin(i * 0.098)) * (0.4 + H), this.bassN, 0, 0, 9);
    const arp = [ch[1], ch[2], ch[3], ch[2] + 12, ch[3] + 12, ch[1] + 12, ch[2] + 12, ch[3]][(i * 3) % 8]; this.note('triangle', arp + 12, t, STEP * 1.1, 0.12, 5200, this.night, 0, 0.55); if (s % 4 === 2) this.hit(6200, 'bandpass', t, 0.16, 0.16, this.night); if (s === 0 && bar % 2 === 0) for (const n of [ch[1] - 12, ch[2], ch[3]]) this.note('sawtooth', n, t, STEP * 28, 0.05, 700, this.night, 12, 0.2, 3);
  }
}
