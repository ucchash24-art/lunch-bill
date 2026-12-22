/** Application shell: owns the single render loop, screen routing, modals and the lifecycle of matches. */
import '@fontsource-variable/saira/wdth.css';
import './style.css';
import { Gfx, guessTier } from '../engine/gfx';
import { Audio } from '../audio/audio';
import { Controls } from '../controls/controls';
import { Store, type Settings } from '../storage/save';
import { Portraits } from './portraits';
import { Stage } from './stage';
import { Match, type Driver } from '../game/match';
import { Session } from '../game/session';
import { applyMatch, loadout, refresh, type Result, type Reward } from '../progression/progress';
import { FIGHTER, FIGHTERS } from '../characters/roster';
import { MODES, type ModeId } from '../game/modes';
import { BOSSES, type BossId } from '../bosses/boss';
import type { Difficulty } from '../ai/brain';
import type { PlayerSpec, WorldConfig } from '../game/world';
import { h, cls } from './dom';
import { icon } from './icons';
import { btn, dialog, scoreboard } from './parts';
import { GamepadInput } from '../controls/gamepad';
import { Haptics } from '../controls/haptics';
import { SCREENS, type ScreenName } from './screens';
import { TIPS } from './copy';

export interface Setup { mode: ModeId; arena: string; diff: Difficulty; boss: BossId; ladder: boolean }
export interface Screen { el: HTMLElement; dispose?: () => void; back?: () => void }
export class App {
  store = new Store(); haptics = new Haptics(); pad!: GamepadInput; gfx!: Gfx; audio = new Audio(); controls!: Controls; portraits!: Portraits; stage!: Stage; match: Match | null = null; screen: ScreenName | '' = ''; setup: Setup = { mode: 'elim', arena: 'isles', diff: 'normal', boss: 'colossus', ladder: false }; private cur: Screen | null = null; private ui = h('div', { class: 'ui' }); private layer = h('div', { class: 'gamelayer' }); private modals = h('div', { class: 'modals' }); private toasts = h('div', { class: 'toasts', 'aria-live': 'polite' }); private loadEl: HTMLElement | null = null; private last = 0; private paused: HTMLElement | null = null; private score: HTMLElement | null = null; private scoreT = 0; private replay: (() => void) | null = null; private busy = false;
  constructor(private root: HTMLElement, private canvas: HTMLCanvasElement) {}
  get save() { return this.store.data; }
  get settings(): Settings { return this.store.data.settings; }

