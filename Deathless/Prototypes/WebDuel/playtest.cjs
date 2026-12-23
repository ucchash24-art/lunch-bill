// Plays the web duel with real touch or key events. Usage: node playtest.cjs win|lose|keys <screenshot folder>
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path');
const [mode, out] = process.argv.slice(2), root = path.join(__dirname, 'out');
const wait = ms => new Promise(r => setTimeout(r, ms)), fail = m => { console.log(mode, 'FAIL', m); process.exitCode = 1; };
(async () => {
  const server = http.createServer((q, r) => { const f = path.join(root, path.basename(q.url === '/' ? 'index.html' : q.url)); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': f.endsWith('js') ? 'text/javascript' : 'text/html' }); r.end(fs.readFileSync(f)); }).listen(0, '127.0.0.1');
  await new Promise(r => server.on('listening', r));
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), touch = mode !== 'keys';
  const viewport = { win: { width: 863, height: 360 }, lose: { width: 412, height: 839 }, keys: { width: 1024, height: 600 } }[mode];
  const page = await (await browser.newContext({ viewport, hasTouch: touch, isMobile: touch, deviceScaleFactor: 1 })).newPage();
  const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('console', m => m.type() === 'error' && !/fonts|ERR_|favicon|404/.test(m.text()) && errors.push(m.text()));
  await page.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.getElementById('go').textContent === 'Fight');
  const cdp = await page.context().newCDPSession(page), shot = n => page.screenshot({ path: `${out}/${mode}-${n}.png` });
  await shot('0-menu');
  const press = s => touch ? page.tap(s) : page.click(s); await press('#go');
  const state = () => page.evaluate(() => duelTest.state()), D = [, [0, -1], [0, 1], [-1, 0], [1, 0]], K = [, 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'], ANS = [1, 4, 3, 2, 1, 4, 3, 4, 1, 4];
  // This machine draws in software, so the picture is made small; the rules and the input are untouched.
  await page.evaluate(() => duelTest.quality(.3));
  const T = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const cx = viewport.width * .7, cy = viewport.height * .5, m = Math.min(viewport.width, viewport.height), r = m * .16;
  const flick = async d => { if (!touch) return page.keyboard.press(K[d]); await T('touchStart', cx, cy); await T('touchMove', cx + D[d][0] * r * .5, cy + D[d][1] * r * .5); await T('touchMove', cx + D[d][0] * r, cy + D[d][1] * r); await T('touchEnd'); };
  // The other thumb: 3 left, 4 right.
  const foot = async d => { if (!touch) return page.keyboard.press(d === 3 ? 'KeyA' : 'KeyD'); const x = viewport.width * .2; await T('touchStart', x, cy); await T('touchMove', x + D[d][0] * r * .5, cy); await T('touchMove', x + D[d][0] * r, cy); await T('touchEnd'); };
  const STEP = { 0: 4, 4: 3, 5: 3, 6: 4, 8: 4 };
  // Quick flicks back and forth at slightly different angles, like a thumb.
  const flurry = async n => { for (let k = 0; k < n; k++) { if (!touch) { await page.keyboard.press(K[[4, 3, 1, 2][k % 4]]); await wait(130); continue; } const a = (k % 2 ? Math.PI : 0) + (Math.random() - .5) * 1.4, x = Math.cos(a) * r, y = Math.sin(a) * r; await T('touchStart', cx - x, cy - y); for (const u of [-.4, .3, 1]) await T('touchMove', cx + x * u, cy + y * u); await T('touchEnd'); await wait(110); } };
  const loop = async () => { if (!touch) return page.keyboard.press('KeyE'); await T('touchStart', cx, cy - r); for (let i = 1; i < 20; i++) await T('touchMove', cx + Math.sin(i * .35) * r, cy - Math.cos(i * .35) * r); await T('touchEnd'); };
  const done = new Set(), seen = new Set(), snap = async (k, n) => { if (!seen.has(k)) { seen.add(k); await shot(n || k); } };
  const until = Date.now() + 140000; let s = await state(), opened = -9, turn = 0;
  if (!s.practice) fail('first fight should start with practice');
  if (mode === 'lose') await press('#skip'); else for (let i = 0; i < 5; i++) { for (let k = 0; k < 4 && s.step === i && s.practice; k++) { if (i === 4) { for (const d of [4, 3, 4]) { await foot(d); await wait(330); if (d === 3) await snap('stepping'); } } else await (i < 3 ? flurry([1, 4, 7][i]) : loop()); await wait(400); s = await state(); if (!s.stepDone && s.step === i) await wait(500); else break; } await snap('practice-' + i); const t = Date.now(); while (s.practice && s.step === i && Date.now() - t < 4000) { await wait(60); s = await state(); } if (s.practice && s.step === i) { fail('practice stuck at ' + i); break; } }
  await wait(200); s = await state(); if (s.practice) fail('practice did not lead to the fight'); if (await page.evaluate(() => { duelTest.quality(.3); return !document.getElementById('skip').hidden; })) fail('skip button still there');
  const lead = touch ? .06 : .04;
  while (!s.ended && Date.now() < until) {
    s = await state();
    if (mode !== 'lose') {
      const p = s.plans.find(p => !done.has(p.id) && p.at > s.wall - .02);
      if (s.foe === 'broken' && s.now - opened > 2) { await wait(300); await snap('broken-' + s.phase); await flurry(1); opened = s.now; await wait(260); await snap('finish-' + s.phase); await wait(900); await snap('after-' + s.phase); continue; }
      if (p && p.sigil) { if (s.wall > p.start + .5) { done.add(p.id); await flurry(2); await snap('seal-' + p.sigil); await flurry(2); await snap('sealed-' + p.sigil); } }
      else if (p && (p.at - s.wall) / s.rate < lead + .02 && p.at - s.wall < lead + .02) { done.add(p.id); if (STEP[p.f] && p.i === p.n - 1) { await foot(STEP[p.f]); await wait(120); await snap('beside-' + p.f); } else await flick(ANS[p.f]); if (p.i === p.n - 1) { await wait(90); await flurry(3); await snap('flurry-' + turn); await flurry(2); turn++; await snap('finisher-' + turn); } else await snap('answer-' + p.f); }
      else if (p && p.at - s.wall > .2 && p.at - s.wall < .33) await snap('windup-' + p.f + (p.feint ? '-feint' : ''));
      await wait(p && p.at - s.wall < .3 ? 2 : 12);
    } else { const p = s.plans.find(p => p.at > s.wall); if (p && p.at - s.wall < .06) await snap('hit-' + p.f); if (s.now > 2) await snap('early'); await wait(20); }
  }
  for (let i = 0; i < 60 && !s.over; i++) { await wait(100); s = await state(); }
  s = await state(); await wait(900); await shot('9-end');
  console.log(mode, JSON.stringify({ over: s.over, won: s.won, phase: s.phase, time: +s.now.toFixed(1), stats: { ...s.stats, err: undefined }, medianError: [...s.stats.err].sort((a, b) => a - b)[s.stats.err.length >> 1], slow: s.slow, frames: s.frames }));
  if (!s.over) fail('never finished'); if (mode === 'lose' ? s.won : !s.won) fail('wrong outcome');
  if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) fail('page wider than screen');
  // Fight again, pause, resume: the fight's clock must stop while paused.
  await press('#go'); await wait(900); if ((await state()).practice) await press('#skip'); await wait(200); const a = await state(); if (a.over || a.now > 2.5 || !a.running) fail('restart ' + JSON.stringify(a));
  await press('#pause'); const b = await state(); await shot('8-paused'); await wait(700); const c = await state(); if (Math.abs(c.now - b.now) > .02 || c.running) fail('pause'); await press('#go'); await wait(250); const d = await state(); if (!d.running || d.now - c.now > .6 || d.now <= c.now) fail('resume ' + c.now + ' ' + d.now);
  if (mode !== 'lose' && !(s.stats.steps > 0 && s.stats.pevade + s.stats.evade === s.stats.steps && s.stats.sides > s.stats.steps)) fail('steps never opened his side ' + s.stats.steps + ' ' + s.stats.sides);
  if (errors.length) fail(errors.join(' | '));
  await browser.close(); server.close(); console.log(mode, process.exitCode ? 'FAILED' : 'passed');
})().catch(e => { console.log(mode, 'FAIL', e.message); process.exit(1); });
