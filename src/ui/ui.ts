import type { Game } from '../game/game';
import type { Boss } from '../bosses/boss';
import { CHAPTERS, type Mode } from '../game/script';
import { BOARDS, SUITS } from '../core/save';
import type { Tier } from '../core/quality';

type Screen = 'menu' | 'hud' | 'pause' | 'results' | 'gear' | 'settings' | 'chapters' | 'howto';
export interface Results { score: number; dist: number; record: boolean; combo: number; tricks: number; nears: number; pearls: number; cause: string; mode: Mode; chapter: number; won: boolean }
const n = (x: number) => Math.round(x).toLocaleString('en-US');
const CAUSE: Record<string, string> = { rock: 'The rocks got you', spire: 'You met a sea stack head-on', mine: 'That was a mine', wreck: 'The wreck claimed another', log: 'Tripped on a spar', arch: 'Caught in the nets', debris: 'Tangled in debris', fin: 'Something bit the board', whirlpool: 'Pulled under', slam: 'Crushed', lightning: 'Struck down', sweep: 'Swept away', wave: 'Washed under' };

export class UI {
  private g!: Game; private el: Record<string, HTMLElement> = {}; private screen: Screen = 'menu'; private back: Screen = 'menu'; private shown = { score: '', mult: '', dist: '' }; private hintT = 0; private annT = 0; private promptT = 0; private tab: 'boards' | 'suits' = 'boards';
  constructor(private root: HTMLElement) {
    root.innerHTML = `
<div id="hud" class="layer">
  <div class="tl"><b id="score">0</b><span id="dist">0 m</span></div>
  <div class="tr"><button id="pauseb" data-a="pause" aria-label="Pause"><i></i><i></i></button></div>
  <div id="boss"><span></span><div></div></div>
  <div id="combo"><b></b><i></i></div>
  <div id="pops" aria-live="polite"></div><div id="prompt"></div>
  <div class="bl meter" id="boost"><span>Boost</span><div><i></i></div></div>
  <div class="br meter" id="special"><span>Break the deep</span><div><i></i></div></div>
  <div id="wave"><i class="w"></i><i class="p"></i></div>
</div>
<div id="ann"><b></b><span></span></div><div id="hint"></div><div id="btitle"><b></b><span></span></div><div class="bar top"></div><div class="bar bot"></div>
<main id="panel" class="layer"></main>`;
    for (const e of root.querySelectorAll<HTMLElement>('[id]')) this.el[e.id] = e;
    root.addEventListener('click', e => { const b = (e.target as Element).closest<HTMLElement>('[data-a]'); if (b && !(b as HTMLButtonElement).disabled) this.act(b.dataset.a!, b.dataset.v); });
    root.addEventListener('input', e => this.setting(e.target as HTMLInputElement));
    addEventListener('keydown', e => {
      if (this.screen === 'hud') return; const items = [...this.el.panel.querySelectorAll<HTMLElement>('button:not(:disabled),input,select')], at = items.indexOf(document.activeElement as HTMLElement), field = document.activeElement?.matches('input,select');
      if (/ArrowDown|ArrowUp/.test(e.code) || (/ArrowRight|ArrowLeft/.test(e.code) && !field)) { e.preventDefault(); items[(at + (/Down|Right/.test(e.code) ? 1 : -1) + items.length) % items.length]?.focus(); }
      if (e.code === 'Escape' && ['gear', 'settings', 'chapters', 'howto'].includes(this.screen)) this.show(this.back);
      if (this.screen === 'results' && (e.code === 'Space' || e.code === 'KeyR') && !field && !(document.activeElement instanceof HTMLButtonElement)) { e.preventDefault(); this.el.panel.querySelector<HTMLElement>('.go')?.click(); }
    });
  }
  bind(g: Game) { this.g = g; if (this.screen === 'menu') this.show('menu'); }
  fatal(t: string) { const d = document.createElement('div'); d.className = 'fatal'; d.textContent = t; this.root.append(d); }

