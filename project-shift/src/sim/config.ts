/** Every number that decides how the game plays lives here. Units are metres, seconds and radians. */
export const LANES = 5;
export const LANE_W = 3.4;
export const ROAD_HALF = 9.4;
export const laneX = (lane: number) => (lane - (LANES - 1) / 2) * LANE_W;

export const TUNE = {
  playerHalfLen: 2.1, playerHalfWid: 0.95, playerHeight: 1.1,
  baseSpeed: 50, topSpeed: 84, speedRamp: 7000, // speed climbs from base to top as distance / speedRamp grows
  accel: 1.5, brakeFactor: 0.58, brakeTime: 0.6,
  steerTime: 0.075, gravity: 27, maxLaunch: 12,
  boostFactor: 1.38, boostTime: 1.7, boostCharges: 3,
  shiftCost: 15, echoDrain: 10.5, presentRegen: 13, shiftCooldown: 0.22, phaseTime: 0.42,
  hitSlow: 0.5, hitInvulnerable: 1.7,
  nearTime: 0.55, insaneTime: 0.27, phaseDodgeTime: 0.75,
  comboTime: 4.5, comboMax: 10,
  viewAhead: 520, keepBehind: 40,
} as const;

export type Dim = 0 | 1;
export const PRESENT: Dim = 0;
export const ECHO: Dim = 1;
/** Which dimensions a thing is solid in: only the present, only the echo, or both. */
export type DimMask = 0 | 1 | 2;
export const inDim = (mask: DimMask, dim: Dim) => mask === 2 || mask === dim;

export type District = 'town' | 'cliff' | 'bridge';
export const DISTRICTS: Record<District, { name: string; note: string }> = {
  town: { name: 'Porto Halcyon', note: 'Dense traffic' },
  cliff: { name: 'Corniche Road', note: 'Fast, open, ramps' },
  bridge: { name: 'The Long Bridge', note: 'Narrow gaps' },
};
