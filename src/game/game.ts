import * as THREE from 'three';
import { World, type Meet } from '../core/world';
import { Audio } from '../core/audio';
import { Input, type Action } from '../core/input';
import { BOARDS, SUITS, Save, type BossId } from '../core/save';
import { Score } from '../core/score';
import { Items, SPECS, hitTest } from '../world/items';
import { Lightning } from '../world/lightning';
import { Hazards } from '../bosses/hazards';
import type { Boss, Ctx } from '../bosses/boss';
import { Kraken } from '../bosses/kraken';
import { Leviathan } from '../bosses/leviathan';
import { StormKing } from '../bosses/stormking';
import { Abyss } from '../bosses/abyss';
import { Director } from './director';
import { CHAPTERS, type Mode } from './script';
import type { UI } from '../ui/ui';

const BOSSES: Record<BossId, new (c: Ctx) => Boss> = { kraken: Kraken, leviathan: Leviathan, stormking: StormKing, abyss: Abyss };
export type State = 'menu' | 'run' | 'paused' | 'wipeout' | 'over' | 'complete';
const DANGER = 0.55;

/** Rules: hits, scoring, set pieces, bosses and state changes. */
export class Game {
  readonly world: World; readonly audio = new Audio(); readonly input: Input; readonly save = new Save(); readonly items: Items;
  readonly score = new Score(); readonly bolts = new Lightning(); readonly hazards: Hazards; readonly director: Director;
  state: State = 'menu'; mode: Mode = 'endless'; chapter = 0; boss: Boss | null = null;
  time = 0; private scale = 1; private scaleTo = 1; private stateT = 0; private target = 0; private heroT = 0; private thunder = 4; private ready = false; private hints = 0; private cause = ''; private airX2 = false; private pearlRun = 0;
  constructor(canvas: HTMLCanvasElement, private ui: UI) {
    this.world = new World(canvas); this.items = new Items(this.world); this.world.scene.add(this.bolts.group); this.input = new Input(canvas);
    this.hazards = new Hazards(this.world, this.audio, (why) => this.hurt(why, false), k => { this.score.addCharge(0.13); this.reward(k === 'slam' ? 'Dodged' : k === 'dive' ? 'Ducked it' : 'Cleared it', 120); }, k => ui.prompt(k === 'jump' ? 'Jump' : 'Dive'));
    this.director = new Director(this.world, this.items, {
      swellComing: () => { ui.announce('Mega swell', 'Hold on, then trick'); this.audio.roar(28, 2.6, 0.5); },
      launch: () => { const w = this.world, big = w.breakers.list.find(b => b.live && b.H === 15); if (big) { big.met = true; w.breakers.tear(big, w.player.x, w.player.y + 2); } this.audio.fx('smash'); w.cam.kick(1); w.crowns.burst(w.player.x, w.player.y, -1, { reach: 11, height: 12, up: true, life: 1.3, drift: 0.5 }); w.crowns.burst(w.player.x, w.player.y + 2, -1, { reach: 13, height: 6, hole: 1.2, life: 1.2, drift: 0.7 }); w.view.grade.uniforms.uFade.value = 0.4; this.input.rumble(1, 350); this.world.player.launch(23); this.world.player.y += 0.3; this.airX2 = true; this.scaleTo = 0.5; this.heroT = 1.75; this.world.cam.to('hero', 0.45); this.audio.fx('special', 0.5); this.world.splash(this.world.player.x, 90, 12, 0.9); ui.prompt(this.input.touch ? 'Flick for tricks' : 'Q / E for tricks'); },
      barrelIn: () => { ui.announce('Barrel', 'Every metre counts triple'); this.world.cam.kick(0.5); }, barrelOut: () => { this.reward('Barrel cleared', 600, 0.3); this.world.splash(this.world.player.x, 90, 11, 0.8); },
      boss: (id, level) => this.startBoss(id, level), finished: () => this.finish(),
    });
    this.world.events = { meet: (how, b) => { if (!b.fixed) this.meet(how); else if (this.state === 'run') { this.audio.fx('smash', 0.8); this.input.rumble(0.8, 250); } },
      jump: perfect => { this.audio.fx('jump'); if (perfect && this.state === 'run') this.reward('Crest jump', 60, 0.03); }, dive: () => this.audio.fx('dive'), boost: () => this.audio.fx('boost'), trick: () => this.audio.fx('trick'),
      land: (i, tricks, clean, air) => this.landed(i, tricks, clean, air), surface: () => this.audio.fx('land', 0.4),
    };
    this.input.onAction = a => this.action(a); this.input.onFirstGesture = () => { this.audio.unlock(); };
    this.applySettings(); this.applyGear(); this.toMenu();
    document.addEventListener('visibilitychange', () => { this.audio.suspend(document.hidden); if (document.hidden) { this.pause(); this.save.write(); } });
    addEventListener('blur', () => { if (this.state === 'run' && !this.input.touch) this.pause(); });
  }
  get canRetryChapter() { return this.mode === 'expedition'; }
  applySettings() {
    const s = this.save.data.settings, v = this.world.view, t = s.quality === 'auto' ? v.auto : s.quality; if (t !== v.tier) v.setTier(t); v.allowAdaptive = s.quality === 'auto';
    if (!v.allowAdaptive && v.adaptive.scale < 1) { v.adaptive.reset(); v.resize(); }
    this.audio.setVolumes(s.music, s.sfx); this.world.cam.shakeScale = s.shake ? 1 : 0.12; this.input.sensitivity = s.sensitivity;
  }
  applyGear(board = this.save.data.board, suit = this.save.data.suit) { const b = BOARDS.find(x => x.id === board)!, s = SUITS.find(x => x.id === suit)!; this.world.surfer.setLook({ board: [...b.colors] as [string, string, string], suit: s.suit, trim: s.trim }); }

