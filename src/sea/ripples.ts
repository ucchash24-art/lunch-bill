import * as THREE from 'three';
import { full, type Quad } from './textures';

/**
 * Wind ripples as two tiling textures, summed from real wave trains each frame. RG = slope, B = slope squared, A = height.
 * Because B is filtered along with RG, distant water keeps the right amount of roughness instead of turning into a mirror.
 */
export const TILES = [31, 7.3];
export class Ripples {
  readonly maps: THREE.WebGLRenderTarget[]; private mats: THREE.ShaderMaterial[];
  constructor(size: number, waves: number) {
    let s = 7; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    this.maps = TILES.map(() => new THREE.WebGLRenderTarget(size, size, { type: THREE.HalfFloatType, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 8, depthBuffer: false }));
    this.mats = TILES.map((tile, c) => {
      const w: THREE.Vector4[] = []; let sum = 0;
      for (let i = 0; i < waves; i++) { const n = (c ? 3 : 4) + Math.pow(i / waves, 1.35) * (c ? 34 : 30), a = -0.5 + (rnd() - 0.5) * 3.1, x = Math.round(Math.cos(a) * n), y = Math.round(Math.sin(a) * n), k = (2 * Math.PI * Math.hypot(x, y)) / tile, slope = Math.pow(n, -0.32) * (0.4 + rnd()); sum += slope * slope * 0.5; w.push(new THREE.Vector4(x, y, slope, Math.sqrt(9.81 * k + 0.000074 * k ** 3))); }
      const rms = Math.sqrt(sum); for (const v of w) v.z *= (c ? 0.115 : 0.1) / rms;
      return full(`varying vec2 vUv; uniform vec4 uW[${waves}]; uniform float uT;
void main(){ vec2 s = vec2(0.); float h = 0.; for(int i=0;i<${waves};i++){ vec4 w = uW[i]; float k = 6.28318*length(w.xy), p = 6.28318*dot(w.xy,vUv)-w.w*uT+float(i)*2.399, e = exp(.9*(sin(p)-1.)), a = 1.55*w.z*e; s += normalize(w.xy)*a*cos(p); h += e*w.z/k; }
  gl_FragColor = vec4(s, dot(s,s), h*${tile.toFixed(2)}); }`, { uW: { value: w }, uT: { value: 0 } });
    });
  }
  update(r: THREE.WebGLRenderer, q: Quad, t: number) { this.maps.forEach((m, i) => { this.mats[i].uniforms.uT.value = t; q.run(r, this.mats[i], m); }); }
  dispose() { for (const m of this.maps) m.dispose(); for (const m of this.mats) m.dispose(); }
}
