import type { GameEvent, World } from '../sim/world';
import { Music } from './music';

export const noiseBuffer = (c: BaseAudioContext, s = 2) => { const b = c.createBuffer(1, c.sampleRate * s, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b; };
const curve = (k: number) => { const n = 1024, a = new Float32Array(n); for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; a[i] = Math.tanh(x * k) / Math.tanh(k); } return a; };

/** Every sound is synthesised, so there is nothing to download and everything can follow the car. */
export class Sound {
  ctx: AudioContext | null = null; private master!: GainNode; private sfx!: GainNode; private mus!: GainNode; private duck!: BiquadFilterNode; private noise!: AudioBuffer; private rev!: ConvolverNode; private music!: Music;
  private eng!: { osc: OscillatorNode[]; sub: OscillatorNode; lfo: OscillatorNode; f: BiquadFilterNode; g: GainNode; whine: OscillatorNode; whineG: GainNode; intake: GainNode; intakeF: BiquadFilterNode }; private wind!: { g: GainNode; f: BiquadFilterNode }; private rain!: GainNode; private skid!: GainNode; private siren!: { o: OscillatorNode; o2: OscillatorNode; g: GainNode; p: StereoPannerNode }; private hum!: GainNode; private heli!: GainNode;
  private vol = { music: 0.7, sfx: 0.9 }; private cut = 0; private coinRun = 0; private coinT = 0; private racing = false;

