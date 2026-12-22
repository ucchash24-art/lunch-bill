/**
 * The flight model - the most important file in the game.
 *
 * A Runner always flies forward. The player never holds "go"; they *redirect*.
 *  - flick            : snap the heading, keep the momentum
 *  - double flick     : 180 degree reversal (horizontal) or near-vertical climb / dive
 *  - hold a direction : carve a continuous turn (or orbit, while locked on)
 *  - evade / boost    : one verb. Press = i-frame dash, keep holding = boost
 *  - rhythm           : flicks chained 0.18-0.75s apart build Flow (speed)
 *  - wall kick        : flick away right after touching a surface
 *
 * This function is pure with respect to the body, so the client can replay it for prediction and
 * the server can run it as the authority.
 */
import { type V3, addTo, clamp, damp, dirOf, dot, mul, rightOf, wrap, yawOf, pitchOf, DEG, len, copy } from '../core/math';
import { B, BODY_R, BOOST_COST, CRUISE, ENERGY_MAX, ENERGY_REGEN, EVADE_COST, EVADE_IFRAMES, EVADE_TIME, FLOW_MAX } from '../core/constants';
import type { CollisionField } from '../arenas/sdf';

export interface Input {
  seq: number;
  /** One-shot flick vector for this tick, screen space (+x right, +y up). Magnitude 0..1.4 = strength. */
  fx: number; fy: number;
  /** Continuous steering while a direction is held, -1..1. */
  sx: number; sy: number;
  /** Held button bits, see constants.B. Presses are edge-detected by the sim. */
  btn: number;
  /** Requested lock-on target id, or 0. */
  tgt: number;
}
export const noInput = (): Input => ({ seq: 0, fx: 0, fy: 0, sx: 0, sy: 0, btn: 0, tgt: 0 });

export interface FlightStats { speed: number; turn: number; evadeCost: number; boost: number }

export interface FlightBody {
  pos: V3; vel: V3;
  yaw: number; pitch: number; tYaw: number; tPitch: number;
  /** scalar airspeed along heading */ spd: number;
  /** external velocity from knockback, wind and explosions */ kb: V3;
  energy: number; boosting: boolean;
  /** seconds since last flick, and its direction */ flickAge: number; lfx: number; lfy: number; flickYaw: number;
  /** lock-relative steering offset */ offYaw: number; offPitch: number; offHold: number;
  evT: number; evAge: number; evDir: V3; evCd: number;
  wallT: number;
  flow: number; flowT: number;
  /** drained-energy lockout: boost will not restart until some energy returns */ tired: boolean;
}

export const makeBody = (pos: V3, yaw: number): FlightBody => ({
  pos: { ...pos }, vel: mul(dirOf(yaw, 0), CRUISE), yaw, pitch: 0, tYaw: yaw, tPitch: 0, spd: CRUISE, kb: { x: 0, y: 0, z: 0 },
  energy: ENERGY_MAX, boosting: false, flickAge: 9, lfx: 0, lfy: 0, flickYaw: yaw, offYaw: 0, offPitch: 0, offHold: 0,
  evT: 0, evAge: 9, evDir: { x: 0, y: 0, z: -1 }, evCd: 0, wallT: 0, flow: 0, flowT: 0, tired: false,
});

export interface Bounds { r: number; y0: number; y1: number }
export interface FlightEnv { field: CollisionField; bounds: Bounds }
export interface FlightMods {
  /** target position when locked on */ lock: V3 | null;
  /** preferred fighting distance while locked */ standoff: number;
  speed: number; energy: number;
  /** false while rooted in a state that owns the velocity */ control: boolean;
  /** bots write a desired heading directly; it is subject to the same turn limits */ wish: { yaw: number; pitch: number } | null;
}
/** What happened this step, for audio / VFX / stats. */
export const FE = { FLICK: 1, REVERSAL: 2, EVADE: 4, BOOST: 8, WALLKICK: 16, BUMP: 32, FLOW: 64, PLUNGE: 128 } as const;

export const FLICK_ANGLE = 52 * DEG;
const REV_WINDOW = 0.36;
const MAX_PITCH = 80 * DEG;

