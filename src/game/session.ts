/** One local match: owns the World, feeds it the player's input and hands its events to the presentation. */
import { World, type WorldConfig } from './world';
import type { Ev } from '../combat/types';
import type { Input } from '../movement/flight';
export class Session {
  world: World;
  constructor(cfg: WorldConfig, public me = 1) { this.world = new World(cfg); this.world.events.length = 0; }
  /** advance one 60Hz tick with the player's input */
  step(i: Input): void { this.world.setInput(this.me, i); this.world.step(); }
  drain(): Ev[] { const e = this.world.events; this.world.events = []; return e; }
}
