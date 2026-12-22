/**
 * Arena layouts. Every arena is rotationally symmetric (180 degrees about Y) so team modes are fair.
 * `style` names a visual recipe in engine/arena-view.ts; the collision shape here is authoritative.
 */
import { Rng, v3, type V3 } from '../core/math';
import { CollisionField, solid, type Shape, type Solid } from './sdf';
import type { Bounds } from '../movement/flight';

export interface ArenaDef {
  id: string; name: string; place: string; desc: string;
  event: { id: 'overcharge' | 'updraft' | 'zerog' | 'vents' | 'relic' | 'lightning' | 'none'; name: string; text: string };
  bounds: Bounds; field: CollisionField; spawns: [V3[], V3[]]; zones: V3[]; cores: [V3, V3];
  pickups: { kind: 'heal' | 'energy' | 'ult'; pos: V3 }[]; hot: V3[];
}

class Kit {
  solids: Solid[] = [];
  rng: Rng;
  constructor(seed: number) { this.rng = new Rng(seed); }
  one(shape: Shape, p: V3, s: V3, style: string, yaw = 0, tilt = 0): this { this.solids.push(solid(shape, p, s, style, yaw, tilt, this.rng.int(1, 99999))); return this; }
  /** Adds the solid and its rotated twin. */
  two(shape: Shape, p: V3, s: V3, style: string, yaw = 0, tilt = 0): this {
    const seed = this.rng.int(1, 99999);
    this.solids.push(solid(shape, p, s, style, yaw, tilt, seed), solid(shape, v3(-p.x, p.y, -p.z), s, style, yaw + Math.PI, tilt, seed));
    return this;
  }
}
const pol = (r: number, a: number, y: number): V3 => v3(Math.sin(a) * r, y, -Math.cos(a) * r);
const spawnsAt = (z: number, y: number): [V3[], V3[]] => {
  const a = [-24, -8, 8, 24].map((x, i) => v3(x, y + (i % 2) * 6, z));
  return [a, a.map(p => v3(-p.x, p.y, -p.z))];
};

const megacity = (): ArenaDef => {
  const k = new Kit(11), r = k.rng;
  for (const [x, z, w, d, h] of [[38, 30, 9, 9, 62], [72, 8, 10, 12, 88], [30, 74, 11, 9, 78], [84, 58, 12, 11, 104], [-34, 46, 8, 10, 70], [-78, 34, 10, 10, 96], [-52, 100, 10, 10, 66], [108, -8, 9, 12, 74], [-66, 88, 11, 11, 84], [60, 100, 10, 9, 92]] as const)
    k.two('box', v3(x, h / 2 - 8, z), v3(w, h / 2 + 8, d), 'tower', r.range(-0.12, 0.12));
  k.two('box', v3(55, 44, 19), v3(18, 1.6, 4), 'bridge', -0.57).two('box', v3(32, 30, 52), v3(4, 1.6, 22), 'bridge', 0.18).two('box', v3(-56, 58, 40), v3(20, 1.6, 4), 'bridge', 0.26);
  k.one('tube', v3(0, 26, 0), v3(9.5, 1.2, 30), 'transit').one('box', v3(0, 62, 0), v3(15, 1.6, 15), 'plaza', 0.78).one('cyl', v3(0, 70, 0), v3(3, 8), 'beacon');
  k.two('torus', v3(0, 48, 62), v3(13, 1.5), 'gate').two('box', v3(18, 78, -36), v3(9, 5, 1), 'holo', 0.5);
  k.two('box', v3(-24, 18, 22), v3(8, 2, 8), 'pad', 0.4);
  return { id: 'megacity', name: 'Neon Megacity', place: 'Kōri-9, upper stack', desc: 'Tight streets, sky-bridges and a transit tunnel straight through the middle. Break line of sight constantly.',
    event: { id: 'overcharge', name: 'Grid overcharge', text: 'Energy regenerates twice as fast' }, bounds: { r: 128, y0: 6, y1: 112 }, field: new CollisionField(k.solids),
    spawns: spawnsAt(112, 44), zones: [v3(0, 74, 0), v3(56, 60, -40), v3(-56, 60, 40)], cores: [v3(0, 48, 96), v3(0, 48, -96)],
    pickups: [{ kind: 'heal', pos: v3(0, 26, 0) }, { kind: 'energy', pos: v3(48, 20, 0) }, { kind: 'energy', pos: v3(-48, 20, 0) }, { kind: 'heal', pos: v3(0, 96, 40) }, { kind: 'heal', pos: v3(0, 96, -40) }], hot: [] };
};

