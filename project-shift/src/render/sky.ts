import * as THREE from 'three';
import { U, mat } from './common';

export function makeSky() {
  const m = new THREE.Mesh(new THREE.SphereGeometry(900, 48, 24), mat({
    side: THREE.BackSide, depthWrite: false, depthTest: false,
    vertexShader: `varying vec3 vD;void main(){vD=position;vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.);gl_Position=p.xyww;}`,
    fragmentShader: /* glsl */ `varying vec3 vD;
void main(){vec3 d=normalize(vD);vec3 p=d*520.;float day=dayAt(p),h=d.y;vec3 c=skyBase(d,day);
  vec2 q=d.xz/(max(h,.0)+.13);vec2 dr=vec2(uHead*.3,uTime*.002);vec4 n=texture2D(uNoise,q*.055+dr),n2=texture2D(uNoise,q*.19+dr*2.),n3=texture2D(uNoise,q*vec2(.025,.11)+dr*.6);
  float dens=n.r*.62+n2.r*.26+n3.r*.22,cloud=smoothstep(.52,.80,dens)*smoothstep(.015,.17,h);float s=max(dot(d,uSun),0.);
  // Clouds catch the sun on their lower edges by day; at night they hold the city's glow.
  float dens2=texture2D(uNoise,(q+uSun.xz*.5)*.055+dr).r*.62+n2.r*.26+n3.r*.22;float litC=clamp(.55+(dens-dens2)*4.5,0.,1.);
  vec3 cb=mix(vec3(.40,.40,.50),vec3(1.30,.78,.48),litC)+vec3(1.9,.85,.32)*pow(s,7.)*.9;vec3 ca=mix(vec3(.028,.042,.095),vec3(.17,.075,.14),exp(-h*5.)*litC)+uFlash*vec3(.9,1.,1.4)*n2.r;
  c=mix(c,mix(ca,cb,day),cloud*mix(.75,.82,day));
  if(day>.01){float a=acos(clamp(dot(d,uSun),-1.,1.));c+=day*(vec3(26.,16.,8.)*smoothstep(.030,.024,a)+vec3(2.4,1.2,.5)*exp(-a*11.)*.9);}
  if(day<.99){vec2 g=vec2(atan(d.x,-d.z)+uHead,h)*110.;vec2 id=floor(g);float r=h21(id);float st=step(.985,r)*smoothstep(.12,.0,length(fract(g)-.5))*smoothstep(.12,.5,h)*(1.-cloud);c+=(1.-day)*st*vec3(.8,.9,1.2)*.6;}
  c=skyline(d,day,c);c+=waveCol()*waveEdge(p)*.6;gl_FragColor=vec4(c,1.);}` }));
  m.frustumCulled = false; m.renderOrder = -10; return m;
}

/** Rain belongs to the echo. By day the same few drops of geometry are dust hanging in the low sun. */
export function makeRain(count: number) {
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); const r = new Float32Array(count * 4); for (let i = 0; i < r.length; i++) r[i] = Math.random(); g.setAttribute('iR', new THREE.InstancedBufferAttribute(r, 4)); g.instanceCount = count;
  const uV = { value: 50 }, uAmount = { value: 1 };
  const m = new THREE.Mesh(g, mat({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uV, uAmount },
    vertexShader: /* glsl */ `attribute vec4 iR;uniform float uV,uAmount;varying float vA,vDay,vX;
void main(){float day=uDayNow;vec3 box=vec3(36.,15.,56.);float fall=mix(19.+iR.w*8.,.3+iR.w*.4,day);
  vec3 p=vec3(iR.x*box.x,mod(iR.y*box.y-uTime*fall,box.y),mod(iR.z*box.z+uS*(.85+.15*iR.w),box.z));p-=vec3(box.x*.5,.4,box.z-7.);
  vec3 vel=vec3(.6,-fall,uV*.85);vec3 dir=normalize(vel);float len=mix(.012*length(vel)+.22,.03+uV*.0028,day);
  vec3 view=normalize(p-cameraPosition),side=normalize(cross(dir,view));float w=mix(.0065,.010,day);vec3 q=p+side*position.x*w*(1.+length(p-cameraPosition)*.05)+dir*len*(position.y-.5);
  float near=smoothstep(1.5,4.5,length(p-cameraPosition));vA=near*step(iR.w,mix(uRain,.10,day))*uAmount*(1.-uTunnel)*(1.-position.y*.55);vDay=day;vX=position.x;gl_Position=projectionMatrix*viewMatrix*vec4(bend(q),1.);}`,
    fragmentShader: `varying float vA,vDay,vX;void main(){vec3 c=mix(vec3(.42,.52,.72)*.42,vec3(1.,.66,.36)*.5,vDay);gl_FragColor=vec4(c*(1.-vX*vX)*vA,1.);}` }));
  m.frustumCulled = false; m.renderOrder = 20; return { mesh: m, uV, uAmount };
}

