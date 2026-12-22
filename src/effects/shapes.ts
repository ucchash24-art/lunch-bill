/** Pooled shader meshes for area effects: energy shells, shock rings, beams, slashes, lightning, warnings, gravity wells. */
import * as THREE from 'three';
import { NOISE } from '../shaders/noise';
export type ShapeKind = 'shell' | 'dome' | 'ring' | 'beam' | 'slash' | 'warn' | 'warnbeam' | 'well' | 'portal' | 'storm' | 'aura' | 'hex';
const V = 'varying vec3 vN,vP,vL;varying vec2 vU;void main(){vL=position;vU=uv;vec4 p=modelViewMatrix*vec4(position,1.);vP=p.xyz;vN=normalize(normalMatrix*normal);gl_Position=projectionMatrix*p;}';
const H = `${NOISE}varying vec3 vN,vP,vL;varying vec2 vU;uniform vec3 uC;uniform float uK,uT,uA;float fr(float p){return pow(1.-abs(dot(normalize(vN),normalize(-vP))),p);}\n`;
const FS: Record<ShapeKind, string> = {
  shell: 'void main(){float f=fr(3.);vec3 d=normalize(vL);float n=fbm(d*3.2+uT*.5);float cut=smoothstep(uK*.62+.12,uK*.62+.34,n);float hot=smoothstep(uK*.62+.34,uK*.62+.16,n)*cut;float a=(f*.75+hot*.75)*cut*pow(1.-uK,1.1);gl_FragColor=vec4(uC*(1.+hot*1.5)*a*uA,a*.12*uA);}',
  dome: 'void main(){vec3 d=normalize(vL);vec2 g=vec2(atan(d.x,d.z)*7.,d.y*9.);g.x+=step(1.,mod(floor(g.y),2.))*.5;vec2 q=abs(fract(g)-.5);float l=smoothstep(.4,.5,max(q.x,q.y));float f=fr(2.);float w=smoothstep(.12,.0,abs(fract(d.y*.5+uT*.3)-.5));float a=(f*.85+l*.22+w*.3*l+.03)*uA;gl_FragColor=vec4(uC*a,a*.08);}',
  ring: 'void main(){float r=length(vL.xy);float w=mix(.84,.95,uK);float n=noise3(vec3(normalize(vL.xy)*5.,uK*3.));float a=smoothstep(w,.985,r)*smoothstep(1.,.985,r)*smoothstep(uK*.9-.1,uK*.9+.25,n+.12);gl_FragColor=vec4(uC*a*(1.-uK)*1.5*uA,a*.1*(1.-uK));}',
  beam: 'void main(){float e=fr(1.);float c=pow(1.-e,2.5);float n=noise3(vec3(vU.x*9.,vL.y*22.-uT*26.,1.));gl_FragColor=vec4((uC*(.5+n)+vec3(c*c*1.6))*c*1.5*uA*(1.-uK),0.);}',
  slash: 'void main(){float a=vU.x;float sweep=smoothstep(uK*1.7-.62,uK*1.7-.05,a)*smoothstep(uK*1.7+.05,uK*1.7-.02,a);float e=pow(vU.y,2.5);float n=noise3(vec3(a*26.,vU.y*5.,uT*6.));float q=sweep*(e*1.4+n*.35*vU.y)*(1.-uK*uK);gl_FragColor=vec4((uC+vec3(pow(vU.y,12.)*1.2))*q*2.4*uA,0.);}',
  warn: 'void main(){float f=fr(1.6);vec3 d=normalize(vL);float s=smoothstep(.42,.5,abs(fract(d.y*5.-uT*1.4)-.5));float p=.55+.45*sin(uT*(8.+uK*30.));float a=(f*.9+s*.22+.05)*(.35+uK*.9)*p;gl_FragColor=vec4(uC*a*uA,a*.18*uA);}',
  warnbeam: 'void main(){float f=fr(1.4);float s=smoothstep(.36,.5,abs(fract(vL.y*14.-uT*2.)-.5));float p=.6+.4*sin(uT*(8.+uK*30.));float a=(f*.8+s*.3+.08)*(.3+uK)*p;gl_FragColor=vec4(uC*a*uA,a*.2*uA);}',
  well: 'void main(){vec3 n=normalize(vL);float f=fr(1.5);float a=atan(n.x,n.z);float sw=fbm2(vec3(a*2.+uT*2.4+n.y*3.,n.y*4.-uT,1.));float rim=pow(f,1.4)*(.5+sw);float core=pow(1.-f,5.);gl_FragColor=vec4(uC*(rim*1.5+smoothstep(.55,.8,sw)*.5)*uA,(core*.55+.1)*uA);}',
  portal: 'void main(){vec2 p=vL.xy;float r=length(p),a=atan(p.y,p.x);float s=fbm2(vec3(a*1.6+r*5.-uT*3.,r*4.+uT,2.));float m=smoothstep(1.,.86,r);float rim=smoothstep(.55,.95,r)*m;gl_FragColor=vec4((uC*(rim*2.4+s*.8*m))*uA,m*.92*uA);}',
  storm: 'void main(){vec3 n=normalize(vL);float c=fbm(n*3.+vec3(uT*.25,-uT*.1,uT*.2));float f=fr(1.3);float b=step(.93,noise3(vec3(floor(uT*14.),n.y*2.,1.)))*smoothstep(.06,.0,abs(noise3(n*4.+floor(uT*14.))-.5));float a=(smoothstep(.45,.8,c)*.35+f*.3);gl_FragColor=vec4((uC*a*.8+uC*b*2.5)*uA,a*.55*uA);}',
  aura: 'void main(){float f=fr(3.6);vec3 n=normalize(vL);float w=smoothstep(.3,.5,abs(fract(n.y*2.5-uT*.9)-.5));float a=(f*.55+f*w*.9+w*.03+.004)*uA;gl_FragColor=vec4(uC*a,0.);}',
  hex: 'void main(){float f=fr(1.);vec2 g=vec2(vU.x*22.,vU.y*12.);g.x+=step(1.,mod(floor(g.y),2.))*.5;vec2 q=abs(fract(g)-.5);float l=smoothstep(.36,.5,max(q.x,q.y));float hit=uK;float a=(f*.9+l*.55+.06+hit*.8)*uA;gl_FragColor=vec4(uC*a*(1.+hit),a*.1);}',
};
const slashGeo = (): THREE.BufferGeometry => { const n = 28, p: number[] = [], u: number[] = [], ix: number[] = []; for (let i = 0; i <= n; i++) { const t = i / n, a = -1.9 + t * 3.8; for (const r of [0.42, 1]) { p.push(Math.sin(a) * r, 0, -Math.cos(a) * r); u.push(t, r === 1 ? 1 : 0); } if (i < n) { const k = i * 2; ix.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(ix); g.computeVertexNormals(); return g; };
let GEO: Record<ShapeKind, THREE.BufferGeometry> | null = null;
const geos = (): Record<ShapeKind, THREE.BufferGeometry> => { if (GEO) return GEO; const s = new THREE.SphereGeometry(1, 36, 24), c = new THREE.CylinderGeometry(1, 1, 1, 18, 1, true); c.translate(0, 0.5, 0); c.rotateX(-Math.PI / 2); const d = new THREE.CircleGeometry(1, 56); return (GEO = { shell: s, dome: s, ring: d, beam: c, slash: slashGeo(), warn: s, warnbeam: c, well: s, portal: d, storm: s, aura: s, hex: s }); };

export interface Shape { m: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>; kind: ShapeKind; t: number; life: number; r0: number; r1: number; a: number; used: boolean; hold: boolean; face: boolean }
export class Shapes {
  group = new THREE.Group(); private pool = new Map<ShapeKind, Shape[]>(); private live: Shape[] = []; private t = 0;
  /** life > 0: animates r0→r1 then recycles itself. life = 0: held until free(). */
  get(kind: ShapeKind, c: THREE.ColorRepresentation, r0: number, r1 = r0, life = 0, a = 1): Shape {
    let s = this.pool.get(kind)?.pop();
    if (!s) { const m = new THREE.Mesh(geos()[kind], new THREE.ShaderMaterial({ vertexShader: V, fragmentShader: H + FS[kind], uniforms: { uC: { value: new THREE.Color() }, uK: { value: 0 }, uT: { value: 0 }, uA: { value: 1 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor })); m.renderOrder = kind === 'portal' ? 5 : 10; s = { m, kind, t: 0, life, r0, r1, a, used: true, hold: false, face: false }; this.group.add(m); }
    Object.assign(s, { t: 0, life, r0, r1, a, used: true, hold: life === 0, face: kind === 'ring' || kind === 'portal' }); s.m.visible = true; (s.m.material.uniforms.uC!.value as THREE.Color).set(c); s.m.material.uniforms.uK!.value = 0; s.m.material.uniforms.uA!.value = a; s.m.scale.setScalar(r0); s.m.rotation.set(0, 0, 0); this.live.push(s); return s;
  }
  at(s: Shape, p: { x: number; y: number; z: number }): Shape { s.m.position.set(p.x, p.y, p.z); return s; }
  /** lay a unit cylinder from a toward b */
  span(s: Shape, a: THREE.Vector3, b: THREE.Vector3, r: number): Shape { s.m.position.copy(a); s.m.lookAt(b); s.m.rotateY(Math.PI); s.m.scale.set(r, r, Math.max(0.01, a.distanceTo(b))); s.face = false; return s; }
  free(s: Shape | null): void { if (!s || !s.used) return; s.used = false; s.m.visible = false; const i = this.live.indexOf(s); if (i >= 0) this.live.splice(i, 1); let p = this.pool.get(s.kind); if (!p) this.pool.set(s.kind, (p = [])); p.push(s); }
  update(dt: number, cam: THREE.Camera): void {
    this.t += dt;
    for (let i = this.live.length - 1; i >= 0; i--) { const s = this.live[i]!, u = s.m.material.uniforms; u.uT!.value = this.t; if (s.face) s.m.quaternion.copy(cam.quaternion); if (s.hold) continue; s.t += dt; const k = s.t / s.life; if (k >= 1) { this.free(s); continue; } u.uK!.value = k; if (s.r0 !== s.r1) { const e = 1 - Math.pow(1 - k, 3); s.m.scale.setScalar(s.r0 + (s.r1 - s.r0) * e); } }
  }
  dispose(): void { for (const l of [...this.pool.values(), this.live]) for (const s of l) s.m.material.dispose(); }
}
/** jagged bolt between two points, rebuilt on spawn */
export class Bolts {
  mesh: THREE.LineSegments; private pos = new Float32Array(600 * 3); private col = new Float32Array(600 * 3); private life: { i: number; n: number; t: number; c: THREE.Color }[] = []; private head = 0; private g = new THREE.BufferGeometry();
  constructor() { this.g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); this.g.setAttribute('color', new THREE.BufferAttribute(this.col, 3)); this.mesh = new THREE.LineSegments(this.g, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 18; }
  spawn(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Color, jag = 2, branches = 3): void {
    for (let k = 0; k < branches; k++) { const n = 12, i0 = this.head; if (i0 + n * 2 > 600) { this.head = 0; this.life.length = 0; this.col.fill(0); } const s = this.head, p = a.clone(), q = new THREE.Vector3(); for (let i = 0; i < n; i++) { q.lerpVectors(a, b, (i + 1) / n); if (i < n - 1) q.add(new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(jag * 2)); p.toArray(this.pos, (s + i * 2) * 3); q.toArray(this.pos, (s + i * 2 + 1) * 3); p.copy(q); } this.life.push({ i: s, n: n * 2, t: 0.22 + k * 0.03, c }); this.head += n * 2; }
    this.g.attributes.position!.needsUpdate = true;
  }
  update(dt: number): void { if (!this.life.length) return; for (let k = this.life.length - 1; k >= 0; k--) { const l = this.life[k]!; l.t -= dt; const v = Math.max(0, l.t / 0.22) * (Math.random() * 0.6 + 0.8) * 4; for (let i = 0; i < l.n; i++) { this.col[(l.i + i) * 3] = l.c.r * v; this.col[(l.i + i) * 3 + 1] = l.c.g * v; this.col[(l.i + i) * 3 + 2] = l.c.b * v; } if (l.t <= 0) this.life.splice(k, 1); } if (!this.life.length) this.head = 0; this.g.attributes.color!.needsUpdate = true; }
}
