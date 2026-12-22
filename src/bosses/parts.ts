import * as THREE from 'three';
import { ENV_GLSL, type Env } from '../world/env';

export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export const smooth = (x: number) => { const k = clamp01(x); return k * k * (3 - 2 * k); };
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

export interface SkinOpts { base: string; belly: string; glow: string; mode?: 'skin' | 'suckers' | 'cracks' | 'scales'; bump?: number; tile?: [number, number] }
/** Wet monster skin with rim light and animated glow. uHit flashes it, uPulse drives the glow. */
export function skin(env: Env, shared: { uHit: THREE.IUniform; uPulse: THREE.IUniform }, o: SkinOpts) {
  const mode = { skin: 0, suckers: 1, cracks: 2, scales: 3 }[o.mode ?? 'skin'];
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { ...env.u, ...shared, uBase: { value: new THREE.Color(o.base) }, uBelly: { value: new THREE.Color(o.belly) }, uGl: { value: new THREE.Color(o.glow) }, uTile: { value: new THREE.Vector2(...(o.tile ?? [2, 2])) }, uBump: { value: o.bump ?? 1 } },
    vertexShader: `varying vec3 vP,vN; varying vec2 vUv2;
void main(){ mat4 m = modelMatrix;
  #ifdef USE_INSTANCING
  m = m*instanceMatrix;
  #endif
  vec4 w = m*vec4(position,1.); vP = w.xyz; vN = normalize(mat3(m)*normal); vUv2 = uv; gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: ENV_GLSL + `
varying vec3 vP,vN; varying vec2 vUv2; uniform vec3 uBase,uBelly,uGl; uniform float uHit,uPulse,uBump; uniform vec2 uTile;
void main(){
  // dissolve anything that would swallow the camera
  float cd = distance(cameraPosition,vP); if(cd < 5.+7.*fract(sin(dot(floor(gl_FragCoord.xy),vec2(12.98,78.23)))*43758.5)) discard;
  vec3 n = normalize(vN), v = normalize(cameraPosition-vP); if(dot(n,v)<0.) n = -n;
  vec4 t = texture2D(uTex, vUv2*uTile), t2 = texture2D(uTex, vUv2*uTile*3.1);
  n = normalize(n+vec3(t.g-.5+(t2.g-.5)*.6, t.b-.5, t2.b-.5)*uBump);
  float belly = 0., glow = 0.; vec3 alb = uBase*(.45+1.1*t.a+.35*(t2.a-.5));
#if ${mode} == 1
  float ub = abs(vUv2.x-.5)*2.; belly = smoothstep(.42,.24,ub);
  vec2 sc = vec2((vUv2.x-.5)*9., vUv2.y*46.); sc.x += sign(sc.x)*-.62; vec2 f = vec2(sc.x, fract(sc.y)-.5); float r = length(f*vec2(1.,1.1));
  float ringS = smoothstep(.5,.4,r)*smoothstep(.2,.3,r)*step(ub,.34); alb = mix(alb, uBelly*(.6+.5*t.a), belly); alb = mix(alb, uBelly*1.5, ringS*.8);
  alb *= 1.-.65*smoothstep(.26,.16,r)*step(ub,.34); glow = ringS*.35;
#elif ${mode} == 2
  float c = smoothstep(.62,.95,t.r+t2.r*.35); glow = c*(.45+.55*sin(uTime*7.+t.a*22.)); alb *= .8+.5*t2.a;
#elif ${mode} == 3
  vec2 s = vec2(vUv2.x*16., vUv2.y*120.); s.x += .5*mod(floor(s.y),2.); vec2 f = fract(s)-vec2(.5,.0); float d = length(f*vec2(1.,.8));
  alb *= .55+.75*smoothstep(.75,.35,d); belly = smoothstep(.55,.3,abs(vUv2.x-.5)*2.); alb = mix(alb,uBelly*(.55+.6*t.a),belly*.85); glow = smoothstep(.5,.75,sin(vUv2.x*50.2)*.5+.5)*smoothstep(.88,.98,t.r+.2)*(1.-belly);
#else
  belly = smoothstep(.1,-.7,n.y); alb = mix(alb, uBelly*(.5+.8*t.a), belly*.7); glow = smoothstep(.8,1.1,t.r+t2.r*.4);
#endif
  float sun = max(dot(n,uSunDir)*.6+.4,0.), nv = max(dot(n,v),0.);
  vec3 amb = mix(uDeep+uGlow*.12, uHorizon*.55+uZenith*.75, n.y*.5+.5)+.05+uFlash*.8;
  vec3 c0 = alb*(amb*1.15+uSunCol*sun*1.1);
  vec3 r0 = reflect(-v,n); r0.y = abs(r0.y); vec3 sky = skyBase(normalize(r0));
  c0 += sky*(.035+.75*pow(1.-nv,4.));
  c0 += uSunCol*pow(max(dot(normalize(r0),uSunDir),0.),50.)*1.1;
  c0 += uGl*glow*uPulse*2.6;
  c0 = mix(c0, vec3(3.,1.1,.6), uHit*(.35+.5*pow(1.-nv,2.)));
  gl_FragColor = vec4(applyFog(c0,vP,cameraPosition),1.);
  finish
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  });
}

