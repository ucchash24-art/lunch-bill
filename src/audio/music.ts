/**
 * Generative score. A 16-step sequencer schedules a few bars ahead; `intensity` (0..1) opens layers:
 * pad → bass → drums → arpeggio → lead. Each mood fixes tempo, key, progression and drum language, and
 * phrases are seeded so an arena always has the same recognisable theme.
 */
import { Rng } from '../core/math';
export type Mood = 'menu' | 'battle' | 'boss' | 'win' | 'lose' | 'off';
interface Song { bpm: number; root: number; prog: number[][]; scale: number[]; swing: number; arp: number[]; lead: number[]; wave: OscillatorType; kick: string; snare: string }
const MIN = [0, 2, 3, 5, 7, 8, 10], DOR = [0, 2, 3, 5, 7, 9, 10], MAJ = [0, 2, 4, 5, 7, 9, 11], LYD = [0, 2, 4, 6, 7, 9, 11], PHR = [0, 1, 3, 5, 7, 8, 10];
const song = (m: Mood, seed: number): Song => {
  const r = new Rng(seed * 97 + 11), battle = m === 'battle', scale = m === 'menu' ? LYD : m === 'boss' ? PHR : [DOR, MIN, MAJ, MIN, LYD, PHR][seed % 6]!;
  const prog = m === 'menu' ? [[0, 2, 4, 6], [4, 6, 8, 10], [5, 7, 9, 11], [3, 5, 7, 9]] : m === 'boss' ? [[0, 2, 4], [1, 3, 5], [0, 2, 4], [5, 7, 9]] : r.pick([[[0, 2, 4], [5, 7, 9], [3, 5, 7], [4, 6, 8]], [[0, 2, 4], [3, 5, 7], [5, 7, 9], [6, 8, 10]], [[5, 7, 9], [6, 8, 10], [0, 2, 4], [0, 4, 7]]]);
  const lead: number[] = []; let n = 7; for (let i = 0; i < 32; i++) { if (r.chance(i % 4 === 0 ? 0.85 : i % 2 === 0 ? 0.45 : 0.16)) { n = Math.max(4, Math.min(14, n + r.pick([-2, -1, -1, 1, 1, 2, 3]))); lead.push(n); } else lead.push(-1); }
  return { bpm: m === 'menu' ? 96 : m === 'boss' ? 152 : [138, 144, 132, 148, 126, 150][seed % 6]!, root: m === 'menu' ? 50 : m === 'boss' ? 40 : [45, 47, 43, 41, 48, 42][seed % 6]!, prog, scale, swing: battle && seed % 2 ? 0.06 : 0, arp: r.pick([[0, 1, 2, 3, 2, 1], [0, 2, 1, 3], [3, 2, 1, 0, 1, 2]]), lead, wave: seed % 2 ? 'square' : 'sawtooth', kick: m === 'menu' ? 'x.......x.......' : m === 'boss' ? 'x..x..x.x..x..x.' : ['x...x...x...x...', 'x.....x...x.....', 'x..x....x..x..x.'][seed % 3]!, snare: m === 'menu' ? '................' : '....x.......x...' };
};
export class Music {
  intensity = 0.4; private s: Song | null = null; private mood: Mood = 'off'; private seed = -1; private step = 0; private next = 0; private iv = 0; private bus: GainNode | null = null; private lv = 0.4; private echo: DelayNode;
  constructor(private c: AudioContext, private out: GainNode, private noise: AudioBuffer) { this.echo = c.createDelay(1); this.echo.delayTime.value = 0.31; const fb = c.createGain(); fb.gain.value = 0.36; const wet = c.createGain(); wet.gain.value = 0.35; this.echo.connect(fb); fb.connect(this.echo); this.echo.connect(wet); wet.connect(out); }
  play(m: Mood, seed = 0): void {
    if (m === this.mood && seed === this.seed) return; this.mood = m; this.seed = seed; const c = this.c, old = this.bus; if (old) { old.gain.setTargetAtTime(0, c.currentTime, m === 'win' || m === 'lose' ? 0.12 : 0.5); setTimeout(() => old.disconnect(), 3000); } clearInterval(this.iv); this.s = null; if (m === 'off') return;
    this.bus = c.createGain(); this.bus.gain.value = 1; this.bus.connect(this.out); if (m === 'win' || m === 'lose') { this.sting(m === 'win'); return; }
    this.s = song(m, seed); this.step = 0; this.next = c.currentTime + 0.08; this.lv = m === 'menu' ? 0.7 : 0.3; this.iv = window.setInterval(() => this.tick(), 60);
  }
  private hz(deg: number, oct = 0): number { const s = this.s!, l = s.scale.length, o = Math.floor(deg / l), d = ((deg % l) + l) % l; return 440 * Math.pow(2, (s.root + s.scale[d]! + (o + oct) * 12 - 69) / 12); }
  private osc(t: number, type: OscillatorType, f: number, dur: number, v: number, cut: number, atk = 0.005, send = 0, det = 0): void { const c = this.c, o = c.createOscillator(), g = c.createGain(), lp = c.createBiquadFilter(); o.type = type; o.frequency.value = f; o.detune.value = det; lp.type = 'lowpass'; lp.frequency.setValueAtTime(cut, t); lp.frequency.exponentialRampToValueAtTime(Math.max(120, cut * 0.35), t + dur); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + atk); g.gain.setValueAtTime(v, t + Math.max(atk, dur * 0.5)); g.gain.linearRampToValueAtTime(0.0001, t + dur); o.connect(lp); lp.connect(g); g.connect(this.bus!); if (send) { const e = c.createGain(); e.gain.value = send; g.connect(e); e.connect(this.echo); } o.start(t); o.stop(t + dur + 0.02); }
  private hit(t: number, type: BiquadFilterType, f: number, dur: number, v: number): void { const c = this.c, n = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(); n.buffer = this.noise; b.type = type; b.frequency.value = f; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); n.connect(b); b.connect(g); g.connect(this.bus!); n.start(t, Math.random()); n.stop(t + dur + 0.02); }
  private kick(t: number, v: number): void { const c = this.c, o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.11); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.26); o.connect(g); g.connect(this.bus!); o.start(t); o.stop(t + 0.3); }
  private tick(): void {
    const s = this.s; if (!s || this.c.state !== 'running') return; const d = 60 / s.bpm / 4; if (this.next < this.c.currentTime - 0.3) this.next = this.c.currentTime + 0.05; this.lv += (this.intensity - this.lv) * 0.03; if (this.mood === 'menu') this.lv = 0.62;
    while (this.next < this.c.currentTime + 0.22) {
      const i = this.step % 16, bar = Math.floor(this.step / 16), ch = s.prog[bar % s.prog.length]!, L = this.lv, t = this.next + (i % 2 ? s.swing * d : 0), menu = this.mood === 'menu';
      if (i === 0) for (const [k, n] of ch.entries()) for (const dt of [-7, 7]) this.osc(t, 'sawtooth', this.hz(n, 1), d * 16.5, menu ? 0.028 : 0.02 + L * 0.008, menu ? 1500 : 900 + L * 900, d * 3, 0.1, dt + k);
      const bp = menu ? 'x.......x.....x.' : this.mood === 'boss' ? 'x.xxx.xxx.xxx.xx' : 'x.x..x.xx.x..x.x'; if (L > 0.15 && bp[i] === 'x') this.osc(t, menu ? 'triangle' : 'sawtooth', this.hz(ch[0]! + (i === 13 || i === 14 ? 4 : 0), 0), d * (menu ? 5 : 1.6), menu ? 0.16 : 0.15, menu ? 700 : 420 + L * 1300, 0.004);
      if (L > 0.28 && s.kick[i] === 'x') this.kick(t, menu ? 0.4 : 0.62); if (L > 0.4 && s.snare[i] === 'x') { this.hit(t, 'bandpass', 1900, 0.15, 0.42); this.hit(t, 'highpass', 5000, 0.09, 0.16); }
      if (L > 0.34 && (menu ? i % 4 === 2 : i % 2 === 0 || L > 0.7)) this.hit(t, 'highpass', 8500, i % 4 === 2 ? 0.075 : 0.028, menu ? 0.05 : 0.085); if (!menu && L > 0.4 && bar % 4 === 3 && i > 11) this.hit(t, 'bandpass', 600 + i * 90, 0.1, 0.3);
      if (L > 0.5 || menu) { const a = s.arp[this.step % s.arp.length]!; if (!menu || i % 2 === 0) this.osc(t, menu ? 'triangle' : s.wave, this.hz(ch[a % ch.length]! + (a >= ch.length ? 7 : 0), 2), d * (menu ? 2.2 : 0.9), menu ? 0.05 : 0.032, 2600 + L * 2400, 0.003, 0.5); }
      const ld = s.lead[(this.step >> (menu ? 1 : 0)) % 32]!; if (ld >= 0 && (menu ? bar % 8 > 3 && i % 2 === 0 : L > 0.72)) this.osc(t, menu ? 'sine' : 'square', this.hz(ld, menu ? 1 : 1), d * (menu ? 5 : 2.1), menu ? 0.07 : 0.045, 3200, 0.012, 0.6);
      this.next += d; this.step++;
    }
  }
  private sting(win: boolean): void {
    this.s = { ...song('menu', 0), root: win ? 50 : 45, scale: win ? MAJ : MIN }; const t = this.c.currentTime + 0.1; const seq = win ? [[0, 0], [0.16, 2], [0.32, 4], [0.5, 7], [0.86, 6], [1.04, 7], [1.22, 9]] : [[0, 7], [0.4, 6], [0.8, 4], [1.3, 2], [1.9, 0]];
    for (const [a, n] of seq as [number, number][]) { this.osc(t + a, win ? 'sawtooth' : 'triangle', this.hz(n, 1), 0.6, 0.1, 3400, 0.01, 0.6); this.osc(t + a, 'square', this.hz(n, 0), 0.5, 0.05, 1600, 0.01); }
    const e = t + (win ? 1.5 : 2.4); for (const n of [0, 2, 4, 7]) for (const dt of [-8, 8]) this.osc(e, 'sawtooth', this.hz(n, 1), win ? 3.4 : 4, 0.045, win ? 3600 : 1100, 0.06, 0.3, dt); this.osc(e, 'sawtooth', this.hz(0, -1), 3.2, 0.17, 700, 0.02); if (win) { this.kick(e, 0.7); this.hit(e, 'highpass', 4500, 1.3, 0.16); }
    this.s = null;
  }
}
