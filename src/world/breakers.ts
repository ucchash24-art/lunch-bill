import * as THREE from 'three';
import type { Env } from './env';
import type { Sea } from './waves';
import { BREAKERS, SEA_GLSL } from './waves';
import { wallMaterial } from './tsunami';
import type { Spray } from './spray';

/** Cross-section, throwing towards the player: (forward offset, height) in wave heights */
const PROFILE: [number, number][] = [[1.0, -0.16], [0.6, -0.02], [0.33, 0.14], [0.14, 0.36], [0.05, 0.58], [0.05, 0.77], [0.13, 0.92], [0.27, 1.0], [0.42, 0.96], [0.53, 0.83], [0.56, 0.68]];
export interface Breaker { z: number; v: number; H: number; peak: number; age: number; live: boolean; met: boolean; fixed: boolean; hole: number }

/** Curling waves that roll at the player head-on. */
export class Breakers {
  readonly group = new THREE.Group(); readonly list: Breaker[]; private mats: THREE.ShaderMaterial[] = [];
  constructor(env: Env, private sea: Sea, private spray: Spray) {
    const g = new THREE.PlaneGeometry(1, 1, 150, 30);
    this.list = Array.from({ length: BREAKERS }, () => {
      const m = wallMaterial(env, { uAlpha: { value: 1 }, uFoot: { value: 0.24 }, uHole: { value: new THREE.Vector4() }, uB: { value: new THREE.Vector4() }, uGrow: { value: 0 }, uProf: { value: PROFILE.map(p => new THREE.Vector2(...p)) } }, SEA_GLSL + `
uniform vec4 uB; uniform float uGrow; uniform vec2 uProf[${PROFILE.length}];
vec2 prof(float v){ float f = clamp(v,0.,.9999)*${(PROFILE.length - 1).toFixed(1)}; int i = int(f); float t = fract(f);
  vec2 p0=uProf[max(i-1,0)],p1=uProf[i],p2=uProf[i+1],p3=uProf[min(i+2,${PROFILE.length - 1})];
  return .5*((2.*p1)+(-p0+p2)*t+(2.*p0-5.*p1+4.*p2-p3)*t*t+(-p0+3.*p1-3.*p2+p3)*t*t*t); }
void main(){
  float s = position.x*2., x = s*(46.+48.*abs(s)), v = position.y+.5, d = x-uB.z;
  float n1 = texture2D(uTex, vec2(x*.006+uB.w*.13, uTime*.02)).a-.5, n2 = texture2D(uTex, vec2(x*.024+uB.w, uTime*.09)).a-.5;
  float H = uB.y*uGrow*(.5+.5*exp(-d*d*.0011))*(1.+n1*.9+n2*.25)*smoothstep(1.,.8,abs(s));
  vec2 q = prof(v)*vec2(1.+n2*.9*smoothstep(.5,1.,v), 1.+n2*.2*smoothstep(.5,1.,v));
  float z = uB.x-d*d*.0035+n1*7.;
  vec3 b = vec3(x, 0., z+q.x*H); b.y = seaAt(vec2(x, z+q.x*H*.6), 1.).x*(1.-.35*v)+q.y*H-.15;
  vP = b; vUv2 = vec2(x*2.2+uB.w*40., v*H*4.5); vLip = v; gl_Position = projectionMatrix*viewMatrix*vec4(b,1.);
}`);
      const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.visible = false; this.group.add(mesh); this.mats.push(m);
      return { z: -9999, v: 0, H: 0, peak: 0, age: 0, live: false, met: false, fixed: false, hole: 0 };
    });
  }
  /** `fixed` breakers belong to a boss attack, which decides hit or miss itself */
  spawn(z: number, H: number, o: { v?: number; peak?: number; fixed?: boolean } = {}) {
    const i = this.list.findIndex(b => !b.live); if (i < 0) return;
    Object.assign(this.list[i], { z, v: o.v ?? 13, H, peak: o.peak ?? (Math.random() - 0.5) * 22, age: 0, live: true, met: false, fixed: o.fixed ?? false, hole: 0 });
    this.mats[i].uniforms.uHole.value.set(0, 0, 0, 0); this.mats[i].uniforms.uB.value.w = Math.random() * 9;
  }
  /** `fixedOnly` removes boss waves and leaves the open sea alone */
  clear(fixedOnly = false) { for (const b of this.list) if (b.fixed || !fixedOnly) b.live = false; this.push(); }
  /** Height of the lip above the water at x */
  top(b: Breaker, x: number) { return b.H * (0.5 + 0.5 * Math.exp(-((x - b.peak) ** 2) * 0.0011)); }
  tear(b: Breaker, x: number, y: number) { const i = this.list.indexOf(b); b.hole = 0.8; this.mats[i].uniforms.uHole.value.set(x, y, b.hole, 1); }
  update(dt: number, moved: number) {
    for (const [i, b] of this.list.entries()) {
      if (!b.live) continue; b.age += dt; b.z += b.v * dt + (b.fixed ? 0 : moved); if (b.z > 40) { b.live = false; continue; }
      if (b.hole > 0) { b.hole = Math.min(9, b.hole + dt * 26); this.mats[i].uniforms.uHole.value.z = b.hole; }
      // spindrift torn off the lip, and churn along the foot
      if (b.z > -190 && b.z < -4) for (let k = 0; k < 3; k++) {
        const x = (Math.random() * 2 - 1) * 42, h = this.sea.height(x, b.z), H = b.H * (0.5 + 0.5 * Math.exp(-((x - b.peak) ** 2) * 0.0011)), top = k < 2;
        this.spray.emit({ x, y: h + (top ? H * 0.95 : 0.4), z: b.z + (top ? H * 0.3 : H * 0.8), n: 1, vy: top ? 3.5 : 5, vz: top ? -7 : 9, spread: 1.6, size: top ? 1.1 : 1.5, life: 0.8, box: 0.8, gravity: top ? 5 : 11 });
      }
    }
    this.push();
  }
  private push() {
    this.list.forEach((b, i) => {
      const k = Math.min(1, b.age / 1.6), grow = k * k * (3 - 2 * k), m = this.mats[i]; this.group.children[i].visible = b.live;
      if (b.live) { this.sea.breaks[i].set(b.z, (1.5 + b.H * 0.16) * grow, b.peak, b.H); (m.uniforms.uB.value as THREE.Vector4).set(b.z, b.H, b.peak, m.uniforms.uB.value.w); m.uniforms.uGrow.value = grow; } else this.sea.breaks[i].set(-9999, 0, 0, 0);
    });
  }
}
