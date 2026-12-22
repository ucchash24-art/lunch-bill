import type { Game } from '../game/game';
type Screen = 'title' | 'ride' | 'pause';
const KEYS = [['A  D', 'Carve up and down the wave'], ['S', 'Stall, to let the barrel catch you'], ['Space', 'Hop'], ['Esc', 'Pause']], TOUCH = [['Drag', 'Carve up and down the wave'], ['Pull down', 'Stall, to let the barrel catch you'], ['Flick up', 'Hop (or tap with your other thumb)']];
/** Almost nothing on screen: a title, a pause sheet, and one quiet line of text when it matters. */
export class UI {
  screen: Screen = 'title'; private g!: Game; private q = <T extends HTMLElement>(s: string) => this.root.querySelector<T>(s)!; private t = 0; private queue: [string, string, number][] = [];
  constructor(private root: HTMLElement) {
    root.innerHTML = `<div id="say" role="status"><b></b><span></span></div>
<button id="menu" aria-label="Pause"><i></i><i></i></button>
<main id="title"><h1>Tsunami</h1><p>Break the Deep</p><button class="go">Ride</button></main>
<main id="pause" role="dialog" aria-label="Paused"><div><h2>Paused</h2><button class="go">Keep riding</button><dl id="best"></dl><dl id="keys"></dl>
<form><label>Music<input id="mu" type="range" min="0" max="1" step=".05"></label><label>Ocean<input id="fx" type="range" min="0" max="1" step=".05"></label><label>Steering<input id="se" type="range" min=".5" max="1.6" step=".05"></label>
<label>Graphics<select id="gq"><option value="auto">Automatic</option><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option><option value="ultra">Ultra</option></select></label></form></div></main>`;
    this.q('#title .go').onclick = () => this.g.start(); this.q('#pause .go').onclick = () => this.g.resume(); this.q('#menu').onclick = () => this.g.pause();
    this.q('form').oninput = () => { const s = this.g.save.data.settings, v = (i: string) => +this.q<HTMLInputElement>(i).value; s.music = v('#mu'); s.sfx = v('#fx'); s.sensitivity = v('#se'); const t = this.q<HTMLSelectElement>('#gq').value as typeof s.quality, re = t !== s.quality; s.quality = t; this.g.applySettings(re); this.g.save.write(); };
  }
  bind(g: Game) { this.g = g; this.show('title'); }
  fatal(t: string) { const d = document.createElement('div'); d.className = 'fatal'; d.textContent = t; this.root.append(d); }
  show(s: Screen) {
    this.screen = s; document.body.dataset.screen = s; for (const i of ['title', 'pause']) this.q('#' + i).inert = i !== s; if (s === 'title') this.q('#title .go').focus({ preventScroll: true });
    if (s === 'pause') {
      const d = this.g.save.data, S = d.settings, row = (r: string[][]) => r.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('');
      this.q('#best').innerHTML = d.ride ? row([['Longest barrel', `${d.barrel.toFixed(1)} s`], ['Longest wave', `${Math.round(d.ride).toLocaleString('en-US')} m`], ['Longest air', `${d.air.toFixed(1)} s`]]) : ''; this.q('#keys').innerHTML = row(this.g.input.touch ? TOUCH : KEYS);
      this.q<HTMLInputElement>('#mu').value = `${S.music}`; this.q<HTMLInputElement>('#fx').value = `${S.sfx}`; this.q<HTMLInputElement>('#se').value = `${S.sensitivity}`; this.q<HTMLSelectElement>('#gq').value = S.quality; this.q('#pause .go').focus({ preventScroll: true });
    }
  }
  say(a: string, b = '', sec = 3.2) { this.queue.push([a, b, sec]); if (this.queue.length > 3) this.queue.shift(); }
  update(dt: number) { const e = this.q('#say'); if ((this.t -= dt) > 0) { if (this.t < 0.9) e.classList.remove('on'); return; } const m = this.queue.shift(); if (!m) return; e.children[0].textContent = m[0]; e.children[1].textContent = m[1]; e.classList.add('on'); this.t = m[2] + 0.9; }
}
