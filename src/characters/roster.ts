/** The eight Runners. Pure data: stats, attacks, ability metadata, lore and visual identity. */
export type DmgType = 'kinetic' | 'energy' | 'pierce';
export type GuardKind = 'parry' | 'phase' | 'bulwark' | 'recoil' | 'static' | 'riposte' | 'mirror' | 'ward';
/** Tells the AI when an ability is worth using. */
export type UseTag = 'gap' | 'close' | 'ranged' | 'escape' | 'heal' | 'buff' | 'zone' | 'finish' | 'guard';

export interface MeleeStep { wind: number; act: number; rec: number; dmg: number; kb: number; stag: number }
export interface RangedDef {
  kind: string; wind: number; rec: number; dmg: number; speed: number; homing: number; r: number; range: number;
  burst: number; gap: number; spread: number;
}
export interface AbilityDef {
  id: string; name: string; cd: number; energy: number; wind: number; use: UseTag; range: number;
  /** super-armour during the wind-up */ armor?: boolean;
  desc: string; weakness: string;
}
export interface Fighter {
  id: string; name: string; callsign: string; role: string; tagline: string; bio: string;
  passive: { name: string; desc: string };
  hp: number; speed: number; turn: number; evadeCost: number; boost: number; standoff: number;
  /** damage multipliers received */ res: Record<DmgType, number>;
  lunge: number; reach: number; melee: MeleeStep[]; ranged: RangedDef;
  guard: { kind: GuardKind; name: string; desc: string; block: number; window: number };
  q: AbilityDef; e: AbilityDef; f: AbilityDef;
  strengths: string[]; weaknesses: string[];
  /** 1-5 for the roster screen */ meters: { power: number; speed: number; defense: number; range: number; difficulty: number };
  colors: { pri: number; sec: number; acc: number; skin: number; hair: number };
  unlockLevel: number; voice: { pitch: number; formant: number };
}

const M = (wind: number, dmg: number, kb: number, stag: number, rec = 0.2): MeleeStep => ({ wind, act: 0.13, rec, dmg, kb, stag });

