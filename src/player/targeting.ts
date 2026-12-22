/** Target selection from the player's point of view: what is closest to the middle of the screen, or under a tap. */
import * as THREE from 'three';
import { dist } from '../core/math';
import { LOCK_RANGE } from '../core/constants';
import type { Runner, Unit } from '../combat/types';
import type { World } from '../game/world';
const v = new THREE.Vector3();
export interface Proj { x: number; y: number; z: number; on: boolean }
export const project = (p: { x: number; y: number; z: number }, cam: THREE.Camera, w: number, h: number): Proj => { v.set(p.x, p.y, p.z).project(cam); const b = v.z > 1; return { x: (v.x * 0.5 + 0.5) * w, y: (-v.y * 0.5 + 0.5) * h, z: v.z, on: !b && Math.abs(v.x) < 1 && Math.abs(v.y) < 1 }; };
export const candidates = (w: World, me: Runner): Unit[] => w.targets().filter(u => u.alive && u.team !== me.team && !(u.kind === 'runner' && (u as Runner).buffs.cloak) && dist(u.pos, me.pos) < LOCK_RANGE + u.r);
const weight = (w: World, u: Unit): number => (u.kind === 'part' ? 1.25 - (w.boss?.weight(u) ?? 1) * 0.5 : u.kind === 'core' ? 0.9 : 0.6);
export const pickCentre = (w: World, me: Runner, cam: THREE.Camera, sw: number, sh: number, not = 0): Unit | null => {
  let best: Unit | null = null, bs = 1e9;
  for (const u of candidates(w, me)) { if (u.id === not) continue; const p = project(u.pos, cam, sw, sh), off = p.on ? Math.hypot((p.x - sw / 2) / sh, (p.y - sh / 2) / sh) : 2.2; const s = off * 60 * weight(w, u) + dist(u.pos, me.pos) * 0.35; if (s < bs) { bs = s; best = u; } }
  return best;
};
export const pickAt = (w: World, me: Runner, cam: THREE.Camera, sw: number, sh: number, x: number, y: number, r = 74): Unit | null => {
  let best: Unit | null = null, bs = r;
  for (const u of candidates(w, me)) { const p = project(u.pos, cam, sw, sh); if (!p.on) continue; const e = project({ x: u.pos.x, y: u.pos.y + u.r, z: u.pos.z }, cam, sw, sh), s = Math.hypot(p.x - x, p.y - y) - Math.abs(e.y - p.y); if (s < bs) { bs = s; best = u; } }
  return best;
};