  toMenu() {
    this.clearRun(); this.state = 'menu'; this.input.enabled = false; const w = this.world; w.env.setMood('azure', 0); w.seaState = 0.75; w.sea.state = 0.75; w.tsunami.threat = 0.32; w.reset(); w.player.base = 26; w.surfer.root.visible = true; w.cam.to('menu', 0); this.audio.play('menu'); this.audio.intensity = 0.4; w.view.grade.uniforms.uFade.value = w.view.grade.uniforms.uHurt.value = 0; this.ui.show('menu'); this.scale = this.scaleTo = 1;
  }
  private clearRun() { this.boss?.dispose(); this.boss = null; this.hazards.clear(); this.items.clear(); this.ui.bossBar(null); this.input.clear(); this.heroT = 0; this.airX2 = false; }
  start(mode: Mode, chapter = 0) {
    this.audio.unlock(); this.clearRun(); const w = this.world, warm = this.state === 'menu'; this.mode = mode; this.chapter = chapter; this.state = 'run'; this.stateT = 0; this.scale = this.scaleTo = 1; this.target = 0; this.ready = false; this.pearlRun = 0; this.cause = ''; this.waves = this.save.data.runs > 3 ? 9 : 0;
    Object.assign(this.score, new Score()); w.env.flash = 0; w.reset(); w.surfer.root.visible = true; w.tsunami.threat = 0.15; if (!warm) w.tsunami.snap(); this.director.begin(mode, chapter);
    if (warm) w.cam.to('chase', 1.7); else w.cam.to('chase', 0); w.view.grade.uniforms.uFade.value = warm ? 0 : 0.7; w.view.grade.uniforms.uHurt.value = 0;
    this.input.enabled = true; this.input.clear(); this.audio.play('ride'); this.audio.intensity = 0.35; this.ui.show('hud'); this.save.data.runs++; this.hints = this.save.data.runs <= 2 ? 0 : 99;
    if (mode === 'expedition') this.ui.announce(CHAPTERS[chapter].name, CHAPTERS[chapter].text, 5); else if (mode === 'rush') this.ui.announce('Boss rush', 'Four monsters, one life', 3);
  }
  retry() { this.start(this.mode, this.chapter); }
  pause() { if (this.state !== 'run') return; this.state = 'paused'; this.input.enabled = false; this.input.clear(); this.ui.show('pause'); }
  resume() { if (this.state !== 'paused') return; this.state = 'run'; this.input.enabled = true; this.ui.show('hud'); this.scale = 0.15; }