  /** Must be called from a key press or a tap. */
  unlock() { if (this.ctx) { if (this.ctx.state === 'suspended') void this.ctx.resume(); return; } try { this.build(new AudioContext({ latencyHint: 'interactive' })); } catch { this.ctx = null; } }
  private build(c: AudioContext) {
    this.ctx = c; this.noise = noiseBuffer(c); const lim = c.createDynamicsCompressor(); lim.threshold.value = -9; lim.ratio.value = 8; lim.attack.value = 0.003; lim.release.value = 0.18; this.master = c.createGain(); this.master.gain.value = 0.85; this.master.connect(lim).connect(c.destination);
    this.sfx = c.createGain(); this.sfx.connect(this.master); this.duck = c.createBiquadFilter(); this.duck.type = 'lowpass'; this.duck.frequency.value = 18000; this.mus = c.createGain(); this.mus.connect(this.duck).connect(this.master);
    this.rev = c.createConvolver(); const ir = c.createBuffer(2, c.sampleRate * 1.8, c.sampleRate); for (let k = 0; k < 2; k++) { const d = ir.getChannelData(k); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3.2); } this.rev.buffer = ir; const rg = c.createGain(); rg.gain.value = 0.5; this.rev.connect(rg).connect(this.sfx);
    const loop = (type: BiquadFilterType, freq: number, q: number) => { const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; s.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = 0; s.connect(f).connect(g).connect(this.sfx); s.start(); return { g, f }; };
    // Engine: detuned firing-order saws into a driven low-pass, a sub, a turbo whine and intake noise.
    const f = c.createBiquadFilter(), sh = c.createWaveShaper(), g = c.createGain(), mix = c.createGain(); f.type = 'lowpass'; f.Q.value = 1.4; sh.curve = curve(2.6); g.gain.value = 0; mix.gain.value = 0.34; const osc = [1, 1.004, 0.5, 1.5].map((_, i) => { const o = c.createOscillator(), og = c.createGain(); o.type = i === 2 ? 'square' : 'sawtooth'; og.gain.value = [0.5, 0.45, 0.42, 0.2][i]; o.connect(og).connect(mix); o.start(); return o; });
    const sub = c.createOscillator(), sg = c.createGain(); sub.type = 'sine'; sg.gain.value = 0.6; sub.connect(sg).connect(mix); sub.start(); const trem = c.createGain(), lfo = c.createOscillator(), lg = c.createGain(); trem.gain.value = 0.8; lg.gain.value = 0.2; lfo.connect(lg).connect(trem.gain); lfo.start(); mix.connect(sh).connect(f).connect(trem).connect(g).connect(this.sfx);
    const whine = c.createOscillator(), whineG = c.createGain(); whine.type = 'triangle'; whineG.gain.value = 0; whine.connect(whineG).connect(this.sfx); whine.start(); const intake = loop('bandpass', 700, 1.2); this.eng = { osc, sub, lfo, f, g, whine, whineG, intake: intake.g, intakeF: intake.f };
    this.wind = loop('bandpass', 900, 0.5); this.rain = loop('highpass', 4200, 0.4).g; this.skid = loop('bandpass', 1750, 7).g; const h = loop('bandpass', 90, 3); this.heli = h.g; const hl = c.createOscillator(), hg = c.createGain(); hl.frequency.value = 12; hg.gain.value = 0; hl.connect(hg).connect(this.heli.gain); hl.start();
    const o = c.createOscillator(), o2 = c.createOscillator(), sgn = c.createGain(), sf = c.createBiquadFilter(), p = c.createStereoPanner(); o.type = 'sawtooth'; o2.type = 'square'; sf.type = 'bandpass'; sf.frequency.value = 1250; sf.Q.value = 0.9; sgn.gain.value = 0; o.connect(sf); o2.connect(sf); sf.connect(sgn).connect(p).connect(this.sfx); p.connect(this.rev); o.start(); o2.start(); this.siren = { o, o2, g: sgn, p };
    this.hum = c.createGain(); this.hum.gain.value = 0; for (const q of [55, 82.4, 110.6]) { const w = c.createOscillator(); w.type = 'triangle'; w.frequency.value = q; w.connect(this.hum); w.start(); } this.hum.connect(this.rev); this.hum.connect(this.sfx);
    this.music = new Music(c, this.mus, this.noise); this.setVolume(this.vol.music, this.vol.sfx);
  }
  setVolume(music: number, sfx: number) { this.vol = { music, sfx }; if (!this.ctx) return; const t = this.ctx.currentTime; this.mus.gain.setTargetAtTime(music * music * 0.9, t, 0.03); this.sfx.gain.setTargetAtTime(sfx * sfx * 1.1, t, 0.03); }
  suspend(on: boolean) { if (!this.ctx) return; void (on ? this.ctx.suspend() : this.ctx.resume()); }

  // --- One-shots ---------------------------------------------------------------------------------------------------
  private tone(type: OscillatorType, f0: number, f1: number, d: number, v: number, at = 0, wet = 0, pan = 0) { const c = this.ctx!, t = c.currentTime + at, o = c.createOscillator(), g = c.createGain(), p = c.createStereoPanner(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + d); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0008, t + d); p.pan.value = pan; o.connect(g).connect(p).connect(this.sfx); if (wet) { const w = c.createGain(); w.gain.value = wet; p.connect(w).connect(this.rev); } o.start(t); o.stop(t + d + 0.03); }
  private hiss(type: BiquadFilterType, f0: number, f1: number, q: number, d: number, v: number, at = 0, wet = 0, pan = 0, attack = 0.004) { const c = this.ctx!, t = c.currentTime + at, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner(); s.buffer = this.noise; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + d); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + attack); g.gain.exponentialRampToValueAtTime(0.0008, t + d); p.pan.value = pan; s.connect(f).connect(g).connect(p).connect(this.sfx); if (wet) { const w = c.createGain(); w.gain.value = wet; p.connect(w).connect(this.rev); } s.start(t, Math.random()); s.stop(t + d + 0.03); }
  click(ok = true) { if (!this.ctx) return; this.tone('triangle', ok ? 720 : 260, ok ? 980 : 180, 0.07, 0.16); }
  buy() { if (!this.ctx) return; [523, 659, 784, 1047].forEach((f, i) => this.tone('triangle', f, f, 0.22, 0.16, i * 0.055, 0.4)); }
  count() { if (this.ctx) this.tone('square', 1500, 1500, 0.02, 0.035); }
  thunder() { if (!this.ctx) return; const d = 0.5 + Math.random(); this.hiss('lowpass', 420, 50, 0.6, 2.8, 0.55, d, 0.7, Math.random() - 0.5, 0.12); }

  react(e: GameEvent, w: World) {
    if (!this.ctx) return; const p = w.p;
    switch (e.type) {
      case 'shift': // a hit, a suck-in and a bell in the key of the side you land on
        this.tone('sine', 190, 34, 0.5, 0.7, 0, 0.3); if (e.dim) { this.hiss('bandpass', 5200, 260, 1.4, 0.42, 0.55, 0, 0.6); this.tone('sawtooth', 880, 110, 0.32, 0.16, 0, 0.7); [440, 659, 988].forEach((f, i) => this.tone('sine', f, f * 0.995, 1.1, 0.09, 0.03 + i * 0.03, 1, i - 1)); } else { this.hiss('bandpass', 240, 6200, 1.2, 0.36, 0.55, 0, 0.6); this.tone('sawtooth', 110, 990, 0.26, 0.15, 0, 0.6); [523, 784, 1175].forEach((f, i) => this.tone('sine', f, f, 0.9, 0.09, 0.03 + i * 0.03, 1, 1 - i)); } break;
      case 'dodge': this.tone('triangle', 880, 1760, 0.3, 0.22, 0.06, 0.8); this.tone('triangle', 1320, 2640, 0.4, 0.18, 0.13, 0.8); break;
      case 'near': { const v = 0.35 + 0.4 * e.close; this.hiss('bandpass', 700, 2600, 1.1, 0.13, v, 0, 0.1, e.x * 0.2, 0.05); this.hiss('bandpass', 2500, 320, 1.0, 0.36, v, 0.1, 0.25, e.x * 0.9); this.tone('triangle', 620 + 55 * Math.min(10, w.mult), 640 + 55 * Math.min(10, w.mult), 0.16, 0.14, 0.03, 0.4); if (e.insane) this.tone('triangle', 1240, 1860, 0.34, 0.2, 0.09, 0.7); break; }
      case 'boost': this.hiss('bandpass', 300, 4200, 0.8, 1.1, 0.5, 0, 0.2, 0, 0.05); this.tone('sine', 120, 42, 0.5, 0.6); this.tone('sawtooth', 180, 720, 0.7, 0.1, 0, 0.3); break;
      case 'brake': this.hiss('bandpass', 2300, 1500, 6, 0.38, 0.16); break;
      case 'drift': this.hiss('bandpass', 1500, 2100, 9, 0.7, 0.32, 0, 0.2, -e.dir * 0.3, 0.05); break;
      case 'steer': this.hiss('bandpass', 900, 1500, 3, 0.11, 0.07, 0, 0, e.dir * 0.4, 0.02); break;
      case 'scrape': this.hiss('highpass', 2600, 1400, 2, 0.3, 0.3, 0, 0.2, e.side * 0.8); break;
      case 'hit': case 'takedown': case 'smash': case 'dead': { const k = e.type === 'dead' ? 1.25 : e.type === 'smash' ? 0.55 : 0.95; this.tone('sine', 150, 28, 0.55, 0.9 * k); this.hiss('lowpass', 3400, 160, 0.7, 0.6, 0.85 * k, 0, 0.5); this.hiss('highpass', 5200, 2600, 1, 0.8, 0.28 * k, 0.04, 0.5); for (let i = 0; i < 5; i++) this.tone('square', 420 + Math.random() * 1500, 160 + Math.random() * 300, 0.13, 0.05 * k, 0.02 + i * 0.05 * Math.random(), 0.5, Math.random() * 2 - 1); if (e.type === 'takedown') [392, 523, 784].forEach((f, i) => this.tone('triangle', f, f, 0.3, 0.16, 0.1 + i * 0.07, 0.5)); if (e.type === 'dead') this.tone('sawtooth', 220, 36, 1.9, 0.24, 0.15, 0.6); break; }
      case 'coin': { this.coinRun = this.ctx.currentTime - this.coinT < 0.6 ? Math.min(12, this.coinRun + 1) : 0; this.coinT = this.ctx.currentTime; const f = 988 * 2 ** ([0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26, 28][this.coinRun] / 12) * 0.75; this.tone('triangle', f, f, 0.11, 0.12); this.tone('sine', f * 1.5, f * 1.5, 0.2, 0.09, 0.04, 0.25); break; }
      case 'cell': [660, 990, 1320].forEach((f, i) => this.tone('sine', f, f * 1.02, 0.35, 0.16, i * 0.05, 0.6)); break;
      case 'repair': [440, 660, 880].forEach((f, i) => this.tone('triangle', f, f, 0.3, 0.17, i * 0.07, 0.5)); break;
      case 'denied': this.tone('square', 190, 120, 0.13, 0.13); break;
      case 'jump': this.hiss('bandpass', 400, 1800, 0.8, 0.6, 0.24, 0, 0.2, 0, 0.1); break;
      case 'land': if (e.force > 3) { this.tone('sine', 110, 34, 0.26, Math.min(0.85, e.force * 0.05)); this.hiss('lowpass', 1500, 200, 1, 0.2, Math.min(0.5, e.force * 0.03)); } break;
      case 'rift': [330, 494, 740, 1109].forEach((f, i) => this.tone('sine', f, f, 1.4, 0.1, i * 0.08, 1)); break;
      case 'warn': for (let i = 0; i < 3; i++) this.tone('square', 1180, 1180, 0.055, 0.12, i * 0.13, 0, Math.sign(e.ent.x - p.x) * 0.7); break;
      case 'heat': this.tone('sawtooth', 220, 440, 0.5, 0.16, 0, 0.5); this.tone('sawtooth', 233, 466, 0.5, 0.12, 0.08, 0.5); break;
      case 'escape': [523, 659, 784, 1047, 1319].forEach((f, i) => this.tone('triangle', f, f, 0.5, 0.19, i * 0.085, 0.7)); break;
      case 'jack': this.hiss('bandpass', 2700, 900, 5, 1.3, 0.5, 0, 0.6, 0, 0.1); this.tone('sawtooth', 196, 185, 1.1, 0.16, 0, 0.4); this.tone('sawtooth', 247, 233, 1.1, 0.16, 0, 0.4); break;
      case 'cross': this.tone('sawtooth', 311, 294, 1, 0.16, 0, 0.5, e.ent.x < 0 ? -0.8 : 0.8); this.tone('sawtooth', 392, 370, 1, 0.14, 0, 0.5, e.ent.x < 0 ? -0.8 : 0.8); break;
      case 'gear': if (e.up) { this.cut = 0.09; this.hiss('bandpass', 1300, 420, 1.6, 0.16, 0.24); this.tone('square', 96, 52, 0.07, 0.17); if (p.boost > 0) this.hiss('lowpass', 1800, 300, 1, 0.1, 0.4, 0.05); } break;
    }
  }

  /** Called once a frame. `rate` is the current time scale: slow motion drags every pitch down with it. */
  frame(w: World | null, dt: number, rate: number, mode: 'race' | 'menu' | 'paused' | 'over') {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime, set = (p: AudioParam, v: number, k = 0.035) => p.setTargetAtTime(v, t, k), E = this.eng; this.cut -= dt; const race = mode === 'race' && !!w; this.racing = race;
    if (w && (race || mode === 'over')) {
      const p = w.p, load = p.boost > 0 ? 1.25 : p.brake > 0 ? 0.35 : 0.85, slow = 0.45 + 0.55 * rate, hz = (46 + p.rpm * 118 + p.gear * 3) * slow; E.osc.forEach((o, i) => set(o.frequency, hz * [1, 1.006, 0.5, 1.5][i], 0.018)); set(E.sub.frequency, hz * 0.5, 0.018); set(E.lfo.frequency, hz * 0.25, 0.02);
      set(E.f.frequency, (300 + p.rpm * 1700 * load + (p.boost > 0 ? 1300 : 0)) * (0.35 + 0.65 * rate), 0.03); set(E.g.gain, this.cut > 0 ? 0.05 : mode === 'over' ? 0.0 : 0.17 + 0.1 * load, this.cut > 0 ? 0.008 : 0.04); set(E.whine.frequency, (900 + p.v * 42) * slow); set(E.whineG.gain, race ? 0.006 + (p.boost > 0 ? 0.022 : 0) : 0); set(E.intake.gain, race ? 0.05 * load : 0); set(E.intakeF.frequency, 380 + p.rpm * 1100);
      set(this.wind.g.gain, race ? Math.min(0.22, (p.v / 100) ** 2 * 0.24) : 0); set(this.wind.f.frequency, (500 + p.v * 14) * slow); set(this.rain.gain, p.dim && !w.track.at(p.s).tunnel ? 0.05 : 0, 0.08); set(this.skid.gain, race && p.air === 0 && p.drift > 0 ? 0.26 : Math.abs(p.vx) > 16 && race ? 0.04 : 0, 0.03); set(this.hum.gain, race && p.dim ? 0.03 : 0, 0.1); set(this.heli.gain, race && w.level >= 4 ? 0.35 : 0, 0.3);
      let near = 99, pan = 0; for (const e of w.ents) if (e.kind === 'police' && !e.hit) { const d = Math.abs(e.s - p.s); if (d < near) { near = d; pan = Math.max(-1, Math.min(1, (e.x - p.x) / 5)); } } const wail = 760 + 420 * Math.abs(((t * 1.35) % 2) - 1), on = race && w.calm <= 0; set(this.siren.o.frequency, wail * slow, 0.01); set(this.siren.o2.frequency, wail * 1.006 * slow, 0.01); set(this.siren.g.gain, on ? (p.dim ? 0.018 : 0.05 + 0.10 * Math.max(0, 1 - near / 40)) : 0, 0.1); set(this.siren.p.pan, pan, 0.1);
    } else for (const g of [E.g, E.whineG, E.intake, this.wind.g, this.rain, this.skid, this.hum, this.siren.g, this.heli]) set(g.gain, 0, 0.08);
    set(this.duck.frequency, mode === 'paused' ? 420 : mode === 'over' ? 900 : 700 + 17000 * rate ** 1.6, 0.05); this.music.frame(race || mode === 'over' ? w!.p.dim : 0, mode === 'race' && w ? Math.min(1, 0.45 + 0.13 * w.level + (w.p.boost > 0 ? 0.15 : 0)) : mode === 'over' ? 0.15 : 0.3);
  }
  get active() { return this.racing; }
}
