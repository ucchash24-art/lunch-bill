import * as THREE from 'three';
import { ENV_GLSL, type Env } from './env';
import { WATER_GLSL } from './ocean';

/** Cross-section of a breaking wave: (inward offset, height), both in units of wave height. */
const PROFILE: [number, number][] = [
  [1.15, -0.1], [0.82, -0.02], [0.52, 0.06], [0.28, 0.19], [0.11, 0.37], [0.02, 0.57], [0.01, 0.75], [0.07, 0.9], [0.2, 0.99], [0.36, 1.0], [0.49, 0.93], [0.57, 0.81], [0.6, 0.68],
];

export function wallMaterial(env: Env, extra: Record<string, THREE.IUniform>, vertex: string) {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: { ...env.u, uHole: { value: new THREE.Vector4() }, uFoot: { value: 0 }, ...extra },
    vertexShader: ENV_GLSL + `varying vec3 vP; varying vec2 vUv2; varying float vLip;` + vertex,
    fragmentShader: ENV_GLSL + WATER_GLSL + `
varying vec3 vP; varying vec2 vUv2; varying float vLip;
uniform float uAlpha; uniform vec4 uHole; uniform float uFoot;
void main(){
  float tear = 0.;
  if(uFoot>0.){ float ft = vLip-uFoot*(texture2D(uTex, vP.xz*.07).a*.7+texture2D(uTex, vP.xz*.31).a*.45); if(ft<0.) discard; tear = smoothstep(.1,0.,ft)*.8; }
  if(uHole.w>.5){
    float hd = length((vP.xy-uHole.xy)*vec2(1.,1.15))+(texture2D(uTex, vP.xy*.06).a-.5)*uHole.z*1.1+(texture2D(uTex, vP.xy*.21).a-.5)*1.6;
    if(hd<uHole.z) discard; tear += smoothstep(uHole.z+2.6,uHole.z,hd);
    if(distance(cameraPosition,vP)<1.2+5.5*texture2D(uTex, vP.xy*.045+3.).a) discard;
  }
  vec3 n = normalize(cross(dFdx(vP),dFdy(vP)));
  if(dot(n,cameraPosition-vP)<0.) n = -n;
  // water is dragged up the face and thrown over the lip
  vec2 q = vUv2; float t = uTime;
  vec4 a = texture2D(uTex, vec2(q.x*.022, q.y*.012-t*.17)), b = texture2D(uTex, vec2(q.x*.07+a.a*.1, q.y*.022-t*.42)), e = texture2D(uTex, q*.011+vec2(0.,-t*.05));
  n = normalize(n + vec3((a.g-.5)+(b.g-.5)*.8, (a.b-.5)*.35, (b.b-.5)*.6)*.95);
  float streak = smoothstep(.42,.95,a.r*.7+b.r*.6);
  float foam = streak*(.16+.5*smoothstep(.35,.95,vLip))*smoothstep(.3,.62,e.a+vLip*.25);
  vec4 g = texture2D(uTex, vec2(q.x*.05, q.y*.035+t*.33)), g2 = texture2D(uTex, vec2(q.x*.13, q.y*.07+t*.6));
  float lipF = smoothstep(.62,1.,vLip+(b.a-.5)*.5+(a.a-.5)*.45);
  foam += lipF*(.3+.95*smoothstep(.15,.8,g.r+g2.r*.6));               // broken lip
  foam += smoothstep(.2,.0,vLip+(b.a-.5)*.22)*(.35+.75*a.r+.3*b.r);     // boiling base
  foam += tear*(.5+a.r);
  float thin = .12+.95*smoothstep(.22,.8,vLip)+(a.a-.5)*.5;
  vec3 c = shadeWater(vP, n, thin, foam, cameraPosition);
  c *= .5+.5*smoothstep(-.1,.45,vLip);
  c *= mix(1., .55+.75*smoothstep(.25,.75,g.a*.6+g2.a*.4), lipF);
  gl_FragColor = vec4(applyFog(c,vP,cameraPosition), uAlpha);
  finish
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  });
}

/** Horseshoe-shaped tsunami. Its flanks run ahead of the player so it stays in view from behind. */
export class Tsunami {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  readonly u = {
    uGap: { value: 120 }, uHeight: { value: 52 }, uHalf: { value: 78 }, uAlpha: { value: 1 }, uReach: { value: 460 },
    uProf: { value: PROFILE.map(p => new THREE.Vector2(...p)) },
  };
  /** 0 = held off, 1 = on top of the player */
  threat = 0.1;
  private shown = 0.1;

  constructor(env: Env) {
    const mat = wallMaterial(env, this.u, `
uniform float uGap,uHeight,uHalf,uReach; uniform vec2 uProf[${PROFILE.length}];
vec2 prof(float v){
  float f = clamp(v,0.,.9999)*${(PROFILE.length - 1).toFixed(1)}; int i = int(f); float t = fract(f);
  vec2 p0=uProf[max(i-1,0)],p1=uProf[i],p2=uProf[i+1],p3=uProf[min(i+2,${PROFILE.length - 1})];
  return .5*((2.*p1)+(-p0+p2)*t+(2.*p0-5.*p1+4.*p2-p3)*t*t+(-p0+3.*p1-3.*p2+p3)*t*t*t);
}
vec2 path(float u){ float a=abs(u); return vec2(sign(u)*uHalf*(tanh(a*3.4)+a*a*1.25), uGap-uReach*pow(a,2.1)); }
void main(){
  float u = position.x*2., v = position.y+.5, a = abs(u);
  vec2 c = path(u), tg = normalize(path(u+.004)-path(u-.004));
  vec2 inward = vec2(tg.y,-tg.x);
  float arc = u*uReach*1.25, wob = texture2D(uTex, vec2(arc*.0021+.3, uTime*.013)).a-.5, wob2 = texture2D(uTex, vec2(arc*.009, uTime*.05)).a-.5;
  float H = uHeight*(1.-.74*pow(a,1.5))*(1.+wob*.75);
  vec2 q = prof(v)*vec2(1.+wob2*.7*smoothstep(.55,1.,v), 1.+wob2*.16*smoothstep(.5,1.,v));
  // keep the concave base from folding through itself when the horseshoe tightens
  vec2 xz = c+inward*q.x*min(H, uHalf*.6+a*a*75.);
  vP = vec3(xz.x, q.y*H, xz.y); vUv2 = vec2(arc, v*H*2.); vLip = v;
  gl_Position = projectionMatrix*viewMatrix*vec4(vP,1.);
}`);
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 260, 40), mat);
    this.mesh.frustumCulled = false;
  }
  update(dt: number) {
    this.shown += (this.threat - this.shown) * (1 - Math.exp(-dt * 1.6));
    const t = this.shown;
    this.u.uGap.value = 112 - 60 * t; this.u.uHalf.value = 74 - 30 * t; this.u.uHeight.value = 64 + 16 * t;
  }
  snap() { this.shown = this.threat; this.update(0); }
  get gap() { return this.u.uGap.value; }
  get height() { return this.u.uHeight.value; }
}

/** A tube of water the player rides through. */
export class Barrel {
  static readonly R = 11; static readonly LEN = 460;
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  /** z of the mouth; the tube runs from here towards -z */
  mouth = 9999; active = false; side = 1;
  private u = { uMouth: { value: 0 }, uSide: { value: 1 }, uAlpha: { value: 1 } };
  constructor(env: Env) {
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 150, 40), wallMaterial(env, this.u, `
uniform float uMouth,uSide;
void main(){
  float s = position.x+.5, v = position.y+.5, L = ${Barrel.LEN.toFixed(1)};
  float along = s*L, ends = smoothstep(0.,.14,s)*smoothstep(1.,.9,s);
  float wob = texture2D(uTex, vec2(along*.006, uTime*.05)).a-.5, wob2 = texture2D(uTex, vec2(along*.02+.4, uTime*.12)).a-.5;
  float R = ${Barrel.R.toFixed(1)}*(1.+wob*.35)+(1.-ends)*7.;
  // from under the board, up one wall, over the top and down to the lip
  float sweep = mix(2.6, 4.35+wob2*.8, ends);
  float an = -1.5708+(-.25+v*sweep);
  vP = vec3(uSide*cos(an)*R*1.12, sin(an)*R+R-1.1-(1.-ends)*3.*(1.-v), uMouth-along);
  vUv2 = vec2(along, v*55.); vLip = .22+v*.72;
  gl_Position = projectionMatrix*viewMatrix*vec4(vP,1.);
}`));
    this.mesh.frustumCulled = false; this.mesh.visible = false;
  }
  start(z: number, side: number) { this.mouth = z; this.side = side; this.active = true; this.mesh.visible = true; }
  stop() { this.active = false; this.mesh.visible = false; this.mouth = 9999; }
  update(moved: number) {
    if (!this.active) return;
    this.mouth += moved; if (this.mouth - Barrel.LEN > 40) this.stop();
    this.u.uMouth.value = this.mouth; this.u.uSide.value = this.side;
  }
  /** 0 outside, 1 fully inside, at the player's position */
  get inside() {
    if (!this.active) return 0;
    const s = this.mouth / Barrel.LEN; if (s <= 0 || s >= 1) return 0;
    return Math.min(1, s / 0.1, (1 - s) / 0.1);
  }
  /** Extra height from riding up the curved wall */
  wall(x: number) {
    const k = this.inside; if (k === 0 || x * this.side < 0) return 0;
    const r = Barrel.R * 1.12, a = Math.min(Math.abs(x) / r, 0.93);
    return (Barrel.R - Math.sqrt(1 - a * a) * Barrel.R) * k;
  }
}
