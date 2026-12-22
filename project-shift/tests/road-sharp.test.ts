import { expect, it } from 'vitest';
import { drive, seeds } from './drive';
it('the road can always be driven: a sharp autopilot gets far and meets every kind of event', () => {
  const { low, mid, seen, districts } = drive(seeds(1, 16), 0.12, 2.1, 180);
  expect(mid.s).toBeGreaterThan(5000); expect(low.s).toBeGreaterThan(2000); expect(districts.size).toBe(3);
  for (const t of ['near', 'dodge', 'hit', 'coin', 'cell', 'jump', 'land', 'heat', 'warn', 'jack', 'cross', 'district', 'escape', 'rift', 'takedown']) expect(seen, t).toContain(t);
}, 60000);
