import * as THREE from 'three';
import { ENV_GLSL, type Env } from './env';
import { SEA_GLSL } from './waves';

export const WAKE = 128, WAKE_STEP = 0.35;
export const LANES = 5, SPOTS = 8;

/** Water shading shared by the open sea, the tsunami and the barrel. */
export const WATER_GLSL = /* glsl */ `
vec3 shadeWater(vec3 wp, vec3 n, float thin, float foam, vec3 cam){
  vec3 v = normalize(cam-wp);
  float nv = max(dot(n,v),0.);
  float fres = .02+.98*pow(1.-nv,5.);
  vec3 r = reflect(-v,n); r.y = abs(r.y)+.02;
  vec3 refl = skyBase(normalize(r));
  // water filters what it reflects: keep the brightness of the sky, pull the hue to blue
  refl = mix(refl, dot(refl,vec3(.3,.55,.15))*vec3(.1,.7,1.75), .9);
  float back = pow(max(dot(-v,uSunDir),0.),3.);
  vec3 lightCol = uHorizon*.35+uSunCol*.75+uZenith*.4+uFlash*.4;
  vec3 body = uDeep*(.55+.6*lightCol);
  float tr = clamp(thin,0.,1.4);
  body = mix(body, uGlow*(.13+.55*lightCol)*(1.+.9*back), tr*.72);
  body += uGlow*uLumen*tr*.28;
  vec3 c = mix(body, refl, fres*.9);
  float spec = max(dot(normalize(r),uSunDir),0.);
  c += uSunCol*(pow(spec,420.)*7.+pow(spec,60.)*.45)*(1.-uStorm*.6);
  vec3 fc = dot(uHorizon,vec3(.33))*vec3(.3,.36,.42)+uHorizon*.08+uZenith*.45+vec3(.2,.24,.28)*(1.-uLumen*.6)+uSunCol*(.28+.45*max(dot(n,uSunDir),0.))+uFlash*.3;
  fc = mix(fc, uGlow*1.5+fc*.4, uLumen*.55);
  return mix(c, fc, clamp(foam,0.,1.));
}`;

export class Ocean {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private wakeData = new Float32Array(WAKE * 4);
  private wakeTex = new THREE.DataTexture(this.wakeData, WAKE, 1, THREE.RGBAFormat, THREE.FloatType);
  private wakeAcc = 0;
  readonly u;