/** Soft discs on the road: contact shadows (dark) and pools of light (additive), in one draw. */
export class Decals {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry>; private a: THREE.InstancedBufferAttribute; private b: THREE.InstancedBufferAttribute; private n = 0;
  constructor(private cap = 160) {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, -1, 1, 0, 1, 1, 0, -1, -1, 0, -1, -1, 0, 1, 1, 0, 1], 3)); this.a = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); this.b = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); const c = this.c; g.setAttribute('iA', this.a); g.setAttribute('iB', this.b); g.setAttribute('iC', c);
    this.mesh = new THREE.Mesh(g, mat({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      vertexShader: `attribute vec4 iA,iB;attribute float iC;varying vec2 q;varying vec4 k;varying vec3 vP;void main(){q=position.xz;k=iB;vec3 p=vec3(iA.x+position.x*iA.z,iC,-(iA.y-uS)+position.z*iA.w);vP=p;gl_Position=projectionMatrix*viewMatrix*vec4(bend(p),1.);}`,
      fragmentShader: `varying vec2 q;varying vec4 k;varying vec3 vP;void main(){float r=length(q);float f=smoothstep(1.,.0,r);f*=f;float s=smoothstep(1.,.35,max(abs(q.x),abs(q.y)))*.9;float fade=exp(-length(vP)*.006);gl_FragColor=k.a>0.?vec4(0.,0.,0.,k.a*s):vec4(k.rgb*f*fade,0.);}` })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 5;
  }
  private c = new THREE.InstancedBufferAttribute(new Float32Array(160), 1);
  begin() { this.n = 0; }
  put(x: number, s: number, w: number, l: number, r: number, g: number, b: number, shadow = 0, y = 0.035) { if (this.n >= this.cap) return; const i = this.n++; this.a.setXYZW(i, x, s, w, l); this.b.setXYZW(i, r, g, b, shadow); this.c.setX(i, y); }
  end() { this.mesh.geometry.instanceCount = this.n; this.a.needsUpdate = this.b.needsUpdate = this.c.needsUpdate = true; }
}

/** Sparks, shards, smoke and dust. Positions are world metres with z relative to the road, so they fall behind naturally. */
export class Particles {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry>; private p: Float32Array; private i = 0; private A: THREE.InstancedBufferAttribute; private B: THREE.InstancedBufferAttribute; private C: THREE.InstancedBufferAttribute;
  constructor(private cap = 700) {
    this.p = new Float32Array(cap * 14); const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); const at = () => new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); this.A = at(); this.B = at(); this.C = at(); g.setAttribute('iA', this.A); g.setAttribute('iB', this.B); g.setAttribute('iC', this.C);
    this.mesh = new THREE.Mesh(g, mat({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: `attribute vec4 iA,iB,iC;varying vec2 q;varying vec4 k;varying float soft;void main(){q=position.xy;k=iC;soft=iB.w;vec3 p=vec3(iA.x,iA.y,-(iA.z-uS));vec3 vel=iB.xyz;float v=length(vel);vec3 view=normalize(p-cameraPosition);vec3 dir=v>.01&&iB.w<.5?vel/v:normalize(cross(view,vec3(1.,0.,0.)));vec3 side=normalize(cross(dir,view));float st=iB.w<.5?iA.w+v*.018:iA.w;vec3 w=p+side*position.x*iA.w+dir*position.y*st;gl_Position=projectionMatrix*viewMatrix*vec4(bend(w),1.);}`,
      fragmentShader: `varying vec2 q;varying vec4 k;varying float soft;void main(){float r=length(q);float f=soft<.5?smoothstep(1.,.0,abs(q.x))*smoothstep(1.,.4,abs(q.y)):exp(-r*r*3.)*smoothstep(1.,.7,r);gl_FragColor=vec4(k.rgb*f,k.a*f);}` })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 18;
  }
  /** vs is speed along the road. `smoke` particles are soft, grow, and cover what is behind them. */
  emit(x: number, y: number, s: number, vx: number, vy: number, vs: number, size: number, life: number, c: THREE.Color, smoke = 0, gravity = 14) { const o = this.i * 14, p = this.p; p.set([x, y, s, vx, vy, vs, size, life, life, c.r, c.g, c.b, smoke, gravity], o); this.i = (this.i + 1) % this.cap; }
  burst(n: number, x: number, y: number, s: number, vs: number, spread: number, size: number, life: number, c: THREE.Color, smoke = 0, gravity = 14) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, u = Math.random(), r = spread * (0.3 + 0.7 * Math.random()); this.emit(x, y, s, Math.cos(a) * r * Math.sqrt(1 - u * u), r * u, vs + Math.sin(a) * r * 0.8, size * (0.6 + Math.random() * 0.8), life * (0.5 + Math.random() * 0.7), c, smoke, gravity); } }
  update(dt: number, carV: number) {
    let n = 0; const p = this.p; for (let i = 0; i < this.cap; i++) { const o = i * 14; if (p[o + 7] <= 0) continue; p[o + 7] -= dt; if (p[o + 7] <= 0) continue; const k = p[o + 7] / p[o + 8], sm = p[o + 12]; p[o + 4] -= p[o + 13] * dt; p[o] += p[o + 3] * dt; p[o + 1] += p[o + 4] * dt; p[o + 2] += p[o + 5] * dt; if (p[o + 1] < 0.04) { p[o + 1] = 0.04; p[o + 4] *= -0.4; p[o + 5] *= 0.7; } if (sm > 0) { const d = Math.exp(-1.5 * dt); p[o + 3] *= d; p[o + 4] *= d; p[o + 5] *= d; }
      this.A.setXYZW(n, p[o], p[o + 1], p[o + 2], p[o + 6] * (sm > 0 ? 1 + (1 - k) * 2.6 : 1)); this.B.setXYZW(n, p[o + 3], p[o + 4], -(p[o + 5] - carV), sm > 0 ? 1 : 0); const f = sm > 0 ? k * k : Math.min(1, k * 2); this.C.setXYZW(n, p[o + 9] * f, p[o + 10] * f, p[o + 11] * f, sm * f); n++; }
    this.mesh.geometry.instanceCount = n; for (const a of [this.A, this.B, this.C]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * 4); a.needsUpdate = true; }
  }
}
export { U };
