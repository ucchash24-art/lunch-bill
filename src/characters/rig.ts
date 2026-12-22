/** Shared humanoid rig: bone order, rest positions and hierarchy. Used by the bake tool and the animator. */
export const BONE = { hips: 0, spine: 1, chest: 2, head: 3, armR: 4, foreR: 5, handR: 6, armL: 7, foreL: 8, handL: 9, thighR: 10, shinR: 11, footR: 12, thighL: 13, shinL: 14, footL: 15, gearR: 16, gearL: 17, tail: 18 } as const;
export const BONE_COUNT = 19;
export const PARENT = [-1, 0, 1, 2, 2, 4, 5, 2, 7, 8, 0, 10, 11, 0, 13, 14, 2, 2, 0];
export const REST: [number, number, number][] = [
  [0, 1.0, 0], [0, 1.14, 0], [0, 1.34, 0], [0, 1.6, 0], [0.19, 1.5, 0], [0.41, 1.33, 0.01], [0.61, 1.17, -0.02], [-0.19, 1.5, 0], [-0.41, 1.33, 0.01], [-0.61, 1.17, -0.02],
  [0.1, 0.97, 0], [0.115, 0.54, -0.015], [0.12, 0.12, 0.02], [-0.1, 0.97, 0], [-0.115, 0.54, -0.015], [-0.12, 0.12, 0.02], [0.12, 1.42, 0.12], [-0.12, 1.42, 0.12], [0, 1.0, 0.1],
];
/** Material slots baked per vertex; colours come from the fighter + skin palette at runtime. */
export const MAT = { skin: 0, hair: 1, pri: 2, sec: 3, metal: 4, glow: 5, dark: 6, acc: 7 } as const;