export const FIGHTERS: Fighter[] = [
  {
    id: 'kairo', name: 'Kairo Vance', callsign: 'Comet', role: 'Striker', tagline: 'Hit first. Hit again. Ask later.',
    bio: 'A courier who outran three corporate blockades on a stolen flight core. Kairo treats every fight as a delivery: straight line, full speed, no returns.',
    passive: { name: 'Terminal Velocity', desc: 'Melee damage rises with airspeed, up to +25% at full dive.' },
    hp: 1080, speed: 1.04, turn: 1.0, evadeCost: 1, boost: 1.04, standoff: 5, res: { kinetic: 0.95, energy: 1, pierce: 1 },
    lunge: 20, reach: 4.4, melee: [M(0.17, 52, 5, 0.3), M(0.16, 56, 6, 0.32), M(0.19, 62, 8, 0.36), M(0.28, 108, 34, 0.55, 0.32)],
    ranged: { kind: 'spark', wind: 0.12, rec: 0.38, dmg: 27, speed: 78, homing: 1.1, r: 0.8, range: 70, burst: 1, gap: 0, spread: 0 },
    guard: { kind: 'parry', name: 'Knuckle Parry', desc: 'Widest parry window in the roster, but a held guard only stops 55% of damage.', block: 0.55, window: 0.25 },
    q: { id: 'comet', name: 'Comet Rush', cd: 7, energy: 18, wind: 0.14, use: 'gap', range: 42, desc: 'Blaze through your target in a straight line, launching them.', weakness: 'Commits to one line. A sidestep leaves Kairo exposed.' },
    e: { id: 'nova', name: 'Rising Nova', cd: 10, energy: 22, wind: 0.26, use: 'close', range: 10, armor: true, desc: 'A burst of force that launches everyone nearby and wipes out projectiles.', weakness: 'Short radius. Poke from range.' },
    f: { id: 'meteor', name: 'Meteor Chain', cd: 0, energy: 0, wind: 0.55, use: 'gap', range: 60, armor: true, desc: 'Five ricocheting impacts and one final crater.', weakness: 'Every hit can be dodged; a perfect dodge ends the chain.' },
    strengths: ['Relentless close pressure', 'Forgiving parry'], weaknesses: ['Weak at range', 'Predictable approach'],
    meters: { power: 4, speed: 4, defense: 3, range: 1, difficulty: 1 },
    colors: { pri: 0xe8472b, sec: 0x2a2f3d, acc: 0xffb038, skin: 0xb9794f, hair: 0x1b1618 }, unlockLevel: 1, voice: { pitch: 150, formant: 1 },
  },
  {
    id: 'nyx', name: 'Nyx Calloway', callsign: 'Mirage', role: 'Phantom', tagline: 'You are fighting where I was.',
    bio: 'Test pilot for a phase drive that was never meant to carry a person. It still flickers, and so does she.',
    passive: { name: 'Slipstream', desc: 'Evades cost 40% less energy and the perfect-dodge window is wider.' },
    hp: 860, speed: 1.12, turn: 1.18, evadeCost: 0.6, boost: 1.05, standoff: 6, res: { kinetic: 1.05, energy: 1, pierce: 1 },
    lunge: 18, reach: 4.2, melee: [M(0.14, 44, 3, 0.24, 0.16), M(0.13, 44, 3, 0.24, 0.16), M(0.22, 88, 18, 0.45, 0.24)],
    ranged: { kind: 'shard', wind: 0.1, rec: 0.32, dmg: 17, speed: 88, homing: 0.9, r: 0.7, range: 75, burst: 2, gap: 0.08, spread: 0.05 },
    guard: { kind: 'phase', name: 'Phase Shift', desc: 'Become intangible for half a second. No block, long recharge, no answer to being baited.', block: 0, window: 0.16 },
    q: { id: 'blink', name: 'Blink', cd: 5.5, energy: 15, wind: 0.05, use: 'gap', range: 46, desc: 'Teleport behind your target, or in your steering direction. Your next hit deals +30%.', weakness: 'Arrival point is always behind the target.' },
    e: { id: 'afterimage', name: 'Afterimage', cd: 12, energy: 20, wind: 0.08, use: 'escape', range: 60, desc: 'Leave an exploding decoy and cloak briefly.', weakness: 'Attacking breaks the cloak, and the decoy flies straight.' },
    f: { id: 'thousand', name: 'Thousand Cuts', cd: 0, energy: 0, wind: 0.45, use: 'close', range: 45, desc: 'Phase between enemies, striking seven times.', weakness: 'Damage splits across a group. Shields absorb it well.' },
    strengths: ['Hardest to hit', 'Punishes misses'], weaknesses: ['Fragile', 'Low sustained damage'],
    meters: { power: 3, speed: 5, defense: 1, range: 2, difficulty: 4 },
    colors: { pri: 0x5b3fd6, sec: 0x15131f, acc: 0x7df0ff, skin: 0xe6c3ad, hair: 0xdfe6ff }, unlockLevel: 1, voice: { pitch: 255, formant: 1.2 },
  },
  {
    id: 'bastion', name: 'Brann Okoro', callsign: 'Bastion', role: 'Guardian', tagline: 'Go around me. I dare you.',
    bio: 'Former hull-breach engineer who once held a station airlock shut for eleven hours. The suit is the airlock door.',
    passive: { name: 'Hull Plating', desc: 'Kinetic damage taken is reduced 10%, and light hits cannot stagger him twice in a row.' },
    hp: 1130, speed: 0.92, turn: 0.86, evadeCost: 1.15, boost: 0.98, standoff: 5, res: { kinetic: 0.9, energy: 1, pierce: 1.1 },
    lunge: 14, reach: 4.6, melee: [M(0.29, 54, 9, 0.32, 0.32), M(0.29, 58, 10, 0.34, 0.32), M(0.42, 104, 40, 0.55, 0.5)],
    ranged: { kind: 'slug', wind: 0.2, rec: 0.55, dmg: 40, speed: 62, homing: 0.7, r: 1.2, range: 60, burst: 1, gap: 0, spread: 0 },
    guard: { kind: 'bulwark', name: 'Bulwark', desc: 'Blocks 82% of damage at half the energy cost, but the parry window is tight.', block: 0.82, window: 0.15 },
    q: { id: 'dome', name: 'Aegis Dome', cd: 15, energy: 24, wind: 0.3, use: 'guard', range: 40, desc: 'Raise a dome that stops enemy projectiles and shields allies inside.', weakness: 'Enemies can simply fly in.' },
    e: { id: 'gravslam', name: 'Gravity Slam', cd: 11, energy: 24, wind: 0.5, use: 'close', range: 20, armor: true, desc: 'Drag nearby enemies in and stagger them.', weakness: 'Half a second of obvious wind-up.' },
    f: { id: 'citadel', name: 'Citadel', cd: 0, energy: 0, wind: 0.5, use: 'close', range: 30, armor: true, desc: 'Seven seconds of heavy damage reduction, reflected hits and pulsing shockwaves.', weakness: 'Slow. Disengage and wait it out.' },
    strengths: ['Protects the whole team', 'Huge combo finisher'], weaknesses: ['Slow turns', 'Weak to piercing damage'],
    meters: { power: 4, speed: 1, defense: 5, range: 2, difficulty: 2 },
    colors: { pri: 0x3f6f8f, sec: 0x23282e, acc: 0xffd166, skin: 0x5a3a28, hair: 0x0f0d0c }, unlockLevel: 1, voice: { pitch: 95, formant: 0.82 },
  },
  {
    id: 'solenne', name: 'Solenne Arclight', callsign: 'Daybreak', role: 'Ranger', tagline: 'I counted your turns. You favour left.',
    bio: 'Orbital survey sniper who mapped storms by shooting lightning rods into them. Patience is her entire personality.',
    passive: { name: 'Long Sight', desc: 'Projectile damage rises with distance, up to +25% at 70m.' },
    hp: 1100, speed: 1.1, turn: 1.1, evadeCost: 0.85, boost: 1.04, standoff: 38, res: { kinetic: 1.08, energy: 0.95, pierce: 1 },
    lunge: 7, reach: 3.8, melee: [M(0.16, 50, 26, 0.34), M(0.22, 78, 42, 0.5, 0.28)],
    ranged: { kind: 'bolt', wind: 0.12, rec: 0.3, dmg: 50, speed: 130, homing: 1.25, r: 1, range: 115, burst: 1, gap: 0, spread: 0 },
    guard: { kind: 'recoil', name: 'Recoil Flare', desc: 'Guarding kicks you backwards out of melee range. Blocks 60%.', block: 0.6, window: 0.18 },
    q: { id: 'rail', name: 'Piercing Rail', cd: 8, energy: 22, wind: 0.62, use: 'ranged', range: 130, desc: 'A charged shot that passes through shields and guards.', weakness: 'A visible aiming line gives the target time to move.' },
    e: { id: 'seekers', name: 'Seeker Swarm', cd: 10, energy: 22, wind: 0.2, use: 'ranged', range: 90, desc: 'Six homing darts that curve in from different angles.', weakness: 'They lose tracking on a sharp evade or behind cover.' },
    f: { id: 'sunlance', name: 'Sunlance', cd: 0, energy: 0, wind: 0.7, use: 'ranged', range: 120, desc: 'Channel a searing beam that slowly tracks its target.', weakness: 'She can barely turn while firing. Circle or close in.' },
    strengths: ['Best damage at range', 'Pierces shields'], weaknesses: ['Helpless in melee', 'Fragile'],
    meters: { power: 4, speed: 3, defense: 1, range: 5, difficulty: 3 },
    colors: { pri: 0xf2e6cf, sec: 0x6b4a2f, acc: 0xffa62b, skin: 0xd9a47e, hair: 0xc4562a }, unlockLevel: 1, voice: { pitch: 215, formant: 1.12 },
  },
  {
    id: 'tesk', name: 'Tesk Ohmura', callsign: 'Static', role: 'Disruptor', tagline: 'Nice combo. Shame if it stopped.',
    bio: 'Grid saboteur who wears a decommissioned substation. Hums constantly. Will not say whether it is on purpose.',
    passive: { name: 'Short Circuit', desc: 'Every third basic hit drains 12 energy from the target.' },
    hp: 1000, speed: 1.0, turn: 1.04, evadeCost: 1, boost: 1, standoff: 17, res: { kinetic: 1, energy: 0.86, pierce: 1 },
    lunge: 12, reach: 4.6, melee: [M(0.18, 46, 5, 0.32), M(0.18, 50, 5, 0.34), M(0.26, 86, 24, 0.55, 0.28)],
    ranged: { kind: 'arc', wind: 0.12, rec: 0.34, dmg: 24, speed: 88, homing: 1.3, r: 0.85, range: 62, burst: 1, gap: 0, spread: 0 },
    guard: { kind: 'static', name: 'Static Field', desc: 'Blocks 68%. Anyone who hits it in melee is slowed.', block: 0.68, window: 0.18 },
    q: { id: 'snare', name: 'Arc Snare', cd: 8, energy: 16, wind: 0.16, use: 'ranged', range: 65, desc: 'A crackling bolt that slows the target and locks their abilities.', weakness: 'One projectile. It can be parried straight back.' },
    e: { id: 'emp', name: 'Pulse Breaker', cd: 13, energy: 24, wind: 0.34, use: 'close', range: 17, desc: 'Interrupt, silence and drain everyone nearby.', weakness: 'Low damage. Basic attacks still work while silenced.' },
    f: { id: 'blackout', name: 'Blackout', cd: 0, energy: 0, wind: 0.6, use: 'close', range: 30, desc: 'Carry a storm that silences and strikes enemies inside.', weakness: 'The storm moves with Tesk. Outrun it.' },
    strengths: ['Shuts down ultimates', 'Drains energy'], weaknesses: ['Modest burst', 'Needs follow-up'],
    meters: { power: 2, speed: 3, defense: 3, range: 3, difficulty: 3 },
    colors: { pri: 0xf4d21f, sec: 0x1e2430, acc: 0x59f0c8, skin: 0xcf9a72, hair: 0x2f7f74 }, unlockLevel: 3, voice: { pitch: 185, formant: 1.05 },
  },
  {
    id: 'vesper', name: 'Vesper Lune', callsign: 'Dusk', role: 'Assassin', tagline: 'It was already over.',
    bio: 'Retired twice. The first retirement was voluntary.',
    passive: { name: 'Blind Side', desc: 'Hits from behind deal +28% damage.' },
    hp: 880, speed: 1.1, turn: 1.08, evadeCost: 0.9, boost: 1.08, standoff: 5, res: { kinetic: 1, energy: 1.05, pierce: 1 },
    lunge: 22, reach: 4.2, melee: [M(0.15, 56, 3, 0.26, 0.18), M(0.15, 60, 4, 0.28, 0.18), M(0.24, 112, 20, 0.5, 0.3)],
    ranged: { kind: 'knife', wind: 0.12, rec: 0.42, dmg: 16, speed: 96, homing: 0.6, r: 0.65, range: 60, burst: 3, gap: 0.05, spread: 0.09 },
    guard: { kind: 'riposte', name: 'Riposte', desc: 'A perfect parry steps behind the attacker. A held guard stops only 45%.', block: 0.45, window: 0.18 },
    q: { id: 'shadow', name: 'Shadow Lunge', cd: 7, energy: 18, wind: 0.12, use: 'finish', range: 36, desc: 'Cut through the target. Deals +80% below 35% health.', weakness: 'Ends in a long recovery if it misses.' },
    e: { id: 'mark', name: 'Mark of Dusk', cd: 9, energy: 14, wind: 0.12, use: 'ranged', range: 60, desc: 'Mark a target. Your next melee hit detonates the mark.', weakness: 'The mark fades in 5s. Kite it out.' },
    f: { id: 'sentence', name: 'Death Sentence', cd: 0, energy: 0, wind: 0.8, use: 'finish', range: 110, desc: 'A cross-arena killing dive that scales with missing health.', weakness: 'The victim is warned. A last-second dodge wastes it entirely.' },
    strengths: ['Highest burst', 'Finishes anyone'], weaknesses: ['Loses long trades', 'Punished on whiffs'],
    meters: { power: 5, speed: 4, defense: 1, range: 2, difficulty: 5 },
    colors: { pri: 0x2b2433, sec: 0x0f0d14, acc: 0xff2e63, skin: 0xf0d6c8, hair: 0x4b0f22 }, unlockLevel: 5, voice: { pitch: 205, formant: 1.15 },
  },
  {
    id: 'orrin', name: 'Orrin Halloway', callsign: 'Apogee', role: 'Controller', tagline: 'Please, come closer. You have no choice.',
    bio: 'A gravitational physicist asked to leave the academy after relocating its library four metres to the left. Politely.',
    passive: { name: 'Tidal Lock', desc: 'Deals +15% damage to slowed or pulled enemies.' },
    hp: 960, speed: 0.96, turn: 0.96, evadeCost: 1, boost: 1, standoff: 27, res: { kinetic: 1.02, energy: 0.95, pierce: 1 },
    lunge: 8, reach: 4.8, melee: [M(0.2, 46, 24, 0.34), M(0.28, 82, 36, 0.5, 0.3)],
    ranged: { kind: 'orb', wind: 0.16, rec: 0.42, dmg: 42, speed: 66, homing: 1.7, r: 1.2, range: 85, burst: 1, gap: 0, spread: 0 },
    guard: { kind: 'mirror', name: 'Mirror Lattice', desc: 'Any blocked projectile is reflected, even without a perfect parry. Weak to melee.', block: 0.6, window: 0.17 },
    q: { id: 'well', name: 'Gravity Well', cd: 11, energy: 22, wind: 0.26, use: 'zone', range: 70, desc: 'Launch a singularity seed that pulls and slows enemies.', weakness: 'Boosting or evading breaks free.' },
    e: { id: 'mines', name: 'Prism Mines', cd: 10, energy: 20, wind: 0.1, use: 'escape', range: 40, desc: 'Seed three proximity mines along your path.', weakness: 'They glow and can be triggered with a dodge.' },
    f: { id: 'horizon', name: 'Event Horizon', cd: 0, energy: 0, wind: 0.8, use: 'zone', range: 80, desc: 'Collapse a region of sky. Escape before it implodes.', weakness: 'Slow to form. The edge is escapable with boost.' },
    strengths: ['Owns objectives', 'Punishes chasers'], weaknesses: ['Slow projectiles', 'Weak alone in open sky'],
    meters: { power: 3, speed: 2, defense: 2, range: 4, difficulty: 4 },
    colors: { pri: 0x1f8f7a, sec: 0x2b2140, acc: 0xb58cff, skin: 0x8a5a3c, hair: 0xe9e4da }, unlockLevel: 7, voice: { pitch: 120, formant: 0.92 },
  },
  {
    id: 'ayla', name: 'Ayla Sunderland', callsign: 'Chorus', role: 'Support', tagline: 'Nobody falls on my watch.',
    bio: 'Storm-rescue medic with nine hundred saves. She keeps a list, and she intends to add your team to it.',
    passive: { name: 'Resonance', desc: 'Her basic hits heal nearby allies for 35% of the damage.' },
    hp: 960, speed: 1.05, turn: 1.05, evadeCost: 0.9, boost: 1.02, standoff: 22, res: { kinetic: 1, energy: 0.95, pierce: 1 },
    lunge: 9, reach: 4.2, melee: [M(0.18, 42, 6, 0.3), M(0.18, 46, 7, 0.32), M(0.26, 82, 28, 0.48, 0.28)],
    ranged: { kind: 'note', wind: 0.12, rec: 0.32, dmg: 28, speed: 82, homing: 2.1, r: 0.9, range: 78, burst: 1, gap: 0, spread: 0 },
    guard: { kind: 'ward', name: 'Shared Ward', desc: 'Blocks 65%, and grants a small shield to the closest ally.', block: 0.65, window: 0.18 },
    q: { id: 'mend', name: 'Mend Pulse', cd: 9, energy: 22, wind: 0.24, use: 'heal', range: 28, desc: 'Heal yourself and every ally nearby.', weakness: 'Has a wind-up. Any stagger cancels it.' },
    e: { id: 'overdrive', name: 'Overdrive Link', cd: 13, energy: 18, wind: 0.12, use: 'buff', range: 45, desc: 'You and your closest ally gain speed and damage.', weakness: 'Burst her down first. The link ends if she falls.' },
    f: { id: 'chorus', name: 'Dawn Chorus', cd: 0, energy: 0, wind: 0.65, use: 'heal', range: 32, desc: 'A moving aura that heals, cleanses and protects allies.', weakness: 'Focus one target. It cannot out-heal concentrated fire.' },
    strengths: ['Turns team fights', 'Reliable homing shots'], weaknesses: ['Low burst', 'High-priority target'],
    meters: { power: 2, speed: 4, defense: 3, range: 3, difficulty: 2 },
    colors: { pri: 0xf6f3ee, sec: 0x3a7bd5, acc: 0xff8fb1, skin: 0x9c6844, hair: 0x3a1f3d }, unlockLevel: 1, voice: { pitch: 235, formant: 1.16 },
  },
];
/** One-on-one only: team roles do not translate evenly, so duels scale damage dealt by this and damage taken by its inverse. Shown on the profile. */
export const DUEL_EDGE: Record<string, number> = { kairo: 0.98, nyx: 1.1, bastion: 0.92, solenne: 1.2, tesk: 0.93, vesper: 1.04, orrin: 1.02, ayla: 1.03 };
export const FIGHTER: Record<string, Fighter> = Object.fromEntries(FIGHTERS.map(f => [f.id, f]));