  private action(a: Action) {
    if (a === 'pause') { if (this.state === 'run') this.pause(); else if (this.state === 'paused') this.resume(); return; }
    if (this.state !== 'run') return; const p = this.world.player;
    switch (a) {
      case 'jump': if (!p.grounded && p.airTime > 0.15) p.doTrick('flip'); else p.jump(); break;
      // on touch, a fast sideways drag on the water is steering, not a spin
      case 'dive': p.duck(); break; case 'spinL': if (!this.input.touch || !p.grounded) p.doTrick('spin', 1); break; case 'spinR': if (!this.input.touch || !p.grounded) p.doTrick('spin', -1); break; case 'flip': p.doTrick('flip'); break;
      case 'boost': p.boostBurst(); break; case 'special': this.special(); break;
    }
  }
  private reward(label: string, pts: number, charge = 0) { const m = this.score.mult, got = this.score.action(pts, charge); this.ui.pop(label, got, m); }
  /** Head-on with a breaker. Never fatal: how you meet it decides what you get. */
  private meet(how: Meet) {
    if (this.state !== 'run') return; const p = this.world.player, w = this.world, S = this.score; this.waves++;
    if (how === 'over') { this.reward('Cleared the wave', 150, 0.08); this.audio.fx('near'); return; }
    if (how === 'under') { this.reward('Duck dive', 90, 0.06); this.audio.fx('dive'); this.audio.fx('smash', 0.35); this.input.rumble(0.3, 120); return; }
    this.audio.fx('smash', how === 'lip' ? 0.7 : 1); this.input.rumble(how === 'boost' ? 1 : 0.7, 260);
    if (how === 'lip') { this.scale = 0.3; p.launch(17); this.reward('Off the lip', 200, 0.1); }
    else if (how === 'boost') { this.scale = 0.07; p.boost = Math.min(1, p.boost + 0.18); p.speed += 7; p.launch(13); S.smashes++; this.reward('Smashed through', 260, 0.12); }
    else { this.scale = 0.12; p.speed *= 0.72; w.tsunami.threat = Math.min(0.5, Math.max(w.tsunami.threat, w.tsunami.threat + 0.07)); this.reward('Punched through', 70, 0.04); if (this.waves < 4) this.ui.hint(this.input.touch ? 'Double tap to boost through waves' : 'Boost into a wave to smash it, or jump the lip'); }
  }
  private waves = 0;
  private landed(impact: number, tricks: string[], clean: boolean, air: number) {
    this.audio.fx('land', Math.min(1, impact / 26)); if (this.state !== 'run') return; const x2 = this.airX2 ? 2 : 1; this.airX2 = false;
    if (!clean) { this.stumble('Bailed the trick', 0.25); return; }
    if (tricks.length) { const s = tricks.filter(t => t === 'spin').length, f = tricks.length - s, name = [s && `${s * 360} spin`, f && (f > 1 ? `${f}x backflip` : 'Backflip')].filter(Boolean).join(' + '); this.score.tricks += tricks.length; this.world.player.boost = Math.min(1, this.world.player.boost + 0.22 * tricks.length); this.reward(name, (150 * s + 220 * f) * tricks.length * x2, 0.14 * tricks.length); }
    else if (air > 1.3) this.reward('Big air', 100 * x2, 0.05);
  }
  private special() {
    if (!this.score.useSpecial()) { this.ui.nudge('special'); return; } const w = this.world, p = w.player; this.ready = false;
    w.sea.ring.set(p.x, 0, 0, 3.4); this.audio.fx('special'); w.cam.kick(1.3); this.ui.announce('Break the deep', '', 1.3); w.view.grade.uniforms.uFade.value = 0.35; w.splash(p.x, 130, 15, 0.9); p.invuln = Math.max(p.invuln, 1.6); w.tsunami.threat = Math.max(0.1, w.tsunami.threat - 0.35); this.hazards.clear();
    this.shockHit = false;
  }
  private shockHit = true;
  private shock(dt: number) {
    const r = this.world.sea.ring; if (r.w === 0) return; r.z += dt * 115; r.w = 3.4 * Math.max(0, 1 - r.z / 190);
    for (const b of this.world.breakers.list) if (b.live && !b.met && -b.z < r.z) { b.met = true; this.world.breakers.tear(b, r.x, 2); this.score.add(100); this.audio.fx('smash', 0.6); }
    for (const i of this.items.list) if (SPECS[i.kind].breakable && !i.dead && Math.hypot(i.x - r.x, i.z) < r.z) { this.items.smash(i, 2); this.score.add(40); this.audio.fx('stumble'); }
    if (!this.shockHit && r.z > 80) { this.shockHit = true; this.boss?.shock(); } if (r.z > 185) r.set(0, 0, 0, 0);
  }
  /** Returns true if the hit landed */
  private hurt(why: string, lethal: boolean): boolean {
    const p = this.world.player; if (this.state !== 'run' || p.invuln > 0) return false;
    if (lethal || this.world.tsunami.threat > DANGER) { this.wipeout(why); return true; }
    this.stumble({ lightning: 'Struck', slam: 'Slammed', sweep: 'Swept', wave: 'Washed over' }[why] ?? 'Clipped', 0.5); this.cause = why; return true;
  }
  private stumble(label: string, threat: number) {
    const w = this.world, p = w.player; w.tsunami.threat = Math.min(1, w.tsunami.threat + threat); p.slow = 0.9; p.invuln = 1.3; this.score.drop(); w.surfer.hit(); w.cam.kick(1); w.view.grade.uniforms.uHurt.value = 0.9; this.audio.fx('stumble'); w.splash(p.x, 60, 7, 0.5); this.ui.pop(label, 0, 1, true); if (navigator.vibrate) navigator.vibrate(60);
    if (w.tsunami.threat > DANGER) this.ui.warn(true);
  }
  private wipeout(why: string) {
    const w = this.world; this.cause = why; this.state = 'wipeout'; this.stateT = 0; this.input.enabled = false; w.player.frozen = true; w.splash(w.player.x, 160, 14, 0.9); w.cam.kick(1.6); w.view.grade.uniforms.uHurt.value = 1; this.audio.fx('crash'); this.scaleTo = 0.55; w.cam.to('wipeout', 0.5); w.surfer.root.visible = false; if (navigator.vibrate) navigator.vibrate([80, 40, 160]);
  }
  private bank() { const d = this.save.data, s = Math.round(this.score.points), m = Math.round(this.world.dist); const record = this.mode === 'endless' && s > d.best; if (this.mode === 'endless') { d.best = Math.max(d.best, s); d.bestDist = Math.max(d.bestDist, m); } if (this.mode === 'rush') d.rushBest = Math.max(d.rushBest, s); d.pearls += this.pearlRun; this.save.write(); return { score: s, dist: m, record }; }
  private over() { const r = this.bank(); this.state = 'over'; this.stateT = 0; this.ui.results({ ...r, combo: this.score.best, tricks: this.score.tricks, nears: this.score.nears, pearls: this.pearlRun, cause: this.cause, mode: this.mode, chapter: this.chapter, won: false }); }
  private finish() {
    const r = this.bank(), d = this.save.data; this.state = 'complete'; this.input.enabled = false; this.audio.fx('win'); this.scaleTo = 1; this.world.cam.to('hero', 2);
    if (this.mode === 'expedition') { d.chapter = Math.max(d.chapter, this.chapter + 1); if (this.chapter === CHAPTERS.length - 1) { d.finished = true; this.world.env.setMood('dawn', 5); this.world.seaState = 0.6; this.world.tsunami.threat = -0.7; } }
    if (this.mode === 'rush') { this.world.env.setMood('dawn', 5); } this.save.write();
    this.ui.results({ ...r, combo: this.score.best, tricks: this.score.tricks, nears: this.score.nears, pearls: this.pearlRun, cause: '', mode: this.mode, chapter: this.chapter, won: true });
  }