  async start(boot: (k: number, s: string) => void): Promise<void> {
    boot(0.05, 'Opening your profile'); await this.store.open(); this.store.onError = m => this.toast(m, 'bad'); refresh(this.save); const s = this.settings;
    this.gfx = new Gfx(this.canvas, s.tier === 'auto' ? guessTier() : s.tier); this.gfx.adaptive = s.adaptive; this.gfx.onLost = l => { if (l) this.toast('The graphics driver reset. Restoring the view.', 'bad'); }; this.audio.setVols(s.vols); this.controls = new Controls(this.canvas, { bindings: s.bindings, sens: s.sens, invert: s.invert, mouseFlight: s.mouseFlight }); this.controls.onAny = () => this.audio.unlock(); this.gamepad(); addEventListener('pointerdown', () => this.audio.unlock(), { capture: true }); addEventListener('keydown', () => this.audio.unlock(), { capture: true });
    this.portraits = new Portraits(this.gfx); this.stage = new Stage(this.gfx); this.root.append(this.layer, this.ui, this.modals, this.toasts, h('div', { class: 'rotate' }, h('div', { html: icon('rotate') }), h('b', null, 'Turn your phone sideways'), h('p', null, 'Skybreak needs the wide view. Unlock rotation if the screen does not follow.'))); this.device();
    boot(0.25, 'Raising the academy'); await new Promise(r => setTimeout(r, 0)); await this.stage.build(); boot(0.6, 'Sculpting fighters'); await this.stage.hero(this.save.char, loadout(this.save, this.save.char).skin); await this.portraits.get(this.save.char, loadout(this.save, this.save.char).skin); boot(0.95, 'Clearing for take-off'); this.stage.look('menu', 'flight'); this.stage.frame(0);
    document.addEventListener('visibilitychange', () => { if (document.hidden) { if (!this.paused) this.pause(); this.audio.suspend(true); } else { this.last = performance.now(); this.audio.suspend(false); } });
    addEventListener('keydown', e => { if (e.key === 'Escape' && !this.match && !this.modals.children.length && !this.controls.capture) { this.cur?.back?.(); } });
    this.ui.addEventListener('pointerover', e => { if ((e.target as HTMLElement).closest('button') && e.pointerType === 'mouse' && (e.target as HTMLElement).closest('button') !== (e.relatedTarget as HTMLElement | null)?.closest?.('button')) this.audio.play('ui', undefined, 1); });
    addEventListener('click', e => { const b = (e.target as HTMLElement).closest('button'); if (b && !b.classList.contains('act')) this.audio.play(b.classList.contains('back') ? 'uiback' : b.classList.contains('go') ? 'uigo' : 'ui', undefined, 1.35); });
    this.audio.mood('menu'); if (this.store.health === 'recovered') this.toast('Your last save was damaged, so the previous good copy was restored.'); else if (this.store.health === 'fallback') this.toast('This browser limits storage. Progress is kept in a smaller backup.');
    this.go(this.save.seen.intro ? 'menu' : 'welcome'); this.last = performance.now(); requestAnimationFrame(this.loop); void (async () => { for (const f of FIGHTERS) await this.portraits.get(f.id, loadout(this.save, f.id).skin); })();
  }
  private device(): void { const d = this.controls.device; cls(document.documentElement, 'touch', d === 'touch'); cls(document.documentElement, 'pad', d === 'pad'); }
  private gamepad(): void {
    const c = this.controls; this.pad = new GamepadInput(c, () => (this.modals.lastElementChild ?? (this.match ? this.layer : this.ui)) as HTMLElement, () => { (this.modals.lastElementChild ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true })); });
    this.pad.bindings = this.settings.pad; c.padLabel = a => this.pad.label(a); this.haptics.on = this.settings.haptics; this.haptics.device = () => c.device; this.haptics.pad = () => this.pad.get();
    c.onMode = () => this.device();
    this.pad.onConnect = on => { if (on) this.toast('Gamepad connected.'); else if (c.device === 'pad' && this.match) { this.toast('Gamepad disconnected.', 'bad'); if (!this.paused) this.pause(); } if (this.screen === 'settings') this.refreshScreen(); };
  }
  private loop = (now: number): void => {
    requestAnimationFrame(this.loop); const dt = Math.max(0, (now - this.last) / 1000); this.last = now; if (document.hidden || this.busy) return;
    this.pad.poll(now); if (this.match) this.match.frame(dt); else this.stage.frame(Math.min(dt, 0.1)); this.gfx.tick(dt);
    if (this.score && (this.scoreT -= dt) < 0 && this.match) { this.scoreT = 0.5; this.score.replaceChildren(scoreboard(this.match.s.world, this.match.s.me, this.portraits)); }
  };
  go(n: ScreenName, arg?: unknown): void { this.cur?.dispose?.(); this.screen = n; this.cur = SCREENS[n](this, arg); this.ui.replaceChildren(this.cur.el); this.ui.dataset.s = n; if (this.controls.device !== 'touch') setTimeout(() => this.cur?.el.querySelector<HTMLElement>('[data-first]')?.focus({ preventScroll: true }), 30); }
  refreshScreen(arg?: unknown): void { if (this.screen) this.go(this.screen, arg); }
  toast(t: string, k = ''): void { const e = h('div', { class: 'toast ' + k }, t); this.toasts.append(e); while (this.toasts.children.length > 3) this.toasts.firstChild!.remove(); setTimeout(() => e.remove(), 4600); }
  modal(e: HTMLElement): () => void { const f = document.activeElement as HTMLElement | null; this.modals.append(e); return () => { e.remove(); f?.focus?.(); }; }
  confirm(title: string, text: string, yes: string, on: () => void, danger = false): void { let close = (): void => {}; const d = dialog(title, [h('p', null, text)], [btn('Cancel', () => close(), 'ghost'), btn(yes, () => { close(); on(); }, danger ? 'danger' : 'go')], () => close()); close = this.modal(d); }
  changed(): void { const s = this.settings; this.pad.bindings = s.pad; this.haptics.on = s.haptics; this.audio.setVols(s.vols); Object.assign(this.controls.o, { bindings: s.bindings, sens: s.sens, invert: s.invert, mouseFlight: s.mouseFlight }); this.gfx.adaptive = s.adaptive; if (!s.adaptive && this.gfx.scale < 1) { this.gfx.scale = 1; this.gfx.resize(); } this.match?.apply(s); this.store.save(); }
  setTier(): void { const s = this.settings; this.gfx.setTier(s.tier === 'auto' ? guessTier() : s.tier); this.store.save(); }

  // ---------------------------------------------------------------- loading
  private loading(title: string, sub: string, tip: string): (k: number, s: string) => void { this.loadEl?.remove(); const b = h('i'), t = h('span', null, 'Loading'); this.loadEl = h('div', { class: 'loading', role: 'status' }, h('div', { class: 'lbox' }, h('h2', null, title), h('p', null, sub), h('div', { class: 'lbar' }, b), t), h('p', { class: 'ltip' }, tip)); this.root.append(this.loadEl); return (k, s) => { b.style.transform = `scaleX(${k})`; t.textContent = s; }; }
  private unload(): void { const e = this.loadEl; this.loadEl = null; if (e) { e.classList.add('out'); setTimeout(() => e.remove(), 450); } }

  // ---------------------------------------------------------------- matches
  spec(id = this.save.char): PlayerSpec { const l = loadout(this.save, id); return { name: this.save.name || 'You', char: id, team: 0, bot: false, skin: l.skin, trail: l.trail, fx: l.fx, title: this.save.title }; }
  config(): WorldConfig {
    const { mode, arena, diff, boss } = this.setup, seed = (Math.random() * 1e9) | 0, me = this.spec(), n = mode === 'boss' ? 4 : MODES[mode].size, pool = FIGHTERS.map(f => f.id).filter(i => i !== me.char).sort(() => Math.random() - 0.5), players: PlayerSpec[] = [me];
    // a team without a front line or a healer is no fun: seed one into each side
    if (MODES[mode].teams && n === 8) { const i = pool.findIndex(x => x === 'bastion' || x === 'ayla'); if (i > 2) pool.unshift(pool.splice(i, 1)[0]!); }
    for (let i = 1; i < n; i++) { const c = pool[(i - 1) % pool.length] ?? 'kairo'; players.push({ name: FIGHTER[c]!.name.split(' ')[0]!, char: c, team: mode === 'boss' ? 0 : mode === 'ffa' ? i : mode === 'duel' ? 1 : i < 4 ? 0 : 1, bot: true }); }
    return { mode, arena: mode === 'boss' ? BOSSES[boss].arena + '#boss' : arena, seed, difficulty: diff, players, boss: mode === 'boss' ? boss : undefined, intro: mode === 'boss' ? 7 : 4.4 };
  }
  playLocal(): void { const c = this.config(), su = { ...this.setup }; this.replay = () => this.playLocal(); void this.run(new Session(c), MODES[su.mode].name, m => this.result(m, su.diff, su.ladder)); }
  async run(s: Session, title: string, over: (m: Match) => void, driver?: Driver): Promise<void> {
    if (this.busy) return; this.busy = true; const w = s.world, p = this.loading(title, w.boss ? BOSSES[w.boss.kind].name : w.arena.name, TIPS[Math.floor(Math.random() * TIPS.length)]!); this.end(); await new Promise(r => setTimeout(r, 30));
    const m = new Match({ gfx: this.gfx, audio: this.audio, controls: this.controls, portraits: this.portraits, haptics: this.haptics, settings: this.settings, layer: this.layer }, s, { onOver: x => over(x), onPause: () => this.pause(), onScore: on => this.showScore(on), driver });
    try { this.cur?.dispose?.(); this.cur = null; this.screen = ''; this.ui.replaceChildren(); if (this.gfx.q.tier === 'low') this.stage.dispose(); await m.load(p); p(1, 'Final checks'); m.frame(0); await new Promise(r => setTimeout(r, 0)); this.match = m; this.last = performance.now(); } catch (e) { console.error(e); this.busy = false; this.unload(); this.toast('The match could not load. Check your connection and try again.', 'bad'); await this.home('menu'); return; }
    this.busy = false; this.unload(); this.skipper(m);
  }
  private skipper(m: Match): void { const f = (e: Event): void => { if (e instanceof KeyboardEvent && !['Enter', 'Space'].includes(e.code)) return; m.skipIntro(); }; const t = window.setInterval(() => { if (this.match !== m || m.s.world.match.phase !== 'intro') { clearInterval(t); removeEventListener('keydown', f); removeEventListener('pointerdown', f); } }, 200); addEventListener('keydown', f); addEventListener('pointerdown', f); }
  private end(): void { this.showScore(false); this.closePause(); this.match?.dispose(); this.match = null; }
  async home(to: ScreenName, arg?: unknown): Promise<void> { this.end(); if (!this.stage.ready) { this.busy = true; await this.stage.build(); this.busy = false; } void this.stage.hero(this.save.char, loadout(this.save, this.save.char).skin); this.audio.hush(false); if (to !== 'results') this.audio.mood('menu'); this.go(to, arg); }
  private result(m: Match, diff: Difficulty, ladder: boolean): void {
    const w = m.s.world, me = m.me, mt = w.match, info = MODES[mt.mode], pl = [...w.runners].sort((a, b) => b.stats.elims - a.stats.elims || a.stats.deaths - b.stats.deaths).indexOf(me) + 1;
    const r: Result = { mode: mt.mode, arena: w.arena.id.split('#')[0]!, char: me.ch.id, diff, ladder, won: mt.winner === me.team, rating: me.rating, mvp: mt.mvp === me.id && w.runners.length > 2, time: w.t, stats: { ...me.stats }, boss: w.boss?.kind, place: pl }; const rw = applyMatch(this.save, r); this.store.save(); void this.store.flush();
    void this.home('results', { r, rw, board: scoreboard(w, me.id, this.portraits), info, reason: mt.reason, again: this.replay } satisfies ResultsArg);
  }

  // ---------------------------------------------------------------- pause and scoreboard
  showScore(on: boolean): void { this.score?.remove(); this.score = null; if (on && this.match && !this.paused) { this.score = h('div', { class: 'scoreover' }, scoreboard(this.match.s.world, this.match.s.me, this.portraits)); this.scoreT = 0.5; this.layer.append(this.score); } }
  private closePause(): void { this.paused?.remove(); this.paused = null; }
  pause(): void {
    const m = this.match; if (!m || m.ended || this.busy) return; if (this.paused) { this.resume(); return; } this.showScore(false); m.pause(true); const comp = m.s.world.match.mode !== 'training';
    const body = [comp ? scoreboard(m.s.world, m.s.me, this.portraits) : ''];
    const d = dialog('Paused', body, [btn(comp ? 'Quit match' : 'Leave training', () => { if (!comp) { void this.home('training'); return; } this.confirm('Quit this match?', 'Progress from this match will not be saved.', 'Leave', () => void this.home('menu'), true); }, 'ghost'), btn('Settings', () => { d.hidden = true; let close = (): void => {}; const s = SCREENS.settings(this, { inMatch: true, done: () => { close(); d.hidden = false; s.dispose?.(); } }), box = h('div', { class: 'modal wide', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Settings', on: { keydown: (e: KeyboardEvent) => { if (e.key === 'Escape' && !this.controls.capture && !this.pad.capture) { e.stopPropagation(); s.back?.(); } } } }, s.el); close = this.modal(box); setTimeout(() => box.querySelector<HTMLElement>('.seg [aria-pressed="true"]')?.focus(), 0); }), btn('Resume', () => this.resume(), 'go')], () => this.resume()); this.paused = d; this.modals.append(d);
  }
  resume(): void { this.closePause(); this.match?.pause(false); }
}
export interface ResultsArg { r: Result; rw: Reward; board: HTMLElement; info: (typeof MODES)[ModeId]; reason: string; again: (() => void) | null }
