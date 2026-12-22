import type { DimMask } from './config';

export type Kind =
  | 'sedan' | 'sport' | 'taxi' | 'van' | 'truck' | 'bus' | 'tanker' | 'police' // vehicles
  | 'suv' | 'barrier' | 'cones' | 'block' | 'container' | 'spikes' | 'rubble' | 'divider' // things on the present road
  | 'pod' | 'slab' | 'arc' // things on the echo road
  | 'ramp' | 'rift' | 'deck' // surfaces
  | 'coin' | 'cell' | 'repair'; // pickups

interface Shape { hl: number; hw: number; h: number; heavy?: boolean; soft?: boolean; vehicle?: boolean }
export const SHAPES: Record<Kind, Shape> = {
  sedan: { hl: 2.3, hw: 0.95, h: 1.45, vehicle: true }, sport: { hl: 2.2, hw: 0.98, h: 1.2, vehicle: true }, taxi: { hl: 2.35, hw: 0.95, h: 1.6, vehicle: true },
  van: { hl: 2.7, hw: 1.05, h: 2.2, vehicle: true }, truck: { hl: 5.6, hw: 1.25, h: 3.7, heavy: true, vehicle: true }, bus: { hl: 5.8, hw: 1.28, h: 3.2, heavy: true, vehicle: true },
  tanker: { hl: 7, hw: 1.25, h: 3.5, heavy: true, vehicle: true }, police: { hl: 2.2, hw: 0.98, h: 1.35, vehicle: true },
  suv: { hl: 1.05, hw: 2.45, h: 1.8 }, barrier: { hl: 0.35, hw: 1.45, h: 1.05, soft: true }, cones: { hl: 0.3, hw: 1.3, h: 0.75, soft: true },
  block: { hl: 0.5, hw: 1.5, h: 0.95 }, container: { hl: 3.1, hw: 1.25, h: 2.6, heavy: true }, spikes: { hl: 0.5, hw: 1.5, h: 0.2 }, rubble: { hl: 2.2, hw: 1.6, h: 1.9 },
  divider: { hl: 100, hw: 1.2, h: 4, heavy: true },
  pod: { hl: 0.9, hw: 1.3, h: 2.6 }, slab: { hl: 0.9, hw: 1.55, h: 6, heavy: true }, arc: { hl: 4, hw: 1.6, h: 0.05 },
  ramp: { hl: 8, hw: 1.6, h: 2.7 }, rift: { hl: 16, hw: 5.1, h: 8 }, deck: { hl: 200, hw: 5.1, h: 8 },
  coin: { hl: 0.7, hw: 0.9, h: 1.4 }, cell: { hl: 0.9, hw: 1.1, h: 1.6 }, repair: { hl: 0.9, hw: 1.1, h: 1.6 },
};
export const isPickup = (k: Kind) => k === 'coin' || k === 'cell' || k === 'repair';
export const isSurface = (k: Kind) => k === 'ramp' || k === 'rift' || k === 'deck';

export type Mode = 'cruise' | 'parked' | 'chase' | 'flank' | 'aim' | 'ram' | 'recover' | 'wreck' | 'jack' | 'cross';
export interface Ent {
  id: number; kind: Kind; mask: DimMask;
  s: number; x: number; y: number; v: number; vx: number; yaw: number; roll: number;
  hl: number; hw: number; h: number;
  lane: number; mode: Mode; t: number; seed: number;
  brake: boolean; blink: -1 | 0 | 1;
  /** Seconds to impact when the player last left this thing's path, or Infinity. */
  left: number; passed: boolean; dead: boolean; hit: boolean;
  spin: number; vy: number;
}
let nextId = 1;
export function make(kind: Kind, s: number, x: number, mask: DimMask, over: Partial<Ent> = {}): Ent {
  const { hl, hw, h } = SHAPES[kind];
  return { id: nextId++, kind, mask, s, x, y: 0, v: 0, vx: 0, yaw: 0, roll: 0, hl, hw, h, lane: 0, mode: 'parked', t: 0, seed: Math.random(), brake: false, blink: 0, left: Infinity, passed: false, dead: false, hit: false, spin: 0, vy: 0, ...over };
}
