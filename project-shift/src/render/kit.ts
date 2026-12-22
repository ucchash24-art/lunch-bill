import * as THREE from 'three';
import { mat } from './common';

/** The elevated line wanders over the road on its own path, so its tiles always meet. */
export const SNAKE = 'vec2 snake(float s){return vec2(sin(s*.0061)*9.+sin(s*.0143+1.)*4.,sin(s*.0049+2.)*3.2);}';
const vertex = /* glsl */ `
attribute vec3 aCol;attribute vec4 aMat;attribute vec4 iA,iB,iC,iD;
varying vec3 vP,vN,vCol,vL;varying vec4 vMat,vD;varying float vSeed;
#ifdef SNAKED
${SNAKE}
#endif
void main(){
  vec3 p=position*iB.xyz,n=normalize(normal/iB.xyz);
  float r=iB.w,cr=cos(r),sr=sin(r);p.xy=mat2(cr,sr,-sr,cr)*p.xy;n.xy=mat2(cr,sr,-sr,cr)*n.xy;
  float c=cos(iA.w),s=sin(iA.w);p.xz=mat2(c,-s,s,c)*p.xz;n.xz=mat2(c,-s,s,c)*n.xz;
  if(aMat.w>9.5&&aMat.w<10.5)p.y+=sin(uTime*1.6+iC.w*40.)*.06;
  if(aMat.w>13.5&&aMat.w<14.5){float t=uTime*1.7+iC.w*30.+position.y;p.x+=sin(t)*.014*position.y;p.z+=cos(t*.8)*.010*position.y;}
  p+=vec3(iA.x,iA.y,-(iA.z-uS));
#ifdef SNAKED
  p.xy+=snake(uS-p.z);
#endif
  vP=p;vN=n;vCol=aCol;vMat=aMat;vD=iD;vSeed=iC.w;vL=position;
  if(aMat.w>.5&&aMat.w<1.5)vCol=iC.rgb;
  gl_Position=projectionMatrix*viewMatrix*vec4(bend(p),1.);
}`;
const fragment = /* glsl */ `
varying vec3 vP,vN,vCol,vL;varying vec4 vMat,vD;varying float vSeed;
void main(){
  if(uMirror>.5&&vP.y<-.02)discard;
  float day=dayAt(vP),m=vD.x,code=vMat.w;float has=m>3.5?1.-day:m>2.5?day:m>1.5?1.:m<.5?day:1.-day;
  if(code>12.5&&code<13.5&&day>.5)discard; // fittings that only exist at night
  vec3 v=normalize(cameraPosition-vP),n=normalize(vN);if(uDepth<.5)n=faceforward(n,-v,n);
  if(has<.5){ // solid only on the other side: a scanned outline, so the player can plan the shift
    if(m>2.5||uDepth>.5)discard;
    float z=-vP.z;if(uMirror>.5||z>210.||z<-3.)discard;
    float f=pow(1.-abs(dot(n,v)),1.6)*(n.y>.95?.12:1.);float line=step(.70,fract(vP.y*3.2-uTime*.8));
    float up=smoothstep(.85,.96,abs(n.y));float a=(f*.8+line*.18+.03)*mix(1.,.30,up)*smoothstep(210.,120.,z)*smoothstep(5.,20.,z);vec2 q=floor(mod(gl_FragCoord.xy,4.));
    float bayer=fract(q.x*.5+q.y*.75+floor(q.x*.5)*.125+floor(q.y*.5)*.3125);if(a<=bayer+.02)discard;
    vec3 g=mix(vec3(1.9,.80,.22),vec3(.25,1.2,1.9),uDayNow);gl_FragColor=vec4(g*(.4+f*.9)*mix(1.,.45,up),1.);return;
  }
  if(uDepth>.5){gl_FragColor=vec4(1.);return;}
  float rough=vMat.x,metal=vMat.y,e=vMat.z;vec3 alb=vCol;
  vec4 gr=texture2D(uNoise,(abs(n.x)>.6?vec2(uS-vP.z,vP.y):abs(n.y)>.6?vec2(uS-vP.z,vP.x):vP.xy)*.13+vSeed);
  if(metal<.1&&e<.01)alb*=.72+.5*gr.r;
  if(code>11.5&&code<12.5){ // coursed stone by day, cast concrete at night
    vec2 u=abs(n.x)>.6?vec2(uS-vP.z,vP.y):abs(n.y)>.6?vec2(uS-vP.z,vP.x):vP.xy;u*=vec2(1.15,2.6);u.x+=.5*mod(floor(u.y),2.);vec2 id=floor(u),f=fract(u);vec2 w=fwidth(u);
    float j=smoothstep(.0,.07+w.x,min(f.x,1.-f.x))*smoothstep(.0,.10+w.y,min(f.y,1.-f.y));float far=smoothstep(.3,1.,max(w.x,w.y));float k=h21(id);
    vec3 st=mix(vec3(.50,.40,.29),vec3(.66,.56,.43),k)*(.62+.6*gr.g)*mix(j*.55+.45,.88,far);n=normalize(n+vec3(0.,(k-.5)*.12,(k-.5)*.12)*(1.-far));
    vec3 co=vec3(.17,.18,.20)*(.7+.5*gr.r)*mix(.6,1.,smoothstep(.0,.03,min(fract((uS-vP.z)*.25),1.-fract((uS-vP.z)*.25))));alb=mix(co,st*vCol*(1.6-1.05*uTunnel),day);rough=.86;}
  if(code>13.5&&code<14.5){float k=h21(floor(vL.xy*7.)+floor(vL.z*7.)+vSeed*9.);alb*=.55+.8*k;n=normalize(n+(vec3(k,fract(k*7.),fract(k*13.))-.5)*1.1);rough=.8;}
  rough=mix(rough,rough*.55,uWet*(1.-day)*smoothstep(.2,1.,n.y));
  vec3 c=cityLight(vP,n,v,alb,rough,metal,day);
  if(code>13.5&&code<14.5)c+=day*alb*vec3(1.1,.75,.25)*pow(max(dot(-v,uSun),0.),2.)*1.1*(1.-uTunnel);
  float k=e;if(code<.5)k*=mix(.22,1.,smoothstep(3.,20.,distance(cameraPosition,vP))); // light right under the lens would flood the frame
  if(code>1.5&&code<2.5)k*=.45+vD.y*1.5;
  else if(code>2.5&&code<3.5)k*=(vD.z<-.5||vD.z>1.5)?step(.5,fract(uTime*2.6)):.03;
  else if(code>3.5&&code<4.5)k*=(vD.z>.5)?step(.5,fract(uTime*2.6)):.03;
  else if(code>4.5&&code<5.5)k*=step(.5,fract(uTime*2.3+vSeed))*(.6+.4*step(.5,fract(uTime*11.)));
  else if(code>5.5&&code<6.5)k*=step(.5,fract(uTime*2.3+vSeed+.5))*(.6+.4*step(.5,fract(uTime*11.)));
  else if(code>7.5&&code<8.5)k*=(step(.35,h21(floor(vec2(vL.z*1.1,vL.y))+vSeed*9.))*.8+.05)*(1.-day*.8);
  else if(code>8.5&&code<9.5)k*=step(.4,fract(uTime*1.7+vSeed));
  else if(code>10.5&&code<11.5)k*=1.-day*.97; // street lamps come on at dusk
  else if(code>14.5&&code<15.5)k*=.55+.45*sin((uS-vP.z)*.5-uTime*14.); // running light
  else if(code>6.5&&code<7.5)k*=mix(1.,.45,day);
  c+=(code>.5&&code<1.5?vec3(0.):alb*k)+vD.w*vec3(1.6,.9,.6);
  gl_FragColor=vec4(fogged(c,vP,v,day)+waveCol()*waveEdge(vP)*1.4,1.);
}`;
let shared: THREE.ShaderMaterial | null = null, snaked: THREE.ShaderMaterial | null = null;
export const kitMaterial = () => (shared ??= mat({ vertexShader: vertex, fragmentShader: fragment, side: THREE.DoubleSide, defines: { LATE_DEPTH: 1 } }));
export const snakeMaterial = () => (snaked ??= mat({ vertexShader: vertex, fragmentShader: fragment, side: THREE.DoubleSide, defines: { LATE_DEPTH: 1, SNAKED: 1 } }));

