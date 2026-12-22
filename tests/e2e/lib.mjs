/** Shared helpers for browser tests. Software WebGL is slow, so tests wait on game state, not on wall time. */
import { createRequire } from 'node:module';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
export { devices };
export const URL_ = process.env.GAME_URL ?? 'http://127.0.0.1:8790/';
export const launch = () => chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
export const open = async (b, opts = {}, seed = {}) => {
  const c = await b.newContext({ viewport: { width: 1280, height: 720 }, ...opts }), p = await c.newPage(), errors = [];
  p.on('console', m => { if (m.type() === 'error' || (m.type() === 'warning' && !/GPU stall|parallel_shader|swiftshader|AudioContext/i.test(m.text()))) errors.push(m.text()); }); p.on('pageerror', e => errors.push('page: ' + (e.stack ?? e.message)));
  await p.goto(URL_ + '?debug' + (seed.hash ?? '')); await p.waitForFunction(() => window.app && window.app.screen, null, { timeout: 90000 }); p.errors = errors;
  return p;
};
/** Skip first launch and pick settings suited to software rendering. */
export const ready = async (p, o = {}) => { await p.evaluate(o => { const a = window.app; a.save.name = 'Tester'; a.save.seen.intro = true; a.settings.tier = o.tier ?? 'low'; a.settings.adaptive = false; a.setTier(); if (o.scale) { a.gfx.scale = o.scale; a.gfx.resize(); } a.store.save(); a.go('menu'); }, o); };
export const until = (p, f, arg, timeout = 90000) => p.waitForFunction(f, arg, { timeout, polling: 100 });