const isles = (): ArenaDef => {
  const k = new Kit(23);
  k.one('ell', v3(0, 34, 0), v3(27, 15, 27), 'isle').one('torus', v3(0, 58, 0), v3(15, 3), 'rockarch', 0.6);
  for (const [x, y, z, a, b] of [[58, 46, 28, 19, 10], [-46, 62, 50, 15, 9], [22, 24, 74, 21, 11], [96, 30, -14, 17, 10], [-88, 40, 22, 20, 12], [68, 78, 74, 13, 8], [-30, 88, 22, 10, 6], [-70, 22, 78, 15, 9]] as const)
    k.two('ell', v3(x, y, z), v3(a, b, a), 'isle');
  k.two('torus', v3(40, 52, 58), v3(11, 2.4), 'rockarch', -0.8).two('cyl', v3(-18, 60, 34), v3(2.6, 20), 'spire').two('cyl', v3(78, 62, 0), v3(3, 16), 'spire');
  k.two('box', v3(36, 45, 12), v3(16, 0.9, 2.2), 'ropebridge', 0.42);
  return { id: 'isles', name: 'Floating Sky Islands', place: 'The Verdance, 9,000m', desc: 'Wide-open sky between drifting islands. Dive under a shelf to vanish, and ride the updrafts back up.',
    event: { id: 'updraft', name: 'Updraft', text: 'Wind columns launch you skyward' }, bounds: { r: 132, y0: 4, y1: 116 }, field: new CollisionField(k.solids),
    spawns: spawnsAt(114, 50), zones: [v3(0, 60, 0), v3(58, 64, 28), v3(-58, 64, -28)], cores: [v3(0, 56, 100), v3(0, 56, -100)],
    pickups: [{ kind: 'heal', pos: v3(0, 12, 0) }, { kind: 'energy', pos: v3(40, 52, 58) }, { kind: 'energy', pos: v3(-40, 52, -58) }, { kind: 'heal', pos: v3(-88, 20, 22) }, { kind: 'heal', pos: v3(88, 20, -22) }],
    hot: [v3(30, 0, -34), v3(-30, 0, 34), v3(80, 0, 40), v3(-80, 0, -40)] };
};

const orbital = (): ArenaDef => {
  const k = new Kit(37);
  k.one('torus', v3(0, 58, 0), v3(74, 6.5), 'stationring', 0, Math.PI / 2).one('cyl', v3(0, 58, 0), v3(11, 26), 'hub');
  for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + 0.4; k.one('box', { ...pol(41, a, 58) }, v3(2.4, 2.4, 27), 'spoke', a); }
  k.two('tube', v3(48, 86, 46), v3(8, 1, 18), 'module', 0.8).two('tube', v3(-44, 28, 40), v3(9, 1, 20), 'module', -0.7);
  k.two('box', v3(100, 84, 24), v3(22, 0.6, 9), 'solar', 0.3, 0.5).two('box', v3(98, 34, -30), v3(22, 0.6, 9), 'solar', -0.4, -0.4).two('box', v3(20, 100, 60), v3(18, 0.6, 8), 'solar', 0.9, 0.35);
  k.two('cyl', v3(28, 20, -58), v3(6, 11), 'tank').two('cyl', v3(-70, 92, 30), v3(5, 9), 'tank').two('ell', v3(56, 14, 74), v3(12, 9, 10), 'asteroid').two('ell', v3(-92, 62, 62), v3(9, 8, 11), 'asteroid');
  k.two('torus', v3(0, 26, 92), v3(11, 1.4), 'gate');
  return { id: 'orbital', name: 'Abandoned Orbital Station', place: 'Halcyon Station, decommissioned', desc: 'A dead station turning in silence. Loop the great ring, thread the modules and use the hub as cover.',
    event: { id: 'zerog', name: 'Thruster misfire', text: 'Everyone flies 25% faster' }, bounds: { r: 130, y0: 4, y1: 114 }, field: new CollisionField(k.solids),
    spawns: spawnsAt(112, 58), zones: [v3(0, 94, 0), v3(46, 40, -20), v3(-46, 40, 20)], cores: [v3(0, 62, 102), v3(0, 62, -102)],
    pickups: [{ kind: 'heal', pos: v3(48, 86, 46) }, { kind: 'heal', pos: v3(-48, 86, -46) }, { kind: 'energy', pos: v3(-44, 28, 40) }, { kind: 'energy', pos: v3(44, 28, -40) }, { kind: 'energy', pos: v3(0, 18, 0) }], hot: [] };
};