  private act(a: string, v?: string) {
    const g = this.g, d = g.save.data; g.audio.unlock(); g.audio.fx('ui');
    switch (a) {
      case 'endless': case 'rush': g.start(a); break; case 'chapter': g.start('expedition', Number(v)); break; case 'retry': g.retry(); break;
      case 'pause': g.pause(); break; case 'resume': g.resume(); break; case 'menu': g.toMenu(); break;
      case 'chapters': case 'gear': case 'settings': case 'howto': this.back = this.screen === 'pause' ? 'pause' : 'menu'; this.show(a); break; case 'back': this.show(this.back); break;
      case 'tab': this.tab = v as 'boards'; this.show('gear'); break;
      case 'wear': { const all = [...BOARDS, ...SUITS], it = all.find(x => x.id === v)!; if (!d.owned.includes(it.id)) { if ('boss' in it || d.pearls < it.cost) break; d.pearls -= it.cost; d.owned.push(it.id); g.audio.fx('ready'); } if ('colors' in it) d.board = it.id; else d.suit = it.id; g.save.write(); g.applyGear(); this.show('gear'); break; }
      case 'wipe': if (v === 'sure') { g.save.reset(); g.applyGear(); this.show('settings'); } else { const b = this.el.panel.querySelector<HTMLElement>('[data-a=wipe]')!; b.dataset.v = 'sure'; b.textContent = 'Erase everything? Press again'; } break;
    }
  }
  private setting(e: HTMLInputElement) { const s = this.g.save.data.settings; if (e.id === 'q') s.quality = e.value as Tier | 'auto'; if (e.id === 'mu') s.music = +e.value; if (e.id === 'fx') s.sfx = +e.value; if (e.id === 'se') s.sensitivity = +e.value; if (e.id === 'sh') s.shake = e.checked; this.g.applySettings(); this.g.save.write(); }

