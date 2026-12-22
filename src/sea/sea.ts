import * as THREE from 'three';
import { PS, PU, STAGES, TABLE, U_MAX, U_MIN, profile } from './profile';

/**
 * The whole ocean is one skin, addressed by (u, z): u runs across the great wave and follows its surface even where it overhangs,
 * z runs along it. The rider is always at z = 0 and travels towards -z. `point` and the GLSL `seaAt` compute the same surface.
 */
export const HEIGHT = 8.5;
// wavelength, height, heading from straight-on (radians), speed. All of them roll towards the rider.
const SWELLS = [[118, 2.5, 0.1, 8.5], [71, 0.95, -0.42, 6.5], [37, 0.34, 0.62, 4.8], [23, 0.17, -0.85, 3.8], [13.5, 0.075, 0.35, 3]].map(([l, a, d, c]) => { const k = (2 * Math.PI) / l; return { kx: Math.sin(d) * k, kz: Math.cos(d) * k, a, w: c * k, fade: l * 14 }; });
export const ss = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export class Sea {
  time = 0; dist = 0;
  /** Metres of water that have drawn up the face; sideways origin while crossing open water */
  flow = 0; origin = 0;
  /** 0 = open ocean, 1 = full wave */
  amp = 0; offset = 0;
  /** z of the point where the lip lands; larger is further behind the rider */
  peel = 12; swell = 1;
  /** 0..1: how far the lip may throw */
  curl = 1;
  readonly table: THREE.DataTexture;
  readonly u: Record<string, THREE.IUniform>;
  constructor() {
    const t = this.table = new THREE.DataTexture(TABLE, PU, PS, THREE.RGFormat, THREE.FloatType); t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true;
    this.u = { tProf: { value: t }, uTime: { value: 0 }, uDist: { value: 0 }, uDrift: { value: 0 }, uWave: { value: new THREE.Vector4() }, uCurl: { value: 1 }, uSwell: { value: 1 }, uH: { value: HEIGHT } };
  }
  /** Pushes state to the shaders */
  sync() { const u = this.u; u.uTime.value = this.time; u.uDist.value = this.dist; u.uDrift.value = this.flow + this.origin; (u.uWave.value as THREE.Vector4).set(this.amp, this.offset, this.peel, 0); u.uCurl.value = this.curl; u.uSwell.value = this.swell; }
  stage(z: number) { const d = z - this.peel; return ss(-75, -9, d) + this.curl * (ss(-13, 2, d) + ss(1, 15, d) + ss(15, 36, d)); }
  height(z: number) { const d = z - this.peel; return HEIGHT * this.amp * (0.12 + 0.6 * ss(-330, -55, d) + 0.28 * ss(-70, -8, d)) * (1 - 0.5 * ss(45, 170, d)); }
  /** World position of the skin at (u, z) */
  point(u: number, z: number, out: THREE.Vector3) {
    let x = u, y = 0; const h = this.height(z);
    if (h > 0) { const p = profile((u - this.offset) / HEIGHT, this.stage(z)), d = z - this.peel; x += p[0] * h - this.amp * Math.min(60, 0.0011 * Math.max(0, -d - 20) ** 2) * Math.exp(-Math.abs(u) * 0.01); y = p[1] * h; }
    const X = u + this.flow + this.origin, Z = z - this.dist, near = Math.hypot(u, z); let s = 0;
    for (const w of SWELLS) s += w.a * Math.sin(w.kx * X + w.kz * Z - w.w * this.time) * Math.exp(-near / w.fade);
    return out.set(x, y + s * this.swell * (1 - 0.78 * this.amp), z);
  }
  /** Surface frame: unit vectors across (towards +u) and along (towards +z), the normal, and metres per unit of u */
  frame(u: number, z: number, f: Frame) {
    const e = 0.22; this.point(u, z, f.p); this.point(u + e, z, f.across).sub(this.point(u - e, z, a)).divideScalar(2 * e); this.point(u, z + e, f.along).sub(this.point(u, z - e, a)).divideScalar(2 * e);
    f.stretch = Math.max(0.25, f.across.length()); f.across.normalize(); f.along.normalize(); f.n.crossVectors(f.along, f.across).normalize(); return f;
  }
}
const a = new THREE.Vector3();
export interface Frame { p: THREE.Vector3; across: THREE.Vector3; along: THREE.Vector3; n: THREE.Vector3; stretch: number }
export const makeFrame = (): Frame => ({ p: new THREE.Vector3(), across: new THREE.Vector3(), along: new THREE.Vector3(), n: new THREE.Vector3(0, 1, 0), stretch: 1 });

const f = (x: number) => { const s = x.toPrecision(8); return /[.e]/.test(s) ? s : s + '.'; };
export const SEA_GLSL = `
uniform highp sampler2D tProf; uniform vec4 uWave; uniform float uTime,uDist,uDrift,uCurl,uSwell,uH;
float stageAt(float z){ float d = z-uWave.z; return smoothstep(-75.,-9.,d)+uCurl*(smoothstep(-13.,2.,d)+smoothstep(1.,15.,d)+smoothstep(15.,36.,d)); }
float heightAt(float z){ float d = z-uWave.z; return uH*uWave.x*(.12+.6*smoothstep(-330.,-55.,d)+.28*smoothstep(-70.,-8.,d))*(1.-.5*smoothstep(45.,170.,d)); }
vec2 prof(float u, float s){ vec2 q = clamp(vec2((u-(${f(U_MIN)}))/${f(U_MAX - U_MIN)}*${f(PU - 1)}, s/${f(STAGES)}*${f(PS - 1)}), vec2(0.), vec2(${f(PU - 1.001)},${f(PS - 1.001)})); ivec2 i = ivec2(q); vec2 t = q-vec2(i);
  return mix(mix(texelFetch(tProf,i,0).rg, texelFetch(tProf,i+ivec2(1,0),0).rg, t.x), mix(texelFetch(tProf,i+ivec2(0,1),0).rg, texelFetch(tProf,i+ivec2(1,1),0).rg, t.x), t.y); }
vec3 seaAt(vec2 g){
  float h = heightAt(g.y), x = g.x, y = 0.;
  if(h>0.){ vec2 p = prof((g.x-uWave.y)/uH, stageAt(g.y)); float d = max(0.,uWave.z-g.y-20.); x += p.x*h-uWave.x*min(60.,.0011*d*d)*exp(-abs(g.x)*.01); y = p.y*h; }
  vec2 w = vec2(g.x+uDrift, g.y-uDist); float near = length(g), s = 0.;
  ${SWELLS.map(w => `s += ${f(w.a)}*sin(${f(w.kx)}*w.x+${f(w.kz)}*w.y-${f(w.w)}*uTime)*exp(-near/${f(w.fade)});`).join('\n  ')}
  return vec3(x, y+s*uSwell*(1.-.78*uWave.x), g.y);
}`;
