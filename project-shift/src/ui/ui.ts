import { CARS, MAX_LEVEL, UPGRADES, today, twist, upgradeCost, type Run, type Save, type Settings, type UpgradeId } from '../core/save';
import type { World } from '../sim/world';

export type Screen = 'load' | 'menu' | 'garage' | 'records' | 'settings' | 'race' | 'pause' | 'results';
export interface Hooks { drive(daily: boolean): void; go(s: Screen): void; resume(): void; again(): void; quit(): void; shift(): void; hold(): void; look(id: string): void; settings(s: Settings, reload: boolean): void; sound(ok: boolean, buy?: boolean): void }
const $ = <T extends HTMLElement = HTMLElement>(q: string) => document.querySelector(q) as T;
const n = (v: number) => Math.round(v).toLocaleString('en-GB'), km = (m: number) => (m / 1000).toFixed(2) + ' km';
export const touch = matchMedia('(pointer: coarse)').matches;
export interface Result { run: Run; coins: number; record: { score: boolean; dist: boolean; daily: boolean }; w: World; why: string }

export class UI {
  screen: Screen = 'load'; private view = ''; private from: Screen = 'menu'; private last: Record<string, string | number> = {}; private tipT = 0; private dial!: CanvasRenderingContext2D; private map!: CanvasRenderingContext2D; private shown = 0; private popN = 0;
  constructor(private save: Save, private h: Hooks) {
    document.body.dataset.touch = touch ? '1' : '0'; const title = '<h1><small>Project</small><span class="cut"><b>Shift</b><b aria-hidden="true">Shift</b></span></h1>';
    $('#ui').innerHTML = `
<section id="load" class="screen"><p id="msg">Loading the road</p><div class="bar"><i></i></div></section>
<section id="menu" class="screen">${title}<div><nav></nav><div class="best"></div></div></section>
<section id="garage" class="screen"><div class="panel"></div></section><section id="records" class="screen"><div class="panel"></div></section><section id="settings" class="screen"><div class="panel"></div></section>
<section id="pause" class="screen"><div class="panel"><h2>Paused</h2><div class="acts"><button class="line main" data-a="resume">Resume</button><button class="line" data-a="again">Restart</button><button class="line" data-a="settings">Settings</button><button class="line" data-a="quit">Quit to menu</button></div></div></section>
<section id="results" class="screen"><div class="panel"></div></section>
<div id="hud" aria-hidden="true"><div class="tl"><div class="num" id="score">0</div><p><span id="dist"></span><em id="coins"></em></p><div class="num" id="mult"></div><div id="combo"><i></i></div></div>
<button id="hold" aria-label="Pause"><i></i></button><div id="heat"><span id="heatname"></span><div class="t"><i></i></div></div><div id="fork"><div><b></b><small></small></div><div><b></b><small></small></div></div><div id="pop"></div><div id="tip"></div>
<div id="left"><button id="shift" tabindex="-1" aria-label="Shift worlds"><svg viewBox="0 0 100 100"><circle class="bg" cx="50" cy="50" r="44"/><circle class="fg" cx="50" cy="50" r="44" pathLength="100"/></svg><span>SHIFT<small>Space</small></span></button><div class="gauge">Boost<div id="boost"><i></i><i></i><i></i></div>Armour<div id="armor"></div></div><canvas id="map" width="192" height="300"></canvas></div>
<div id="speed"><canvas width="420" height="300"></canvas><div class="num" id="kmh"></div><div class="num" id="gear"></div><small>km/h</small></div></div>`;
    this.dial = $<HTMLCanvasElement>('#speed canvas').getContext('2d')!; this.map = $<HTMLCanvasElement>('#map').getContext('2d')!;
    $('#shift').addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); this.h.shift(); }); $('#hold').addEventListener('click', () => this.h.hold());
    $('#ui').addEventListener('click', e => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-a]'); if (b && !(b as HTMLButtonElement).disabled) this.act(b.dataset.a!, b.dataset.v); });
    $('#ui').addEventListener('input', () => this.read()); $('#ui').addEventListener('change', e => { if ((e.target as HTMLElement).id === 'q') this.read(true); });
  }
  progress(k: number) { $('#load .bar i').style.width = k * 100 + '%'; }
  fail(t: string) { $('#msg').textContent = t; $('#load .bar').remove(); }
  show(s: Screen) {
    if (s === 'settings') this.from = this.screen; this.screen = s; document.body.dataset.screen = s; this.last = {};
    if (s === 'menu') this.menu(); if (s === 'garage') { this.view = this.save.d.car; this.garage(); } if (s === 'records') this.records(); if (s === 'settings') this.settings();
    if (s !== 'race') document.querySelector<HTMLElement>(`#${s} .go, #${s} .main`)?.focus({ preventScroll: true }); else (document.activeElement as HTMLElement | null)?.blur();
  }
  private act(a: string, v?: string) {
    const h = this.h, sv = this.save;
    if (a === 'buy') { const ok = sv.buyCar(this.view); h.sound(ok, ok); this.garage(); return; } if (a === 'up') { const ok = sv.upgrade(v as UpgradeId); h.sound(ok, ok); this.garage(); return; }
    h.sound(true);
    if (a === 'drive') h.drive(false); else if (a === 'daily') h.drive(true); else if (a === 'resume') h.resume(); else if (a === 'again') h.again(); else if (a === 'quit') h.quit(); else if (a === 'back') h.go(this.screen === 'settings' ? this.from : 'menu');
    else if (a === 'prev' || a === 'next') { const i = CARS.findIndex(c => c.id === this.view); this.view = CARS[(i + (a === 'next' ? 1 : CARS.length - 1)) % CARS.length].id; h.look(this.view); if (sv.d.owned.includes(this.view)) { sv.d.car = this.view; sv.write(); } this.garage(); }
    else h.go(a as Screen);
  }
  private menu() {
    const d = this.save.d, t = twist(today()), dl = d.daily.day === today() ? `today ${n(d.daily.score)}` : t.name;
    $('#menu nav').innerHTML = `<button class="go" data-a="drive">Drive</button><button class="nav" data-a="daily">Daily run<span>${dl}</span></button><button class="nav" data-a="garage">Garage<span>${n(d.coins)} coins</span></button><button class="nav" data-a="records">Records</button><button class="nav" data-a="settings">Settings</button>`;
    $('#menu .best').innerHTML = d.runs.length ? `<div>Best score<span class="num">${n(d.bestScore)}</span></div><div>Longest run<span class="num">${km(d.bestDist)}</span></div>` : `<div>${touch ? 'Swipe to steer, up to boost, down to brake. Tap Shift to change worlds.' : 'Arrow keys to steer, boost and brake. Space changes worlds.'}</div>`;
  }
  private garage() {
    const sv = this.save, d = sv.d, c = CARS.find(q => q.id === this.view)!, own = d.owned.includes(c.id), s = sv.spec(c.id), bar = (l: string, v: number) => `<div class="stat">${l}<i style="--v:${Math.max(0.05, Math.min(1, v))}"></i></div>`;
    $('#garage .panel').innerHTML = `<div class="pick"><button class="line" data-a="prev" aria-label="Previous car">‹</button><div><strong>${c.name}</strong><small>${c.note}</small></div><button class="line" data-a="next" aria-label="Next car">›</button></div>
${bar('Speed', (s.speed - 0.9) / 0.32)}${bar('Handling', (s.steer - 0.8) / 0.5)}${bar('Boost', (s.boost - 0.7) / 1.5)}${bar('Shift core', (s.core - 0.7) / 1.6)}${bar('Armour', s.armor / 6)}
${own ? '' : `<div class="acts"><button class="line main" data-a="buy" ${d.coins < c.price ? 'disabled' : ''}>Buy for ${n(c.price)}</button></div>${d.coins < c.price ? `<p>${n(c.price - d.coins)} more coins needed.</p>` : ''}`}
<div class="row"><b>Upgrades, for every car</b><span class="num purse">${n(d.coins)}</span></div>${UPGRADES.map(u => { const l = d.up[u.id], k = upgradeCost(l); return `<div class="row"><div><b>${u.name}</b><small>${u.note}</small><div class="pips">${Array.from({ length: MAX_LEVEL }, (_, i) => `<i class="${i < l ? 'on' : ''}"></i>`).join('')}</div></div><button class="line" data-a="up" data-v="${u.id}" ${l >= MAX_LEVEL || d.coins < k ? 'disabled' : ''}>${l >= MAX_LEVEL ? 'Full' : n(k)}</button></div>`; }).join('')}
<div class="acts"><button class="line ${own ? 'main' : ''}" data-a="drive">Drive ${CARS.find(q => q.id === d.car)!.name}</button><button class="line" data-a="back">Back</button></div>`;
  }
  private records() { const r = this.save.d.runs, dl = this.save.d.daily, t = twist(today()); $('#records .panel').innerHTML = `<h2>Records</h2><p>Daily run: ${t.name}. ${t.note} ${dl.day === today() ? `Your best today is ${n(dl.score)} in ${dl.tries} ${dl.tries === 1 ? 'try' : 'tries'}.` : 'Not driven today.'}</p>${r.length ? `<table><tr><th>Score</th><th>Distance</th><th>Car</th><th>Date</th></tr>${r.map(q => `<tr><td>${n(q.score)}</td><td>${km(q.dist)}</td><td>${CARS.find(c => c.id === q.car)?.name ?? ''}</td><td>${q.date.slice(5)}${q.daily ? ' daily' : ''}</td></tr>`).join('')}</table>` : '<p>No runs yet. Your ten best will be kept here.</p>'}<div class="acts"><button class="line main" data-a="back">Back</button></div>`; }
  private settings() {
    const s = this.save.d.set, ck = (id: string, l: string, note: string, v: boolean) => `<label class="row"><span><b>${l}</b><small>${note}</small></span><input type="checkbox" id="${id}" ${v ? 'checked' : ''}></label>`;
    $('#settings .panel').innerHTML = `<h2>Settings</h2><label class="row"><b>Music</b><input type="range" id="mv" min="0" max="1" step=".05" value="${s.music}"></label><label class="row"><b>Effects</b><input type="range" id="sv" min="0" max="1" step=".05" value="${s.sfx}"></label>${ck('sk', 'Camera shake', 'Turn off for a steadier picture', s.shake)}${ck('fl', 'Flashing lights', 'Sirens, lightning and hit flashes', s.flashes)}<label class="row"><span><b>Graphics</b><small>Reloads the page</small></span><select id="q">${['auto', 'low', 'medium', 'high', 'ultra'].map(q => `<option ${q === s.quality ? 'selected' : ''} value="${q}">${q[0].toUpperCase() + q.slice(1)}</option>`).join('')}</select></label>
<p style="margin-top:12px">Steer: arrows, A D or swipe. Boost: up. Brake, then steer, to drift. Shift: Space or the Shift button. Pause: Esc.</p><div class="acts"><button class="line main" data-a="back">Back</button></div>`;
  }
  private read(reload = false) { if (this.screen !== 'settings') return; const s = this.save.d.set, v = (q: string) => $<HTMLInputElement>(q); s.music = +v('#mv').value; s.sfx = +v('#sv').value; s.shake = v('#sk').checked; s.flashes = v('#fl').checked; const q = $<HTMLSelectElement>('#q').value as Settings['quality'], ch = q !== s.quality; s.quality = q; this.save.write(); this.h.settings(s, reload && ch); }
  results(r: Result) {
    const { run, w, record: k, coins } = r, st = w.stats, flag = k.daily ? 'Best daily run today' : k.score ? 'New best score' : k.dist ? 'Longest run yet' : '', rows: [string, string][] = [['Distance', km(run.dist)], ['Top speed', n(w.best.speed * 3.6 * 1.25) + ' km/h'], ['Near misses', n(st.near)], ['Last-moment shifts', n(st.dodges)], ['Police escaped', n(st.escapes)], ['Best combo', 'x' + w.best.mult], ['Coins earned', n(coins)]];
    const goal = CARS.find(c => !this.save.d.owned.includes(c.id)), left = goal ? goal.price - this.save.d.coins : 0;
    $('#results .panel').innerHTML = `<p style="margin:0">${r.why}</p><div class="num big">${n(run.score)}</div>${flag ? `<div class="flag">${flag}</div>` : `<p style="margin:0">Best ${n(this.save.d.bestScore)}</p>`}<div class="tally">${rows.map(q => `<span>${q[0]}</span><span>${q[1]}</span>`).join('')}</div>${goal ? `<p>${left <= 0 ? `You can afford the ${goal.name}.` : `${n(left)} coins to the ${goal.name}.`}</p>` : ''}<button class="go" data-a="again">Again</button><div class="acts" style="margin-top:0"><button class="line" data-a="garage">Garage</button><button class="line" data-a="quit">Menu</button></div>`;
  }

  // --- HUD ---------------------------------------------------------------------------------------------------------
  private set(id: string, v: string | number, f: (el: HTMLElement) => void) { if (this.last[id] === v) return; this.last[id] = v; f($(id)); }
  private text(id: string, v: string) { this.set(id, v, e => { e.textContent = v; }); }
  pop(t: string, sub = '', hi = false) { const d = document.createElement('div'), box = $('#pop'); d.className = hi ? 'hi' : ''; d.textContent = t; if (sub) { const s = document.createElement('small'); s.textContent = sub; d.append(s); } d.style.top = (this.popN++ % 3) * 1.15 + 'em'; box.append(d); while (box.children.length > 3) box.firstChild!.remove(); d.onanimationend = () => d.remove(); }
  bump() { const m = $('#mult'); m.animate([{ transform: 'scale(1.5)' }, { transform: 'scale(1)' }], { duration: 220, easing: 'cubic-bezier(.2,.9,.2,1)' }); }
  punch() { const s = $('#shift'); s.classList.add('hit'); setTimeout(() => s.classList.remove('hit'), 90); }
  tip(html: string, t = 3) { const e = $('#tip'); if (this.last.tip !== html) { e.innerHTML = html; this.last.tip = html; } e.classList.toggle('on', !!html); this.tipT = t; }
  clear() { $('#pop').replaceChildren(); this.tip(''); this.shown = 0; }
  hud(w: World, dt: number) {
    const p = w.p; if (this.tipT > 0 && (this.tipT -= dt) <= 0) this.tip(''); this.shown += (w.score - this.shown) * Math.min(1, dt * 12); this.text('#score', n(this.shown)); this.text('#dist', km(p.s)); this.text('#coins', w.coins ? n(w.coins) + ' coins' : '');
    this.set('#mult', w.mult, e => { e.textContent = 'x' + w.mult; e.classList.toggle('on', w.mult > 1); }); $('#combo i').style.transform = `scaleX(${Math.max(0, w.combo / 4.5)})`;
    this.text('#kmh', String(Math.round(p.v * 3.6 * 1.25))); this.text('#gear', String(p.gear)); this.set('#shift .fg', Math.round(p.energy / p.energyMax * 200), e => { e.style.strokeDashoffset = String(100 - p.energy / p.energyMax * 100); }); this.set('#shift', p.dim ? (p.energy < 28 ? 'l' : 'e') : p.energy < 15 ? 'l' : 'p', e => e.classList.toggle('low', this.last['#shift'] === 'l'));
    this.set('#boost', Math.round(p.charge * 40), e => [...e.children].forEach((i, k) => (i as HTMLElement).style.setProperty('--v', String(Math.max(0, Math.min(1, p.charge - k)))))); this.set('#armor', p.armor * 100 + p.armorMax, e => { e.innerHTML = Array.from({ length: p.armorMax }, (_, i) => `<i style="--v:${i < p.armor ? 1 : 0}"></i>`).join(''); });
    const on = w.calm <= 0; this.set('#heat', on ? 1 : 0, e => e.classList.toggle('on', on)); if (on) { this.set('#heatname', w.level, e => { e.innerHTML = `Police ${[1, 2, 3, 4, 5].map(i => `<s class="${i <= w.level ? 'on' : ''}"></s>`).join('')}`; }); $('#heat .t i').style.transform = `scaleX(${w.evade})`; }
    const f = w.fork(); this.set('#fork', f ? f.left.name : '', e => { e.classList.toggle('on', !!f); if (f) [f.left, f.right].forEach((d, i) => { const q = e.children[i]; q.children[0].textContent = (i ? '' : '← ') + d.name + (i ? ' →' : ''); q.children[1].textContent = d.note; }); }); if (f) { const el = $('#fork'); el.children[0].classList.toggle('on', p.x < -0.8); el.children[1].classList.toggle('on', p.x > 0.8); }
    this.drawDial(p.rpm, p.boost > 0, p.dim); if (!touch && innerWidth > 700) this.drawMap(w);
  }
  private drawDial(rpm: number, boost: boolean, dim: number) { const g = this.dial, N = 46; g.clearRect(0, 0, 420, 300); g.lineCap = 'butt'; for (let i = 0; i < N; i++) { const k = i / (N - 1), a = Math.PI * (1.02 + k * 0.86), on = k <= rpm, r0 = 158, r1 = i % 5 === 0 ? 190 : 180; g.strokeStyle = on ? (k > 0.86 || boost ? '#ff6a3d' : dim ? '#46dcff' : '#6fd8cf') : '#ffffff40'; g.lineWidth = on ? 5 : 3; g.beginPath(); g.moveTo(222 + Math.cos(a) * r0, 214 + Math.sin(a) * r0); g.lineTo(222 + Math.cos(a) * r1, 214 + Math.sin(a) * r1); g.stroke(); } }
  /** The next kilometre of road, drawn from the same curve the car will drive. */
  private drawMap(w: World) {
    const g = this.map, p = w.p; g.clearRect(0, 0, 192, 300); let x = 96, y = 272, a = 0; const pts: [number, number, boolean][] = [[x, y, false]]; for (let i = 1; i < 46; i++) { const s = p.s + i * 24; a += w.track.curve(s) * 0.085; x += Math.sin(a) * 6; y -= Math.cos(a) * 6; if (s > w.track.end) break; pts.push([x, y, w.track.at(s).tunnel]); }
    for (const [c, lw] of [['#04101a99', 13], [p.dim ? '#46dcff' : '#6fd8cf', 6]] as [string, number][]) { g.lineCap = g.lineJoin = 'round'; g.lineWidth = lw; for (let i = 1; i < pts.length; i++) { g.strokeStyle = lw > 9 || !pts[i][2] ? c : '#ff8a4a'; g.beginPath(); g.moveTo(pts[i - 1][0], pts[i - 1][1]); g.lineTo(pts[i][0], pts[i][1]); g.stroke(); } }
    g.fillStyle = '#fff6e8'; g.beginPath(); g.moveTo(96, 258); g.lineTo(107, 284); g.lineTo(96, 278); g.lineTo(85, 284); g.fill();
  }
}
