import * as THREE from 'three';
import { Quad, full } from './textures';

/** Foam the board leaves behind, painted into a map that is fixed to the water, so it stretches up the face as the wave draws it in. */
export const TRAIL_W = 64, TRAIL_L = 160;
export class Trail {
  readonly rt = new THREE.WebGLRenderTarget(384, 1280, { type: THREE.HalfFloatType, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, depthBuffer: false });
  private q = new Quad(); private fade = full('uniform float uK; void main(){ gl_FragColor = vec4(0.,0.,0.,uK); }', { uK: { value: 0 } }, { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
  private stamp = full(`varying vec2 vUv; uniform vec4 uA, uB; uniform vec2 uK;
void main(){ vec2 s = vec2(${TRAIL_W}.,${TRAIL_L}.), p = (fract(vUv-uA.xy/s+.5)-.5)*s, b = uB.xy-uA.xy; float t = clamp(dot(p,b)/max(dot(b,b),1e-5),0.,1.), d = length(p-b*t), w = mix(uA.z,uB.z,t);
  float core = smoothstep(w,w*.25,d), edge = smoothstep(w*.5,0.,abs(d-w*.95)); gl_FragColor = vec4(core*uK.x+edge*uK.y,0.,0.,1.); }`, { uA: { value: new THREE.Vector4() }, uB: { value: new THREE.Vector4() }, uK: { value: new THREE.Vector2() } }, { transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
  private last = new THREE.Vector4(1e9, 0, 0, 0);
  update(r: THREE.WebGLRenderer, dt: number, x: number, z: number, width: number, core: number, edge: number) {
    this.fade.uniforms.uK.value = 1 - Math.exp(-dt / 2.4); this.q.run(r, this.fade, this.rt); const l = this.last;
    if (core + edge > 0.01 && Math.hypot(l.x - x, l.y - z) < 6) { const u = this.stamp.uniforms; u.uA.value.set(l.x, l.y, l.z, 0); u.uB.value.set(x, z, width, 0); u.uK.value.set(core, edge); this.q.run(r, this.stamp, this.rt); }
    l.set(x, z, width, 0);
  }
  clear(r: THREE.WebGLRenderer) { const t = r.getRenderTarget(); r.setRenderTarget(this.rt); r.clear(); r.setRenderTarget(t); this.last.x = 1e9; }
}
