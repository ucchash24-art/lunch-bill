import { expect, it } from 'vitest';
import { drive, seeds } from './drive';
it('a slow, short-sighted driver lasts long enough to have fun, but not forever', () => {
  const { low, mid } = drive(seeds(100, 24), 0.38, 0.95, 180);
  expect(low.t).toBeGreaterThan(18); expect(mid.t).toBeGreaterThan(40); expect(mid.t).toBeLessThan(170);
}, 60000);
