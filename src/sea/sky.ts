import * as THREE from 'three';
import { Quad, cloudNoise, full } from './textures';

/** Reading the baked sky. The map covers the upper half only, with extra resolution near the horizon. */
export const SKY_GLSL = `
uniform sampler2D tSky0, tSky1; uniform float uSkyMix; uniform vec3 uSun, uSunCol, uAmb;
vec2 skyUv(vec3 d){ return vec2(atan(d.x,-d.z)*.1591549+.5, sqrt(clamp(asin(clamp(d.y,0.,1.))*.6366198,0.,1.))*.985+.0075); }
vec4 sky(vec3 d, float lod){ vec2 u = skyUv(d); return mix(textureLod(tSky0,u,lod), textureLod(tSky1,u,lod), uSkyMix); }
vec3 haze(vec3 v){ return sky(normalize(vec3(v.x,.012,v.z)),2.5).rgb; }
float airAt(float d){ return 1.-exp(-d*.00011-pow(d*.00026,2.)); }`;

const BAKE = `
precision highp sampler3D; varying vec2 vUv; uniform sampler3D tN; uniform vec3 uSun; uniform float uSeed, uCover; uniform vec3 uTone;
const float RE = 6371e3; const vec3 BR = vec3(5.6e-6,13.2e-6,32.5e-6), OZ = vec3(.65e-6,1.881e-6,.085e-6); const float BM = 1.7e-6;
vec2 shell(vec3 o, vec3 d, float r){ float b = dot(o,d), c = dot(o,o)-r*r, h = b*b-c; if(h<0.) return vec2(1e9,-1e9); h = sqrt(h); return vec2(-b-h,-b+h); }
vec3 dens(float h){ return vec3(exp(-h/8000.), exp(-h/1300.), max(0.,1.-abs(h-25000.)/15000.)); }
vec3 trans(vec3 o, vec3 d){ float t = shell(o,d,RE+9e4).y/8.; vec3 s = vec3(0.); for(int i=0;i<8;i++) s += dens(max(0.,length(o+d*t*(float(i)+.5))-RE))*t; return exp(-(BR*s.x+BM*1.1*s.y+OZ*s.z)); }
float hg(float c, float g){ float q = 1.+g*g-2.*g*c; return (1.-g*g)/(12.566*pow(q,1.5)); }
vec3 air(vec3 o, vec3 d, float maxT, out vec3 T){ float t1 = min(shell(o,d,RE+9e4).y,maxT), c = dot(d,uSun); vec3 s = vec3(0.), R = vec3(0.), M = vec3(0.); float prev = 0.;
  for(int i=0;i<22;i++){ float k = (float(i)+1.)/22., t = t1*k*k, dt = t-prev; vec3 p = o+d*(prev+dt*.5); prev = t; vec3 q = dens(max(0.,length(p)-RE))*dt; s += q; vec3 a = exp(-(BR*s.x+BM*1.1*s.y+OZ*s.z))*trans(p,uSun); R += a*q.x; M += a*q.y; }
  T = exp(-(BR*s.x+BM*1.1*s.y+OZ*s.z)); vec3 L = 21.*(R*BR*.0596831*(1.+c*c)+M*BM*(hg(c,.78)*.85+hg(c,.2)*.15));
  // light that has bounced more than once keeps shadowed air from going black
  return L+21.*R*BR*.022*vec3(.8,.95,1.1); }
float cover(vec2 p){ return texture(tN,vec3(p*1.7e-5+uSeed,.31+uSeed)).r*.62+texture(tN,vec3(p*5.1e-5-uSeed,.77)).r*.38; }
float cloud(vec3 p, float h, bool fine){ float k = (h-900.)/2300.; if(k<0.||k>1.) return 0.; float c = smoothstep(.62-uCover*.3,.86-uCover*.24,cover(p.xz)); if(c<=0.) return 0.;
  float shape = texture(tN,p*vec3(1.6e-4,2.3e-4,1.6e-4)+uSeed).r, prof = smoothstep(0.,.07,k)*(1.-smoothstep(.12+.8*c,.32+.75*c,k)); float d = shape-(1.-c*prof*.82); if(d<=0.) return 0.;
  if(fine){ d -= texture(tN,p*9.1e-4+uSeed).g*.19*(1.-d); d -= texture(tN,p*2.9e-3).g*.07; } return clamp(d*3.4,0.,1.); }
void main(){
  float el = pow((vUv.y-.0075)/.985,2.)*1.570796, az = (vUv.x-.5)*6.2831853; el = max(el,.0002);
  vec3 d = vec3(sin(az)*cos(el), sin(el), -cos(az)*cos(el)), o = vec3(0.,RE+3.,0.), T; vec3 col = air(o,d,1e9,T); float clear = 1.; float c = dot(d,uSun);
  vec3 sunHi = trans(vec3(0.,RE+2000.,0.),uSun)*21., amb = air(o,normalize(vec3(.3,1.,.2)),1e9,T)*3.2+air(o,normalize(vec3(uSun.x,.25,uSun.z)),1e9,T)*.35;
  // high, wind-combed cirrus
  { float t = shell(o,d,RE+8500.).y; vec3 p = o+d*t; vec2 q = p.xz*mat2(.8,.6,-.6,.8); float n = texture(tN,vec3(q*vec2(9e-6,4.2e-5)+uSeed,.5)).r*.6+texture(tN,vec3(q*vec2(3.3e-5,1.5e-4),.2+uSeed)).r*.3+texture(tN,vec3(q*vec2(9e-5,4.4e-4),.8)).g*.16; float a = smoothstep(.56,.86,n)*.5*exp(-t/9e4); col = mix(col, sunHi*(.035+.32*hg(c,.72)+.02)+amb*.22, a); clear *= 1.-a*.6; }
  // cumulus
  float t0 = shell(o,d,RE+900.).y, t1 = shell(o,d,RE+3200.).y; if(t0<9e4){
    t1 = min(t1,t0+2.6e4); float n = 72., dt = (t1-t0)/n, j = fract(sin(dot(vUv,vec2(12.9898,78.233)))*43758.5), Tr = 1., tc = 0., w = 0.; vec3 L = vec3(0.); float ph = mix(hg(c,.8)*.9, hg(c,-.12), .55)+hg(c,.95)*.05;
    for(float i=0.;i<n;i++){ float t = t0+(i+j)*dt; vec3 p = o+d*t; float h = length(p)-RE; float q = cloud(p,h,true); if(q<=0.) continue;
      float od = 0.; float st = 70.; for(int s=0;s<6;s++){ vec3 lp = p+uSun*st; od += cloud(lp,length(lp)-RE,false)*st*.62; st *= 1.75; }
      float ext = q*.016, k = (h-900.)/2300.; float powder = 1.-exp(-q*7.); vec3 li = sunHi*ph*(exp(-od*.016)+.42*exp(-od*.0042)+.16*exp(-od*.0011))*2.7*mix(.55,1.,powder)+amb*(.10+.22*k);
      float a = 1.-exp(-ext*dt); L += Tr*a*li; tc += Tr*a*t; w += Tr*a; Tr *= 1.-a; if(Tr<.01) break; }
    if(w>0.){ tc /= w; float fade = exp(-tc/42000.); float A = (1.-Tr); vec3 cc = L/max(A,1e-4); col = mix(col, mix(col,cc,fade), A*smoothstep(9e4,5e4,t0)); clear *= mix(1.,Tr,fade); }
  }
  gl_FragColor = vec4(min(col*uTone,vec3(60.)), clear);
}`;