  show(s: Screen) {
    this.screen = s; document.body.dataset.screen = s; const P = this.el.panel; if (s !== 'hud') { this.warn(false); this.cinema(s === 'pause' ? document.body.classList.contains('cine') : false); } if (s === 'menu') { for (const k of ['ann', 'hint', 'btitle', 'prompt']) this.el[k].classList.remove('on'); }
    if (!this.g) return; const d = this.g.save.data, set = d.settings;
    const html: Record<Exclude<Screen, 'results' | 'hud'>, () => string> = {
      menu: () => `<div class="title"><h1><span>Tsunami</span>Break the deep</h1>
<nav><button class="go" data-a="endless"><b>Ride</b><small>${d.best ? `Best ${n(d.best)}` : 'Endless ocean'}</small></button>
<button data-a="chapters"><b>Expedition</b><small>${d.finished ? 'Complete' : `Chapter ${Math.min(CHAPTERS.length, d.chapter + 1)} of ${CHAPTERS.length}`}</small></button>
<button data-a="rush"><b>Boss rush</b><small>${d.rushBest ? `Best ${n(d.rushBest)}` : 'Four in a row'}</small></button>
<button data-a="gear"><b>Gear</b><small>${n(d.pearls)} pearls</small></button></nav>
<p class="foot"><button data-a="howto">How to play</button><button data-a="settings">Settings</button></p><p class="turn">Turn your phone sideways for the full view</p></div>`,
      pause: () => `<div class="sheet"><h2>Paused</h2><nav><button class="go" data-a="resume"><b>Keep riding</b></button><button data-a="retry"><b>Start over</b></button><button data-a="settings"><b>Settings</b></button><button data-a="howto"><b>How to play</b></button><button data-a="menu"><b>Quit to menu</b></button></nav></div>`,
      howto: () => `<div class="sheet wide scroll"><h2>How to play</h2><p>The wave behind you never stops. Every hit lets it surge closer. Get hit again while it is on top of you, or hit something hard head-on, and it takes you.</p>
<table><tr><th></th><th>Keyboard</th><th>Controller</th><th>Touch</th></tr>${[['Steer', 'A D or arrows', 'Left stick', 'Drag'], ['Jump', 'Space', 'A', 'Swipe up'], ['Dive', 'S or down', 'B', 'Swipe down'], ['Boost', 'Hold Shift', 'Right trigger', 'Double tap'], ['Spin', 'Q', 'X', 'Flick sideways'], ['Flip', 'E', 'Right bumper', 'Swipe up'], ['Break the deep', 'F', 'Y', 'Two-finger tap'], ['Pause', 'Esc', 'Menu', 'Pause button']].map(r => `<tr><td>${r.join('</td><td>')}</td></tr>`).join('')}</table>
<p>Breakers roll in from the front and you choose how to meet them. <em>Boost</em> to smash through, <em>jump</em> late to launch off the lip, or <em>dive</em> to slip under. Hit one flat and you punch through but lose speed.</p><p>Jump at the top of a swell for bigger air. Tricks, near misses and dodges raise your multiplier, refill boost and charge <em>Break the deep</em>, a shockwave that smashes anything ahead and wounds bosses. Bosses also expose a glowing core: line up under the light and jump into it.</p><button class="back" data-a="back">Back</button></div>`,
      settings: () => `<div class="sheet"><h2>Settings</h2>
<label for="q">Graphics<select id="q">${['auto', 'low', 'medium', 'high', 'ultra'].map(q => `<option value="${q}" ${q === set.quality ? 'selected' : ''}>${q === 'auto' ? `Auto (${this.g.world.view.auto})` : q[0].toUpperCase() + q.slice(1)}</option>`).join('')}</select></label>
<label for="mu">Music<input id="mu" type="range" min="0" max="1" step="0.05" value="${set.music}"></label><label for="fx">Sound effects<input id="fx" type="range" min="0" max="1" step="0.05" value="${set.sfx}"></label>
<label for="se">Touch sensitivity<input id="se" type="range" min="0.5" max="1.8" step="0.1" value="${set.sensitivity}"></label><label for="sh">Camera shake<input id="sh" type="checkbox" ${set.shake ? 'checked' : ''}></label>
<p class="foot"><button data-a="back">Back</button>${this.back === 'menu' ? '<button data-a="wipe">Erase progress</button>' : ''}</p></div>`,
      gear: () => { const list = this.tab === 'boards' ? BOARDS : SUITS, on = this.tab === 'boards' ? d.board : d.suit;
        return `<div class="sheet wide"><h2>Gear <small>${n(d.pearls)} pearls</small></h2><div class="tabs"><button data-a="tab" data-v="boards" aria-pressed="${this.tab === 'boards'}">Boards</button><button data-a="tab" data-v="suits" aria-pressed="${this.tab === 'suits'}">Suits</button></div><div class="shelf scroll">${list.map(i => { const own = d.owned.includes(i.id), boss = 'boss' in i ? i.boss : '', lock = !own && (boss || d.pearls < i.cost); const c: readonly string[] = 'colors' in i ? i.colors : [i.suit, i.trim, i.suit];
          return `<button data-a="wear" data-v="${i.id}" aria-pressed="${on === i.id}" ${lock ? 'disabled' : ''}><svg viewBox="0 0 40 110" aria-hidden="true"><defs><clipPath id="c-${i.id}"><path d="${this.tab === 'boards' ? 'M20 2C36 26 38 70 28 106Q20 110 12 106C2 70 4 26 20 2' : 'M12 8L28 8L38 18L34 46L29 44L30 66L31 106L22 106L20 72L18 106L9 106L10 66L11 44L6 46L2 18Z'}"/></clipPath></defs><g clip-path="url(#c-${i.id})"><rect width="40" height="110" fill="${c[0]}"/><path d="M0 ${this.tab === 'boards' ? 74 : 62}L40 48V${this.tab === 'boards' ? 66 : 58}L0 ${this.tab === 'boards' ? 92 : 70}Z" fill="${c[1]}"/><path d="M0 60L40 34V38L0 65Z" fill="${c[2]}"/></g></svg><b>${i.name}</b><small>${on === i.id ? 'In use' : own ? 'Owned' : boss ? `Defeat ${{ kraken: 'the Kraken', leviathan: 'the Leviathan', stormking: 'the Storm King', abyss: 'the Abyss' }[boss]}` : `${i.cost} pearls`}</small></button>`; }).join('')}</div><button class="back" data-a="back">Back</button></div>`; },
      chapters: () => `<div class="sheet wide"><h2>Expedition</h2><ol class="chapters scroll">${CHAPTERS.map((c, i) => `<li><button data-a="chapter" data-v="${i}" ${i > d.chapter ? 'disabled' : ''} class="${i === Math.min(d.chapter, CHAPTERS.length - 1) ? 'go' : ''} m-${c.mood}"><b>${c.name}</b><small>${i < d.chapter ? 'Cleared' : i === d.chapter ? c.text : 'Locked'}</small></button></li>`).join('')}</ol><button class="back" data-a="back">Back</button></div>`,
    };
    P.innerHTML = s === 'hud' || s === 'results' ? '' : html[s](); if (!this.g.input.touch && s !== 'hud') P.querySelector<HTMLElement>('.go,[aria-pressed=true],select,button')?.focus({ preventScroll: true });
  }
  results(r: Results) {
    this.screen = 'results'; document.body.dataset.screen = 'results'; this.warn(false); this.cinema(false); this.bossBar(null); for (const k of ['prompt', 'hint', 'ann']) this.el[k].classList.remove('on'); const end = r.won && r.mode === 'expedition' && r.chapter === CHAPTERS.length - 1, more = r.won && r.mode === 'expedition' && !end;
    const head = end ? 'The sea lies still' : r.won ? (r.mode === 'rush' ? 'All four are gone' : `${CHAPTERS[r.chapter].name} cleared`) : r.record ? 'New record' : CAUSE[r.cause] ?? 'The wave took you';
    this.el.panel.innerHTML = `<div class="sheet res"><h2>${head}</h2>${end ? '<p>The eye closed, and the wave had nothing left to run from. You paddled home on flat water, in the morning, alone. Behind you, very far down, something counted to one.</p>' : ''}<p class="big">${n(r.score)}</p><p class="line">${n(r.dist)} m, ${r.combo}x best combo, ${r.tricks} tricks, ${r.nears} near misses, ${r.pearls} pearls</p>${r.mode === 'endless' && !r.record ? `<p class="line">Best ${n(this.g.save.data.best)}</p>` : ''}
<nav>${more ? `<button class="go" data-a="chapter" data-v="${r.chapter + 1}"><b>Next: ${CHAPTERS[r.chapter + 1].name}</b></button>` : r.won ? '<button class="go" data-a="menu"><b>Back to shore</b></button>' : '<button class="go" data-a="retry"><b>Ride again</b></button>'}${r.won && !more ? '' : '<button data-a="menu"><b>Menu</b></button>'}</nav></div>`;
  }