const applyFlick = (b: FlightBody, i: Input, m: FlightMods): number => {
  let ev = FE.FLICK as number;
  const mag = Math.hypot(i.fx, i.fy);
  const nx = i.fx / mag, ny = i.fy / mag, str = clamp(mag, 0.5, 1.4);
  const same = b.flickAge < REV_WINDOW && nx * b.lfx + ny * b.lfy > 0.8;
  // rhythm: chaining different flicks in tempo builds Flow
  if (b.flickAge > 0.18 && b.flickAge < 0.75) { b.flow = Math.min(FLOW_MAX, b.flow + 0.5); ev |= FE.FLOW; }
  b.flowT = 2.2;
  if (m.lock) {
    if (same) { b.offYaw = nx * 175 * DEG; b.offPitch = ny * 78 * DEG; b.offHold = 1.15; ev |= FE.REVERSAL; }
    else { b.offYaw = nx * 88 * DEG * str; b.offPitch = ny * 66 * DEG * str; b.offHold = 0.5; }
  } else {
    if (same && Math.abs(nx) > 0.75) { b.tYaw = b.flickYaw + Math.sign(nx) * Math.PI * 0.999; b.tPitch *= 0.2; ev |= FE.REVERSAL; }
    else if (same && Math.abs(ny) > 0.75) { b.tPitch = Math.sign(ny) * MAX_PITCH; ev |= ny > 0 ? FE.REVERSAL : FE.PLUNGE; }
    else {
      b.flickYaw = b.yaw;
      b.tYaw = b.yaw + nx * FLICK_ANGLE * str;
      b.tPitch = clamp(b.pitch * (1 - Math.abs(nx) * 0.55) + ny * FLICK_ANGLE * str, -MAX_PITCH, MAX_PITCH);
    }
    b.offHold = 1.1;
  }
  // immediate sideways kick so the very first frame already moves the way you flicked
  const r = rightOf(b.yaw), k = 11 * str;
  b.vel.x += r.x * nx * k; b.vel.y += ny * k; b.vel.z += r.z * nx * k;
  if (b.wallT > 0) { b.spd = Math.max(b.spd, CRUISE * 1.7); b.flow = Math.min(FLOW_MAX, b.flow + 1); b.wallT = 0; ev |= FE.WALLKICK; }
  b.flickAge = 0; b.lfx = nx; b.lfy = ny;
  return ev;
};

export const canEvade = (b: FlightBody, st: FlightStats): boolean => b.evCd <= 0 && b.energy >= st.evadeCost * EVADE_COST;

export const startEvade = (b: FlightBody, i: Input, st: FlightStats): void => {
  b.energy -= EVADE_COST * st.evadeCost;
  let x = i.fx || i.sx, y = i.fy || i.sy;
  if (!x && !y && b.flickAge < 0.3) { x = b.lfx; y = b.lfy; }
  const l = Math.hypot(x, y), f = dirOf(b.yaw, b.pitch);
  if (l > 0.1) {
    const r = rightOf(b.yaw); x /= l; y /= l;
    const d = { x: r.x * x + f.x * 0.35, y: y + f.y * 0.35, z: r.z * x + f.z * 0.35 };
    const dl = len(d); b.evDir = mul(d, 1 / dl);
  } else b.evDir = f;
  b.evT = EVADE_TIME; b.evAge = 0; b.evCd = 0.42;
};

export const iframes = (b: FlightBody): boolean => b.evAge < EVADE_IFRAMES;

export const stepFlight = (b: FlightBody, i: Input, prevBtn: number, dt: number, st: FlightStats, env: FlightEnv, m: FlightMods): number => {
  let ev = 0;
  b.flickAge += dt; b.evAge += dt; b.evCd -= dt; b.wallT -= dt; b.flowT -= dt;
  if (b.flowT <= 0) b.flow = Math.max(0, b.flow - dt * 1.6);

  // ---- 1. intent -> target heading
  if (m.control) {
    if (i.fx || i.fy) ev |= applyFlick(b, i, m);
    if ((i.btn & B.EVADE) && !(prevBtn & B.EVADE) && canEvade(b, st)) { startEvade(b, i, st); ev |= FE.EVADE; }
    b.offHold -= dt;
    if (m.wish) { b.tYaw = m.wish.yaw; b.tPitch = m.wish.pitch; }
    else if (m.lock) {
      const dx = m.lock.x - b.pos.x, dy = m.lock.y - b.pos.y, dz = m.lock.z - b.pos.z;
      const d = Math.hypot(dx, dy, dz);
      if (i.sx || i.sy) { // carve an orbit around the target
        const k = damp(9, dt);
        b.offYaw += (i.sx * 86 * DEG - b.offYaw) * k; b.offPitch += (i.sy * 62 * DEG - b.offPitch) * k; b.offHold = 0.25;
      } else if (b.offHold <= 0) {
        if (d < m.standoff && Math.abs(b.offYaw) < 40 * DEG) { // never stall nose to nose: slide past
          b.offYaw = (b.offYaw >= 0 ? 1 : -1) * 78 * DEG; b.offHold = 0.45;
        } else { const k = damp(5, dt); b.offYaw -= b.offYaw * k; b.offPitch -= b.offPitch * k; }
      }
      const h = { x: dx, y: dy, z: dz };
      b.tYaw = yawOf(h) + b.offYaw; b.tPitch = clamp(pitchOf(h) * Math.cos(clamp(b.offYaw, -1.5, 1.5)) + b.offPitch, -MAX_PITCH, MAX_PITCH);
    } else {
      if (i.sx) b.tYaw = b.yaw + clamp(wrap(b.tYaw - b.yaw) + i.sx * 9 * dt, -0.62, 0.62);
      if (i.sy) { b.tPitch = clamp(b.tPitch + i.sy * 2.6 * dt, -MAX_PITCH, MAX_PITCH); b.offHold = 0.8; }
      else if (b.offHold <= 0) b.tPitch -= b.tPitch * damp(0.75, dt); // gentle auto-level
    }
  }

  // ---- 2. heading follows intent: very fast, but never teleports
  const k = damp(12 * st.turn, dt), cap = 10.5 * st.turn * dt;
  b.yaw = wrap(b.yaw + clamp(wrap(b.tYaw - b.yaw) * k, -cap, cap));
  b.pitch += clamp((b.tPitch - b.pitch) * k, -cap, cap);
  const f = dirOf(b.yaw, b.pitch);

  // ---- 3. airspeed: dives gain, climbs cost, boost spends energy, momentum bleeds off slowly
  const held = m.control && (i.btn & B.EVADE) !== 0;
  if (b.energy <= 0.5) b.tired = true; else if (b.energy > 16 || !held) b.tired = false;
  const was = b.boosting;
  b.boosting = held && !b.tired && b.evAge > 0.12;
  if (b.boosting) { b.energy = Math.max(0, b.energy - BOOST_COST * dt); if (!was) ev |= FE.BOOST; }
  else if (b.evAge > 0.5) b.energy = Math.min(ENERGY_MAX, b.energy + ENERGY_REGEN * m.energy * dt);
  const slope = Math.sin(b.pitch);
  const want = CRUISE * st.speed * m.speed * (1 + (slope < 0 ? -slope * 0.5 : -slope * 0.16)) * (1 + b.flow * 0.045) * (b.boosting ? 1.72 * st.boost : 1);
  b.spd += (want - b.spd) * damp(want > b.spd ? 5 : 1.5, dt);

  // ---- 4. velocity chases heading with strong grip (keeps turns crisp yet weighty)
  const g = damp(b.flickAge < 0.25 ? 13 : 8.5, dt);
  if (b.evT > 0) {
    b.evT -= dt;
    const s = 58 * st.speed;
    b.vel.x += (b.evDir.x * s - b.vel.x) * 0.55; b.vel.y += (b.evDir.y * s - b.vel.y) * 0.55; b.vel.z += (b.evDir.z * s - b.vel.z) * 0.55;
  } else {
    b.vel.x += (f.x * b.spd - b.vel.x) * g; b.vel.y += (f.y * b.spd - b.vel.y) * g; b.vel.z += (f.z * b.spd - b.vel.z) * g;
  }
  return ev | integrate(b, dt, env);
};

