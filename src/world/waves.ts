/**
 * The sea is a height field shared by gameplay (TypeScript) and rendering (GLSL).
 * Keep `Sea.sample` and SEA_GLSL in step: tests/waves.test.ts checks the parts that can be checked on the CPU.
 *
 * Local space: the player sits at z = 0, forward is -Z, and the world scrolls by `dist`.
 */
import { Vector4 } from 'three';

interface Wave { dx: number; dz: number; len: number; amp: number; speed: number }
const WAVES: Wave[] = [
  { dx: 0.08, dz: 0.997, len: 118, amp: 2.7, speed: -11 },
  { dx: 0.45, dz: 0.893, len: 67, amp: 1.05, speed: -9 },
  { dx: -0.6, dz: 0.8, len: 41, amp: 0.6, speed: -7 },
  { dx: 0.88, dz: 0.47, len: 26, amp: 0.36, speed: 6 },
  { dx: -0.32, dz: 0.947, len: 15.5, amp: 0.19, speed: 5 },
  { dx: 0.7, dz: -0.714, len: 9.7, amp: 0.1, speed: 4 },
];
const TAU = Math.PI * 2;
export const DENTS = 4, BREAKERS = 3;
/** Ramp length in front of a breaker and slope length behind it, metres */
const FRONT = 8, BACK = 15;

export interface SeaSample { h: number; dx: number; dz: number }

export class Sea {
  /** Wave uniforms: kx, kz, amplitude, phase */
  readonly waves = WAVES.map(() => new Vector4());
  /** Whirlpools and impact craters: x, z, radius, depth */
  readonly dents = Array.from({ length: DENTS }, () => new Vector4(0, 9999, 1, 0));
  /** Mega swell: z, amplitude, 1/width, unused */
  readonly ridge = new Vector4(0, 0, 1 / 20, 0);
  /** Shockwave: x, z, radius, amplitude */
  readonly ring = new Vector4(0, 0, 0, 0);
  /** Breakers rolling at the player: z, ramp height, x of the peak, wall height */
  readonly breaks = Array.from({ length: BREAKERS }, () => new Vector4(-9999, 0, 0, 0));
  /** Overall roughness; 1 is an open-ocean swell */
  state = 1;
  private out: SeaSample = { h: 0, dx: 0, dz: 0 };

  update(dist: number, time: number) {
    WAVES.forEach((w, i) => {
      const k = TAU / w.len;
      const phase = (-k * w.dz * dist + k * w.speed * time) % TAU;
      this.waves[i].set(k * w.dx, k * w.dz, w.amp * this.state, phase);
    });
  }

  /** Height and slope at a local position. Returns a reused object. */
  sample(x: number, z: number): SeaSample {
    let h = 0, dx = 0, dz = 0;
    for (const w of this.waves) {
      const p = w.x * x + w.y * z + w.w;
      const e = 2 * Math.exp(Math.sin(p) - 1), d = e * Math.cos(p) * w.z;
      h += w.z * (e - 0.9316); dx += d * w.x; dz += d * w.y;
    }
    for (const d of this.dents) {
      if (d.w === 0) continue;
      const ax = x - d.x, az = z - d.y, i = 1 / (d.z * d.z), g = d.w * Math.exp(-(ax * ax + az * az) * i);
      h -= g; dx += g * 2 * ax * i; dz += g * 2 * az * i;
    }
    if (this.ridge.y !== 0) {
      const a = (z - this.ridge.x) * this.ridge.z, g = this.ridge.y * Math.exp(-a * a);
      h += g; dz -= g * 2 * a * this.ridge.z;
    }
    for (const b of this.breaks) {
      if (b.y === 0) continue;
      const a = z - b.x, i = 1 / (a > 0 ? FRONT : BACK), u = a * i, c = (x - b.z) * 0.05, s = 0.7 + 0.3 * Math.cos(c), g = b.y * Math.exp(-u * u);
      h += g * s; dz -= g * s * 2 * u * i; dx -= g * 0.3 * 0.05 * Math.sin(c);
    }
    if (this.ring.w !== 0) {
      const ax = x - this.ring.x, az = z - this.ring.y, r = Math.hypot(ax, az), a = (r - this.ring.z) / 5;
      h += this.ring.w * Math.exp(-a * a);
    }
    this.out.h = h; this.out.dx = dx; this.out.dz = dz;
    return this.out;
  }
  height(x: number, z: number) { return this.sample(x, z).h; }
  /** Height under a whole board: averaging nose, middle and tail filters out chop that would make the ride jitter */
  ride(x: number) { return (this.height(x, -1.6) + 2 * this.height(x, 0) + this.height(x, 1.6)) / 4; }
}

export const SEA_GLSL = /* glsl */ `
uniform vec4 uW[${WAVES.length}];
uniform vec4 uDents[${DENTS}];
uniform vec4 uRidge;
uniform vec4 uRing;
uniform vec4 uBreaks[${BREAKERS}];
// returns height, dh/dx, dh/dz. "lod" fades the short waves with distance.
vec3 seaAt(vec2 p, float lod){
  vec3 o = vec3(0.);
  for(int i=0;i<${WAVES.length};i++){
    vec4 w = uW[i];
    float a = i>2 ? w.z*lod : w.z;
    float ph = w.x*p.x + w.y*p.y + w.w;
    float e = 2.*exp(sin(ph)-1.), d = e*cos(ph)*a;
    o += vec3(a*(e-.9316), d*w.x, d*w.y);
  }
  for(int i=0;i<${DENTS};i++){
    vec4 d = uDents[i];
    vec2 a = p-d.xy; float k = 1./(d.z*d.z), g = d.w*exp(-dot(a,a)*k);
    o += vec3(-g, g*2.*a*k);
  }
  float a = (p.y-uRidge.x)*uRidge.z, g = uRidge.y*exp(-a*a);
  o += vec3(g, 0., -g*2.*a*uRidge.z);
  for(int i=0;i<${BREAKERS};i++){
    vec4 k = uBreaks[i]; if(k.y==0.) continue;
    float a1 = p.y-k.x, iv = a1>0. ? .125 : .0666667, u1 = a1*iv, c1 = (p.x-k.z)*.05, s1 = .7+.3*cos(c1), g1 = k.y*exp(-u1*u1);
    o += vec3(g1*s1, -g1*.015*sin(c1), -g1*s1*2.*u1*iv);
  }
  vec2 q = p-uRing.xy; float r = length(q)+1e-3, b = (r-uRing.z)/5., rg = uRing.w*exp(-b*b);
  o += vec3(rg, -rg*2.*b/5.*q/r);
  return o;
}`;
