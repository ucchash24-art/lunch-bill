import '@fontsource/saira-extra-condensed/latin-600.css';
import '@fontsource/saira-extra-condensed/latin-800.css';
import '@fontsource/saira/latin-400.css';
import '@fontsource/saira/latin-600.css';
import './ui/style.css';
import { Game } from './game/game';
import { UI } from './ui/ui';

const canvas = document.getElementById('gl') as HTMLCanvasElement, ui = new UI(document.getElementById('ui')!);
if (!document.createElement('canvas').getContext('webgl2')) ui.fatal('This game needs WebGL 2. Try the latest Chrome, Edge, Safari or Firefox, and check that hardware acceleration is on.');
else {
  const game = new Game(canvas, ui); ui.bind(game);
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); game.pause(); ui.fatal('The graphics driver reset. Reload the page to carry on; your progress is saved.'); });
  const manual = new URLSearchParams(location.search).has('manual'); // automated tests drive the clock themselves
  let last = performance.now();
  const loop = (now: number) => {
    requestAnimationFrame(loop); const real = Math.min(0.1, (now - last) / 1000), ms = now - last; last = now; if (document.hidden) return;
    // split long frames so physics stays stable; only the last slice draws
    const n = Math.max(1, Math.ceil(real / 0.034)); if (n > 1) game.world.view.skip = n - 1; for (let i = 0; i < n; i++) game.update(real / n); game.world.view.measure(ms);
  };
  if (manual) Object.assign(window, { game }); else requestAnimationFrame(loop);
}