/** Move, collide, slide, and keep inside the arena. Shared by free flight and scripted states. */
export const integrate = (b: FlightBody, dt: number, env: FlightEnv): number => {
  let ev = 0;
  const d = damp(3.2, dt);
  const vx = b.vel.x + b.kb.x, vy = b.vel.y + b.kb.y, vz = b.vel.z + b.kb.z;
  addTo(b.kb, b.kb, -d);
  // sub-step so nothing tunnels at dash speed
  const dl = Math.hypot(vx, vy, vz) * dt, n = Math.max(1, Math.ceil(dl / (BODY_R * 0.8)));
  let hit: V3 | null = null;
  for (let s = 0; s < n; s++) {
    b.pos.x += (vx * dt) / n; b.pos.y += (vy * dt) / n; b.pos.z += (vz * dt) / n;
    const c = env.field.resolve(b.pos, BODY_R);
    if (c) { hit = c; break; }
  }
  const { r, y0, y1 } = env.bounds, rr = Math.hypot(b.pos.x, b.pos.z);
  if (rr > r) { hit = { x: -b.pos.x / rr, y: 0, z: -b.pos.z / rr }; b.pos.x *= r / rr; b.pos.z *= r / rr; }
  if (b.pos.y < y0) { b.pos.y = y0; hit = { x: 0, y: 1, z: 0 }; } else if (b.pos.y > y1) { b.pos.y = y1; hit = { x: 0, y: -1, z: 0 }; }
  if (hit) {
    b.wallT = 0.4;
    const into = dot(b.vel, hit);
    if (into < -14) ev |= FE.BUMP;
    if (into < 0) addTo(b.vel, hit, -into * 1.15);
    // deflect the *heading* too: automatic flight must never glue the player to a wall
    const f = dirOf(b.tYaw, b.tPitch), fi = dot(f, hit);
    if (fi < 0.12) { addTo(f, hit, 0.12 - fi); b.tYaw = yawOf(f); b.tPitch = clamp(pitchOf(f), -MAX_PITCH, MAX_PITCH); b.offHold = Math.max(b.offHold, 0.3); }
  }
  return ev;
};

export const copyBody = (o: FlightBody, a: FlightBody): void => {
  copy(o.pos, a.pos); copy(o.vel, a.vel); copy(o.kb, a.kb); copy(o.evDir, a.evDir);
  o.yaw = a.yaw; o.pitch = a.pitch; o.tYaw = a.tYaw; o.tPitch = a.tPitch; o.spd = a.spd; o.energy = a.energy; o.boosting = a.boosting;
  o.flickAge = a.flickAge; o.lfx = a.lfx; o.lfy = a.lfy; o.flickYaw = a.flickYaw; o.offYaw = a.offYaw; o.offPitch = a.offPitch; o.offHold = a.offHold;
  o.evT = a.evT; o.evAge = a.evAge; o.evCd = a.evCd; o.wallT = a.wallT; o.flow = a.flow; o.flowT = a.flowT; o.tired = a.tired;
};
