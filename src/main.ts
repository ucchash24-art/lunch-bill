import { App } from './ui/app';
const root = document.getElementById('app')!, canvas = document.getElementById('view') as HTMLCanvasElement, boot = document.getElementById('boot')!, bar = boot.querySelector('i')!, note = boot.querySelector('span')!;
const app = new App(root, canvas);
app.start((k, s) => { bar.style.transform = `scaleX(${k})`; note.textContent = s; }).then(() => {
  boot.classList.add('out'); setTimeout(() => boot.remove(), 600);
  const join = /^#join=([A-Za-z0-9]{5})$/.exec(location.hash); if (join) { history.replaceState(null, '', location.pathname + location.search); if (app.save.seen.intro) app.go('online', join[1]!.toUpperCase()); }
}).catch((e: unknown) => {
  console.error(e); boot.classList.add('bad'); const gl = !document.createElement('canvas').getContext('webgl2');
  note.textContent = gl ? 'This browser has WebGL 2 turned off or does not support it. Update the browser, or turn on hardware acceleration, then reload.' : 'The game could not start. Check your connection and reload the page.';
});
if (import.meta.env.DEV || new URLSearchParams(location.search).has('debug')) (window as unknown as { app: App }).app = app;
