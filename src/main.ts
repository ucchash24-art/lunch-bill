import '@fontsource/saira/latin-400.css';
import '@fontsource/saira/latin-600.css';
import './ui/style.css';
import { Game } from './game/game';
import { UI } from './ui/ui';

const canvas = document.getElementById('gl') as HTMLCanvasElement, ui = new UI(document.getElementById('ui')!);
if (!document.createElement('canvas').getContext('webgl2')) ui.fatal('This game needs WebGL 2. Try the latest Chrome, Edge, Safari or Firefox, and check that hardware acceleration is on.');
else {
  const game = new Game(canvas, ui); ui.bind(game);
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); ui.fatal('The graphics driver reset. Reload the page to keep surfing.'); });
  let last = performance.now();
  const loop = (now: number) => {
    requestAnimationFrame(loop); const ms = now - last, real = Math.min(0.1, ms / 1000); last = now; if (document.hidden || real <= 0) return;
    // long frames are split so the ride feels the same at any frame rate; only the last slice draws
    const n = Math.max(1, Math.ceil(real / 0.0175)); for (let i = 0; i < n; i++) game.update(real / n, i === n - 1); game.view.measure(ms);
  };
  if (new URLSearchParams(location.search).has('manual')) Object.assign(window, { game }); else requestAnimationFrame(loop); // tests drive the clock themselves
}
