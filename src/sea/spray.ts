import * as THREE from 'three';
import { SKY_GLSL, type Sky } from './sky';

export interface Burst { x: number; y: number; z: number; n: number; vx?: number; vy?: number; vz?: number; spread?: number; box?: number; size?: number; life?: number; gravity?: number; /** 0 = droplets, 1 = drifting mist */ mist?: number; alpha?: number }
/** Droplets and mist. Motion runs on the GPU; the CPU only writes births into a ring buffer. */
export class Spray {
  readonly points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>; density = 1; readonly u;
  private at: THREE.BufferAttribute[]; private head = 0; private lo = Infinity; private hi = -1; private wrapped = false; private time = 0; private dist = 0; private drift = 0;
  constructor(sky: Sky, foam: THREE.Texture, readonly max = 24000) {
    const g = new THREE.BufferGeometry(); this.at = [['position', 3], ['aVel', 4], ['aLife', 4], ['aKind', 3]].map(([n, s]) => { const t = new THREE.BufferAttribute(new Float32Array(max * (s as number)), s as number).setUsage(THREE.DynamicDrawUsage); g.setAttribute(n as string, t); return t; }); this.at[2].array.fill(-99);
    this.u = { ...sky.u, tFoam: { value: foam }, uNow: { value: new THREE.Vector3() }, uPx: { value: 600 } };
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: this.u,
      vertexShader: `attribute vec4 aVel, aLife; attribute vec3 aKind; uniform vec3 uNow; uniform float uPx; varying float vK, vSeed, vA; varying vec2 vKind; varying vec3 vP;
void main(){ float t = uNow.x-aLife.x, k = t/aLife.y; vK = k; vKind = aKind.xy; vSeed = fract(aLife.x*7.31+aVel.x*3.17+position.z); if(k<0.||k>1.){ gl_Position = vec4(2.,2.,2.,1.); gl_PointSize = 0.; return; }
  float dg = mix(.5,1.9,aKind.x), drag = (1.-exp(-t*dg))/dg; vP = position+aVel.xyz*drag+vec3(aKind.z-uNow.z,-.5*aVel.w*t*t,uNow.y-aLife.w); vec4 mv = viewMatrix*vec4(vP,1.); gl_Position = projectionMatrix*mv;
  float s = aLife.z*mix(1.,.6+2.1*sqrt(k),aKind.x)*uPx/max(-mv.z,.3); vA = min(1.,s*s*.6)*mix(.35+.65*fract(vSeed*9.7),1.,aKind.x); gl_PointSize = clamp(s,1.3,mix(max(1.6,uPx*.0042),420.,aKind.x)); vA *= smoothstep(.4,mix(1.4,4.5,aKind.x),-mv.z); }`,
      fragmentShader: '#define texture2D texture\n' + SKY_GLSL + `uniform sampler2D tFoam; varying float vK, vSeed, vA; varying vec2 vKind; varying vec3 vP;
void main(){ vec2 q = gl_PointCoord-.5; float r = length(q)*2.; if(r>1.) discard; vec3 v = normalize(vP-cameraPosition); float c = dot(v,uSun), fw = pow(max(c,0.),6.); float a; vec3 col;
  if(vKind.x>.5){ vec2 u = gl_PointCoord*.17+vSeed*vec2(7.,3.); float n = texture(tFoam,u+vK*.03).b*.6+texture(tFoam,u*3.1).a*.5; a = smoothstep(.95,.1,r+(.5-n)*1.0)*smoothstep(0.,.08,vK)*pow(1.-vK,1.4)*vKind.y; col = uSunCol*21.*(.05+.06*max(c,0.)+.16*fw)+uAmb*(1.05-.25*gl_PointCoord.y); col *= .75+.5*n; }
  else { a = smoothstep(1.,.35,r)*(1.-vK*vK)*vKind.y; float rim = smoothstep(.2,.8,length(q-vec2(.12,-.14))*2.); col = uAmb*1.3+uSunCol*21.*(.06+.4*fw+.05*(1.-rim)); }
  a *= vA; col = mix(col, haze(v), airAt(distance(vP,cameraPosition))); gl_FragColor = vec4(col*a,a); }` })); this.points.frustumCulled = false; this.points.renderOrder = 5;
  }
  emit(o: Burst) {
    let n = o.n * this.density; n = Math.floor(n) + (Math.random() < n % 1 ? 1 : 0); const sp = o.spread ?? 1, bx = o.box ?? 0.2, r = () => Math.random() + Math.random() - 1, [a, b, c, d] = this.at;
    for (let i = 0; i < n; i++) { const h = this.head, m = 0.3 + Math.random() ** 1.6 * 1.05; a.setXYZ(h, o.x + r() * bx, o.y + r() * bx * 0.5, o.z + r() * bx); b.setXYZW(h, (o.vx ?? 0) * m + r() * sp, (o.vy ?? 0) * m + r() * sp * 0.7, (o.vz ?? 0) * m + r() * sp, o.gravity ?? 9); c.setXYZW(h, this.time - Math.random() * 0.016, (o.life ?? 0.9) * (0.6 + Math.random() * 0.7), (o.size ?? 0.05) * (0.45 + Math.random() ** 3 * 1.7), this.dist); d.setXYZ(h, o.mist ?? 0, o.alpha ?? 0.9, this.drift); this.lo = Math.min(this.lo, h); this.hi = Math.max(this.hi, h); this.head = (h + 1) % this.max; if (!this.head) this.wrapped = true; }
  }
  update(dt: number, moved: number) { this.time += dt; this.dist += moved; this.u.uNow.value.set(this.time, this.dist, this.drift); if (this.hi < 0) return; for (const t of this.at) { t.clearUpdateRanges(); if (!this.wrapped) t.addUpdateRange(this.lo * t.itemSize, (this.hi - this.lo + 1) * t.itemSize); t.needsUpdate = true; } this.lo = Infinity; this.hi = -1; this.wrapped = false; }
  shift(dx: number) { this.drift += dx; }
  clear() { this.at[2].array.fill(-99); this.at[2].needsUpdate = true; this.at[2].clearUpdateRanges(); }
}
