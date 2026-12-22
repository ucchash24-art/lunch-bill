/** All sound is synthesised: the sea in layers that follow the ride, and slow music that opens up as the surfing flows. */
const hz = (n: number) => 440 * Math.pow(2, (n - 69) / 12);
const CHORDS = [[38, 45, 54, 57, 64], [35, 42, 54, 57, 62], [43, 50, 54, 59, 66], [33, 45, 52, 57, 61], [38, 45, 54, 61, 64], [31, 43, 50, 57, 59], [40, 47, 55, 59, 66], [33, 45, 52, 59, 62]];
const PENTA = [66, 69, 71, 74, 76, 78, 81, 83];
/** Sliders act evenly to the ear: squared, and unchanged at their default position */
const level = (v: number, normal: number) => (v * v) / normal;
interface Bed { g: GainNode; f: BiquadFilterNode; p: StereoPannerNode }
export interface Mix { speed: number; turn: number; air: boolean; barrel: number; wave: number; near: number; flow: number; quiet: boolean }
export class Audio {
  private c: AudioContext | null = null; private noise!: AudioBuffer; private sfx!: GainNode; private music!: GainNode; private wet!: GainNode; private room!: GainNode; private pad!: BiquadFilterNode; private beds: Record<string, Bed> = {}; private vol = { music: 0.6, sfx: 0.9 }; private next = 0; private step = 0; private flow = 0; private hush = 1;
  unlock() {
    if (this.c) { if (this.c.state === 'suspended') void this.c.resume(); return; } try { this.c = new AudioContext({ latencyHint: 'interactive' }); } catch { return; }
    const c = this.c, n = c.sampleRate * 6, gain = (v: number, to: AudioNode) => { const g = c.createGain(); g.gain.value = v; g.connect(to); return g; };
    this.noise = c.createBuffer(2, n, c.sampleRate); for (let ch = 0; ch < 2; ch++) { const d = this.noise.getChannelData(ch); let a = 0, b = 0, e = 0; for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; a = 0.99 * a + w * 0.055; b = 0.94 * b + w * 0.12; e = 0.55 * e + w * 0.25; d[i] = (a + b + e) * 0.62; } }
    const lim = c.createDynamicsCompressor(); lim.threshold.value = -9; lim.knee.value = 6; lim.ratio.value = 14; lim.attack.value = 0.003; lim.release.value = 0.3; const out = gain(0.5, c.destination); lim.connect(out); // safety net only: the mix itself stays below it
    const master = gain(0, lim); master.gain.setTargetAtTime(0.95, c.currentTime, 1.2); // nothing below 45 Hz: small speakers cannot play it and it only eats headroom
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 45; hp.Q.value = 0.6; hp.connect(master); this.sfx = gain(level(this.vol.sfx, 0.9), hp); this.music = gain(level(this.vol.music, 0.6), master);
    // a long, soft hall for the music and a short hollow one for the barrel
    const hall = (sec: number, pow: number) => { const v = c.createConvolver(), b = c.createBuffer(2, c.sampleRate * sec, c.sampleRate); for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); let lp = 0; for (let i = 0; i < d.length; i++) { const k = i / d.length; lp += (Math.random() * 2 - 1 - lp) * (0.7 - 0.6 * k); d[i] = lp * (1 - k) ** pow; } } v.buffer = b; return v; };
    const h1 = hall(5, 2.6); this.wet = gain(0.7, h1); h1.connect(this.music); const h2 = hall(0.9, 3); this.room = gain(0, h2); h2.connect(this.sfx); this.pad = c.createBiquadFilter(); this.pad.frequency.value = 500; this.pad.Q.value = 0.3; this.pad.connect(this.music); this.pad.connect(this.wet);
    const bed = (type: BiquadFilterType, f0: number, q: number, pan: number) => { const s = c.createBufferSource(), f = c.createBiquadFilter(), p = c.createStereoPanner(), g = gain(0, p); s.buffer = this.noise; s.loop = true; f.type = type; f.frequency.value = f0; f.Q.value = q; p.pan.value = pan; p.connect(this.sfx); p.connect(this.room); s.connect(f); f.connect(g); s.start(0, Math.random() * 5); return { g, f, p }; };
    this.beds = { sea: bed('lowpass', 520, 0.2, 0), roll: bed('lowpass', 150, 0.6, -0.35), crash: bed('lowpass', 900, 0.3, -0.4), hiss: bed('highpass', 2600, 0.2, -0.2), board: bed('bandpass', 1300, 0.5, 0), rail: bed('bandpass', 2500, 0.5, 0), wind: bed('bandpass', 520, 0.9, 0.2) }; this.next = c.currentTime + 0.3;
  }
  setVolumes(music: number, sfx: number) { this.vol = { music, sfx }; if (this.c) { this.music.gain.setTargetAtTime(level(music, 0.6), this.c.currentTime, 0.1); this.sfx.gain.setTargetAtTime(level(sfx, 0.9), this.c.currentTime, 0.1); } }
  suspend(on: boolean) { if (this.c) void (on ? this.c.suspend() : this.c.resume()); }
  update(m: Mix) {
    const c = this.c; if (!c) return; const t = c.currentTime, q = m.quiet ? 0.45 : 1, k = Math.min(1, Math.abs(m.turn) / 1.3), v = m.speed / 14, breathe = 0.85 + 0.15 * Math.sin(t * 0.5) + 0.1 * Math.sin(t * 0.83); const set = (b: string, g: number, f: number, pan?: number) => { const x = this.beds[b]; x.g.gain.setTargetAtTime(g * q, t, 0.14); x.f.frequency.setTargetAtTime(f, t, 0.14); if (pan !== undefined) x.p.pan.setTargetAtTime(pan, t, 0.2); };
    this.hush += ((m.air ? 0.4 : 1) - this.hush) * (m.air ? 0.08 : 0.35); const h = this.hush; // the sea falls away in the air, so the landing has something to break
    set('sea', 0.2 * breathe * h, 800 + 260 * breathe); set('roll', h * m.wave * (0.22 + 0.34 * m.near) * breathe, 110 + 120 * m.near + 90 * m.barrel); set('crash', h * m.wave * (0.13 + 0.5 * m.near) * (1 - 0.35 * m.barrel), 700 + 1900 * m.near - 700 * m.barrel, -0.4 + 0.4 * m.barrel); set('hiss', h * m.wave * (0.08 + 0.34 * m.near) * (1 - 0.55 * m.barrel), 2600);
    set('board', m.air ? 0 : 0.26 * v, 900 + 500 * v); set('rail', m.air ? 0 : 0.8 * k * v, 1700 + 1500 * k, Math.sign(m.turn) * -0.3); set('wind', (m.air ? 0.4 : 0.07) * v + 0.02, 380 + 260 * v); this.room.gain.setTargetAtTime(m.barrel * 0.9, t, 0.3);
    this.flow += (m.flow - this.flow) * 0.01; this.pad.frequency.setTargetAtTime(420 + 1700 * this.flow + 250 * m.wave, t, 0.8); this.compose();
  }
  private voice(type: OscillatorType, f: number, t: number, a: number, d: number, v: number, out: AudioNode, det = 0) { const c = this.c!, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.value = f; o.detune.value = det; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.setTargetAtTime(0.0001, t + a, d / 4); o.connect(g); g.connect(out); o.start(t); o.stop(t + a + d * 1.6); }
  private burst(type: BiquadFilterType, f0: number, f1: number, a: number, d: number, v: number, q = 0.5) { const c = this.c!, t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + a + d); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); s.connect(f); f.connect(g); g.connect(this.sfx); g.connect(this.room); s.start(t, Math.random() * 4); s.stop(t + a + d + 0.05); }
  private compose() { // one chord every eight beats at 66 bpm, plucked notes only when the ride is flowing
    const c = this.c!, beat = 60 / 66; if (this.next < c.currentTime - 0.6) this.next = c.currentTime + 0.05;
    while (this.next < c.currentTime + 0.25) {
      const t = this.next, e = this.step % 16, ch = CHORDS[Math.floor(this.step / 16) % CHORDS.length];
      if (e === 0) { for (const [i, n] of ch.entries()) for (const d of [-6, 5]) this.voice(i ? 'sawtooth' : 'triangle', hz(n), t + i * 0.12, 2.6, beat * 7, i ? 0.02 : 0.13, this.pad, d); this.voice('sine', hz(ch[0]), t, 1.2, beat * 7, 0.13, this.music); }
      const dens = 0.1 + this.flow * 0.62; if (Math.random() < dens * (e % 4 === 0 ? 1.2 : e % 2 ? 0.45 : 0.8)) { const tones = PENTA.filter(p => ch.some(n => Math.abs((p - n) % 12) !== 1)); const n = tones[Math.floor(Math.random() * tones.length)]; this.voice('sine', hz(n), t, 0.01, 1.9, 0.055, this.wet); this.voice('triangle', hz(n + 12), t, 0.006, 0.7, 0.012, this.wet); }
      if (this.flow > 0.4 && e % 8 === 0) this.voice('sine', hz(ch[0] - 12), t, 0.02, 0.9, 0.2 * (this.flow - 0.3), this.music);
      this.step++; this.next += beat / 2;
    }
  }
  fx(n: 'ui' | 'launch' | 'land' | 'spit' | 'wave' | 'best', v = 1) {
    if (!this.c) return; const t = this.c.currentTime;
    if (n === 'ui') this.voice('sine', 740, t, 0.005, 0.25, 0.05, this.wet); else if (n === 'launch') this.burst('bandpass', 900, 3200, 0.05, 0.6, 0.9); else if (n === 'land') { this.burst('lowpass', 2800, 260, 0.012, 0.5 + 0.4 * v, 1 + 1.3 * v); this.burst('highpass', 2500, 4500, 0.05, 0.9, 0.5 * v); }
    else if (n === 'spit') { this.burst('lowpass', 500, 3800, 0.35, 1.7, 1); this.burst('highpass', 1800, 5200, 0.3, 1.6, 0.6); } else if (n === 'wave') this.burst('lowpass', 60, 320, 3.5, 3.5, 1.3); else [62, 66, 69, 74].forEach((k, i) => this.voice('sine', hz(k + 12), t + i * 0.13, 0.01, 2.2, 0.06, this.wet));
  }
}
