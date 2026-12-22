import * as THREE from 'three';
import { ENV_GLSL, type Env } from './env';

export interface Burst {
  x: number; y: number; z: number; n: number; vx?: number; vy?: number; vz?: number;
  spread?: number; box?: number; size?: number; life?: number; gravity?: number; color?: THREE.ColorRepresentation; glow?: number;
}
const tmp = new THREE.Color();

/** Pooled ballistic particles. Motion runs on the GPU; the CPU only writes births into a ring buffer. */
export class Spray {
  readonly points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private a: THREE.BufferAttribute; private b: THREE.BufferAttribute; private c: THREE.BufferAttribute; private d: THREE.BufferAttribute;
  private head = 0; private lo = Infinity; private hi = -1; private wrapped = false;
  private time = 0; private dist = 0;
  density = 1;
  readonly uScale = { value: 600 };
  constructor(env: Env, readonly max = 6000) {
    const g = new THREE.BufferGeometry(), mk = (n: string, s: number) => { const t = new THREE.BufferAttribute(new Float32Array(max * s), s); t.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, t); return t; };
    this.a = mk('position', 3); this.b = mk('aVel', 4); this.c = mk('aLife', 4); this.d = mk('aCol', 4);
    this.c.array.fill(-99);
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { ...env.u, uNow: { value: new THREE.Vector2() }, uScale: this.uScale },
      vertexShader: ENV_GLSL + `
attribute vec4 aVel, aLife, aCol; uniform vec2 uNow; uniform float uScale;
varying float vK, vSeed, vPx; varying vec4 vCol; varying vec3 vP;
void main(){
  float t = uNow.x-aLife.x, k = t/aLife.y; vK = k; vCol = aCol; vSeed = fract(aLife.x*7.31+aVel.x*3.17);
  if(k<0.||k>1.){ gl_Position = vec4(2.,2.,2.,1.); gl_PointSize = 0.; return; }
  float drag = (1.-exp(-t*1.1))/1.1;
  vP = position+aVel.xyz*drag+vec3(0.,-.5*aVel.w*t*t, uNow.y-aLife.w);
  vec4 mv = viewMatrix*vec4(vP,1.);
  gl_Position = projectionMatrix*mv;
  gl_PointSize = min(aLife.z*(.5+1.6*k)*uScale/max(-mv.z,.4), 220.); vPx = smoothstep(uScale*.05,uScale*.32,gl_PointSize); vCol.a = aCol.a;
}`,
      fragmentShader: ENV_GLSL + `
varying float vK, vSeed, vPx; varying vec4 vCol; varying vec3 vP;
void main(){
  vec2 q = gl_PointCoord-.5; float r = length(q)*2.; if(r>1.) discard;
  // shreds of water that erode as they age, rather than soft puffs that fade
  vec2 su = gl_PointCoord*.3+vSeed*vec2(7.,3.); float n = texture2D(uTex, su).a*.65+texture2D(uTex, su*2.7+vK*.1).a*.45;
  float a = smoothstep(0.,.16,n*1.5-.12-r*.85-vK*.62-vPx*(.1+.9*texture2D(uTex, su*6.).a-.35))*smoothstep(1.,.8,vK)*mix(1.,.55,vPx);
  vec3 lit = vCol.rgb*(uHorizon*.45+uZenith*.6+uSunCol*(.35+.5*pow(max(dot(normalize(vP-cameraPosition),uSunDir),0.),4.))+.16+uFlash);
  lit *= .72+.5*texture2D(uTex, su*3.+.4).a+.12*(.5-gl_PointCoord.y); lit = mix(lit, dot(lit,vec3(.33))*vec3(.92,1.02,1.12), .55);
  lit = mix(lit, lit+uGlow*.5, uLumen*.5);
  vec3 c = mix(lit, vCol.rgb*2.2, vCol.a);
  a *= mix(.8, .95, vCol.a);
  gl_FragColor = vec4(c, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb*a, a*(1.-vCol.a));
}`,
    });
    this.points = new THREE.Points(g, mat); this.points.frustumCulled = false; this.points.renderOrder = 5;
  }
  emit(o: Burst) {
    const n = Math.ceil(o.n * this.density), sp = o.spread ?? 2, bx = o.box ?? 0.3, r = () => Math.random() * 2 - 1;
    tmp.set(o.color ?? 0xffffff);
    for (let i = 0; i < n; i++) {
      const h = this.head;
      this.a.setXYZ(h, o.x + r() * bx, o.y + r() * bx * 0.4, o.z + r() * bx);
      const m = 0.35 + Math.random() * 0.9;
      this.b.setXYZW(h, (o.vx ?? 0) * m + r() * sp, (o.vy ?? 0) * m + r() * sp * 0.6, (o.vz ?? 0) * m + r() * sp, o.gravity ?? 14);
      this.c.setXYZW(h, this.time - Math.random() * 0.02, (o.life ?? 0.8) * (0.6 + Math.random() * 0.7), (o.size ?? 0.35) * (0.5 + Math.random()), this.dist);
      this.d.setXYZW(h, tmp.r, tmp.g, tmp.b, o.glow ?? 0);
      this.lo = Math.min(this.lo, h); this.hi = Math.max(this.hi, h);
      this.head = (h + 1) % this.max; if (this.head === 0) this.wrapped = true;
    }
  }
  update(dt: number, moved: number) {
    this.time += dt; this.dist += moved;
    (this.points.material.uniforms.uNow.value as THREE.Vector2).set(this.time, this.dist);
    if (this.hi < 0) return;
    for (const at of [this.a, this.b, this.c, this.d]) {
      at.clearUpdateRanges();
      if (!this.wrapped) at.addUpdateRange(this.lo * at.itemSize, (this.hi - this.lo + 1) * at.itemSize);
      at.needsUpdate = true;
    }
    this.lo = Infinity; this.hi = -1; this.wrapped = false;
  }
}

/** Rain streaks around the camera. */
export function makeRain(env: Env) {
  const n = 1400, g = new THREE.BufferGeometry(), p = new Float32Array(n * 6);
  for (let i = 0; i < n; i++) { const x = Math.random(), y = Math.random(), z = Math.random(); p.set([x, y, z, x, y, z + 2], i * 6); }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  const u = { ...env.u, uAmount: { value: 0 }, uSlant: { value: 0 } };
  const m = new THREE.LineSegments(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: u,
    vertexShader: ENV_GLSL + `uniform float uAmount,uSlant; varying float vA;
void main(){ float tail = step(1.5,position.z); vec3 q = vec3(position.xy, position.z-tail*2.);
  vA = step(q.x*.97+.01, uAmount)*(1.-tail);
  vec3 r = fract(q*vec3(7.31,1.,3.77)+vec3(0.,-uTime*(1.5+q.x*.5),uDist*.0227273));
  vec3 w = cameraPosition+vec3((r.x-.5)*44., (r.y-.5)*26., -r.z*46.+4.)+vec3(.0,tail*1.1,-tail*uSlant);
  gl_Position = projectionMatrix*viewMatrix*vec4(w,1.); }`,
    fragmentShader: ENV_GLSL + `varying float vA; void main(){ gl_FragColor = vec4(uHorizon*.6+.25+uFlash, vA*.3);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  }));
  m.frustumCulled = false; m.renderOrder = 6;
  return { mesh: m, u };
}
