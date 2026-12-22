/** Lighting, colour and shared shader uniforms. Every material reads the same uniform objects. */
import * as THREE from 'three';
import type { Sea } from './waves';

export interface Mood {
  zenith: string; horizon: string; sun: string; sunPower: number; sunDir: [number, number, number];
  deep: string; glow: string; storm: number; lumen: number; fog: number; cloud: string;
}
export const MOODS = {
  azure: { zenith: '#0f5fc4', horizon: '#a9d8f5', sun: '#fff1d6', sunPower: 0.72, sunDir: [0.24, 0.42, -1], deep: '#013a86', glow: '#18b0ff', storm: 0, lumen: 0, fog: 0.0011, cloud: '#ffffff' },
  sunset: { zenith: '#17457f', horizon: '#f58a55', sun: '#ffb163', sunPower: 1, sunDir: [0.16, 0.13, -1], deep: '#022f6b', glow: '#1f9dff', storm: 0.15, lumen: 0, fog: 0.0016, cloud: '#ffb08a' },
  dawn: { zenith: '#2c78b8', horizon: '#e8a988', sun: '#ffe2b8', sunPower: 0.62, sunDir: [-0.3, 0.3, -1], deep: '#023a7d', glow: '#24aeff', storm: 0.05, lumen: 0, fog: 0.0013, cloud: '#ffffff' },
  storm: { zenith: '#22323d', horizon: '#8ba3a6', sun: '#d6ece4', sunPower: 0.45, sunDir: [-0.2, 0.24, -1], deep: '#062a52', glow: '#3a93d6', storm: 1, lumen: 0, fog: 0.0029, cloud: '#54646b' },
  night: { zenith: '#030a20', horizon: '#1d4a73', sun: '#a8d0ff', sunPower: 0.5, sunDir: [0.22, 0.3, -1], deep: '#011233', glow: '#1b9dff', storm: 0.2, lumen: 1, fog: 0.0019, cloud: '#24466b' },
  abyss: { zenith: '#07020d', horizon: '#7a1c37', sun: '#ff5a5a', sunPower: 0.55, sunDir: [0, 0.17, -1], deep: '#021750', glow: '#1a7dff', storm: 0.8, lumen: 0.8, fog: 0.0024, cloud: '#3a1024' },
} satisfies Record<string, Mood>;
export type MoodName = keyof typeof MOODS;

/** Tileable data: R foam cells, GB surface normal, A soft noise. */
function makeNoise(size: number): THREE.DataTexture {
  const hash = (x: number, y: number, s: number) => {
    let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1274126177);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
  };
  const mod = (a: number, n: number) => ((a % n) + n) % n;
  const value = (x: number, y: number, n: number, s: number) => {
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
    const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    const h = (i: number, j: number) => hash(mod(xi + i, n), mod(yi + j, n), s);
    return (h(0, 0) * (1 - u) + h(1, 0) * u) * (1 - v) + (h(0, 1) * (1 - u) + h(1, 1) * u) * v;
  };
  const worley = (x: number, y: number, n: number, s: number) => {
    const xi = Math.floor(x), yi = Math.floor(y); let a = 9, b = 9;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const cx = mod(xi + i, n), cy = mod(yi + j, n);
      const d = Math.hypot(xi + i + hash(cx, cy, s) - x, yi + j + hash(cx, cy, s + 9) - y);
      if (d < a) { b = a; a = d; } else if (d < b) b = d;
    }
    return b - a;
  };
  const H = new Float32Array(size * size), F = new Float32Array(size * size), S = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size, i = y * size + x;
    const wx = value(u * 6, v * 6, 6, 1) * 0.12, wy = value(u * 6, v * 6, 6, 2) * 0.12;
    let h = 0, a = 0.5;
    for (let o = 0, n = 5; o < 5; o++, n *= 2, a *= 0.55) h += a * (1 - Math.abs(2 * value((u + wx) * n, (v + wy) * n, n, 10 + o) - 1));
    H[i] = h;
    const w1 = worley((u + wx) * 9, (v + wy) * 9, 9, 30), w2 = worley((u + wy) * 22, (v + wx) * 22, 22, 31);
    F[i] = Math.max(0, 1 - w1 * 3.2) * 0.7 + Math.max(0, 1 - w2 * 2.6) * 0.45;
    let s = 0; a = 0.5;
    for (let o = 0, n = 4; o < 5; o++, n *= 2, a *= 0.5) s += a * value(u * n, v * n, n, 50 + o);
    S[i] = s;
  }
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x, k = size / 40;
    const gx = (H[y * size + (x + 1) % size] - H[y * size + (x + size - 1) % size]) * k;
    const gy = (H[((y + 1) % size) * size + x] - H[((y + size - 1) % size) * size + x]) * k;
    const c = (n: number) => Math.max(0, Math.min(255, n * 255));
    data.set([c(F[i]), c(0.5 - gx), c(0.5 - gy), c(S[i])], i * 4);
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}

const lin = (c: string) => new THREE.Color(c);

export class Env {
  readonly noise = makeNoise(512);
  readonly u;
  readonly sunLight = new THREE.DirectionalLight(0xffffff, 2);
  readonly fill = new THREE.DirectionalLight(0xffffff, 1);
  readonly hemi = new THREE.HemisphereLight(0xffffff, 0x223344, 1);
  readonly fog = new THREE.FogExp2(0x000000, 0.002);
  private from: Mood = MOODS.azure;
  private to: Mood = MOODS.azure;
  private k = 1; private rate = 0.2;
  storm = 0;
  flash = 0;

