import * as THREE from 'three';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { Quad, full } from '../sea/textures';
import { Adaptive, PRESETS, detectTier, type Tier } from './quality';

const GRADE = `
uniform sampler2D tC; uniform float uWet,uTime,uFade,uAspect,uExp,uRush,uShaft; uniform vec2 uSunUv; varying vec2 vUv;
float h(vec2 p){ vec3 q = fract(vec3(p.xyx)*.1031); q += dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
// Filmic curve with a long shoulder: sunlit foam and cloud keep their detail and bright blues do not turn purple
vec3 film(vec3 x){ mat3 A = mat3(.5972,.076,.0284,.3546,.9083,.1338,.0482,.0157,.8378), B = mat3(1.6047,-.1021,-.0033,-.5311,1.1081,-.0728,-.0737,-.006,1.0760); x = A*x; x = (x*(x+.0245786)-.000090537)/(x*(.983729*x+.4329510)+.238081); return clamp(B*x,0.,1.); }
void main(){
  vec2 c = vUv-.5, uv = vUv; float r = dot(c,c);
  if(uWet>.01){ for(int i=0;i<2;i++){ float k = i==0 ? 5. : 11.; vec2 g = vec2(vUv.x*uAspect,vUv.y)*k; float col = floor(g.x); g.y += uTime*.22*h(vec2(col,float(i)+1.))+h(vec2(col,3.)); vec2 id = floor(g), f = fract(g)-.5, o = vec2(h(id),h(id+7.))*.5-.25; float s = .09+.17*h(id+3.), d = length((f-o)*vec2(1.2,.95)); float m = smoothstep(s,s*.3,d)*step(h(id+11.),uWet*.6); uv -= (f-o)*m*1.4/k; } }
  vec2 ab = c*r*(.0035+.006*uRush); vec3 col = vec3(texture2D(tC,uv-ab).r, texture2D(tC,uv).g, texture2D(tC,uv+ab).b);
  if(uRush>.02){ vec3 b = col; float j = h(gl_FragCoord.xy+fract(uTime)*61.); for(int i=0;i<6;i++) b += texture2D(tC,uv-c*(float(i)+j)*.006*uRush*smoothstep(.06,.35,r)).rgb; col = b/7.; }
  if(uShaft>.01){ vec2 d = (uSunUv-uv)*.055; vec2 q = uv; float j = h(gl_FragCoord.xy+fract(uTime)*17.), w = 1.; vec3 s = vec3(0.); q += d*j; for(int i=0;i<14;i++){ vec3 t = texture2D(tC,q).rgb; s += max(min(t,vec3(12.))-2.2,0.)*w; w *= .88; q += d; } col += s*.0016*uShaft; }
  col *= uExp; col = film(col*1.5);
  float l = dot(col,vec3(.2126,.7152,.0722)); col = mix(vec3(l),col,1.08); col += (vec3(.0,.008,.022)*(1.-l)*(1.-l)+vec3(.02,.008,-.012)*l*l)*.7;
  col *= 1.-r*.52; col = mix(col, vec3(.8,.92,1.), uFade); gl_FragColor = vec4(max(col,0.),1.);
  #include <colorspace_fragment>
  gl_FragColor.rgb += (h(gl_FragCoord.xy+fract(uTime)*91.)-.5)*.016;
}`;

/** Renderer, HDR pipeline and resolution management */
export class View {
  readonly renderer: THREE.WebGLRenderer; readonly camera = new THREE.PerspectiveCamera(58, 1, 0.12, 12000); readonly adaptive = new Adaptive();
  tier: Tier; readonly auto: Tier; allowAdaptive = true; onTier: (t: Tier) => void = () => {}; skip = 0;
  private rt: THREE.WebGLRenderTarget | null = null; private bloom: UnrealBloomPass | null = null; private q = new Quad(); readonly u = { tC: { value: null as THREE.Texture | null }, uWet: { value: 0 }, uTime: { value: 0 }, uFade: { value: 0 }, uAspect: { value: 1 }, uExp: { value: 1 }, uRush: { value: 0 }, uShaft: { value: 0 }, uSunUv: { value: new THREE.Vector2() } }; private grade = full(GRADE, this.u);
  constructor(canvas: HTMLCanvasElement, private scene: THREE.Scene) {
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false }); r.toneMapping = THREE.NoToneMapping; r.shadowMap.type = THREE.PCFShadowMap; r.info.autoReset = false;
    this.auto = this.tier = detectTier(r.getContext() as WebGL2RenderingContext); addEventListener('resize', () => this.resize()); screen.orientation?.addEventListener?.('change', () => this.resize());
  }
  setTier(t: Tier) {
    this.tier = t; const p = PRESETS[t]; this.rt?.dispose(); this.bloom?.dispose(); this.renderer.shadowMap.enabled = p.shadow > 0;
    this.rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: p.msaa }); this.bloom = p.bloom ? new UnrealBloomPass(new THREE.Vector2(4, 4), 0.05, 0.6, 3) : null; this.adaptive.reset(); this.resize(); this.onTier(t);
  }
  resize() {
    if (!this.rt) return; const w = Math.max(1, innerWidth), h = Math.max(1, innerHeight), r = Math.min(devicePixelRatio || 1, PRESETS[this.tier].pixelRatio) * this.adaptive.scale;
    this.renderer.setPixelRatio(r); this.renderer.setSize(w, h, false); const c = this.renderer.domElement; this.rt.setSize(c.width, c.height); this.bloom?.setSize(c.width * 0.5, c.height * 0.5); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.u.uAspect.value = w / h;
  }
  get pointScale() { return this.renderer.domElement.height / (2 * Math.tan((this.camera.fov * Math.PI) / 360)); }
  measure(ms: number) { if (!this.allowAdaptive) return; if (this.adaptive.update(ms)) { this.resize(); return; } const lower = ({ ultra: 'high', high: 'medium', medium: 'low' } as Partial<Record<Tier, Tier>>)[this.tier]; if (this.adaptive.stuck && lower) this.setTier(lower); }
  render() {
    const r = this.renderer, t = this.rt!; r.info.reset(); r.setRenderTarget(t); r.clear(); r.render(this.scene, this.camera);
    if (this.bloom) { r.autoClear = false; (this.bloom as unknown as { render(a: THREE.WebGLRenderer, b: null, c: THREE.WebGLRenderTarget, d: number, e: boolean): void }).render(r, null, t, 0, false); r.autoClear = true; }
    this.u.tC.value = t.texture; this.q.run(r, this.grade, null);
  }
}