/** Atmosphere and volumetric clouds, baked in slices so a new sky can form over many frames, then cross-faded in. */
export class Sky {
  readonly u: Record<string, THREE.IUniform>; readonly mesh: THREE.Mesh; private rt: THREE.WebGLRenderTarget[] = []; private mat: THREE.ShaderMaterial; private q = new Quad();
  private front = 0; private slice = -1; private slices = 48; private fade = 1; private next = new THREE.Vector3(); private from = { sun: new THREE.Vector3(), col: new THREE.Color(), amb: new THREE.Color() }; private to = { sun: new THREE.Vector3(), col: new THREE.Color(), amb: new THREE.Color() };
  private pm: THREE.PMREMGenerator; private env: THREE.WebGLRenderTarget | null = null; private envScene = new THREE.Scene(); readonly light = new THREE.DirectionalLight(0xffffff, 3);
  constructor(private r: THREE.WebGLRenderer, private scene: THREE.Scene, width: number) {
    this.mat = full(BAKE, { tN: { value: cloudNoise() }, uSun: { value: new THREE.Vector3() }, uSeed: { value: 0.13 }, uCover: { value: 0.5 }, uTone: { value: new THREE.Color(1.01, 0.965, 1.05) } });
    this.u = { tSky0: { value: null }, tSky1: { value: null }, uSkyMix: { value: 0 }, uSun: { value: new THREE.Vector3(-0.4, 0.25, -0.88).normalize() }, uSunCol: { value: new THREE.Color() }, uAmb: { value: new THREE.Color() } };
    this.setSize(width);
    const vertexShader = `varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); gl_Position = p.xyww; }`;
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: this.u, vertexShader, fragmentShader: SKY_GLSL + `varying vec3 vD; void main(){ vec3 d = normalize(vD); vec4 s = sky(vec3(d.x,max(d.y,.0005),d.z),0.); float c = dot(d,uSun);
  float disc = smoothstep(.99988,.99994,c)+.02*exp((c-1.)*5000.)+.0022*exp((c-1.)*320.); gl_FragColor = vec4(s.rgb+uSunCol*disc*34.*s.a*s.a*step(0.,d.y),1.); }` })); this.mesh.frustumCulled = false; this.mesh.renderOrder = -10;
    this.pm = new THREE.PMREMGenerator(r); this.envScene.add(new THREE.Mesh(this.mesh.geometry, new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: this.u, vertexShader: `varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`, fragmentShader: SKY_GLSL + `varying vec3 vD; void main(){ vec3 d = normalize(vD); vec3 up = min(sky(vec3(d.x,abs(d.y),d.z),2.).rgb,vec3(4.)); gl_FragColor = vec4(d.y>0. ? up : up*.12+vec3(.0,.028,.06)*uAmb.b*2.5, 1.); }` })));
    scene.add(this.mesh, this.light, this.light.target);
  }
  private last: [THREE.Vector3, number, number] | null = null;
  /** Rebakes the current sky when the quality setting asks for another resolution */
  resize(w: number) { if (this.rt[0].width === w || !this.last) return; this.setSize(w); this.set(...this.last); }
  private setSize(w: number) { for (const t of this.rt) t.dispose(); this.rt = [0, 1].map(() => new THREE.WebGLRenderTarget(w, w * 0.375, { type: THREE.HalfFloatType, wrapS: THREE.RepeatWrapping, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, depthBuffer: false })); this.u.tSky0.value = this.rt[0].texture; this.u.tSky1.value = this.rt[1].texture; }
  static direction(elevation: number, azimuth: number) { const e = (elevation * Math.PI) / 180, a = (azimuth * Math.PI) / 180; return new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)); }
  private lightFor(sun: THREE.Vector3, o: Sky['to']) { // sunlight reddens as its path through the air lengthens
    const el = Math.max(0.005, sun.y), m = 1 / (el + 0.15 * Math.pow((Math.asin(el) * 180) / Math.PI + 3.885, -1.253)), t = (k: number) => Math.exp(-k * m); o.sun.copy(sun); o.col.setRGB(t(0.062), t(0.125), t(0.268)).multiplyScalar(Math.min(1, el * 9)); o.amb.setRGB(0.14, 0.22, 0.36).multiplyScalar(0.35 + 1.5 * Math.sqrt(el)).add(new THREE.Color(0.09, 0.05, 0.03).multiplyScalar(1 - Math.min(1, el * 2.5)));
  }
  /** Immediate sky, used at load */
  set(sun: THREE.Vector3, cover: number, seed: number) { this.begin(sun, cover, seed); while (this.slice >= 0) this.bake(); this.fade = 1; this.apply(1); this.finishEnv(); }
  /** Starts forming the next sky in the background */
  begin(sun: THREE.Vector3, cover: number, seed: number) { this.last = [sun, cover, seed]; this.next.copy(sun); this.mat.uniforms.uSun.value.copy(sun); this.mat.uniforms.uCover.value = cover; this.mat.uniforms.uSeed.value = seed; this.slice = 0; }
  get busy() { return this.slice >= 0 || this.fade < 1; }
  private bake() {
    const t = this.rt[1 - this.front], w = t.width / this.slices; t.scissorTest = true; t.scissor.set(Math.floor(this.slice * w), 0, Math.ceil(w) + 1, t.height); t.texture.generateMipmaps = this.slice === this.slices - 1; this.q.run(this.r, this.mat, t); t.scissorTest = false;
    if (++this.slice >= this.slices) { this.slice = -1; this.fade = 0; this.from.sun.copy(this.to.sun); this.from.col.copy(this.to.col); this.from.amb.copy(this.to.amb); this.lightFor(this.next, this.to); if (this.from.sun.lengthSq() === 0) { this.from.sun.copy(this.to.sun); this.from.col.copy(this.to.col); this.from.amb.copy(this.to.amb); } this.front = 1 - this.front; }
  }
  private apply(k: number) { const u = this.u; u.uSkyMix.value = this.front ? k : 1 - k; (u.uSun.value as THREE.Vector3).lerpVectors(this.from.sun, this.to.sun, k).normalize(); (u.uSunCol.value as THREE.Color).lerpColors(this.from.col, this.to.col, k); (u.uAmb.value as THREE.Color).lerpColors(this.from.amb, this.to.amb, k); this.light.position.copy(u.uSun.value).multiplyScalar(50); this.light.color.copy(u.uSunCol.value); this.light.intensity = 21; }
  private finishEnv() { const e = this.pm.fromScene(this.envScene, 0, 0.1, 100); this.scene.environment = e.texture; this.env?.dispose(); this.env = e; }
  update(dt: number) { if (this.slice >= 0) this.bake(); else if (this.fade < 1) { this.fade = Math.min(1, this.fade + dt / 14); this.apply(this.fade * this.fade * (3 - 2 * this.fade)); if (this.fade === 1) this.finishEnv(); } }
}
