/** Turns simulation events into positioned sound, and keeps the score's intensity matched to the fight. */
import type { Audio, At } from './audio';
import { HEAVY } from '../effects/impact';
import type { Ev } from '../combat/types';
import type { Threat } from '../combat/actions';
import type { World } from '../game/world';
import type { V3 } from '../core/math';
import { dist, dot, norm, rightOf, sub } from '../core/math';
import type { Runner } from '../combat/types';
export class CombatAudio {
  private heat = 0; private warned = new Map<number, number>(); private beat = -1; private count = 9;
  constructor(private a: Audio, private w: World, private me: number, private camYaw: () => number) {}
  private at(p: V3, g = 1): At { const m = this.w.runner(this.me); if (!m) return { pan: 0, gain: g, far: 0 }; const d = dist(p, m.pos), n = d > 1 ? dot(norm(sub(p, m.pos)), rightOf(this.camYaw())) : 0; return { pan: n * Math.min(1, d / 12) * 0.85, gain: g / (1 + (d / 24) ** 1.6), far: Math.min(1, d / 130) }; }
  private vox(r: Runner | null, m: Parameters<Audio['voice']>[2], g = 1): void { if (r) this.a.voice(r.ch.voice.pitch, r.ch.voice.formant, m, r.id === this.me ? { pan: 0, gain: 0.85 * g, far: 0 } : this.at(r.pos, 0.9 * g)); }
  events(evs: readonly Ev[]): void {
    const { a, w, me } = this, my = w.runner(me)?.team ?? 0;
    for (const e of evs) {
      const mine = e.a === me, P = this.at(e.p), S: At = mine ? { pan: 0, gain: 0.8, far: 0 } : { ...P, gain: P.gain * 0.6 }, ra = w.runner(e.a);
      switch (e.t) {
        case 'flick': a.play('flick', S, 1 + e.n * 0.09); break; case 'reversal': a.play('reversal', S); break; case 'evade': a.play('evade', S); break; case 'boost': a.play('boost', S); break; case 'bump': a.play('bump', S); break; case 'wallkick': a.play('wallkick', S); break; case 'plunge': a.play('boost', S, 1.2); break;
        case 'swing': a.play('swing', S); if (Math.random() < 0.4) this.vox(ra, 'effort', 0.7); break; case 'shot': a.play('shot', S, 0.8 + (e.a % 5) * 0.12); break;
        case 'cast': a.play('cast', S, 0.8 + (e.a % 4) * 0.15); if (e.s === 'f' || e.s === 'ult') { a.play('ult', S); this.vox(ra, 'ult'); } break; case 'ult': a.play('ult', { ...S, gain: Math.max(0.35, S.gain) }); this.vox(ra, 'ult'); break;
        case 'fire': a.play(FIRE_SND[e.s] ?? 'boom', S, 0.9); break;
        case 'hit': if (e.b === me) { a.play('hurt', { pan: P.pan, gain: Math.min(1, 0.4 + e.n / 130), far: 0 }); if (e.n >= HEAVY) { a.play('crack', { pan: P.pan, gain: 0.7, far: 0.1 }); a.dip(0.55, 0.18); } this.heat += 0.12; if (e.n > 70) this.vox(w.runner(me), 'hurt'); } else if (mine) { a.play('thump', { ...P, gain: Math.min(1, 0.45 + e.n / 200), far: 0 }, Math.min(1.6, e.n / 80), 1 + Math.min(8, w.runner(me)?.comboHits ?? 0) * 0.07); if (e.n >= HEAVY) { a.play('crack', { ...P, gain: Math.min(1, 0.55 + e.n / 320), far: 0 }); a.dip(0.45, 0.12); } this.heat += 0.1; if (e.n > 90) this.vox(w.runner(e.b), 'hurt', 0.8); } else a.play('thump', { ...P, gain: P.gain * 0.35 }, 0.6); break;
        case 'block': a.play('block', P); break; case 'parry': a.play('parry', { ...P, gain: mine ? 1 : P.gain }); if (mine) this.vox(ra, 'taunt', 0.8); break; case 'dodge': if (mine) a.play('dodge'); else a.play('dodge', { ...P, gain: P.gain * 0.5 }); break; case 'escape': if (mine) a.play('escape'); break; case 'counter': a.play('warp', S); break;
        case 'reflect': a.play('parry', P); break; case 'clash': a.play('clash', { ...P, gain: Math.max(P.gain, mine || e.b === me ? 1 : 0) }); break; case 'clashwin': a.play('break', P); break; case 'guardbreak': case 'interrupt': case 'bossbreak': a.play('break', P); break; case 'breaker': a.play('boom', P, 0.4); break; case 'slam': a.play('boom', P, 0.8); break; case 'ram': a.play('bump', P); break;
        case 'exec': a.play('horn', { ...P, gain: P.gain * 0.4 }); this.vox(ra, 'taunt'); break; case 'elim': { this.heat += 0.25; if (e.b === me) { a.play('down'); this.vox(w.runner(me), 'down'); } else { a.play(mine ? 'elim' : 'boom', mine ? { pan: 0, gain: 1, far: 0 } : P, 0.7); this.vox(w.runner(e.b), 'down', 0.8); } break; }
        case 'boom': a.play('boom', P, Math.min(1.4, 0.4 + e.n / 16)); break; case 'zone': if (e.s === 'bolt') a.play('zap', { ...P, gain: P.gain * 0.3 }); break; case 'lightning': a.play('zap', P); break; case 'blink': a.play('warp', S); break; case 'heal': if (e.b === me || mine) a.play('heal', { pan: 0, gain: 0.6, far: 0 }); break; case 'pickup': a.play('pickup', S); break;
        case 'capture': a.play(e.a === my ? 'capture' : 'lost'); break; case 'corehit': if (w.unit(e.b)?.team === my) a.play('block', { ...P, gain: 0.3 }); break; case 'coredown': a.play('boom', { pan: 0, gain: 1, far: 0 }, 1.6); break; case 'arena': if (e.s !== 'end') a.play('horn', { pan: 0, gain: 0.5, far: 0 }); break;
        case 'phase': case 'bossdown': a.play('roar', { pan: 0, gain: 1, far: 0 }, w.boss?.kind === 'colossus' ? 0.7 : w.boss?.kind === 'archon' ? 1.5 : 1); this.heat = 1; break; case 'bossatk': a.play('cast', { ...P, gain: 0.7 }, 0.5); break; case 'overtime': a.play('horn'); break; case 'go': case 'roundstart': a.play('go'); break; case 'roundend': a.play(e.a === my ? 'capture' : 'lost'); break;
      }
    }
  }
  update(dt: number, th: readonly Threat[]): void {
    const w = this.w, m = w.match, me = w.runner(this.me), t = w.t; if (!me) return;
    for (const x of th) { const k = x.src * 4 + (x.ult ? 1 : 0) + (x.kind === 'proj' ? 2 : 0); if (x.tti < 0.75 && t - (this.warned.get(k) ?? -9) > 0.9) { this.warned.set(k, t); this.a.play(x.ult ? 'ultwarn' : 'warn', { ...this.at(x.pos), gain: x.ult ? 0.9 : 0.55, far: 0 }, x.kind === 'proj' ? 1.3 : 1); } }
    if (m.phase === 'intro') { const c = Math.ceil(m.introT); if (c < this.count && c <= 3 && c > 0) this.a.play('count'); this.count = c; } else this.count = 9;
    if (me.st === 'clash' && me.clash) { const b = Math.floor(me.clash.t / 0.17); if (b !== this.beat) { this.beat = b; this.a.play('beat', { pan: 0, gain: 0.7, far: 0 }, 1); } } else this.beat = -1;
    let near = 0; for (const r of w.runners) if (r.alive && r.team !== me.team && dist(r.pos, me.pos) < 45) near++; this.heat = Math.max(0, Math.min(1, this.heat - dt * 0.09)); const late = m.mode !== 'training' && m.clock < 45 ? 0.2 : 0;
    this.a.intensity(m.phase === 'intro' ? 0.32 : Math.min(1, 0.36 + near * 0.12 + this.heat * 0.5 + late + (me.hp / me.maxHp < 0.3 ? 0.12 : 0)));
    const v = me.alive ? Math.hypot(me.vel.x, me.vel.y, me.vel.z) / 34 : 0; this.a.flight(v, me.body.boosting && me.alive, Math.max(0, 1 - me.body.flickAge * 3));
  }
}
const FIRE_SND: Record<string, string> = { rail: 'rail', sunlance: 'rail', blink: 'warp', afterimage: 'warp', shadow: 'warp', thousand: 'warp', snare: 'zap', emp: 'zap', blackout: 'zap', mend: 'heal', overdrive: 'heal', chorus: 'heal', comet: 'boost', nova: 'boom', seekers: 'shot', dome: 'block', citadel: 'horn', well: 'cast', mark: 'cast', mines: 'cast' };