  pop(label: string, pts: number, mult: number, bad = false) { const d = document.createElement('div'); if (bad) d.className = 'bad'; const b = document.createElement('b'); b.textContent = label; d.append(b); if (pts) { const s = document.createElement('span'); s.textContent = `+${n(pts)}${mult > 1 ? `  x${mult}` : ''}`; d.append(s); } const P = this.el.pops; P.append(d); while (P.children.length > 3) P.firstChild!.remove(); setTimeout(() => d.remove(), 1500); }
  announce(a: string, b = '', secs = 2.4) { const e = this.el.ann; e.children[0].textContent = a; e.children[1].textContent = b; e.classList.remove('on'); void e.offsetWidth; e.classList.add('on'); this.annT = secs; }
  hint(t: string) { this.el.hint.textContent = t; this.el.hint.classList.add('on'); this.hintT = 3.4; }
  prompt(t: string) { this.el.prompt.textContent = t; this.el.prompt.classList.add('on'); this.promptT = 0.95; }
  nudge(id: string) { const e = this.el[id]; e.classList.remove('nudge'); void e.offsetWidth; e.classList.add('nudge'); }
  warn(on: boolean) { document.body.classList.toggle('danger', on); }
  cinema(on: boolean) { document.body.classList.toggle('cine', on); if (!on) this.el.btitle.classList.remove('on'); }
  bossTitle(name: string, sub: string) { this.el.hint.classList.remove('on'); const e = this.el.btitle; e.children[0].textContent = name; e.children[1].textContent = sub; e.classList.add('on'); }
  bossBar(b: Boss | null) { const e = this.el.boss; e.classList.toggle('on', !!b); if (!b) return; e.children[0].textContent = b.name; e.children[1].innerHTML = Array.from({ length: b.maxHp }, (_, i) => `<i class="${i < b.hp ? '' : 'x'}"></i>`).join(''); }

  frame(g: Game, dt: number) {
    if (this.annT > 0 && (this.annT -= dt) <= 0) this.el.ann.classList.remove('on'); if (this.hintT > 0 && (this.hintT -= dt) <= 0) this.el.hint.classList.remove('on'); if (this.promptT > 0 && (this.promptT -= dt) <= 0) this.el.prompt.classList.remove('on');
    if (this.screen !== 'hud') return; const S = g.score, s = n(S.points), m = S.mult > 1 ? `x${S.mult}` : '', d = `${n(g.world.dist)} m`, E = this.el;
    if (s !== this.shown.score) E.score.textContent = this.shown.score = s; if (d !== this.shown.dist) E.dist.textContent = this.shown.dist = d;
    if (m !== this.shown.mult) { E.combo.children[0].textContent = this.shown.mult = m; E.combo.classList.toggle('on', !!m); }
    (E.combo.children[1] as HTMLElement).style.transform = `scaleX(${Math.max(0, S.timer / 5)})`;
    (E.boost.querySelector('i') as HTMLElement).style.transform = `scaleX(${g.world.player.boost})`; (E.special.querySelector('i') as HTMLElement).style.transform = `scaleX(${S.charge})`; E.special.classList.toggle('full', S.charge >= 1);
    (E.wave.children[0] as HTMLElement).style.transform = `scaleX(${0.06 + 0.86 * Math.min(1, Math.max(0, g.world.tsunami.threat))})`;
  }
}