const foundry = (): ArenaDef => {
  const k = new Kit(41);
  k.one('cyl', v3(0, 30, 0), v3(15, 30), 'furnace').one('torus', v3(0, 68, 0), v3(24, 2.6), 'gantryring', 0, Math.PI / 2);
  for (const [x, z, r, h] of [[52, 34, 6, 86], [70, 62, 7, 100], [-40, 62, 6, 74], [92, -18, 8, 90], [-82, 44, 7, 66], [24, 92, 6, 80]] as const) k.two('cyl', v3(x, h / 2 - 6, z), v3(r, h / 2 + 6), 'chimney');
  k.two('tube', v3(34, 22, 58), v3(8.5, 1.2, 24), 'bigpipe', 1.1).two('tube', v3(-66, 58, 12), v3(8.5, 1.2, 22), 'bigpipe', 0.25);
  k.two('box', v3(40, 56, 8), v3(24, 1.2, 3.4), 'gantry', 0.5).two('box', v3(-22, 42, 74), v3(4, 1.2, 26), 'gantry', 0.6).two('box', v3(74, 38, 26), v3(3.4, 1.2, 22), 'gantry', 0.3);
  k.two('box', v3(28, 84, 40), v3(8, 4, 4), 'container', 0.4).two('box', v3(-54, 90, 34), v3(8, 4, 4), 'container', -0.6).two('box', v3(100, 66, 44), v3(8, 8, 8), 'machine', 0.2);
  return { id: 'foundry', name: 'Cyberpunk Industrial Complex', place: 'Ferrum Works, night shift', desc: 'Chimneys, crawl-pipes and furnaces. The pipes are shortcuts. The vents are not.',
    event: { id: 'vents', name: 'Vent purge', text: 'Avoid the marked furnace vents' }, bounds: { r: 128, y0: 5, y1: 112 }, field: new CollisionField(k.solids),
    spawns: spawnsAt(114, 50), zones: [v3(0, 80, 0), v3(58, 50, -48), v3(-58, 50, 48)], cores: [v3(0, 52, 100), v3(0, 52, -100)],
    pickups: [{ kind: 'heal', pos: v3(34, 22, 58) }, { kind: 'heal', pos: v3(-34, 22, -58) }, { kind: 'energy', pos: v3(-66, 58, 12) }, { kind: 'energy', pos: v3(66, 58, -12) }, { kind: 'energy', pos: v3(0, 98, 0) }],
    hot: [v3(30, 30, -26), v3(-30, 30, 26), v3(66, 24, 0), v3(-66, 24, 0), v3(0, 34, 46), v3(0, 34, -46)] };
};

const ruins = (): ArenaDef => {
  const k = new Kit(53);
  k.one('cyl', v3(0, 20, 0), v3(26, 5), 'dais').one('torus', v3(0, 58, 0), v3(22, 3.2), 'ancientring', 0.3).one('box', v3(0, 32, 0), v3(5, 7, 5), 'altar', 0.4);
  for (let i = 0; i < 5; i++) { const a = -0.9 + i * 0.45; k.two('cyl', pol(47, a, 38), v3(3.4, i === 2 ? 12 : 23), 'column'); }
  k.two('box', v3(62, 34, 44), v3(17, 3.5, 13), 'temple', 0.5).two('cyl', v3(52, 50, 50), v3(2.6, 13), 'column').two('cyl', v3(70, 50, 54), v3(2.6, 13), 'column').two('cyl', v3(72, 50, 36), v3(2.6, 13), 'column').two('box', v3(65, 66, 46), v3(16, 3, 13), 'lintel', 0.5);
  k.two('box', v3(-58, 74, 56), v3(9, 7, 9), 'rubble', 0.7, 0.3).two('box', v3(-92, 40, 10), v3(8, 18, 5), 'monolith', 0.3, 0.12).two('box', v3(22, 88, 84), v3(7, 6, 7), 'rubble', 0.2, 0.5).two('ell', v3(-30, 18, 84), v3(17, 9, 15), 'isle').two('ell', v3(96, 18, -6), v3(14, 9, 14), 'isle');
  k.two('tube', v3(-20, 62, 88), v3(9, 1.6, 12), 'aqueduct', 0.4);
  return { id: 'ruins', name: 'Ancient Floating Ruins', place: 'Ossuary of the First Flyers', desc: 'Colonnades and broken halls circling a relic nobody remembers building. Fight for its blessing.',
    event: { id: 'relic', name: 'The relic wakes', text: 'A healing relic appears at the centre' }, bounds: { r: 128, y0: 5, y1: 112 }, field: new CollisionField(k.solids),
    spawns: spawnsAt(114, 52), zones: [v3(0, 58, 0), v3(63, 50, 45), v3(-63, 50, -45)], cores: [v3(0, 48, 102), v3(0, 48, -102)],
    pickups: [{ kind: 'heal', pos: v3(63, 50, 45) }, { kind: 'heal', pos: v3(-63, 50, -45) }, { kind: 'energy', pos: v3(-20, 62, 88) }, { kind: 'energy', pos: v3(20, 62, -88) }, { kind: 'energy', pos: v3(0, 92, 0) }], hot: [v3(0, 58, 0)] };
};

