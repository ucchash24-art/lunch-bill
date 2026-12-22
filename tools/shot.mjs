// usage: node tools/shot.mjs out.png url [w] [h] [waitTitle]
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const [, , out, url, w = 1600, h = 700] = process.argv;
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await b.newPage({ viewport: { width: +w, height: +h } });
p.on('console', m => (m.type() === 'error' || m.type() === 'warning' || m.text().startsWith('{')) && console.log('ERR', m.text())); p.on('pageerror', e => console.log('PAGEERR', e.message));
await p.goto(url); await p.waitForFunction(() => document.title === 'ready', null, { timeout: 100000 }).catch(() => console.log('timeout')); await p.screenshot({ path: out }); await b.close();
