/** Where a match's truth lives. The match runtime does not care whether that is this tab or the server. */
import { World, type WorldConfig } from './world';
import type { Ev } from '../combat/types';
import type { Input } from '../movement/flight';
export interface Session {
  world: World; me: number; online: boolean;
  /** advance one 60Hz tick with the local player's input */ step(i: Input): void;
  drain(): Ev[]; ping(): number; leave(): void; status(): string;
}
export class LocalSession implements Session {
  world: World; online = false;
  constructor(cfg: WorldConfig, public me = 1) { this.world = new World(cfg); this.world.events.length = 0; }
  step(i: Input): void { this.world.setInput(this.me, i); this.world.step(); }
  drain(): Ev[] { const e = this.world.events; this.world.events = []; return e; }
  ping(): number { return 0; }
  leave(): void {}
  status(): string { return ''; }
}