const storm = (): ArenaDef => {
  const k = new Kit(67);
  k.one('cyl', v3(0, 26, 0), v3(20, 26), 'keep').one('cyl', v3(0, 72, 0), v3(6, 22), 'spirecore').one('torus', v3(0, 64, 0), v3(30, 2.4), 'haloring', 0, Math.PI / 2);
  for (const [x, z, r, h] of [[56, 30, 7, 84], [30, 70, 6, 66], [-52, 54, 7, 92], [96, 24, 8, 72], [-24, 100, 6, 78]] as const) k.two('cyl', v3(x, h / 2 - 6, z), v3(r, h / 2 + 6), 'spiretower');
  k.two('box', v3(43, 40, 50), v3(3, 10, 22), 'rampart', -0.58).two('box', v3(74, 46, 28), v3(20, 1.6, 4), 'causeway', 0.1).two('box', v3(-36, 58, 78), v3(3.6, 1.6, 24), 'causeway', 0.6);
  k.two('box', v3(-84, 78, 12), v3(2, 13, 2), 'rod', 0.4).two('box', v3(14, 88, 60), v3(2, 13, 2), 'rod').two('torus', v3(0, 30, 74), v3(12, 2), 'gate').two('box', v3(-78, 26, 34), v3(12, 2, 10), 'pad', 0.5);
  return { id: 'storm', name: 'Stormfront Citadel', place: 'The Anvil, permanent cyclone', desc: 'A fortress that lives inside its own weather. Watch the sky: it aims.',
    event: { id: 'lightning', name: 'Lightning front', text: 'Strikes are marked one second early' }, bounds: { r: 130, y0: 5, y1: 114 }, field: new CollisionField(k.solids),
    spawns: spawnsAt(116, 54), zones: [v3(0, 100, 0), v3(66, 62, -10), v3(-66, 62, 10)], cores: [v3(0, 56, 102), v3(0, 56, -102)],
    pickups: [{ kind: 'heal', pos: v3(0, 30, 74) }, { kind: 'heal', pos: v3(0, 30, -74) }, { kind: 'energy', pos: v3(-78, 38, 34) }, { kind: 'energy', pos: v3(78, 38, -34) }, { kind: 'energy', pos: v3(0, 104, 0) }], hot: [] };
};

const training = (): ArenaDef => {
  const k = new Kit(71);
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; k.one('torus', pol(62, a, 50 + Math.sin(i * 2) * 14), v3(10, 1.2), 'gate', a + Math.PI / 2); }
  k.two('cyl', v3(30, 34, 0), v3(5, 24), 'spiretower').two('box', v3(0, 26, 34), v3(12, 1.4, 12), 'pad', 0.4).two('tube', v3(88, 48, 20), v3(9, 1, 18), 'module', 0.2).two('box', v3(-34, 70, 66), v3(10, 6, 3), 'rampart', 0.5);
  return { id: 'training', name: 'The Proving Ring', place: 'Runner Academy, dawn', desc: 'Room to learn, things to hit, nobody watching.',
    event: { id: 'none', name: '', text: '' }, bounds: { r: 122, y0: 5, y1: 108 }, field: new CollisionField(k.solids), spawns: spawnsAt(100, 50),
    zones: [v3(0, 60, 0), v3(50, 50, 0), v3(-50, 50, 0)], cores: [v3(0, 50, 90), v3(0, 50, -90)], pickups: [{ kind: 'energy', pos: v3(0, 40, 0) }], hot: [] };
};

const BUILD: Record<string, () => ArenaDef> = { megacity, isles, orbital, foundry, ruins, storm, training };
const cache = new Map<string, ArenaDef>();
/** Arena data is immutable during play, so one instance is shared by every match. */
export const getArena = (id: string): ArenaDef => {
  let a = cache.get(id);
  if (!a) {
    const [base, variant] = id.split('#');
    a = (BUILD[base!] ?? megacity)();
    // boss variant: open up the middle, keep the outer structures as cover
    if (variant === 'boss') a = { ...a, id, field: new CollisionField(a.field.solids.filter(s => Math.hypot(s.p.x, s.p.z) - (s.shape === 'cyl' ? s.s.x : s.br * 0.6) > 40)), pickups: a.pickups.filter(p => Math.hypot(p.pos.x, p.pos.z) > 40) };
    cache.set(id, a);
  }
  return a;
};
export const ARENA_IDS = ['megacity', 'isles', 'orbital', 'foundry', 'ruins', 'storm'];
