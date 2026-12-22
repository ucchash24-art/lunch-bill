import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

const V = `varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`;
/** HDR scene, then bloom, speed blur, shift distortion, tone curve and grade in one final pass. */
export class Post {
  readonly scene: THREE.WebGLRenderTarget; private chain: THREE.WebGLRenderTarget[] = []; private down: FullScreenQuad; private up: FullScreenQuad; private out: FullScreenQuad; private levels = 6;
  readonly u = { tScene: { value: null as THREE.Texture | null }, tBloom: { value: null as THREE.Texture | null }, tStreak: { value: null as THREE.Texture | null }, uBlur: { value: 0 }, uChroma: { value: 0 }, uShock: { value: 0 }, uShockOn: { value: 0 }, uCentre: { value: new THREE.Vector2(0.5, 0.55) }, uCar: { value: new THREE.Vector2(0.5, 0.35) }, uDay: { value: 1 }, uTime: { value: 0 }, uAspect: { value: 1.7 }, uExposure: { value: 1 }, uBloom: { value: 1 }, uFade: { value: 0 }, uHurt: { value: 0 }, uCops: { value: new THREE.Vector2() }, uDull: { value: 0 }, uTaps: { value: 10 } };
  constructor(samples: number) {
    this.scene = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples }); for (let i = 0; i < this.levels; i++) this.chain.push(new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false }));
    const common = { t: { value: null }, px: { value: new THREE.Vector2() } }, noDepth = { depthTest: false, depthWrite: false };
    this.down = new FullScreenQuad(new THREE.ShaderMaterial({ ...noDepth, uniforms: { ...common, first: { value: 0 } }, vertexShader: V, fragmentShader: `uniform sampler2D t;uniform vec2 px;uniform float first;varying vec2 vUv;vec3 s(vec2 o){vec3 c=min(texture2D(t,vUv+o*px).rgb,vec3(14.));if(first>.5){float l=max(c.r,max(c.g,c.b));c*=smoothstep(.55,1.7,l);c/=1.+l*.06;}return c;}void main(){vec3 c=s(vec2(0.))*.25+(s(vec2(-1.,-1.))+s(vec2(1.,-1.))+s(vec2(-1.,1.))+s(vec2(1.,1.)))*.125+(s(vec2(-2.,0.))+s(vec2(2.,0.))+s(vec2(0.,-2.))+s(vec2(0.,2.)))*.0625;gl_FragColor=vec4(c,1.);}` }));
    this.up = new FullScreenQuad(new THREE.ShaderMaterial({ ...noDepth, blending: THREE.AdditiveBlending, transparent: true, uniforms: { t: { value: null }, px: { value: new THREE.Vector2() }, k: { value: 1 } }, vertexShader: V, fragmentShader: `uniform sampler2D t;uniform vec2 px;uniform float k;varying vec2 vUv;void main(){vec3 c=texture2D(t,vUv).rgb*4.;for(int i=0;i<4;i++){float a=float(i)*1.5708;vec2 d=vec2(cos(a),sin(a));c+=texture2D(t,vUv+d*px).rgb*2.;c+=texture2D(t,vUv+vec2(d.x-d.y,d.x+d.y)*px).rgb;}gl_FragColor=vec4(c/16.*k,1.);}` }));
    this.out = new FullScreenQuad(new THREE.ShaderMaterial({ ...noDepth, uniforms: this.u, vertexShader: V, fragmentShader: /* glsl */ `
uniform sampler2D tScene,tBloom,tStreak;uniform float uBlur,uChroma,uShock,uShockOn,uDay,uTime,uAspect,uExposure,uBloom,uFade,uHurt,uDull,uTaps;uniform vec2 uCentre,uCar,uCops;varying vec2 vUv;
float h(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec3 aces(vec3 x){const mat3 a=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777),b=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602);x=a*x;x=(x*(x+.0245786)-.000090537)/(x*(.983729*x+.4329510)+.238081);return clamp(b*x,0.,1.);}
void main(){vec2 uv=vUv;vec2 d=(uv-uCar)*vec2(uAspect,1.);float r=length(d);
  float ring=exp(-pow((r-uShock)*9.,2.))*uShockOn;uv-=normalize(d+1e-5)*ring*.075/vec2(uAspect,1.);
  vec2 c=uv-uCentre;float edge=dot(c*vec2(uAspect*.75,1.),c*vec2(uAspect*.75,1.));vec2 q=(uv-uCar)*vec2(uAspect,1.);float keep=smoothstep(.10,.42,length(q*vec2(.85,1.25)));
  float amt=uBlur*edge*keep;float ca=(uChroma*edge+ring*.35)*.03;vec3 s=vec3(0.);float j=h(gl_FragCoord.xy+fract(uTime)*61.),w=0.;
  int n=int(uTaps);for(int i=0;i<16;i++){if(i>=n)break;float k=(float(i)+j)/uTaps;vec2 o=c*(1.-k*amt)+uCentre;s+=vec3(texture2D(tScene,o+c*ca).r,texture2D(tScene,o).g,texture2D(tScene,o-c*ca).b);w+=1.;}
  s/=w;s+=texture2D(tBloom,uv).rgb*uBloom;
  // Anamorphic streaks: bright points smear sideways, as they do through a cinema lens.
  vec3 fl=vec3(0.);for(int i=1;i<9;i++){float f=float(i)-.5+j*.5,o=f*.021;fl+=(texture2D(tStreak,uv+vec2(o,0.)).rgb+texture2D(tStreak,uv-vec2(o,0.)).rgb)*exp(-f*.42);}s+=max(fl-.35,0.)*mix(vec3(.040,.052,.080),vec3(.030,.018,.010),uDay);
  float l=dot(s,vec3(.25,.6,.15));s=mix(s,vec3(l),uDull*.75);
  s*=uExposure;s=aces(s*1.15);
  // Print grade. Day: amber highlights over teal shadows. Night: blue-violet shadows, warm practicals kept clean.
  float lum=dot(s,vec3(.3,.6,.1));vec3 a=mix(s*vec3(.86,.97,1.22)+vec3(.0,.004,.018),s*vec3(1.05,1.,.97),smoothstep(.02,.55,lum));vec3 b=mix(s*vec3(.86,1.0,1.12)+vec3(.0,.005,.012),s*vec3(1.07,1.,.90),smoothstep(.05,.62,lum));s=mix(a,b,uDay);
  lum=dot(s,vec3(.3,.6,.1));s=mix(vec3(lum),s,mix(1.16,1.10,uDay));s=mix(s,s*s*(3.-2.*s),.28);
  float vig=1.-dot((vUv-.5)*vec2(1.05,1.),(vUv-.5)*vec2(1.05,1.))*1.05;s*=mix(1.,vig,.85);
  float side=smoothstep(.34,.0,vUv.x)*smoothstep(.75,.0,vUv.y),sideR=smoothstep(.66,1.,vUv.x)*smoothstep(.75,.0,vUv.y);s+=vec3(.75,.02,.05)*side*uCops.x+vec3(.04,.12,.95)*sideR*uCops.y;
  s+=vec3(.75,.05,.02)*uHurt*smoothstep(.15,.75,length(vUv-.5));
  s=pow(max(s,0.),vec3(1./2.2));s+=(h(gl_FragCoord.xy+fract(uTime*7.)*97.)-.5)*.022;gl_FragColor=vec4(s*(1.-uFade),1.);}` }));
  }
  resize(w: number, h: number) { this.scene.setSize(w, h); let a = w >> 1, b = h >> 1; for (const t of this.chain) { t.setSize(Math.max(2, a), Math.max(2, b)); a >>= 1; b >>= 1; } this.u.uAspect.value = w / h; }
  render(gl: THREE.WebGLRenderer) {
    const set = (q: FullScreenQuad, src: THREE.WebGLRenderTarget) => { const u = (q.material as THREE.ShaderMaterial).uniforms; u.t.value = src.texture; u.px.value.set(1 / src.width, 1 / src.height); return u; };
    const auto = gl.autoClear; gl.autoClear = false; let prev = this.scene; this.chain.forEach((t, i) => { set(this.down, prev).first.value = i ? 0 : 1; gl.setRenderTarget(t); this.down.render(gl); prev = t; });
    for (let i = this.levels - 1; i > 0; i--) { set(this.up, this.chain[i]).k.value = 0.9; gl.setRenderTarget(this.chain[i - 1]); this.up.render(gl); }
    this.u.tScene.value = this.scene.texture; this.u.tBloom.value = this.chain[0].texture; this.u.tStreak.value = this.chain[2].texture; gl.setRenderTarget(null); this.out.render(gl); gl.autoClear = auto;
  }
}
