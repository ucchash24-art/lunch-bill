/** Camera-facing ribbons, all in one draw call. Used for flight trails, blades and projectiles. */
import * as THREE from 'three';
const T = 96, N = 26;
export interface Trail { slot: number; pts: Float32Array; n: number; w: number; c: THREE.Color; c2: THREE.Color; on: boolean; gap: number; rainbow: boolean; fade: number; alive: boolean }
export class Trails {
  mesh: THREE.Mesh; private list: Trail[] = []; private free: number[] = []; private pos = new Float32Array(T * N * 2 * 3); private dir = new Float32Array(T * N * 2 * 4); private col = new Float32Array(T * N * 2 * 4); private g = new THREE.BufferGeometry(); private t = 0;
  constructor() {
    for (let i = T - 1; i >= 0; i--) this.free.push(i);
    const at = (n: string, a: Float32Array, s: number): void => { this.g.setAttribute(n, new THREE.BufferAttribute(a, s).setUsage(THREE.DynamicDrawUsage)); }; at('position', this.pos, 3); at('aD', this.dir, 4); at('aC', this.col, 4);
    const ix = new Uint16Array(T * (N - 1) * 6); let k = 0; for (let t = 0; t < T; t++) for (let i = 0; i < N - 1; i++) { const a = (t * N + i) * 2; ix.set([a, a + 1, a + 2, a + 1, a + 3, a + 2], k); k += 6; } this.g.setIndex(new THREE.BufferAttribute(ix, 1));
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: 'attribute vec4 aD,aC;varying vec4 vC;varying float vS;void main(){vec4 p=viewMatrix*vec4(position,1.);vec3 d=mat3(viewMatrix)*aD.xyz;vec3 s=cross(d,normalize(p.xyz));float l=length(s);s=l>.001?s/l:vec3(0.);p.xyz+=s*aD.w;vS=sign(aD.w);vC=aC;vC.a*=smoothstep(1.5,7.,-p.z);gl_Position=projectionMatrix*p;}',
      fragmentShader: 'varying vec4 vC;varying float vS;void main(){float e=1.-abs(vS);float a=vC.a*(pow(e,1.3)*.75+pow(e,8.)*.8);vec3 c=vC.rgb*(1.+pow(e,6.)*1.6);gl_FragColor=vec4(c*a,a*.12);}' });
    this.mesh = new THREE.Mesh(this.g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 15;
  }
  add(w: number, c: THREE.Color, c2 = c, fade = 1, rainbow = false): Trail | null { const slot = this.free.pop(); if (slot === undefined) return null; const t: Trail = { slot, pts: new Float32Array(N * 3), n: 0, w, c, c2, on: true, gap: 0, rainbow, fade, alive: true }; this.list.push(t); return t; }
  /** Let the ribbon shrink away on its own, then free the slot. */
  release(t: Trail | null): void { if (t) t.alive = false; }
  reset(t: Trail | null): void { if (t) t.n = 0; }
  push(t: Trail, x: number, y: number, z: number): void {
    const p = t.pts, d = t.n ? Math.hypot(p[3]! - x, p[4]! - y, p[5]! - z) : 9; if (t.n > 1 && d > 26) t.n = 0;
    if (t.n < 2 || d > 0.85) { p.copyWithin(3, 0, (N - 1) * 3); t.n = Math.min(N, t.n + 1); } p[0] = x; p[1] = y; p[2] = z;
  }
  update(dt: number): void {
    this.t += dt; const k = new THREE.Color(); this.dir.fill(0);
    for (let q = this.list.length - 1; q >= 0; q--) {
      const t = this.list[q]!; t.gap += dt; if ((!t.alive || !t.on) && t.gap > 0.018 && t.n > 0) { t.n--; t.gap = 0; }
      if (!t.alive && t.n <= 1) { this.list.splice(q, 1); this.free.push(t.slot); continue; }
      const b = t.slot * N * 2;
      for (let i = 0; i < N; i++) {
        const j = Math.min(i, Math.max(0, t.n - 1)) * 3, a = Math.max(0, j - 3), c = Math.min(Math.max(0, t.n - 1) * 3, j + 3), u = i / Math.max(1, t.n - 1), al = i < t.n ? Math.pow(1 - u, 1.4) * t.fade : 0, w = t.w * (1 - u * 0.75) * Math.min(1, i * 0.6 + 0.35);
        if (t.rainbow) k.setHSL((this.t * 0.4 + u) % 1, 0.9, 0.6); else k.copy(t.c).lerp(t.c2, u);
        for (let s = 0; s < 2; s++) { const v = b + i * 2 + s; this.pos[v * 3] = t.pts[j]!; this.pos[v * 3 + 1] = t.pts[j + 1]!; this.pos[v * 3 + 2] = t.pts[j + 2]!; let dx = t.pts[a]! - t.pts[c]!, dy = t.pts[a + 1]! - t.pts[c + 1]!, dz = t.pts[a + 2]! - t.pts[c + 2]!; const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l; this.dir[v * 4] = dx; this.dir[v * 4 + 1] = dy; this.dir[v * 4 + 2] = dz; this.dir[v * 4 + 3] = s ? w : -w; this.col[v * 4] = k.r; this.col[v * 4 + 1] = k.g; this.col[v * 4 + 2] = k.b; this.col[v * 4 + 3] = t.n > 1 ? al : 0; }
      }
    }
    for (const n of ['position', 'aD', 'aC']) this.g.attributes[n]!.needsUpdate = true;
  }
  dispose(): void { this.g.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
