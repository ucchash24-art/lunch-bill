/**
 * All sound is synthesised at runtime with WebAudio: no samples, nothing to license. Every effect has a
 * distinct register so it can be identified without looking:
 *   incoming danger = two-note rising chirp panned toward the source | perfect dodge = glassy upward sweep
 *   parry = bright metallic ping | your hits = low thump + click | hits on you = dull, detuned, close
 */
import { Music, type Mood } from './music';
export interface Vols { master: number; music: number; effects: number; voice: number }
export interface At { pan: number; gain: number; far: number }
const HERE: At = { pan: 0, gain: 1, far: 0 };

export class Audio {
  ctx: AudioContext | null = null; music: Music | null = null; vols: Vols = { master: 0.8, music: 0.55, effects: 0.85, voice: 0.8 };
  private out!: GainNode; private fx!: GainNode; private mus!: GainNode; private dipG!: GainNode; private vox!: GainNode; private amb!: GainNode; private noiseBuf!: AudioBuffer; private live = 0; private wind: { g: GainNode; f: BiquadFilterNode; jg: GainNode; jo: OscillatorNode; jf: BiquadFilterNode } | null = null; private ambStop: (() => void) | null = null; private last = new Map<string, number>(); private want: [Mood, number] = ['menu', 0]; private duck = 1; private verb!: ConvolverNode;
  /** Must be called from a user gesture (browser autoplay rules). */
  unlock(): void {
    if (this.ctx) { if (this.ctx.state === 'suspended') void this.ctx.resume(); return; }
    try { this.ctx = new AudioContext({ latencyHint: 'interactive' }); } catch { return; }
    const c = this.ctx, lim = c.createDynamicsCompressor(); lim.threshold.value = -14; lim.ratio.value = 6; lim.attack.value = 0.003; lim.release.value = 0.18; lim.connect(c.destination);
    this.out = c.createGain(); this.out.connect(lim); const mk = (): GainNode => { const g = c.createGain(); g.connect(this.out); return g; }; this.fx = mk(); this.dipG = mk(); this.mus = c.createGain(); this.mus.connect(this.dipG); this.vox = mk(); this.amb = c.createGain(); this.amb.connect(this.fx);
    this.noiseBuf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate); const d = this.noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const ir = c.createBuffer(2, c.sampleRate * 1.6, c.sampleRate); for (let k = 0; k < 2; k++) { const b = ir.getChannelData(k); for (let i = 0; i < b.length; i++) b[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / b.length, 3.2); } this.verb = c.createConvolver(); this.verb.buffer = ir; const vg = c.createGain(); vg.gain.value = 0.22; this.verb.connect(vg); vg.connect(this.fx);
    this.setVols(this.vols); this.music = new Music(c, this.mus, this.noiseBuf); this.music.play(...this.want);
  }
  setVols(v: Vols): void { this.vols = v; if (!this.ctx) return; const t = this.ctx.currentTime, s = (g: GainNode, x: number): void => { g.gain.setTargetAtTime(x * x, t, 0.05); }; s(this.out, v.master); s(this.fx, v.effects); s(this.mus, v.music * this.duck); s(this.vox, v.voice); }
  hush(on: boolean): void { this.duck = on ? 0.55 : 1; this.setVols(this.vols); if (this.ctx) this.amb.gain.setTargetAtTime(on ? 0.15 : 1, this.ctx.currentTime, 0.1); if (on) this.flight(0, false, 0); }
  /** Ducks the music for a moment so a heavy blow has room. Its own node, so the player's volume is never overwritten. */
  dip(depth: number, secs: number): void { const c = this.ctx; if (!c) return; const g = this.dipG.gain, t = c.currentTime; g.cancelScheduledValues(t); g.setTargetAtTime(1 - depth, t, 0.012); g.setTargetAtTime(1, t + secs, 0.16); }
  suspend(on: boolean): void { if (!this.ctx) return; if (on) void this.ctx.suspend(); else void this.ctx.resume(); }
  mood(m: Mood, seed = 0): void { this.want = [m, seed]; this.music?.play(m, seed); }
  intensity(n: number): void { if (this.music) this.music.intensity = n; }

  // ---------------------------------------------------------------- primitives
  private bus(a: At, dur: number, wet = 0.3, to = this.fx): GainNode | null {
    const c = this.ctx; if (!c || c.state !== 'running' || this.live > 46 || a.gain < 0.02) return null;
    const g = c.createGain(), p = c.createStereoPanner(); g.gain.value = a.gain; p.pan.value = Math.max(-0.9, Math.min(0.9, a.pan)); let n: AudioNode = g; if (a.far > 0.15) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 9000 - a.far * 7600; g.connect(f); n = f; } n.connect(p); p.connect(to); if (wet) { const w = c.createGain(); w.gain.value = wet; p.connect(w); w.connect(this.verb); }
    this.live++; setTimeout(() => { this.live--; g.disconnect(); p.disconnect(); }, dur * 1000 + 250); return g;
  }
  private tone(o: AudioNode, type: OscillatorType, f0: number, f1: number, dur: number, vol: number, at = 0, atk = 0.004): void { const c = this.ctx!, t = c.currentTime + at, s = c.createOscillator(), g = c.createGain(); s.type = type; s.frequency.setValueAtTime(f0, t); s.frequency.exponentialRampToValueAtTime(Math.max(18, f1), t + dur); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + atk); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(g); g.connect(o); s.start(t); s.stop(t + dur + 0.02); }
  private hiss(o: AudioNode, type: BiquadFilterType, f0: number, f1: number, dur: number, vol: number, at = 0, q = 1, atk = 0.004): void { const c = this.ctx!, t = c.currentTime + at, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noiseBuf; s.loop = true; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + atk); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(f); f.connect(g); g.connect(o); s.start(t, Math.random()); s.stop(t + dur + 0.02); }

  /** Throttled per name so ten simultaneous events don't become noise. */
  play(n: string, a: At = HERE, k = 1, p = 1): void {
    if (!this.ctx) return; const now = this.ctx.currentTime, l = this.last.get(n) ?? -1; if (now - l < 0.03) return; this.last.set(n, now); const D = 0.5, b = (d = D, w = 0.3): GainNode | null => this.bus(a, d, w); let o: GainNode | null;
    const T = this.tone.bind(this), H = this.hiss.bind(this), r = 0.94 + Math.random() * 0.12;
    switch (n) {
      case 'flick': if ((o = b(0.25, 0.1))) { H(o, 'bandpass', 900 * r * k, 3200 * r * k, 0.13, 0.3, 0, 1.4); T(o, 'sine', 300 * k * r, 620 * k * r, 0.09, 0.08); } break;
      case 'reversal': if ((o = b(0.6))) { H(o, 'bandpass', 3400, 380, 0.36, 0.5, 0, 1.2); T(o, 'triangle', 720, 150, 0.32, 0.22); } break;
      case 'evade': if ((o = b(0.5, 0.2))) { H(o, 'bandpass', 500, 5200, 0.2, 0.55, 0, 0.8); T(o, 'sine', 180, 70, 0.2, 0.3); } break;
      case 'boost': if ((o = b(0.7))) { H(o, 'lowpass', 400, 3600, 0.42, 0.55, 0, 1, 0.05); T(o, 'sawtooth', 62, 135, 0.4, 0.16, 0, 0.05); } break;
      case 'bump': if ((o = b())) { T(o, 'sine', 120, 45, 0.2, 0.5); H(o, 'lowpass', 900, 200, 0.16, 0.4); } break;
      case 'wallkick': if ((o = b())) { T(o, 'square', 170, 420, 0.13, 0.16); H(o, 'highpass', 1200, 4000, 0.16, 0.3); } break;
      case 'swing': if ((o = b(0.4, 0.1))) H(o, 'bandpass', 500 * r, 2600 * r, 0.17, 0.42, 0, 2); break;
      case 'shot': if ((o = b(0.4, 0.15))) { T(o, 'square', 880 * k * r, 210 * k, 0.12, 0.13); H(o, 'highpass', 3000, 1500, 0.06, 0.2); } break;
      case 'thump': if ((o = b(0.4))) { T(o, 'sine', 210 - k * 50, 46, 0.18 + k * 0.1, 0.65); H(o, 'bandpass', 2600, 700, 0.07 + k * 0.05, 0.45); T(o, 'triangle', 1250 * r * p, 500 * p, 0.05, 0.2); } break;
      // heavy blows add a crack on top and a long sub underneath, so weight is audible as well as louder
      case 'crack': if ((o = b(0.8, 0.45))) { H(o, 'highpass', 6200 * r, 1800, 0.05, 0.7); H(o, 'bandpass', 1500 * r, 380, 0.16, 0.6, 0.004, 0.9); T(o, 'sine', 128, 34, 0.42, 0.75); T(o, 'square', 330 * r, 90, 0.07, 0.16); } break;
      case 'hurt': if ((o = b(0.5, 0.05))) { T(o, 'sawtooth', 160, 62, 0.22, 0.32); T(o, 'sine', 95, 40, 0.26, 0.6); H(o, 'lowpass', 1100, 250, 0.2, 0.45); } break;
      case 'block': if ((o = b(0.4))) { T(o, 'triangle', 560 * r, 390, 0.14, 0.3); H(o, 'bandpass', 1800, 900, 0.09, 0.35, 0, 3); } break;
      case 'parry': if ((o = b(1, 0.7))) { for (const [f, v] of [[1870, 0.26], [2805, 0.16], [4210, 0.1], [935, 0.2]] as const) T(o, 'sine', f * r, f * r * 0.995, 0.62, v); H(o, 'highpass', 5000, 2500, 0.05, 0.6); } break;
      case 'dodge': if ((o = b(1, 0.8))) { [660, 990, 1485, 2227].forEach((f, i) => T(o!, 'sine', f, f * 1.03, 0.34, 0.15, i * 0.045)); H(o, 'bandpass', 700, 7000, 0.4, 0.22, 0, 2); } break;
      case 'escape': if ((o = b(1.4, 0.9))) { [523, 784, 1046, 1568, 2093].forEach((f, i) => T(o!, 'triangle', f, f, 0.55, 0.15, i * 0.05)); H(o, 'bandpass', 300, 8000, 0.6, 0.3, 0, 1.5); } break;
      case 'warn': if ((o = b(0.4, 0))) { T(o, 'square', 740 * k, 760 * k, 0.055, 0.17); T(o, 'square', 1110 * k, 1140 * k, 0.075, 0.2, 0.06); } break;
      case 'ultwarn': if ((o = b(1, 0.4))) { for (let i = 0; i < 3; i++) { T(o, 'sawtooth', 440, 880, 0.12, 0.2, i * 0.15); T(o, 'square', 220, 440, 0.12, 0.12, i * 0.15); } } break;
      case 'cast': if ((o = b(0.6))) { T(o, 'triangle', 220 * k, 880 * k, 0.26, 0.2, 0, 0.05); H(o, 'bandpass', 600, 3600, 0.26, 0.2, 0, 4, 0.08); } break;
      case 'ult': if ((o = b(1.6, 0.9))) { T(o, 'sawtooth', 55, 220, 0.75, 0.32, 0, 0.3); T(o, 'sawtooth', 82, 330, 0.75, 0.2, 0, 0.3); H(o, 'bandpass', 200, 5200, 0.75, 0.4, 0, 2, 0.4); T(o, 'sine', 70, 30, 0.7, 0.7, 0.62); } break;
      case 'boom': if ((o = b(1.2, 0.6))) { T(o, 'sine', 115, 26, 0.5 + k * 0.3, 0.8); H(o, 'lowpass', 2600, 110, 0.5 + k * 0.35, 0.65); H(o, 'highpass', 2600, 1200, 0.07, 0.35); } break;
      case 'zap': if ((o = b(0.8, 0.5))) { for (let i = 0; i < 4; i++) H(o, 'highpass', 1800 + Math.random() * 3500, 900, 0.045, 0.6, i * 0.028); T(o, 'sawtooth', 1500, 60, 0.22, 0.24); } break;
      case 'rail': if ((o = b(1, 0.7))) { H(o, 'highpass', 6000, 400, 0.34, 0.6); T(o, 'sawtooth', 2100, 55, 0.4, 0.34); T(o, 'sine', 90, 30, 0.5, 0.6); } break;
      case 'warp': if ((o = b(0.6, 0.6))) { T(o, 'sine', 1300, 170, 0.16, 0.26); T(o, 'sine', 170, 1500, 0.18, 0.26, 0.12); H(o, 'bandpass', 3000, 700, 0.24, 0.2, 0, 5); } break;
      case 'heal': if ((o = b(1, 0.7))) [523, 659, 784].forEach((f, i) => T(o!, 'sine', f, f, 0.4, 0.13, i * 0.06, 0.03)); break;
      case 'pickup': if ((o = b(0.6, 0.4))) [784, 988, 1318].forEach((f, i) => T(o!, 'triangle', f, f, 0.18, 0.18, i * 0.05)); break;
      case 'clash': if ((o = b(1.4, 0.8))) { H(o, 'bandpass', 4200, 900, 0.7, 0.5, 0, 3); T(o, 'sawtooth', 110, 104, 0.85, 0.24); T(o, 'sawtooth', 165, 158, 0.85, 0.18); for (const f of [1400, 2130, 3170]) T(o, 'sine', f, f * 0.98, 0.5, 0.14); } break;
      case 'break': if ((o = b(1, 0.6))) { for (let i = 0; i < 9; i++) T(o, 'triangle', 1400 + Math.random() * 3800, 900, 0.14, 0.1, i * 0.02); H(o, 'highpass', 2400, 5000, 0.26, 0.45); T(o, 'sine', 140, 40, 0.35, 0.6); } break;
      case 'elim': if ((o = b(1.4, 0.7))) { T(o, 'sine', 150, 28, 0.6, 0.9); H(o, 'lowpass', 4200, 160, 0.6, 0.5); [392, 587, 784].forEach((f, i) => T(o!, 'square', f, f, 0.16, 0.12, 0.06 + i * 0.07)); } break;
      case 'down': if ((o = b(1.6, 0.7))) { T(o, 'sawtooth', 240, 42, 0.95, 0.3); T(o, 'sine', 120, 24, 1, 0.7); H(o, 'lowpass', 1600, 90, 0.9, 0.5); } break;
      case 'capture': if ((o = b(1.2, 0.6))) [392, 494, 587, 784].forEach((f, i) => T(o!, 'triangle', f, f, 0.32, 0.18, i * 0.075)); break;
      case 'lost': if ((o = b(1.2, 0.6))) [587, 466, 349].forEach((f, i) => T(o!, 'triangle', f, f, 0.32, 0.18, i * 0.09)); break;
      case 'count': if ((o = b(0.4, 0.3))) T(o, 'square', 440, 440, 0.12, 0.2); break;
      case 'go': if ((o = b(1, 0.5))) { T(o, 'square', 880, 880, 0.4, 0.2); T(o, 'sawtooth', 220, 440, 0.4, 0.16); } break;
      case 'beat': if ((o = b(0.2, 0))) T(o, 'sine', 990, 990, 0.06, 0.2); break;
      case 'horn': if ((o = b(2.4, 1))) for (const f of [65, 98, 130, 196]) T(o, 'sawtooth', f, f * 0.985, 1.9, 0.16, 0, 0.3); break;
      case 'roar': if ((o = b(2.6, 1))) { T(o, 'sawtooth', 92 * k, 34 * k, 1.7, 0.42, 0, 0.15); T(o, 'sawtooth', 97 * k, 31 * k, 1.7, 0.34, 0, 0.2); H(o, 'bandpass', 700 * k, 190 * k, 1.7, 0.7, 0, 1.5, 0.2); } break;
      case 'ui': if ((o = b(0.2, 0))) T(o, 'triangle', 620 * k, 700 * k, 0.05, 0.13); break;
      case 'uigo': if ((o = b(0.4, 0.2))) { T(o, 'triangle', 520, 780, 0.08, 0.17); T(o, 'triangle', 780, 1040, 0.13, 0.17, 0.06); H(o, 'bandpass', 900, 4200, 0.16, 0.12, 0, 1.4); } break;
      case 'uiback': if ((o = b(0.3, 0))) T(o, 'triangle', 620, 380, 0.09, 0.15); break;
      case 'level': if ((o = b(1.6, 0.8))) [523, 659, 784, 1046, 1318].forEach((f, i) => { T(o!, 'triangle', f, f, 0.5, 0.17, i * 0.09); T(o!, 'sine', f * 2, f * 2, 0.4, 0.07, i * 0.09); }); break;
    }
  }
  /** Formant-synth reaction barks: a buzzing glottal source through three moving vowel resonances. */
  voice(pitch: number, formant: number, mood: 'effort' | 'hurt' | 'taunt' | 'ult' | 'down' | 'win', a: At = HERE): void {
    const c = this.ctx; if (!c) return; const now = c.currentTime, key = 'v' + pitch; if (now - (this.last.get(key) ?? -9) < (mood === 'effort' ? 0.45 : 0.25)) return; this.last.set(key, now);
    const V: Record<string, [number, number, number]> = { a: [800, 1250, 2600], e: [480, 1900, 2550], o: [500, 860, 2450], u: [330, 760, 2300], i: [300, 2250, 3000] };
    const L: Record<typeof mood, [string, number, number, number]> = { effort: ['ae', 0.17, 1.25, 0.9], hurt: ['ua', 0.24, 1.35, 0.72], taunt: ['eoa', 0.46, 1.05, 1.18], ult: ['aoae', 0.72, 0.95, 1.55], down: ['aou', 0.7, 1.4, 0.5], win: ['oia', 0.55, 1.0, 1.4] }; const [seq, dur, p0, p1] = L[mood], o = this.bus(a, dur + 0.1, 0.25, this.vox); if (!o) return;
    const s = c.createOscillator(), s2 = c.createOscillator(), n = c.createBufferSource(), ng = c.createGain(), src = c.createGain(), env = c.createGain(); s.type = 'sawtooth'; s2.type = 'square'; n.buffer = this.noiseBuf; n.loop = true; ng.gain.value = 0.16; const j = 0.96 + Math.random() * 0.08; for (const q of [s, s2]) { q.frequency.setValueAtTime(pitch * p0 * j, now); q.frequency.exponentialRampToValueAtTime(pitch * p1 * j, now + dur); q.connect(src); } s2.detune.value = 9; n.connect(ng); ng.connect(src);
    env.gain.setValueAtTime(0.0001, now); env.gain.exponentialRampToValueAtTime(1.5, now + 0.025); env.gain.setValueAtTime(1.3, now + dur * 0.6); env.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    for (let k = 0; k < 3; k++) { const f = c.createBiquadFilter(), g = c.createGain(); f.type = 'bandpass'; f.Q.value = [7, 10, 12][k]!; g.gain.value = [0.9, 0.55, 0.22][k]!; [...seq].forEach((v, i) => { const fr = V[v]![k]! * formant, t = now + (i / Math.max(1, seq.length - 1)) * dur * 0.8; if (i === 0) f.frequency.setValueAtTime(fr, now); else f.frequency.linearRampToValueAtTime(fr, t); }); src.connect(f); f.connect(g); g.connect(env); }
    env.connect(o); for (const q of [s, s2, n]) { q.start(now); q.stop(now + dur + 0.05); }
  }
  /** Continuous wind + thruster bed, driven by airspeed (0..1+) every frame. */
  flight(speed: number, boost: boolean, turn: number): void {
    const c = this.ctx; if (!c || c.state !== 'running') return;
    if (!this.wind) { if (speed <= 0) return; const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), jo = c.createOscillator(), jf = c.createBiquadFilter(), jg = c.createGain(); s.buffer = this.noiseBuf; s.loop = true; f.type = 'bandpass'; f.Q.value = 0.7; g.gain.value = 0; s.connect(f); f.connect(g); g.connect(this.fx); s.start(); jo.type = 'sawtooth'; jo.frequency.value = 55; jf.type = 'lowpass'; jf.frequency.value = 260; jg.gain.value = 0; jo.connect(jf); jf.connect(jg); jg.connect(this.fx); jo.start(); this.wind = { g, f, jg, jo, jf }; }
    const t = c.currentTime, w = this.wind; w.g.gain.setTargetAtTime(Math.min(0.34, speed * speed * 0.17 + turn * 0.07), t, 0.08); w.f.frequency.setTargetAtTime(320 + speed * 900 + turn * 500, t, 0.08); w.jg.gain.setTargetAtTime(speed <= 0 ? 0 : boost ? 0.13 : 0.035, t, 0.06); w.jo.frequency.setTargetAtTime(48 + speed * 34 + (boost ? 30 : 0), t, 0.1); w.jf.frequency.setTargetAtTime(boost ? 900 : 240, t, 0.08);
  }
  /** Arena beds. */
  ambience(k: string | null): void {
    this.ambStop?.(); this.ambStop = null; const c = this.ctx; if (!c || !k) return; const nodes: AudioScheduledSourceNode[] = [], g = c.createGain(); g.gain.value = 0; g.gain.linearRampToValueAtTime(1, c.currentTime + 2); g.connect(this.amb);
    const bed = (type: BiquadFilterType, f: number, q: number, v: number, lfo = 0.1, depth = 0.4): void => { const s = c.createBufferSource(), b = c.createBiquadFilter(), a = c.createGain(), l = c.createOscillator(), lg = c.createGain(); s.buffer = this.noiseBuf; s.loop = true; b.type = type; b.frequency.value = f; b.Q.value = q; a.gain.value = v; l.frequency.value = lfo; lg.gain.value = v * depth; l.connect(lg); lg.connect(a.gain); s.connect(b); b.connect(a); a.connect(g); s.start(0, Math.random()); l.start(); nodes.push(s, l); };
    const hum = (f: number, v: number, t: OscillatorType = 'sine'): void => { const s = c.createOscillator(), a = c.createGain(), b = c.createBiquadFilter(); s.type = t; s.frequency.value = f; b.type = 'lowpass'; b.frequency.value = f * 4; a.gain.value = v; s.connect(b); b.connect(a); a.connect(g); s.start(); nodes.push(s); };
    let iv = 0; const every = (ms: number, fn: (o: AudioNode) => void): void => { iv = window.setInterval(() => { if (c.state === 'running' && Math.random() < 0.6) fn(g); }, ms); };
    if (k === 'megacity') { bed('lowpass', 260, 0.7, 0.16); hum(58, 0.035, 'sawtooth'); every(2600, o => this.hiss(o, 'bandpass', 500, 1500, 1.6, 0.05, 0, 3, 0.7)); }
    else if (k === 'isles' || k === 'training') { bed('bandpass', 520, 0.5, 0.07, 0.13, 0.6); every(1700, o => { const f = 2300 + Math.random() * 1500; for (let i = 0; i < 3; i++) this.tone(o, 'sine', f, f * 1.25, 0.09, 0.02, i * 0.12); }); }
    else if (k === 'orbital') { hum(44, 0.09); hum(66.3, 0.05); bed('lowpass', 130, 0.7, 0.12, 0.05); every(3800, o => this.tone(o, 'sine', 1240, 1240, 0.14, 0.02)); }
    else if (k === 'foundry') { bed('lowpass', 190, 1, 0.3, 0.25); hum(49, 0.07, 'sawtooth'); every(2100, o => { this.tone(o, 'triangle', 310 + Math.random() * 130, 205, 0.7, 0.05); this.hiss(o, 'highpass', 2600, 1300, 0.5, 0.03); }); }
    else if (k === 'ruins') { bed('bandpass', 380, 0.8, 0.09, 0.08, 0.7); hum(110, 0.018); hum(165, 0.014); every(4200, o => this.tone(o, 'sine', 392 * [1, 1.125, 1.5][Math.floor(Math.random() * 3)]!, 392, 2.2, 0.025, 0, 0.6)); }
    else if (k === 'storm') { bed('highpass', 2400, 0.5, 0.075, 0.2, 0.2); bed('lowpass', 210, 0.8, 0.26, 0.11, 0.6); every(5200, o => { this.hiss(o, 'lowpass', 420, 70, 2.6, 0.55, 0, 0.8, 0.12); }); }
    this.ambStop = () => { clearInterval(iv); g.gain.setTargetAtTime(0, c.currentTime, 0.3); setTimeout(() => { for (const n of nodes) try { n.stop(); } catch { /* already stopped */ } g.disconnect(); }, 1200); };
  }
}