/** Tapered tube through a list of points, rebuilt on the CPU every frame. */
export class Tendril {
  readonly pts: THREE.Vector3[]; readonly mesh: THREE.Mesh; private pos: Float32Array; private nor: Float32Array;
  constructor(readonly n: number, private sides: number, public radius: (s: number) => number, mat: THREE.Material) {
    this.pts = Array.from({ length: n }, () => V()); const g = new THREE.BufferGeometry(), w = sides + 1;
    this.pos = new Float32Array(n * w * 3); this.nor = new Float32Array(n * w * 3); const uv = new Float32Array(n * w * 2), idx: number[] = [];
    for (let i = 0; i < n; i++) for (let j = 0; j < w; j++) { uv.set([j / sides, i / (n - 1)], (i * w + j) * 2); if (i < n - 1 && j < sides) { const a = i * w + j; idx.push(a, a + 1, a + w, a + 1, a + w + 1, a + w); } }
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(this.nor, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, mat); this.mesh.frustumCulled = false;
  }
  /** `side` is perpendicular to the bending plane; uv.x = 0.5 faces side x tangent */
  build(side: THREE.Vector3) {
    const t = V(), b = V(), sd = V(); let o = 0;
    for (let i = 0; i < this.n; i++) {
      t.subVectors(this.pts[Math.min(this.n - 1, i + 1)], this.pts[Math.max(0, i - 1)]).normalize(); b.crossVectors(side, t).normalize(); sd.crossVectors(t, b).normalize();
      const r = this.radius(i / (this.n - 1)), p = this.pts[i];
      for (let j = 0; j <= this.sides; j++) { const a = (j / this.sides) * Math.PI * 2 + Math.PI, c = Math.cos(a), s = Math.sin(a), nx = b.x * c + sd.x * s, ny = b.y * c + sd.y * s, nz = b.z * c + sd.z * s; this.pos[o] = p.x + nx * r; this.pos[o + 1] = p.y + ny * r; this.pos[o + 2] = p.z + nz * r; this.nor[o] = nx; this.nor[o + 1] = ny; this.nor[o + 2] = nz; o += 3; }
    }
    this.mesh.geometry.attributes.position.needsUpdate = true; this.mesh.geometry.attributes.normal.needsUpdate = true;
  }
  /** Lay out as an arm: elevation starts at `phi` and changes by `curl(s)` per unit length, in the vertical plane at `yaw` (0 = towards the player). */
  arm(base: THREE.Vector3, yaw: number, phi: number, len: number, curl: (s: number) => number, twist = 0) {
    const d = len / (this.n - 1); let a = phi, y = yaw; this.pts[0].copy(base);
    for (let i = 1; i < this.n; i++) { const s = i / (this.n - 1); a += curl(s) / (this.n - 1); y += twist / (this.n - 1); const c = Math.cos(a) * d; this.pts[i].set(this.pts[i - 1].x + Math.sin(y) * c, this.pts[i - 1].y + Math.sin(a) * d, this.pts[i - 1].z + Math.cos(y) * c); }
    this.build(V(Math.cos(yaw), 0, -Math.sin(yaw)));
  }
  dispose() { this.mesh.geometry.dispose(); }
}

/** Glowing eyeball with a slit or round pupil that follows a target. Faces +Z. */
export function eye(env: Env, r: number, iris: string, slit: number) {
  const u = { ...env.u, uIris: { value: new THREE.Color(iris) }, uSlit: { value: slit }, uOpen: { value: 1 }, uDil: { value: 0 } };
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 40, 30), new THREE.ShaderMaterial({ uniforms: u,
    vertexShader: `varying vec3 vL,vP; void main(){ vL = normalize(position); vec4 w = modelMatrix*vec4(position,1.); vP = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: ENV_GLSL + `varying vec3 vL,vP; uniform vec3 uIris; uniform float uSlit,uOpen,uDil;
void main(){ vec3 l = normalize(vL); float r = acos(clamp(l.z,-1.,1.)), a = atan(l.y,l.x);
  float fib = texture2D(uTex, vec2(a*.8, r*.35)).a, fib2 = texture2D(uTex, vec2(a*2.3+.3, r*.2)).r;
  float ir = smoothstep(.98,.86,r); vec2 q = l.xy*vec2(mix(1.,4.2,uSlit),1.); float pu = smoothstep(.0,.07,length(q)-mix(.3,.62,uSlit)*(1.-.45*uDil));
  vec3 c = mix(vec3(.16,.05,.05)+.35*fib2*vec3(.8,.1,.08), uIris*(.5+2.2*fib*fib+.9*smoothstep(.75,.3,r)), ir);
  c *= mix(1.,pu,step(.0,l.z)); c *= mix(1.,smoothstep(.9,.8,r)+smoothstep(.94,1.,r),.6);
  c += pow(max(dot(normalize(vec3(-.35,.5,.85)),l),0.),90.)*2.;
  float lid = smoothstep(uOpen*1.15+.02, uOpen*1.15-.06, abs(l.y)+abs(l.x)*.25); c = mix(vec3(.05,.02,.03)*(1.+fib), c, lid);
  gl_FragColor = vec4(applyFog(c,vP,cameraPosition),1.);
  finish
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}` }));
  return { mesh: m, u };
}
