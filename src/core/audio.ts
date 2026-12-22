/** All sound is synthesised with Web Audio: no samples, no licences. */
type Theme = 'menu' | 'ride' | 'kraken' | 'leviathan' | 'stormking' | 'abyss';
interface Song { bpm: number; root: number; chords: number[][]; bass: number[]; drums: number; lead: number[]; dark: number }
const SONGS: Record<Theme, Song> = {
  menu: { bpm: 74, root: 38, chords: [[0, 7, 12, 16], [-4, 3, 8, 15], [-2, 5, 10, 14], [0, 7, 10, 15]], bass: [], drums: 0, lead: [], dark: 0.5 },
  ride: { bpm: 118, root: 38, chords: [[0, 7, 12, 15], [-4, 3, 12, 15], [3, 10, 15, 19], [-2, 5, 14, 17]], bass: [0, -1, 0, 0, -1, 0, 0, -1], drums: 1, lead: [24, -1, 27, 31, -1, 29, 27, -1], dark: 0.8 },
  kraken: { bpm: 104, root: 33, chords: [[0, 7, 12, 13], [1, 8, 13, 17], [0, 7, 12, 15], [-2, 5, 10, 13]], bass: [0, 0, -1, 0, 1, -1, 0, 0], drums: 2, lead: [24, 25, -1, 24, -1, 20, 19, -1], dark: 1 },
  leviathan: { bpm: 140, root: 35, chords: [[0, 7, 12, 15], [3, 10, 15, 18], [-4, 3, 8, 12], [-2, 5, 10, 14]], bass: [0, 0, 0, -1, 0, 0, 3, 5], drums: 2, lead: [24, 27, 31, 27, 34, 31, 27, 26], dark: 1 },
  stormking: { bpm: 126, root: 36, chords: [[0, 7, 12, 16], [-2, 5, 10, 14], [-4, 3, 8, 12], [-5, 2, 7, 11]], bass: [0, -1, 0, 0, -1, 0, -1, 0], drums: 3, lead: [31, -1, 28, -1, 24, 26, 28, -1], dark: 1.1 },
  abyss: { bpm: 96, root: 30, chords: [[0, 6, 12, 13], [1, 7, 13, 18], [-1, 6, 11, 17], [0, 6, 13, 15]], bass: [0, 0, 1, 0, -1, 6, 0, -1], drums: 3, lead: [24, 30, -1, 25, 31, -1, 24, 36], dark: 0.9 },
};
const hz = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

