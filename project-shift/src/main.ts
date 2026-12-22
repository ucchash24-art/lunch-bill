import '@fontsource-variable/anybody/standard.css';
import '@fontsource-variable/instrument-sans';
import './ui/style.css';
import { Sound } from './audio/engine';
import { Input } from './core/input';
import { Adaptive, detectTier, type Tier } from './core/quality';
import { CARS, Save, daySeed, today, twist } from './core/save';
import { View, type Shot } from './render/view';
import { Autopilot } from './sim/autopilot';
import { DISTRICTS } from './sim/config';
import type { Kind } from './sim/entity';
import { World, type GameEvent } from './sim/world';
import { UI, touch, type Screen } from './ui/ui';

const WHY: Partial<Record<Kind, string>> = { police: 'Taken out by the police', suv: 'Stopped at a roadblock', truck: 'Under a truck', bus: 'Into a bus', tanker: 'Caught by the tanker', pod: 'Hit a freight pod', slab: 'Ran into a light gate', arc: 'Crossed a live rail', divider: 'Hit the tunnel wall', container: 'Hit a container' };
const store = (() => { try { return localStorage; } catch { return null; } })();

class Game {
  private save = new Save(store); private sound = new Sound(); private ui: UI; private input: Input; private view!: View; private world!: World; private demo: Autopilot | null = null; private mode: 'menu' | 'race' | 'over' = 'menu';
  private paused = false; private daily = false; private slow = 1; private slowT = 0; private overT = 0; private last = 0; private adapt = new Adaptive(); private demoT = 9; private lesson = 0; private taught = false; private cueT = 0;

