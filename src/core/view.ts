import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { Adaptive, PRESETS, detectTier, type Tier } from './quality';

const GRADE = {
  uniforms: { tDiffuse: { value: null }, uRush: { value: 0 }, uHurt: { value: 0 }, uWet: { value: 0 }, uTime: { value: 0 }, uFade: { value: 0 }, uAspect: { value: 1.7 }, uExposure: { value: 1 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy,0.,1.); }`,
  fragmentShader: `
uniform sampler2D tDiffuse; uniform float uRush,uHurt,uWet,uTime,uFade,uAspect,uExposure; varying vec2 vUv;
float h(vec2 p){ return fract(sin(dot(p,vec2(12.98,78.23)))*43758.5); }
vec3 aces(vec3 x){ x*=.62; return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
void main(){
  vec2 c = vUv-.5; float r = dot(c,c);
  vec2 uv = vUv;
  if(uWet>0.){ // droplets sliding down the lens
    vec2 g = vec2(vUv.x*uAspect,vUv.y)*7.; g.y += uTime*.35*h(vec2(floor(g.x),1.)); vec2 id = floor(g), f = fract(g)-.5;
    vec2 o = vec2(h(id),h(id+7.))*.6-.3; float d = length((f-o)*vec2(1.3,1.)); float s = .08+.2*h(id+3.);
    float m = smoothstep(s,s*.35,d)*step(.45,h(id+11.))*uWet; uv -= (f-o)*m*.09;
  }
  float ab = r*(.004+.016*uRush+.02*uHurt);
  vec3 col = vec3(texture2D(tDiffuse,uv-c*ab).r, texture2D(tDiffuse,uv).g, texture2D(tDiffuse,uv+c*ab).b);
  if(uRush>.02){ vec3 b = col; float j = h(vUv*91.+uTime); for(int i=0;i<8;i++) b += texture2D(tDiffuse, uv-c*(float(i)+j)*.0125*uRush*smoothstep(.02,.3,r)).rgb; col = mix(col,b/9.,.9); }
  col = aces(col*uExposure);
  col = mix(vec3(dot(col,vec3(.3,.59,.11))), col, 1.12);
  col = mix(col, smoothstep(0.,1.,col), .22);
  col *= 1.-r*(.75+.7*uHurt);
  col = mix(col, vec3(.55,.02,.02), uHurt*smoothstep(.12,.5,r)*.5);
  col = mix(col, vec3(.86,.96,.98), uFade);
  gl_FragColor = vec4(col,1.);
  #include <colorspace_fragment>
  gl_FragColor.rgb += (h(vUv+fract(uTime))-.5)*.022;
}`,
};

/** Renderer, post-processing and resolution management. */
export class View {
  readonly renderer: THREE.WebGLRenderer;
  readonly camera = new THREE.PerspectiveCamera(68, 1, 0.25, 6000);
  private composer!: EffectComposer; private bloom!: UnrealBloomPass;
  readonly grade = new ShaderPass(GRADE);
  readonly adaptive = new Adaptive();
  tier: Tier; readonly auto: Tier; allowAdaptive = true;
  onTier: (t: Tier) => void = () => {};
  constructor(canvas: HTMLCanvasElement, private scene: THREE.Scene) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.toneMappingExposure = 1;
    this.auto = this.tier = detectTier(this.renderer.getContext() as WebGL2RenderingContext);
    addEventListener('resize', () => this.resize()); screen.orientation?.addEventListener?.('change', () => this.resize());
  }
  setTier(t: Tier) {
    this.tier = t; const p = PRESETS[t]; this.composer?.dispose(); this.bloom?.dispose();
    this.composer = new EffectComposer(this.renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: p.msaa }));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.36, 0.5, 0.95);
    this.composer.addPass(new RenderPass(this.scene, this.camera)); this.composer.addPass(this.bloom); this.composer.addPass(this.grade);
    this.adaptive.reset(); this.resize(); this.onTier(t);
  }
  resize() {
    const w = Math.max(1, innerWidth), h = Math.max(1, innerHeight), p = PRESETS[this.tier];
    const r = Math.min(devicePixelRatio || 1, p.pixelRatio) * this.adaptive.scale;
    this.renderer.setPixelRatio(r); this.renderer.setSize(w, h, false); this.composer.setPixelRatio(r); this.composer.setSize(w, h);
    this.bloom.setSize(w * r * 0.5, h * r * 0.5);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.grade.uniforms.uAspect.value = w / h;
  }
  /** Pixels per metre at 1 m, for particle sizes */
  get pointScale() { return this.renderer.domElement.height / (2 * Math.tan((this.camera.fov * Math.PI) / 360)); }
  set exposure(e: number) { this.grade.uniforms.uExposure.value = e; this.renderer.toneMappingExposure = e; }
  /** Number of upcoming render calls to ignore, used when one frame needs several physics steps */
  skip = 0;
  measure(ms: number) {
    if (!this.allowAdaptive) return; if (this.adaptive.update(ms)) { this.resize(); return; }
    const lower = ({ ultra: 'high', high: 'medium', medium: 'low' } as Partial<Record<Tier, Tier>>)[this.tier]; if (this.adaptive.stuck && lower) this.setTier(lower);
  }
  render() {
    if (this.skip > 0) { this.skip--; return; }
    if (PRESETS[this.tier].post) { this.renderer.toneMapping = THREE.NoToneMapping; this.composer.render(); }
    else { this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.setRenderTarget(null); this.renderer.render(this.scene, this.camera); }
  }
}
