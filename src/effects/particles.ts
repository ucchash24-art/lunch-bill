/**
 * GPU particles. Each particle is written once at spawn; the vertex shader integrates drag and gravity
 * analytically, so the CPU cost is only proportional to spawns, never to live particles.
 */
import * as THREE from 'three';
import { NOISE } from '../shaders/noise';
export const enum PK { glow = 0, spark = 1, smoke = 2, flake = 3, ring = 4, star = 5 }
export interface Emit { x: number; y: number; z: number; vx?: number; vy?: number; vz?: number; life: number; s0: number; s1?: number; c: THREE.Color; a?: number; drag?: number; g?: number; k: PK }
const MAX = 6000;
export class Particles {
  mesh: THREE.Mesh; amount = 1; private i = 0; private a: THREE.InstancedBufferAttribute[]; private u = { uT: { value: 0 }, uAsp: { value: 1 } }; private lo = MAX; private hi = 0; private t = 0;
  constructor() {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = MAX;
    this.a = ['aP', 'aV', 'aC', 'aS'].map(n => { const b = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); b.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, b); return b; });
    for (let i = 0; i < MAX; i++) this.a[0]!.setW(i, -100);
    const m = new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      // aP: xyz, birth | aV: xyz, life | aC: rgb, alpha | aS: size0, size1, drag, kind + gravity code
      vertexShader: `attribute vec4 aP,aV,aC,aS;uniform float uT;varying vec2 vU;varying vec4 vC;varying float vK,vA,vR;
void main(){float t=uT-aP.w,life=aV.w,k=t/life;float kd=mod(aS.w,8.),gr=floor(aS.w/8.)*2.-40.;if(k<0.||k>=1.){gl_Position=vec4(0.,0.,2.,1.);return;}
float d=max(aS.z,.001);float e=exp(-d*t);vec3 p=aP.xyz+aV.xyz*(1.-e)/d+vec3(0.,.5*gr*t*t,0.);vec3 v=aV.xyz*e+vec3(0.,gr*t,0.);
float s=mix(aS.x,aS.y,1.-pow(1.-k,2.2));vec4 mv=viewMatrix*vec4(p,1.);vec2 q=position.xy;vR=fract(sin(dot(aP.xyz,vec3(12.9,78.2,37.7)))*43758.5);
if(kd>.5&&kd<1.5){vec3 vv=mat3(viewMatrix)*v;vec2 dir=length(vv.xy)>.01?normalize(vv.xy):vec2(0.,1.);float L=s+length(vv.xy)*.035;mv.xy+=dir*q.y*L+vec2(-dir.y,dir.x)*q.x*s*.32;}
else{float a=vR*6.28+(kd>1.5&&kd<3.5?t*(vR-.5)*(kd>2.5?9.:1.2):0.);float c=cos(a),sn=sin(a);vec2 r=vec2(q.x*c-q.y*sn,q.x*sn+q.y*c);if(kd>2.5&&kd<3.5)r.x*=cos(t*7.+vR*20.);mv.xy+=r*s;}
gl_Position=projectionMatrix*mv;vU=q;vC=aC;vK=kd;vA=k;float dz=-mv.z;vC.a*=smoothstep(1.2,5.,dz);}`,
      fragmentShader: `${NOISE}varying vec2 vU;varying vec4 vC;varying float vK,vA,vR;void main(){float r=length(vU),a=0.,add=1.;vec3 c=vC.rgb;float f=1.-vA;
if(vK<.5){a=pow(max(0.,1.-r),2.2)*f;c+=pow(max(0.,1.-r*1.8),3.)*.8*f;}
else if(vK<1.5){a=max(0.,1.-abs(vU.x))*max(0.,1.-abs(vU.y))*smoothstep(0.,.4,f);c+=.5*a;add=.45;}
else if(vK<2.5){float n=noise3(vec3(vU*1.8+vR*30.,vA*1.6));a=smoothstep(1.,.25,r+n*.55-.12)*f*f*(.5+.7*n);add=0.;c*=.7+.6*n;}
else if(vK<3.5){a=step(abs(vU.x)+abs(vU.y)*.62,.72)*smoothstep(0.,.25,f);add=.35;}
else if(vK<4.5){a=smoothstep(.13,.0,abs(r-.84))*f*f;add=.4;}
else{vec2 q=abs(vU);float s=max(0.,1.-q.x*11./(1.02-q.y))*(1.-q.y)+max(0.,1.-q.y*11./(1.02-q.x))*(1.-q.x);a=min(1.,s*1.3+pow(max(0.,1.-r*3.4),2.))*f;add=.5;}
a*=vC.a;if(a<.004)discard;gl_FragColor=vec4(c*a,a*(1.-add));}` });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 20;
  }
  emit(e: Emit): void {
    const i = this.i, [p, v, c, s] = this.a as [THREE.InstancedBufferAttribute, THREE.InstancedBufferAttribute, THREE.InstancedBufferAttribute, THREE.InstancedBufferAttribute];
    p.setXYZW(i, e.x, e.y, e.z, this.t); v.setXYZW(i, e.vx ?? 0, e.vy ?? 0, e.vz ?? 0, e.life); c.setXYZW(i, e.c.r, e.c.g, e.c.b, e.a ?? 1);
    s.setXYZW(i, e.s0, e.s1 ?? e.s0, e.drag ?? 1.5, e.k + 8 * Math.round(((e.g ?? 0) + 40) / 2)); this.lo = Math.min(this.lo, i); this.hi = Math.max(this.hi, i); this.i = (i + 1) % MAX;
  }
  /** n randomised copies: `spread` is speed of the random direction added to the base velocity */
  burst(n: number, e: Emit, spread: number, pos = 0): void {
    n = Math.max(1, Math.round(n * this.amount));
    for (let k = 0; k < n; k++) { const z = Math.random() * 2 - 1, a = Math.random() * 6.283, q = Math.sqrt(1 - z * z), s = spread * (0.35 + Math.random() * 0.9), x = Math.cos(a) * q, y = z, w = Math.sin(a) * q; this.emit({ ...e, x: e.x + x * pos, y: e.y + y * pos, z: e.z + w * pos, vx: (e.vx ?? 0) + x * s, vy: (e.vy ?? 0) + y * s, vz: (e.vz ?? 0) + w * s, life: e.life * (0.6 + Math.random() * 0.7), s0: e.s0 * (0.6 + Math.random() * 0.8) }); }
  }
  update(t: number): void {
    this.t = t; this.u.uT.value = t; if (this.hi < this.lo) return;
    for (const a of this.a) { a.clearUpdateRanges(); a.addUpdateRange(this.lo * 4, (this.hi - this.lo + 1) * 4); a.needsUpdate = true; } this.lo = MAX; this.hi = -1;
  }
  dispose(): void { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