  constructor() {
    this.ui = new UI(this.save, { drive: d => this.start(d), go: s => this.go(s), resume: () => this.pause(false), again: () => this.start(this.daily), quit: () => this.home(), shift: () => this.shift(), hold: () => this.pause(true), look: id => this.view.setLook(CARS.find(c => c.id === id)!.look), settings: (_, reload) => { this.apply(); if (reload) location.reload(); }, sound: (ok, buy) => (buy ? this.sound.buy() : this.sound.click(ok)) });
    this.input = new Input(document.getElementById('surface')!, { left: () => this.world.steer(-1), right: () => this.world.steer(1), up: () => this.world.boost(), down: () => this.world.brake(), shift: () => this.shift(), pause: () => { if (this.mode === 'race') this.pause(!this.paused); else if (this.ui.screen !== 'menu' && this.ui.screen !== 'load' && this.ui.screen !== 'race') this.home(); }, confirm: () => (document.querySelector<HTMLElement>(`#${this.ui.screen} .go, #${this.ui.screen} .main`))?.click(), any: () => this.sound.unlock() }, () => this.mode === 'race' && !this.paused);
    addEventListener('pointerdown', () => this.sound.unlock(), true); addEventListener('resize', () => this.resize()); document.addEventListener('visibilitychange', () => { if (document.hidden && this.mode === 'race' && !this.paused) this.pause(true); this.sound.suspend(document.hidden); this.last = 0; });
    void this.boot();
  }
  private async boot() {
    const canvas = document.getElementById('view') as HTMLCanvasElement;
    try {
      const probe = document.createElement('canvas').getContext('webgl2'); if (!probe) throw new Error('webgl'); const force = new URLSearchParams(location.search).get('q'), want = this.save.d.set.quality, tier = (force ?? (want === 'auto' ? detectTier(probe) : want)) as Tier; probe.getExtension('WEBGL_lose_context')?.loseContext();
      this.view = new View(canvas, tier); await this.view.load(k => this.ui.progress(k)); this.view.onThunder = () => this.sound.thunder(); canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); location.reload(); });
    } catch (e) { console.error(e); this.ui.fail(e instanceof Error && e.message === 'webgl' ? 'This game needs WebGL 2. Turn on hardware acceleration or try another browser.' : 'The game files could not be loaded. Check your connection and reload.'); return; }
    this.apply(); this.home(); requestAnimationFrame(t => this.loop(t));
  }
  private apply() { const s = this.save.d.set; this.sound.setVolume(s.music, s.sfx); if (this.view) { this.view.shake = s.shake ? 1 : 0; this.view.flashes = s.flashes ? 1 : 0.15; } }
  private resize() { this.view?.resize(innerWidth, innerHeight); }

  // --- States ------------------------------------------------------------------------------------------------------
  private go(s: Screen) { if (s === 'garage' && this.mode !== 'menu') this.home(); this.view.setLook(this.save.car.look); this.ui.show(s); if (s === 'settings' && this.paused) return; }
  private home() { this.mode = 'menu'; this.paused = false; this.slow = 1; this.slowT = 0; this.stage(); this.view.setLook(this.save.car.look); this.ui.clear(); this.ui.show('menu'); }
  /** The menu is the game, driven by the autopilot. */
  private stage() { this.world = new World(20 + Math.floor(Math.random() * 60), { ...this.save.spec(), armor: 99 }); this.world.calm = 1e9; this.demo = new Autopilot(this.world); this.demoT = 7; this.view.attach(this.world); this.resize(); }
  private start(daily: boolean) {
    this.daily = daily; const day = today(), t = twist(day); this.world = new World(daily ? daySeed(day) : (Math.random() * 2 ** 31) | 0, this.save.spec(), daily ? t.rules : {}); this.demo = null; this.mode = 'race'; this.paused = false; this.slow = 1; this.slowT = 0; this.lesson = 0; this.taught = this.save.d.seenHelp;
    this.view.setLook(this.save.car.look); this.view.attach(this.world); this.adapt.reset(); this.input.reset(); this.ui.clear(); this.ui.show('race'); if (daily) this.ui.pop(t.name, t.note);
  }
  private pause(on: boolean) { if (this.mode !== 'race') return; this.paused = on; this.input.reset(); this.last = 0; this.ui.show(on ? 'pause' : 'race'); }
  private shift() { if (this.mode !== 'race' || this.paused) return; if (this.world.shift()) { this.ui.punch(); navigator.vibrate?.(18); } }
  private finish() { const w = this.world, run = { score: Math.round(w.score), dist: Math.round(w.p.s), date: today(), car: this.save.d.car, daily: this.daily || undefined }, coins = w.coins + Math.floor(w.p.s / 100), record = this.save.finish(run, coins); this.save.d.seenHelp ||= this.taught; this.save.write(); this.ui.results({ run, coins, record, w, why: (w.killer && WHY[w.killer.kind]) || 'Wrecked' }); this.ui.show('results'); }

  // --- Feedback ----------------------------------------------------------------------------------------------------
  private bend(rate: number, t: number) { if (rate <= this.slow || this.slowT <= 0) { this.slow = rate; this.slowT = t; } }
  private feel(e: GameEvent) {
    const u = this.ui, plus = (v: number) => '+' + v.toLocaleString('en-GB');
    switch (e.type) {
      case 'shift': this.bend(0.4, 0.13); if (e.forced) u.pop('Out of energy'); break;
      case 'dodge': this.bend(0.22, 0.34); u.pop(e.close > 0.7 ? 'Perfect shift' : 'Clean shift', plus(e.points), e.close > 0.7); u.bump(); break;
      case 'near': if (e.insane) this.bend(0.32, 0.2); else this.bend(0.62, 0.09); u.pop(e.thread ? 'Threaded' : e.insane ? 'Insane near miss' : 'Near miss', plus(e.points), e.insane); u.bump(); break;
      case 'hit': this.bend(0.18, 0.12); navigator.vibrate?.(60); u.pop(this.world.p.armor === 1 ? 'Last armour' : 'Hit'); break;
      case 'takedown': this.bend(0.3, 0.28); u.pop('Takedown', plus(e.points), true); u.bump(); break;
      case 'escape': this.bend(0.4, 0.4); u.pop('Escaped', `${plus(e.points)}, ${e.coins} coins`, true); u.bump(); break;
      case 'heat': u.pop(e.level === 1 ? 'Police on you' : ['', '', 'More units', 'Roadblocks out', 'Helicopter up', 'Everyone is coming'][e.level]); if (e.level === 1 && !this.taught) u.tip('Fill the bar to escape. It fills fastest in the Echo.', 4); break;
      case 'land': if (e.points) { u.pop(e.air > 1.3 ? 'Huge air' : 'Air', plus(e.points)); u.bump(); } break;
      case 'rift': u.pop('Skyway', 'boosted', true); break;
      case 'jack': u.pop('Jackknife'); break; case 'district': u.pop(DISTRICTS[e.district].name); break;
      case 'repair': u.pop('Armour restored'); break; case 'dead': this.bend(0.16, 0.9); navigator.vibrate?.(180); break;
      case 'denied': if (e.what === 'shift') u.pop('Not enough energy'); break;
    }
  }
  /** Five short lessons on the first run, each cleared by doing the thing. The wall stops time until the player shifts. */
  private teach(evs: GameEvent[]): number {
    const w = this.world, u = this.ui, key = (k: string, t: string) => (touch ? t : `<kbd>${k}</kbd>`); if (this.taught) return 1; const did = (t: GameEvent['type']) => evs.some(e => e.type === t);
    if (this.lesson === 0) { u.tip(`${key('← →', 'Swipe left or right')} to change lane`, 9); if (did('steer')) { this.lesson = 1; this.cueT = 1.4; } }
    else if (this.lesson === 1) { if ((this.cueT -= 0.016) < 0) u.tip(`${key('↑', 'Swipe up')} to boost`, 9); if (did('boost') || w.p.s > 330) { this.lesson = 2; u.tip(''); } }
    else if (this.lesson === 2 && w.p.dim === 0) { const lanes = new Set<number>(); let d = 1e9; for (const e of w.ents) { const z = e.s - e.hl - w.p.s; if (e.mask === 0 && z > 0 && z < w.p.v * 1.25 && !['coin', 'cell', 'repair', 'ramp'].includes(e.kind)) { d = Math.min(d, z); for (let l = 0; l < 5; l++) if (Math.abs(e.x - (l - 2) * 3.4) < e.hw + 0.9) lanes.add(l); } } if (lanes.size === 5) { u.tip(`Blocked on this side only. ${key('Space', 'Tap Shift')} to cross to the Echo`, 0.4); return d < w.p.v * 0.75 ? 0.06 : 0.35; } }
    else if (this.lesson === 2 && did('shift')) { this.lesson = 3; u.tip('The Echo drains energy. Shift back before it runs out.', 4); }
    else if (this.lesson === 3 && w.p.dim === 0) { this.taught = true; this.save.d.seenHelp = true; this.save.write(); }
    return 1;
  }

  // --- Frame -------------------------------------------------------------------------------------------------------
  private loop(t: number) {
    requestAnimationFrame(q => this.loop(q)); this.input.poll(); const ms = this.last ? t - this.last : 16; this.last = t; const real = Math.min(0.05, ms / 1000), w = this.world, s = this.ui.screen; let rate = 1;
    if (!this.paused) {
      if (this.slowT > 0) { this.slowT -= real; rate = this.slow; } else this.slow += (1 - this.slow) * Math.min(1, real * 9), (rate = this.slow > 0.98 ? 1 : this.slow);
      if (this.mode === 'race') rate = Math.min(rate, this.guide); if (s === 'garage') rate = 0.35;
      const dt = real * rate; if (this.demo) { this.demo.update(dt); if ((this.demoT -= real) < 0) { this.demoT = 7; w.p.energy = 100; w.p.cool = 0; w.shift(); w.p.phase = 1; } } w.step(dt); const evs = w.events; w.events = [];
      for (const e of evs) { this.view.react(e); if (this.mode !== 'menu') { this.sound.react(e, w); this.feel(e); } } if (this.mode === 'race') this.guide = this.teach(evs);
      if (this.mode === 'race' && w.over) { this.mode = 'over'; this.overT = 0; } if (this.mode === 'over' && s === 'race' && (this.overT += real) > 1.7) this.finish(); if (this.mode === 'menu' && w.over) this.stage();
      if (s === 'garage') this.view.orbit += real * 0.35; const shot: Shot = this.mode === 'race' ? 'race' : this.mode === 'over' ? 'wreck' : s === 'garage' ? 'garage' : 'menu'; this.view.frame(real, dt, shot);
      if (this.mode === 'race') { this.ui.hud(w, real); if (this.adapt.update(ms)) { this.view.scale = this.adapt.scale; this.resize(); } }
      if (document.body.dataset.dim !== String(w.p.dim)) document.body.dataset.dim = String(w.p.dim);
    }
    this.sound.frame(w, real, rate, this.paused ? 'paused' : this.mode);
  }
  private guide = 1;
}
const game = new Game(); if (import.meta.env.DEV) (window as unknown as { game: Game }).game = game;
