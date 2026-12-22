/** Cosmetics: skins, trails, impact effects, titles. All earned by play; none affect stats. */
import { FIGHTER } from './roster';
import type { Palette } from '../engine/model';
export interface Skin { id: string; name: string; pri: number; sec: number; acc: number; pattern: number; need: string; mastery?: number; level?: number }
const S = (id: string, name: string, pri: number, sec: number, acc: number, pattern: number, mastery: number): Skin => ({ id, name, pri, sec, acc, pattern, mastery, need: mastery ? `Mastery ${mastery}` : 'Owned' });
export const SKINS: Record<string, Skin[]> = {
  kairo: [S('default', 'Blockade Runner', 0xe8472b, 0x2a2f3d, 0xffb038, 0, 0), S('tide', 'Tidebreaker', 0x1f7fd1, 0x152238, 0x7dffde, 0, 3), S('wasp', 'Yellowjacket', 0xffc21a, 0x18181c, 0xff5a1f, 1, 6), S('nova', 'Afterburn', 0x2b1030, 0x120914, 0xff4fa0, 3, 10)],
  nyx: [S('default', 'Phase Test 7', 0x5b3fd6, 0x15131f, 0x7df0ff, 0, 0), S('ghost', 'Whiteout', 0xe9eef7, 0x5a6478, 0xff5f8a, 0, 3), S('moss', 'Night Garden', 0x1e6b4f, 0x0e1f1a, 0xd6ff5f, 2, 6), S('prism', 'Spectrum Slip', 0xff4d8d, 0x221444, 0x5ff2ff, 3, 10)],
  bastion: [S('default', 'Airlock Eleven', 0x3f6f8f, 0x23282e, 0xffd166, 0, 0), S('rescue', 'Rescue Orange', 0xf26a1b, 0x2f3338, 0xf5f5f0, 1, 3), S('marble', 'Monument', 0xe8e2d6, 0x6d6456, 0xc9992e, 0, 6), S('magma', 'Core Breach', 0x25211f, 0x141210, 0xff4a12, 3, 10)],
  solenne: [S('default', 'Storm Surveyor', 0xf2e6cf, 0x6b4a2f, 0xffa62b, 0, 0), S('dusk', 'Second Sunset', 0x7a2f5b, 0x2a1530, 0xffb35c, 0, 3), S('arctic', 'Polar Orbit', 0xbfe3f2, 0x27506b, 0xffffff, 2, 6), S('eclipse', 'Totality', 0x191726, 0x0c0b14, 0xffd34d, 3, 10)],
  tesk: [S('default', 'Substation', 0xf4d21f, 0x1e2430, 0x59f0c8, 0, 0), S('copper', 'Bare Copper', 0xb8683a, 0x2b1d18, 0x7fd8ff, 0, 3), S('hazard', 'Do Not Touch', 0xff3f34, 0x1b1b20, 0xffffff, 1, 6), S('neon', 'Sign District', 0x1b1b3a, 0x0d0d1c, 0xff4fd8, 3, 10)],
  vesper: [S('default', 'Third Retirement', 0x2b2433, 0x0f0d14, 0xff2e63, 0, 0), S('bone', 'Bonewhite', 0xe7dfd2, 0x3a312c, 0x9b1c31, 0, 3), S('venom', 'Venom', 0x27502c, 0x101a12, 0xa8ff3e, 2, 6), S('gild', 'Gilded Hour', 0xc79a3b, 0x231a10, 0xfff3c4, 3, 10)],
  orrin: [S('default', 'Tenured', 0x1f8f7a, 0x2b2140, 0xb58cff, 0, 0), S('crimson', 'Visiting Lecturer', 0x8f2434, 0x241318, 0xffcf70, 0, 3), S('star', 'Star Atlas', 0x1d2a5c, 0x101632, 0xf5e6a8, 2, 6), S('void', 'Heat Death', 0x15121a, 0x08070b, 0x66ffe0, 3, 10)],
  ayla: [S('default', 'Storm Rescue', 0xf6f3ee, 0x3a7bd5, 0xff8fb1, 0, 0), S('dawn', 'First Light', 0xffc9a3, 0x9b4a63, 0xfff0b8, 0, 3), S('leaf', 'Field Clinic', 0x7fc78f, 0x28503c, 0xffffff, 2, 6), S('aurora', 'Aurora Watch', 0x2a3f7a, 0x151f42, 0x8affc9, 3, 10)],
};
export const palette = (id: string, skin: string): Palette => {
  const f = FIGHTER[id]!, s = SKINS[id]!.find(k => k.id === skin) ?? SKINS[id]![0]!;
  return [f.colors.skin, f.colors.hair, s.pri, s.sec, 0x9aa3b2, s.acc, 0x17181f, s.acc];
};
export const patternOf = (id: string, skin: string): number => SKINS[id]!.find(k => k.id === skin)?.pattern ?? 0;

export interface Cosmetic { id: string; name: string; level: number; color: number; color2: number; kind?: string }
export const TRAILS: Cosmetic[] = [
  { id: 'default', name: 'Runner’s own', level: 1, color: 0, color2: 0 }, { id: 'ember', name: 'Ember wake', level: 3, color: 0xff7a1a, color2: 0xffe08a }, { id: 'glacier', name: 'Glacier', level: 6, color: 0x7fe0ff, color2: 0xffffff },
  { id: 'verdant', name: 'Verdant', level: 9, color: 0x6dff8a, color2: 0xe8ff9a }, { id: 'royal', name: 'Royal banner', level: 13, color: 0x9a5cff, color2: 0xffd34d }, { id: 'spectrum', name: 'Spectrum', level: 18, color: 0xff4d8d, color2: 0x4dd8ff, kind: 'rainbow' },
];
export const IMPACTS: Cosmetic[] = [
  { id: 'default', name: 'Runner’s own', level: 1, color: 0, color2: 0 }, { id: 'gold', name: 'Gold leaf', level: 4, color: 0xffcf4d, color2: 0xfff6cf }, { id: 'petal', name: 'Petals', level: 8, color: 0xff8fc0, color2: 0xffe3ef },
  { id: 'toxic', name: 'Toxic', level: 11, color: 0xa6ff3d, color2: 0xe9ffc2 }, { id: 'frost', name: 'Frostbite', level: 15, color: 0x8fdcff, color2: 0xffffff },
];
export const WINS: { id: string; name: string; level: number; pose: 'win' | 'idle' | 'atk' }[] = [{ id: 'signature', name: 'Signature pose', level: 1, pose: 'win' }, { id: 'calm', name: 'Unbothered', level: 5, pose: 'idle' }, { id: 'encore', name: 'Encore', level: 10, pose: 'atk' }];
export const TITLES: { id: string; name: string; need: string }[] = [
  { id: 'rookie', name: 'Fledgling', need: 'Start flying' }, { id: 'wing', name: 'Wingmate', need: 'Reach level 5' }, { id: 'ace', name: 'Ace', need: 'Reach level 12' }, { id: 'legend', name: 'Skybreaker', need: 'Reach level 25' },
  { id: 'untouchable', name: 'Untouchable', need: 'Land 100 perfect dodges' }, { id: 'mirror', name: 'Mirror', need: 'Land 50 perfect parries' }, { id: 'giant', name: 'Giantslayer', need: 'Defeat all four bosses' }, { id: 'reaper', name: 'Last Word', need: 'Finish 50 executions' },
];
