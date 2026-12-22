/** What happens and in what order, as data. */
import type { MoodName } from '../world/env';
import type { BossId } from '../core/save';
export type Segment = { type: 'run'; len: number; mood?: MoodName; sea?: number; hard?: number } | { type: 'swell' } | { type: 'barrel' } | { type: 'boss'; id: BossId };
export type Mode = 'endless' | 'rush' | 'expedition';
const run = (len: number, mood?: MoodName, sea?: number, hard?: number): Segment => ({ type: 'run', len, mood, sea, hard }), swell: Segment = { type: 'swell' }, barrel: Segment = { type: 'barrel' }, boss = (id: BossId): Segment => ({ type: 'boss', id });

/** Endless loops this list; each lap raises the level. */
export const ENDLESS: Segment[] = [
  run(560, 'azure', 1), swell, run(420, 'sunset', 1.05), barrel, run(520, 'storm', 1.25), boss('kraken'),
  run(560, 'night', 1), barrel, run(560), swell, run(420), boss('leviathan'),
  run(560, 'azure', 1.15), swell, run(480), barrel, run(520, 'storm', 1.35), swell, run(350), boss('stormking'),
  run(520, 'night', 1.1), barrel, run(520, 'abyss', 1.2), swell, run(420), boss('abyss'),
];
export const RUSH: Segment[] = [run(170, 'storm', 1.1), boss('kraken'), run(220, 'night'), boss('leviathan'), run(220, 'storm', 1.3), boss('stormking'), run(220, 'abyss', 1.1), boss('abyss')];

export interface Chapter { name: string; text: string; mood: MoodName; segments: Segment[] }
export const CHAPTERS: Chapter[] = [
  { name: 'First light', text: 'The sea pulled back from the harbour before dawn. You are the only one who paddled out.', mood: 'dawn', segments: [run(420, 'dawn', 0.8, 0), swell, run(420, 'dawn', 0.9, 0.05), barrel, run(260)] },
  { name: 'Ships\u2019 graveyard', text: 'Every hull that ever ran from this wave is still here.', mood: 'azure', segments: [run(620, 'azure', 1, 0.15), swell, run(620, 'sunset', 1, 0.25), barrel, run(320)] },
  { name: 'The drowned hand', text: 'Something under the wrecks has been keeping count.', mood: 'storm', segments: [run(380, 'storm', 1.2, 0.25), swell, run(260), boss('kraken')] },
  { name: 'Cold fire', text: 'After the ink clears, the water starts to glow. It is following a shape.', mood: 'night', segments: [run(620, 'night', 1, 0.35), barrel, run(560, 'night', 1.1, 0.4), swell, run(200), boss('leviathan')] },
  { name: 'Black weather', text: 'No forecast ever gave this storm a face.', mood: 'storm', segments: [run(620, 'storm', 1.35, 0.5), swell, run(480), swell, run(220), boss('stormking')] },
  { name: 'Break the deep', text: 'Below the storm, below the wave, an eye opens. This is what the water was running from.', mood: 'abyss', segments: [run(520, 'abyss', 1.15, 0.55), barrel, run(520, 'abyss', 1.2, 0.65), swell, run(200), boss('abyss')] },
];
