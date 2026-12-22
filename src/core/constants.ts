export const TICK = 60;
export const DT = 1 / TICK;
/** Base cruising speed in m/s; fighters scale it with their speed stat. */
export const CRUISE = 25;
export const BODY_R = 1.3;
export const ENERGY_MAX = 100;
export const ENERGY_REGEN = 13;
export const BOOST_COST = 17;
export const EVADE_COST = 17;
export const EVADE_TIME = 0.26;
export const EVADE_IFRAMES = 0.34;
export const PERFECT_DODGE = 0.2;
export const PERFECT_PARRY = 0.19;
export const COUNTER_WINDOW = 1.3;
export const BUFFER = 0.22;
export const LOCK_RANGE = 150;
export const EXECUTE_HP = 0.16;
export const FLOW_MAX = 5;

/** Input button bits. */
export const B = { ATTACK: 1, EVADE: 2, GUARD: 4, Q: 8, E: 16, ULT: 32 } as const;