  constructor(readonly sea: Sea) {
    const v = <T>(value: T) => ({ value });
    this.u = {
      uTime: v(0), uTex: v(this.noise as THREE.Texture), uSunDir: v(new THREE.Vector3(0, 0.2, -1)), uSunCol: v(new THREE.Color()),
      uZenith: v(new THREE.Color()), uHorizon: v(new THREE.Color()), uDeep: v(new THREE.Color()), uGlow: v(new THREE.Color()), uCloud: v(new THREE.Color()),
      uStorm: v(0), uLumen: v(0), uFlash: v(0), uFog: v(0.002), uDist: v(0),
      uW: v(sea.waves), uDents: v(sea.dents), uRidge: v(sea.ridge), uRing: v(sea.ring), uBreaks: v(sea.breaks),
    };
    this.sunLight.position.set(0, 1, -4); this.fill.position.set(-2, 4, 6);
    this.apply();
  }
  addTo(scene: THREE.Scene) { scene.add(this.sunLight, this.fill, this.hemi); scene.fog = this.fog; }

  setMood(name: MoodName, seconds = 6) {
    const next = MOODS[name] as Mood;
    if (next === this.to) { if (seconds === 0) this.k = 1; this.apply(); return; }
    this.from = this.k >= 1 ? this.to : this.snapshot(); this.to = next;
    this.k = seconds === 0 ? 1 : 0; this.rate = seconds === 0 ? 1 : 1 / seconds; this.apply();
  }
  private snapshot(): Mood {
    const m = this.mix(), h = (c: THREE.Color) => '#' + c.getHexString();
    return { ...m, zenith: h(m.zenith), horizon: h(m.horizon), sun: h(m.sun), deep: h(m.deep), glow: h(m.glow), cloud: h(m.cloud), sunDir: m.sunDir.toArray() as [number, number, number] };
  }
  private mix() {
    const a = this.from, b = this.to, k = this.k * this.k * (3 - 2 * this.k);
    const c = (n: 'zenith' | 'horizon' | 'sun' | 'deep' | 'glow' | 'cloud') => lin(a[n]).lerp(lin(b[n]), k);
    const n = (p: 'sunPower' | 'storm' | 'lumen' | 'fog') => a[p] + (b[p] - a[p]) * k;
    return { zenith: c('zenith'), horizon: c('horizon'), sun: c('sun'), deep: c('deep'), glow: c('glow'), cloud: c('cloud'),
      sunPower: n('sunPower'), storm: n('storm'), lumen: n('lumen'), fog: n('fog'), sunDir: new THREE.Vector3(...a.sunDir).lerp(new THREE.Vector3(...b.sunDir), k) };
  }
  private apply() {
    const m = this.mix(), u = this.u;
    u.uZenith.value.copy(m.zenith); u.uHorizon.value.copy(m.horizon); u.uDeep.value.copy(m.deep); u.uGlow.value.copy(m.glow); u.uCloud.value.copy(m.cloud);
    u.uSunCol.value.copy(m.sun).multiplyScalar(m.sunPower); u.uSunDir.value.copy(m.sunDir).normalize();
    u.uStorm.value = this.storm = m.storm; u.uLumen.value = m.lumen; u.uFog.value = m.fog;
    this.fog.color.copy(m.horizon).multiplyScalar(0.85); this.fog.density = m.fog;
    this.sunLight.color.copy(m.sun); this.sunLight.intensity = 5 * m.sunPower; this.sunLight.position.copy(u.uSunDir.value).multiplyScalar(50).setY(18);
    this.hemi.color.copy(m.zenith).lerp(m.horizon, 0.45); this.hemi.groundColor.copy(m.deep).lerp(m.glow, 0.25); this.hemi.intensity = 2.4;
    this.fill.color.copy(m.horizon).lerp(new THREE.Color(1, 1, 1), 0.6); this.fill.intensity = 1.5;
  }
  update(dt: number, time: number, dist: number) {
    if (this.k < 1) { this.k = Math.min(1, this.k + dt * this.rate); this.apply(); }
    this.flash *= Math.exp(-dt * 7);
    this.u.uFlash.value = this.flash; this.u.uTime.value = time % 3600;
    this.u.uDist.value = dist % 1980; // multiple of every tile size used in the shaders
    this.hemi.intensity = 2.4 + this.flash * 2.5;
  }
}

/** Sky colour, fog and texture helpers, shared by every custom shader. */
export const ENV_GLSL = /* glsl */ `
uniform float uTime, uStorm, uLumen, uFlash, uFog, uDist;
uniform sampler2D uTex;
uniform vec3 uSunDir, uSunCol, uZenith, uHorizon, uDeep, uGlow, uCloud;
vec3 skyBase(vec3 d){
  float h = max(d.y, 0.);
  vec3 c = mix(uHorizon, uZenith, 1.-exp(-h*3.6));
  float s = max(dot(d,uSunDir),0.);
  float clear = 1.-uStorm*.75;
  c += uSunCol*(pow(s,6.)*.22 + pow(s,40.)*.4*clear);
  c = mix(c, c*.55, uStorm*smoothstep(.0,.6,h));
  return c + vec3(.55,.7,1.)*uFlash*(.12+.2*exp(-h*3.));
}
vec3 applyFog(vec3 c, vec3 wp, vec3 cam){
  vec3 v = wp-cam; float d = length(v); vec3 dir = v/d;
  float f = 1.-exp(-d*d*uFog*uFog);
  return mix(c, skyBase(normalize(vec3(dir.x, max(dir.y,0.)*.6+.015, dir.z))), f);
}
#define finish  gl_FragColor.rgb = max(gl_FragColor.rgb, 0.);
`;