/** Scenery that belongs to one dimension just vanishes in the other. Masks 0-2 are for things that can be hit. */
export const DAY_ONLY = 3, NIGHT_ONLY = 4;
export interface Place { x: number; y?: number; s: number; yaw?: number; roll?: number; sx?: number; sy?: number; sz?: number; color?: THREE.Color; seed?: number; mask?: number; brake?: number; blink?: number; flash?: number }

/** One geometry, many instances, one draw call. */
export class Kit {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>; count = 0;
  private a: THREE.InstancedBufferAttribute[];
  constructor(geometry: THREE.BufferGeometry, readonly cap: number, material = kitMaterial()) {
    const g = new THREE.InstancedBufferGeometry(); for (const [k, v] of Object.entries(geometry.attributes)) g.setAttribute(k, v as THREE.BufferAttribute); g.index = geometry.index;
    this.a = ['iA', 'iB', 'iC', 'iD'].map(n => { const at = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); at.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, at); return at; });
    g.instanceCount = 0; this.mesh = new THREE.Mesh(g, material); this.mesh.frustumCulled = false; this.mesh.matrixAutoUpdate = false;
  }
  begin() { this.count = 0; }
  put(p: Place) {
    if (this.count >= this.cap) return; const i = this.count++ * 4, [A, B, C, D] = this.a.map(q => q.array as Float32Array);
    A[i] = p.x; A[i + 1] = p.y ?? 0; A[i + 2] = p.s; A[i + 3] = p.yaw ?? 0; B[i] = p.sx ?? 1; B[i + 1] = p.sy ?? 1; B[i + 2] = p.sz ?? 1; B[i + 3] = p.roll ?? 0;
    const c = p.color; C[i] = c?.r ?? 1; C[i + 1] = c?.g ?? 1; C[i + 2] = c?.b ?? 1; C[i + 3] = p.seed ?? 0; D[i] = p.mask ?? 2; D[i + 1] = p.brake ?? 0; D[i + 2] = p.blink ?? 0; D[i + 3] = p.flash ?? 0;
  }
  end() { this.mesh.geometry.instanceCount = this.count; this.mesh.visible = this.count > 0; for (const a of this.a) { a.clearUpdateRanges(); a.addUpdateRange(0, this.count * 4); a.needsUpdate = true; } }
}