  private startBoss(id: BossId, level: number) {
    this.items.clear(); this.hazards.clear(); const w = this.world; w.breakers.clear();
    const ctx: Ctx = { world: w, audio: this.audio, hazards: this.hazards, bolts: this.bolts, level, announce: (a, b) => this.ui.announce(a, b), hint: t => this.ui.hint(t), whirl: (x, z, r) => this.items.whirl(x, z, r),
      damaged: by => { this.reward(by === 'core' ? 'Core hit' : 'Deep strike', 500, by === 'core' ? 0.25 : 0); this.ui.bossBar(this.boss); this.scale = 0.12; },
      dying: () => { this.scale = 0.1; this.scaleTo = 0.7; w.cam.target.copy(this.boss!.focus); w.cam.orbit = -0.3; w.cam.to('boss', 1.2); w.player.invuln = 9; this.ui.bossBar(null); this.ui.cinema(true); },
      defeated: () => this.bossDown() };
    const b = this.boss = new BOSSES[id](ctx); void w.view.renderer.compileAsync(b.group, w.view.camera, w.scene);
    w.env.setMood(b.mood, 3); w.tsunami.threat = 0.1; w.cam.target.copy(b.focus); w.cam.orbit = 0.25; w.cam.to('boss', 1.1); w.player.invuln = 5.5; this.audio.play(b.theme); this.audio.intensity = 0.8; this.audio.roar(b.pitch, 3.4, 1); this.ui.cinema(true); this.ui.bossTitle(b.name, b.title);
  }
  private bossDown() {
    const b = this.boss!; if (!this.save.data.slain.includes(b.id)) { this.save.data.slain.push(b.id); const g = [...BOARDS, ...SUITS].find(x => 'boss' in x && x.boss === b.id); if (g) { this.save.data.owned.push(g.id); this.ui.hint(`Unlocked: ${g.name}`); } this.save.write(); }
    this.reward(`${b.name} defeated`, 3000, 0.5); this.pearlRun += 25; b.dispose(); this.boss = null; this.hazards.clear(); this.world.cam.to('chase', 1.2); this.world.player.invuln = 2.5; this.scaleTo = 1; this.ui.cinema(false); this.audio.fx('win'); this.audio.play('ride'); this.audio.intensity = 0.6; this.director.bossDone();
  }
  private bossTick(dt: number, moved: number) {
    const b = this.boss; if (!b) return; const was = b.state; b.update(dt, moved);
    if (was === 'intro' && b.state === 'fight') { this.world.cam.to('chase', 0.9); this.ui.cinema(false); this.ui.bossBar(b); }
    if (b.state !== 'intro' && b.state !== 'dying' && Math.random() < dt * 0.45) this.items.add('pearl', Math.random() * 26 - 13, -200);
  }

