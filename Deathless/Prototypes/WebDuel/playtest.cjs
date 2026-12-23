// Plays the web duel with real touch or key events. Usage: node playtest.cjs win|lose|keys <screenshot folder>
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path');
const [mode, out] = process.argv.slice(2), root = path.join(__dirname, 'out');
const wait = ms => new Promise(r => setTimeout(r, ms)), fail = m => { console.log(mode, 'FAIL', m); process.exitCode = 1; };
(async () => {
  const server = http.createServer((q, r) => { const f = path.join(root, path.basename(q.url === '/' ? 'index.html' : q.url)); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': f.endsWith('js') ? 'text/javascript' : 'text/html' }); r.end(fs.readFileSync(f)); }).listen(0, '127.0.0.1');
  await new Promise(r => server.on('listening', r));
  const browser = await chromium.launch(), touch = mode !== 'keys';
  const viewport = { win: { width: 863, height: 360 }, lose: { width: 412, height: 839 }, keys: { width: 1024, height: 600 } }[mode];
  const page = await (await browser.newContext({ viewport, hasTouch: touch, isMobile: touch, deviceScaleFactor: 1 })).newPage();
  const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('console', m => m.type() === 'error' && !/fonts|ERR_|favicon|404/.test(m.text()) && errors.push(m.text()));
  await page.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.getElementById('go').textContent === 'Fight');
  const cdp = await page.context().newCDPSession(page), shot = n => page.screenshot({ path: `${out}/${mode}-${n}.png` });
  await shot('0-menu');
  const press = s => touch ? page.tap(s) : page.click(s); await press('#go');
  const state = () => page.evaluate(() => duelTest()), D = [, [0, -1], [0, 1], [-1, 0], [1, 0]], K = [, 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'], ANS = [1, 4, 3, 2, 1];
  const T = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const cx = viewport.width * .7, cy = viewport.height * .6, r = Math.min(viewport.width, viewport.height) * .16;
  const flick = async d => { if (!touch) return page.keyboard.press(K[d]); await T('touchStart', cx, cy); await T('touchMove', cx + D[d][0] * r * .5, cy + D[d][1] * r * .5); await T('touchMove', cx + D[d][0] * r, cy + D[d][1] * r); await T('touchEnd'); };
  const tap = async () => { if (!touch) return page.keyboard.press('Space'); await T('touchStart', cx, cy); await T('touchEnd'); };
  const done = new Set(), seen = new Set(), snap = async (k, n) => { if (!seen.has(k)) { seen.add(k); await shot(n || k); } };
  const until = Date.now() + 100000; let s = await state(), opened = 0;
  const lead = touch ? .05 : .03;
  while (!s.over && Date.now() < until) {
    s = await state();
    if (mode !== 'lose') {
      const p = s.plans.find(p => !done.has(p.id) && p.at > s.wall - .02);
      if (s.foe === 'broken' && s.now - opened > 1.5) { await wait(450); await snap('broken-' + s.phase); await tap(); opened = s.now; await wait(330); await snap('deathblow-' + s.phase); continue; }
      if (p && p.at - s.wall < lead) { done.add(p.id); await flick(ANS[p.f]); if (p.i === p.n - 1) { await wait(70); await tap(); } await snap('answer-' + p.f); }
      else if (p && p.at - s.wall > .28 && p.at - s.wall < .4) await snap('windup-' + p.f + (p.feint ? '-feint' : ''));
      await wait(p && p.at - s.wall < .3 ? 2 : 12);
    } else { const p = s.plans.find(p => p.at > s.wall); if (p && p.at - s.wall < .06) await snap('hit-' + p.f); if (s.now > 2) await snap('early'); await wait(20); }
  }
  s = await state(); await wait(2300); await shot('9-end');
  console.log(mode, JSON.stringify({ over: s.over, won: s.won, phase: s.phase, time: +s.now.toFixed(1), stats: { ...s.stats, err: undefined }, medianError: [...s.stats.err].sort((a, b) => a - b)[s.stats.err.length >> 1], slow: s.slow, frames: s.frames }));
  if (!s.over) fail('never finished'); if (mode === 'lose' ? s.won : !s.won) fail('wrong outcome');
  if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) fail('page wider than screen');
  // Fight again, pause, resume: the fight's clock must stop while paused.
  await press('#go'); await wait(900); const a = await state(); if (a.over || a.now > 2 || !a.running) fail('restart ' + JSON.stringify(a));
  await press('#pause'); const b = await state(); await shot('8-paused'); await wait(700); const c = await state(); if (Math.abs(c.now - b.now) > .02 || c.running) fail('pause'); await press('#go'); await wait(250); const d = await state(); if (!d.running || d.now - c.now > .6 || d.now <= c.now) fail('resume ' + c.now + ' ' + d.now);
  if (errors.length) fail(errors.join(' | '));
  await browser.close(); server.close(); console.log(mode, process.exitCode ? 'FAILED' : 'passed');
})().catch(e => { console.log(mode, 'FAIL', e.message); process.exit(1); });