  constructor(env: Env) {
    const v = <T>(value: T) => ({ value });
    this.u = {
      ...env.u, uWake: v(this.wakeTex), uWakeOff: v(0), uShade: v(0), uTele: v(0), uShadow: v(new THREE.Vector3()),
      // boss telegraphs. x-lanes: x, half width, strength, kind(0 slam,1 electric). bands: z, half depth, strength, kind
      uLane: v(Array.from({ length: LANES }, () => new THREE.Vector4(0, 1, 0, 0))),
      uBand: v([new THREE.Vector4(0, 1, 0, 0), new THREE.Vector4(0, 1, 0, 0)]),
      // foam patches around objects: x, z, radius, strength
      uSpots: v(Array.from({ length: SPOTS }, () => new THREE.Vector4(0, 999, 1, 0))),
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.u,
      vertexShader: ENV_GLSL + SEA_GLSL + `
varying vec3 vP; varying float vFoam;
uniform vec4 uSpots[${SPOTS}];
void main(){
  vec2 p = position.xz; float d = length(p);
  vec3 s = seaAt(p, 1.-smoothstep(120.,420.,d));
  vP = vec3(p.x, s.x, p.y);
  float f = 0.;
  for(int i=0;i<${SPOTS};i++){ vec4 o = uSpots[i]; vec2 q = p-o.xy; q.y *= q.y>0. ? .45 : 1.; f += o.w*(1.-smoothstep(o.z*.4,o.z,length(q))); }
  for(int i=0;i<${4};i++){ vec4 o = uDents[i]; if(o.w>.5){ float r=length(p-o.xy)/o.z; f += .9*smoothstep(2.,.9,r)*smoothstep(.1,.7,r)*(.55+.45*sin(atan(p.y-o.y,p.x-o.x)*3.+r*7.+uTime*7.)); } }
  vFoam = f;
  gl_Position = projectionMatrix*viewMatrix*vec4(vP,1.);
}`,
      fragmentShader: ENV_GLSL + SEA_GLSL + WATER_GLSL + `
varying vec3 vP; varying float vFoam;
uniform sampler2D uWake; uniform float uWakeOff, uShade, uTele; uniform vec3 uShadow;
uniform vec4 uLane[${LANES}]; uniform vec4 uBand[2];
void main(){
  vec2 p = vP.xz; float d = distance(vP,cameraPosition);
  float near = 1.-smoothstep(60.,520.,d);
  vec3 s = seaAt(p, 1.-smoothstep(120.,420.,length(p)));
  vec2 w = vec2(p.x, p.y-uDist);
  vec4 a = texture2D(uTex, w/22.+vec2(.013,.02)*uTime), b = texture2D(uTex, w/9.+vec2(-.03,.034)*uTime), c2 = texture2D(uTex, w/99.-vec2(.004,.002)*uTime);
  vec2 dn = (a.gb-.5)*.75+(b.gb-.5)*.55*near+(c2.gb-.5)*.5;
  // squash detail when it would alias
  vec3 n = normalize(vec3(-s.y+dn.x*(.35+.65*near), 1.+.8*smoothstep(150.,900.,d), -s.z+dn.y*(.35+.65*near)));
  float crest = smoothstep(.5,3.6,s.x), steep = length(s.yz);
  // foam: a cellular lace whose threshold drops where the water is churned, so edges stay crisp
  vec4 f1 = texture2D(uTex, w/13.2+dn*.012), f2 = texture2D(uTex, w/3.96+dn*.02);
  float lace = f1.r*.72+f2.r*.42*(1.-smoothstep(20.,90.,d))+(f2.a-.5)*.35;
  float cells = smoothstep(.12,.62,lace);
  float churn = smoothstep(.42,.68,c2.a)*(.06+.3*crest)+crest*.04+uStorm*.09-.04;
  float foam = smoothstep(1.02-churn,1.32-churn,lace+.3)*.85;
  foam += smoothstep(2.9,5.,s.x)*(.1+cells)*.6;
  foam += vFoam*(.35+cells*1.1);
  // carved wake behind the board
  if(p.y>-.6 && p.y<${(WAKE * WAKE_STEP - 1).toFixed(1)}){
    float t = max((p.y+uWakeOff)/${WAKE_STEP.toFixed(2)},0.); int i = int(t);
    vec4 k = mix(texelFetch(uWake,ivec2(i,0),0), texelFetch(uWake,ivec2(min(i+1,${WAKE - 1}),0),0), fract(t));
    float z = max(p.y,0.), dx = abs(p.x-k.x), age = z/${(WAKE * WAKE_STEP).toFixed(1)};
    float wide = .16+z*.075*(1.+k.z*.6);
    float rim = smoothstep(.5,.0,abs(dx-wide)/(.24+z*.03)), core = smoothstep(wide,wide*.2,dx);
    float wk = (rim*.95+core*(.3+.9*cells))*k.y*pow(1.-age,1.4)*smoothstep(-.6,.2,p.y);
    foam += wk*(.55+cells*.7);
    s.x += core*k.y*.6*(1.-age);
  }
  float thin = smoothstep(-1.8,4.8,s.x)*.62+steep*.75+uRidge.y*.03*exp(-pow((p.y-uRidge.x)*uRidge.z,2.));
  thin += abs(uRing.w)*.25*exp(-pow((distance(p,uRing.xy)-uRing.z)/6.,2.));
  vec3 col = shadeWater(vP, n, thin, foam, cameraPosition);
  col += uGlow*uLumen*(foam*.35+pow(cells,3.)*.25*near);
  col += uGlow*abs(uRing.w)*.6*exp(-pow((distance(p,uRing.xy)-uRing.z)/3.5,2.));
  // surfer's shadow: also shows where a jump will land
  { vec2 q = (p-vec2(uShadow.x,.15+uShadow.y*.12))/vec2(.55+uShadow.y*.07,1.35+uShadow.y*.07); col *= 1.-uShadow.z*.62*smoothstep(1.,.25,length(q)); }
  // boss telegraphs
  if(uTele>.5){ for(int i=0;i<${LANES};i++){ vec4 l = uLane[i]; if(l.z<=0.) continue;
    float e = abs(p.x-l.x)/l.y, in1 = smoothstep(1.,.9,e)*smoothstep(-150.,-90.,p.y)*smoothstep(14.,5.,p.y);
    float stripe = .35+.65*smoothstep(.4,.6,fract((p.y+abs(p.x-l.x))*.12+uTime*2.2));
    vec3 lc = l.w<.5 ? vec3(1.,.16,.07) : vec3(.45,.8,1.);
    col = mix(col, lc*(.8+.5*l.z), in1*min(l.z,1.1)*(.1+.6*smoothstep(.8,.96,e)+.3*stripe)*(l.w<.5?1.:.6+cells));
  }
  for(int i=0;i<2;i++){ vec4 l = uBand[i]; if(l.z<=0.) continue;
    float e = abs(p.y-l.x)/l.y, in1 = smoothstep(1.,.7,e)*smoothstep(34.,26.,abs(p.x));
    float arc = pow(1.-abs(texture2D(uTex, vec2(p.x*.05, uTime*1.3+p.y*.05)).a-.5)*2.,9.);
    col += (l.w<.5 ? vec3(1.,.2,.08) : vec3(.4,.75,1.)*(1.+arc*5.))*in1*l.z*.8;
  } }
  col *= 1.-.5*uShade*smoothstep(-46.,24.,p.y);
  gl_FragColor = vec4(applyFog(col,vP,cameraPosition),1.);
  finish
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    });
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
    this.mesh.frustumCulled = false;
    this.setDetail(200, 280);
    this.wakeTex.minFilter = this.wakeTex.magFilter = THREE.NearestFilter;
  }

  /** Grid that is dense near the player and stretches to the horizon. */
  setDetail(nx: number, nz: number) {
    const pos = new Float32Array((nx + 1) * (nz + 1) * 3), idx = new Uint32Array(nx * nz * 6);
    let o = 0;
    for (let j = 0; j <= nz; j++) {
      const b = -0.42 + 1.42 * (j / nz), z = -(b * 150 + Math.sign(b) * Math.pow(Math.abs(b), 4) * 2600);
      for (let i = 0; i <= nx; i++) {
        const a = (i / nx) * 2 - 1;
        pos[o++] = a * 70 + Math.sign(a) * Math.pow(Math.abs(a), 4) * 2200; pos[o++] = 0; pos[o++] = z;
      }
    }
    o = 0;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i, c = a + nx + 1;
      idx.set([a, a + 1, c, a + 1, c + 1, c], o); o += 6;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1));
    this.mesh.geometry.dispose(); this.mesh.geometry = g;
  }

  /** Record the board path. `foam` is 0 while airborne; `carve` widens the wake. */
  wake(x: number, foam: number, carve: number, moved: number) {
    this.wakeAcc += moved;
    const d = this.wakeData, steps = Math.min(WAKE, Math.floor(this.wakeAcc / WAKE_STEP));
    if (steps > 0) {
      const px = d[0], pf = d[1];
      d.copyWithin(steps * 4, 0, (WAKE - steps) * 4);
      for (let i = 0; i < steps; i++) { const k = i / steps; d.set([x + (px - x) * k, foam + (pf - foam) * k, carve, 0], i * 4); }
      this.wakeAcc -= steps * WAKE_STEP;
    }
    d[0] = x; d[1] = foam; d[2] = carve;
    this.u.uWakeOff.value = -this.wakeAcc + WAKE_STEP; this.wakeTex.needsUpdate = true;
  }
  clearWake() { this.wakeData.fill(0); this.wakeAcc = 0; }
}