export class Audio {
  private ctx: AudioContext | null = null; private noise!: AudioBuffer;
  private master!: GainNode; private sfx!: GainNode; private music!: GainNode; private echo!: GainNode;
  private sea!: { g: GainNode; f: BiquadFilterNode }; private roarBed!: { g: GainNode; f: BiquadFilterNode }; private carve!: { g: GainNode; f: BiquadFilterNode }; private wind!: { g: GainNode; f: BiquadFilterNode };
  private theme: Theme = 'menu'; private step = 0; private next = 0; intensity = 0.5;
  private vol = { music: 0.7, sfx: 0.9 };

  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') void this.ctx.resume(); return; }
    try { this.ctx = new AudioContext({ latencyHint: 'interactive' }); } catch { return; }
    const c = this.ctx, len = c.sampleRate * 3; this.noise = c.createBuffer(1, len, c.sampleRate);
    const d = this.noise.getChannelData(0); let b = 0; for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; b = b * 0.97 + w * 0.03; d[i] = w * 0.35 + b * 3; }
    const lim = c.createDynamicsCompressor(); lim.threshold.value = -14; lim.ratio.value = 6; lim.connect(c.destination);
    const gain = (v: number, to: AudioNode) => { const g = c.createGain(); g.gain.value = v; g.connect(to); return g; };
    this.master = gain(0.9, lim); this.sfx = gain(this.vol.sfx, this.master); this.music = gain(this.vol.music * 0.5, this.master);
    this.echo = gain(0.35, this.music); const del = c.createDelay(1), fb = gain(0.42, del), lp = c.createBiquadFilter(); del.delayTime.value = 0.38; lp.frequency.value = 1800; this.echo.disconnect(); this.echo.connect(del); del.connect(lp); lp.connect(fb); lp.connect(this.music);
    const bed = (type: BiquadFilterType, freq: number, q: number) => { const s = c.createBufferSource(); s.buffer = this.noise; s.loop = true; const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; const g = gain(0, this.sfx); s.connect(f); f.connect(g); s.start(0, Math.random() * 2); return { g, f }; };
    this.sea = bed('lowpass', 700, 0.4); this.roarBed = bed('lowpass', 130, 0.9); this.carve = bed('bandpass', 2600, 0.7); this.wind = bed('bandpass', 900, 1.2);
    this.next = c.currentTime + 0.1;
  }
  setVolumes(music: number, sfx: number) { this.vol = { music, sfx }; if (this.ctx) { this.music.gain.setTargetAtTime(music * 0.5, this.ctx.currentTime, 0.05); this.sfx.gain.setTargetAtTime(sfx, this.ctx.currentTime, 0.05); } }
  suspend(on: boolean) { if (this.ctx) void (on ? this.ctx.suspend() : this.ctx.resume()); }
  play(theme: Theme) { if (theme === this.theme) return; this.theme = theme; this.step = 0; if (this.ctx) this.next = Math.max(this.next, this.ctx.currentTime + 0.05); }

  /** Per-frame mix of the continuous layers */
  update(o: { speed: number; threat: number; carve: number; air: boolean; barrel: number; under: boolean; quiet: boolean; loom?: number }) {
    if (!this.ctx) return; const t = this.ctx.currentTime, set = (p: AudioParam, v: number) => p.setTargetAtTime(v, t, 0.09);
    const q = o.quiet ? 0.5 : 1, mud = o.under ? 0.25 : 1;
    set(this.sea.g.gain, (0.17 + o.barrel * 0.16) * q); set(this.sea.f.frequency, (450 + o.speed * 14 + o.barrel * 500) * mud);
    set(this.roarBed.g.gain, (0.3 + o.threat * 1.1 + o.barrel * 0.5 + (o.loom ?? 0) ** 2 * 1.3) * q); set(this.roarBed.f.frequency, 95 + o.threat * 120 + (o.loom ?? 0) * 190);
    set(this.carve.g.gain, o.air || o.under || o.quiet ? 0 : 0.02 + Math.abs(o.carve) * 0.13); set(this.carve.f.frequency, 1900 + Math.abs(o.carve) * 1900);
    set(this.wind.g.gain, (o.air ? 0.2 : 0.03) + Math.max(0, o.speed - 40) * 0.004); set(this.wind.f.frequency, 600 + o.speed * 12);
    this.schedule();
  }
  private env(g: AudioParam, t: number, a: number, peak: number, d: number) { g.setValueAtTime(0.0001, t); g.linearRampToValueAtTime(peak, t + a); g.exponentialRampToValueAtTime(0.0001, t + a + d); }
  private tone(type: OscillatorType, f0: number, f1: number, t: number, a: number, d: number, vol: number, out: AudioNode, cutoff = 0) {
    const c = this.ctx!, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + a + d);
    this.env(g.gain, t, a, vol, d); if (cutoff) { const f = c.createBiquadFilter(); f.frequency.setValueAtTime(cutoff, t); f.frequency.exponentialRampToValueAtTime(Math.max(80, cutoff * 0.3), t + a + d); o.connect(f); f.connect(g); } else o.connect(g);
    g.connect(out); o.start(t); o.stop(t + a + d + 0.05); return o;
  }
  private hiss(type: BiquadFilterType, f0: number, f1: number, t: number, a: number, d: number, vol: number, out: AudioNode, q = 0.8) {
    const c = this.ctx!, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + a + d);
    this.env(g.gain, t, a, vol, d); s.connect(f); f.connect(g); g.connect(out); s.start(t, Math.random() * 2, a + d + 0.1);
  }
  fx(name: 'jump' | 'land' | 'trick' | 'pearl' | 'near' | 'boost' | 'stumble' | 'crash' | 'special' | 'ready' | 'slam' | 'zap' | 'warn' | 'dive' | 'ui' | 'hit' | 'win' | 'smash', v = 1) {
    if (!this.ctx) return; const t = this.ctx.currentTime + 0.001, o = this.sfx;
    switch (name) {
      case 'jump': this.hiss('bandpass', 700, 2600, t, 0.02, 0.32, 0.4, o); break;
      case 'land': this.hiss('lowpass', 2600, 300, t, 0.01, 0.35 + v * 0.3, 0.35 + v * 0.35, o); this.tone('sine', 110, 42, t, 0.005, 0.22, 0.45 * v, o); break;
      case 'trick': this.hiss('bandpass', 500, 3200, t, 0.12, 0.3, 0.3, o, 3); break;
      case 'pearl': this.tone('sine', hz(84 + v), hz(84 + v), t, 0.004, 0.22, 0.13, o); this.tone('sine', hz(91 + v), hz(91 + v), t + 0.05, 0.004, 0.3, 0.1, o); break;
      case 'near': this.hiss('bandpass', 2600, 500, t, 0.05, 0.25, 0.5, o, 2); break;
      case 'boost': this.hiss('bandpass', 300, 2800, t, 0.1, 0.8, 0.5, o); this.tone('sawtooth', 60, 170, t, 0.08, 0.5, 0.18, o, 700); break;
      case 'stumble': this.tone('triangle', 150, 50, t, 0.004, 0.3, 0.7, o); this.hiss('lowpass', 1600, 200, t, 0.005, 0.5, 0.7, o); break;
      case 'crash': this.tone('sine', 120, 26, t, 0.004, 1.1, 1, o); this.hiss('lowpass', 3400, 90, t, 0.01, 2.4, 1.1, o); break;
      case 'special': this.tone('sine', 220, 28, t, 0.01, 1.5, 1, o); this.hiss('lowpass', 200, 4200, t, 0.18, 1.3, 0.9, o); this.tone('sawtooth', 55, 440, t, 0.2, 0.7, 0.18, o, 2400); break;
      case 'ready': [0, 7, 12].forEach((n, i) => this.tone('triangle', hz(67 + n), hz(67 + n), t + i * 0.08, 0.01, 0.5, 0.16, o)); break;
      case 'slam': this.tone('sine', 90, 24, t, 0.004, 0.9, 1.1, o); this.hiss('lowpass', 1800, 80, t, 0.01, 1.3, 1, o); break;
      case 'smash': this.tone('sine', 150, 30, t, 0.003, 0.55 + v * 0.4, 0.95 * v, o); this.hiss('lowpass', 5200, 220, t, 0.004, 0.7 + v * 0.5, 1.1 * v, o, 0.5); this.hiss('highpass', 2400, 5200, t + 0.03, 0.02, 0.9, 0.35 * v, o); this.hiss('bandpass', 420, 140, t, 0.002, 0.3, 0.9 * v, o, 1.4); break;
      case 'zap': this.hiss('highpass', 1200, 3500, t, 0.002, 0.22, 0.8, o); this.tone('sawtooth', 900, 60, t, 0.002, 0.16, 0.4, o); this.hiss('lowpass', 900, 60, t + 0.05, 0.03, 1.7, 0.8, o); break;
      case 'warn': this.tone('square', 196, 185, t, 0.01, 0.16, 0.09, o, 900); this.tone('square', 196, 185, t + 0.2, 0.01, 0.16, 0.09, o, 900); break;
      case 'dive': this.hiss('lowpass', 1600, 160, t, 0.02, 0.7, 0.7, o); break;
      case 'ui': this.tone('sine', 520, 760, t, 0.004, 0.07, 0.12, o); break;
      case 'hit': this.tone('square', 180, 45, t, 0.004, 0.4, 0.35, o, 1500); this.tone('sine', 70, 30, t, 0.004, 0.7, 0.9, o); break;
      case 'win': [0, 4, 7, 12, 16].forEach((n, i) => this.tone('sawtooth', hz(50 + n), hz(50 + n), t + i * 0.13, 0.04, 1.6, 0.13, o, 2200)); break;
    }
  }
  /** Monster voice: detuned saws and noise through moving formants */
  roar(pitch = 55, length = 2.4, vol = 1) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime, bus = c.createGain(), shape = c.createWaveShaper(), curve = new Float32Array(257);
    for (let i = 0; i < 257; i++) curve[i] = Math.tanh((i / 128 - 1) * 4); shape.curve = curve; bus.gain.setValueAtTime(0.0001, t); bus.gain.linearRampToValueAtTime(0.55 * vol, t + length * 0.18); bus.gain.setValueAtTime(0.55 * vol, t + length * 0.5); bus.gain.exponentialRampToValueAtTime(0.0001, t + length);
    for (const [f, q, m] of [[330, 3, 1.7], [820, 4, 0.7], [120, 1, 1.3]]) { const b = c.createBiquadFilter(); b.type = 'bandpass'; b.Q.value = q; b.frequency.setValueAtTime(f * 0.7, t); b.frequency.linearRampToValueAtTime(f * 1.35, t + length * 0.3); b.frequency.linearRampToValueAtTime(f * 0.55, t + length); const g = c.createGain(); g.gain.value = m; shape.connect(b); b.connect(g); g.connect(bus); }
    bus.connect(this.sfx);
    for (const k of [1, 1.013, 0.5, 1.51]) { const o = c.createOscillator(), l = c.createOscillator(), lg = c.createGain(); o.type = 'sawtooth'; o.frequency.setValueAtTime(pitch * k * 0.8, t); o.frequency.linearRampToValueAtTime(pitch * k * 1.35, t + length * 0.3); o.frequency.exponentialRampToValueAtTime(pitch * k * 0.45, t + length); l.frequency.value = 17 + k * 6; lg.gain.value = pitch * 0.18; l.connect(lg); lg.connect(o.frequency); const g = c.createGain(); g.gain.value = 0.3; o.connect(g); g.connect(shape); o.start(t); l.start(t); o.stop(t + length); l.stop(t + length); }
    this.hiss('bandpass', 420, 200, t, length * 0.2, length * 0.7, 0.8 * vol, shape, 1);
  }
  private schedule() {
    const c = this.ctx!, s = SONGS[this.theme], beat = 60 / s.bpm / 2; if (this.next < c.currentTime - 0.5) this.next = c.currentTime + 0.05;
    while (this.next < c.currentTime + 0.18) {
      const t = this.next, i = this.step, bar = Math.floor(i / 8) % s.chords.length, ch = s.chords[bar], e = i % 8, m = this.music;
      if (e === 0) for (const n of ch) for (const det of [-0.07, 0.07]) this.tone('sawtooth', hz(s.root + 12 + n + det), hz(s.root + 12 + n + det), t, beat * 2, beat * 7, 0.05, m, 500 + 700 * s.dark * (0.5 + this.intensity));
      if (e === 0) this.tone('sine', hz(s.root + ch[0]), hz(s.root + ch[0]), t, 0.05, beat * 7, 0.3, m);
      const bn = s.bass[e]; if (bn !== undefined && bn >= 0) this.tone('sawtooth', hz(s.root + ch[0] + bn), hz(s.root + ch[0] + bn), t, 0.008, beat * 0.85, 0.2, m, 260 + 900 * this.intensity);
      if (s.drums > 0) {
        if (e % 4 === 0 || (s.drums > 1 && e === 3) || (s.drums > 2 && e === 6)) { this.tone('sine', 128, 44, t, 0.003, 0.32, 0.62, m); this.hiss('lowpass', 700, 120, t, 0.002, 0.1, 0.25, m); }
        if (e === 4) this.hiss('bandpass', 1700, 900, t, 0.002, 0.2, 0.38, m);
        if (s.drums > 1 || this.intensity > 0.5) this.hiss('highpass', 7000, 8000, t, 0.002, e % 2 ? 0.07 : 0.04, 0.11, m);
        if (s.drums > 1 && bar === 3 && e > 4) this.tone('sine', 190 - e * 14, 60, t, 0.003, 0.25, 0.5, m);
      }
      const ln = s.lead[(e + bar * 3) % 8]; if (ln !== undefined && ln > 0 && (this.intensity > 0.45 || bar % 2)) { this.tone('triangle', hz(s.root + ln), hz(s.root + ln), t, 0.01, beat * 1.4, 0.1, m); this.tone('triangle', hz(s.root + ln), hz(s.root + ln), t, 0.01, beat * 1.2, 0.1, this.echo); }
      if (this.theme === 'menu' && e % 2 === 0) { const n = ch[(e / 2 + bar) % 4]; this.tone('triangle', hz(s.root + 24 + n), hz(s.root + 24 + n), t, 0.02, 1.2, 0.07, this.echo); }
      this.step++; this.next += beat;
    }
  }
}