  private collide(dt: number) {
    const p = this.world.player, S = this.score;
    for (const i of this.items.list) {
      if (i.dead) continue; const s = SPECS[i.kind];
      if (i.kind === 'pearl') {
        const near = Math.abs(i.x - p.x); if (i.z > -6 && i.z < 2 && near < 3) i.x += (p.x - i.x) * Math.min(1, dt * 12);
        if (Math.abs(i.z) < 1.5 && near < 1.4 && Math.abs(i.y - p.y - 0.8) < 2.3) { i.dead = true; this.pearlRun++; S.pearls++; S.add(10); S.addCharge(0.012); this.audio.fx('pearl', S.pearls % 8); this.world.spray.emit({ x: i.x, y: i.y, z: i.z, n: 7, spread: 4, size: 0.3, life: 0.4, color: '#ffd070', glow: 1, vz: -p.speed * 0.5 }); }
        continue;
      }
      const h = hitTest(i, p.x, p.y, p.diving);
      if (h !== 'none' && p.invuln <= 0) {
        const lethal = s.lethal && h === 'direct'; if (i.kind !== 'wreck' && i.kind !== 'spire') this.items.smash(i); i.passed = true; if (h === 'glance') p.vx = Math.sign(p.x - i.x || 1) * 15;
        this.hurt(i.kind, lethal); if (this.state !== 'run') return; continue;
      }
      if (!i.passed && i.z > s.hz + 0.6) { i.passed = true; if (p.invuln > 0) continue; const side = Math.abs(i.x - p.x) - s.hx; if (side < 0) { S.nears++; this.reward(p.diving || p.dive > 0 ? 'Slipped under' : 'Cleared', 80, 0.07); this.audio.fx('near'); } else if (side < 1.7) { S.nears++; this.reward('Near miss', 60, 0.08); this.audio.fx('near'); this.world.cam.kick(0.25); } }
    }
    for (const h of this.items.whirls) { const dx = h.x - p.x, d = Math.hypot(dx, h.z); if (d < h.r * 1.7 && p.grounded) p.vx += Math.sign(dx) * (1 - d / (h.r * 1.7)) * 62 * dt; if (!h.hit && d < 2.6 && p.grounded) { h.hit = true; this.hurt('whirlpool', false); } }
  }
  private tutorial() {
    if (this.boss) return;
    const t = this.input.touch, L: [number, string][] = [[25, t ? 'Drag left or right to steer' : 'A / D to steer'], [120, t ? 'Swipe up to jump, best at the top of a swell' : 'Space to jump, best at the top of a swell'], [230, t ? 'Swipe down to dive under' : 'S to dive under'], [340, t ? 'Double tap to boost' : 'Hold Shift to boost'], [440, t ? 'In the air: swipe up to flip, sideways to spin' : 'In the air: Q to spin, E to flip']];
    if (this.hints < L.length && this.world.dist > L[this.hints][0]) this.ui.hint(L[this.hints++][1]);
  }
  update(real: number) {
    this.input.poll();
    const w = this.world, p = w.player; this.time += real; if (this.state === 'paused') { w.view.render(); return; }
    this.scale += (this.scaleTo - this.scale) * (1 - Math.exp(-real * 7)); const dt = real * this.scale; this.stateT += real; let drag: number | null = null;
    if (this.input.touch) { const d = this.input.takeDrag(); this.target = Math.max(p.x - 9, Math.min(p.x + 9, Math.max(-16, Math.min(16, this.target + d)))); drag = this.target; } else this.target = p.x;
    if (this.state === 'menu' || this.state === 'complete') { w.step(dt, { steer: Math.sin(this.time * 0.4) * 0.12 - p.x * 0.05, boostHeld: false, drag: null }); this.items.update(dt, p.speed * dt, this.time); }
    else if (this.state === 'run') {
      const before = w.dist, cut = this.boss?.state === 'intro' || this.boss?.state === 'dying'; w.step(dt, { steer: cut ? -p.x * 0.1 : this.input.steer, boostHeld: this.input.boostHeld && !cut, jumpHeld: this.input.jumpHeld, drag: cut ? 0 : drag }); const moved = w.dist - before;
      this.items.update(dt, moved, w.time); this.shock(dt); this.hazards.update(dt); this.bossTick(dt, moved); if (this.state === 'run') { this.collide(dt); }
      this.score.update(dt, moved * (w.barrel.inside > 0.3 ? 3 : 1)); if (this.state === 'run') this.director.update(dt); this.tutorial();
      const th = w.tsunami; if (!this.boss || this.boss.state !== 'dying') th.threat = Math.max(0.1 + this.director.diff * 0.14, th.threat - dt * (p.boosting ? 0.13 : 0.055)); if (th.threat < DANGER) this.ui.warn(false);
      if (this.heroT > 0) { this.heroT -= dt; if (this.heroT <= 0 || (p.grounded && this.heroT < 1.4)) { this.heroT = 0; this.scaleTo = 1; w.cam.to('chase', 0.55); } }
      if (!this.ready && this.score.charge >= 1) { this.ready = true; this.audio.fx('ready'); this.ui.hint(this.input.touch ? 'Two-finger tap: Break the deep' : 'Press F: Break the deep'); }
      this.audio.intensity += (Math.min(1, (this.boss ? 0.75 : 0.35) + th.threat * 0.5 + (p.boosting ? 0.15 : 0)) - this.audio.intensity) * dt;
    } else { // wipeout or game over: the wave rolls over everything
      const gap = w.tsunami.u; w.step(dt, { steer: 0, boostHeld: false, drag: null }); this.items.update(dt, 0, w.time); if (this.boss) this.boss.update(dt, 0);
      if (this.state === 'wipeout') { const k = Math.min(1, this.stateT / 0.95); gap.uGap.value = w.tsunami.gap * (1 - k * k) - 12 * k * k; w.view.grade.uniforms.uFade.value = Math.max(0, (k - 0.55) / 0.45) * 0.92; if (this.stateT > 1) this.over(); } else { gap.uGap.value = 150; w.tsunami.threat = 0.2; }
    }
    this.thunder -= dt; if (w.env.storm > 0.6 && this.thunder < 0) { this.thunder = 2.5 + Math.random() * 6; const x = (Math.random() * 2 - 1) * 420, z = -520 - Math.random() * 300; this.bolts.strike(new THREE.Vector3(x + 40, 300, z), new THREE.Vector3(x, 0, z), 2.6, 0.45); w.env.flash = 0.4; if (this.state === 'run') this.audio.fx('zap', 0.4); }
    this.bolts.update(dt); this.audio.update({ speed: p.speed, threat: w.tsunami.threat, carve: p.carve, air: !p.grounded, barrel: w.barrel.inside, under: p.diving, quiet: this.state !== 'run', loom: w.looming });
    this.ui.frame(this, real); w.view.render();
  }
}
