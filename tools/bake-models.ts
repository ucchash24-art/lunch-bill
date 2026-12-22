/** `npm run bake [name...]`: sculpt -> mesh -> public/models/*.skb. Models are baked in parallel, one process each. */
import { fork } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { availableParallelism } from 'node:os';
import { mesh, pack, type P } from './sculpt/kit';
import { FIGHTER_SCULPTS } from './sculpt/fighters';
import { BOSS_SCULPTS } from './sculpt/bosses';
const OUT = fileURLToPath(new URL('../public/models/', import.meta.url)); mkdirSync(OUT, { recursive: true });
const bake = (n: string): void => {
  const t = Date.now(), f = FIGHTER_SCULPTS[n], b = BOSS_SCULPTS[n];
  const isF = n in FIGHTER_SCULPTS; const s = isF ? f!() : b!.make(), lo: P = isF ? [-1.0, -0.03, -0.55] : b!.lo, hi: P = isF ? [1.0, 2.1, 0.68] : b!.hi, cells = isF ? [0.0115, 0.026] : b!.cells;
  const l = cells.map(c => mesh(s, lo, hi, c)), buf = pack(n, l); writeFileSync(OUT + n + '.skb', buf);
  console.log(n.padEnd(12), l.map(m => m.idx.length / 3 + ' tris').join(' / '), (buf.length / 1024).toFixed(0) + 'KB', ((Date.now() - t) / 1000).toFixed(1) + 's');
};
if (process.env.BAKE) bake(process.env.BAKE);
else {
  const q = process.argv.slice(2).length ? process.argv.slice(2) : [...Object.keys(FIGHTER_SCULPTS), ...Object.keys(BOSS_SCULPTS)];
  const next = async (): Promise<void> => { const n = q.shift(); if (!n) return; await new Promise<void>((ok, bad) => fork(fileURLToPath(import.meta.url), [], { env: { ...process.env, BAKE: n } }).on('exit', c => (c ? bad(new Error(n)) : ok()))); return next(); };
  await Promise.all(Array.from({ length: Math.max(1, availableParallelism() - 1) }, next));
}
