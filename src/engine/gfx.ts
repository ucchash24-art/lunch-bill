/** Renderer, HDR post chain, quality tiers and adaptive resolution. Knows nothing about gameplay. */
import * as THREE from 'three';

export type Tier = 'low' | 'medium' | 'high' | 'ultra';
export interface Quality { tier: Tier; ratio: number; msaa: number; bloom: number; shadow: number; detail: number; bump: boolean; particles: number; envSize: number }
export const QUALITY: Record<Tier, Quality> = {
  low: { tier: 'low', ratio: 0.85, msaa: 0, bloom: 0, shadow: 0, detail: 1, bump: false, particles: 0.4, envSize: 32 },
  medium: { tier: 'medium', ratio: 1.15, msaa: 0, bloom: 4, shadow: 1024, detail: 1, bump: true, particles: 0.7, envSize: 64 },
  high: { tier: 'high', ratio: 1.5, msaa: 4, bloom: 5, shadow: 2048, detail: 2, bump: true, particles: 1, envSize: 128 },
  ultra: { tier: 'ultra', ratio: 2, msaa: 4, bloom: 6, shadow: 4096, detail: 3, bump: true, particles: 1.3, envSize: 256 },
};
/** Best guess from the device; the user can always override it in settings. */
export const guessTier = (): Tier => {
  const touch = matchMedia('(pointer: coarse)').matches, mem = (navigator as { deviceMemory?: number }).deviceMemory ?? 8, cores = navigator.hardwareConcurrency || 4;
  let gpu = '';
  try { const c = document.createElement('canvas').getContext('webgl2'), x = c?.getExtension('WEBGL_debug_renderer_info'); gpu = String(c?.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : c.RENDERER) ?? '').toLowerCase(); c?.getExtension('WEBGL_lose_context')?.loseContext(); } catch { /* use fallback */ }
  if (/swiftshader|llvmpipe|software/.test(gpu)) return 'low';
  if (touch) return mem <= 3 || cores <= 4 ? 'low' : 'medium';
  if (/intel|uhd|iris|mali|adreno/.test(gpu)) return 'medium';
  return 'high';
};

const VS = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';
const pass = (fs: string, u: Record<string, THREE.IUniform>, blend = false): THREE.ShaderMaterial => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms: u, depthTest: false, depthWrite: false, toneMapped: false, transparent: blend, blending: blend ? THREE.CustomBlending : THREE.NoBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });

export interface Grade { speed: number; hurt: number; flash: number; flashCol: THREE.Color; focus: number; low: number; desat: number }

export class Gfx {
  r: THREE.WebGLRenderer; q: Quality; scale = 1; adaptive = true; grade: Grade = { speed: 0, hurt: 0, flash: 0, flashCol: new THREE.Color(1, 1, 1), focus: 0, low: 0, desat: 0 }; exposure = 1; bloom = 0.4;
  w = 1; h = 1; fps = 60; lost = false; onLost: ((l: boolean) => void) | null = null;
  private rt!: THREE.WebGLRenderTarget; private chain: THREE.WebGLRenderTarget[] = []; private quad: THREE.Mesh; private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); private sc = new THREE.Scene();
  private down: THREE.ShaderMaterial; private up: THREE.ShaderMaterial; private comp: THREE.ShaderMaterial; private acc = 0; private frames = 0; private good = 0; private pm: THREE.PMREMGenerator;

  constructor(public canvas: HTMLCanvasElement, tier: Tier) {
    this.q = QUALITY[tier];
    this.r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, depth: false });
    this.r.toneMapping = THREE.NoToneMapping; this.r.outputColorSpace = THREE.LinearSRGBColorSpace; this.r.info.autoReset = false; this.r.shadowMap.type = THREE.PCFShadowMap;
    this.pm = new THREE.PMREMGenerator(this.r);
    const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); tri.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2));
    this.quad = new THREE.Mesh(tri); this.quad.frustumCulled = false; this.sc.add(this.quad);
    this.down = pass(`uniform sampler2D t;uniform vec2 px;uniform float first;varying vec2 vUv;
vec3 s(vec2 o){vec3 c=min(texture2D(t,vUv+o*px).rgb,vec3(24.));if(first>.5){float l=max(c.r,max(c.g,c.b));c*=smoothstep(.85,1.9,l);c/=1.+l*.12;}return c;}
void main(){vec3 c=s(vec2(0.))*.25;c+=(s(vec2(1.,1.))+s(vec2(-1.,1.))+s(vec2(1.,-1.))+s(vec2(-1.,-1.)))*.125;c+=(s(vec2(2.,0.))+s(vec2(-2.,0.))+s(vec2(0.,2.))+s(vec2(0.,-2.)))*.0625;gl_FragColor=vec4(c,1.);}`, { t: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 } });
    this.up = pass(`uniform sampler2D t;uniform vec2 px;uniform float k;varying vec2 vUv;void main(){vec3 c=texture2D(t,vUv).rgb*4.;c+=(texture2D(t,vUv+vec2(px.x,0.)).rgb+texture2D(t,vUv-vec2(px.x,0.)).rgb+texture2D(t,vUv+vec2(0.,px.y)).rgb+texture2D(t,vUv-vec2(0.,px.y)).rgb)*2.;c+=texture2D(t,vUv+px).rgb+texture2D(t,vUv-px).rgb+texture2D(t,vUv+vec2(px.x,-px.y)).rgb+texture2D(t,vUv+vec2(-px.x,px.y)).rgb;gl_FragColor=vec4(c/16.*k,1.);}`, { t: { value: null }, px: { value: new THREE.Vector2() }, k: { value: 1 } }, true);
    this.comp = pass(`uniform sampler2D t,b;uniform float ex,bl,speed,hurt,flash,focus,low,desat,T,asp;uniform vec3 fc;varying vec2 vUv;
vec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
float h(float n){return fract(sin(n*91.7)*43758.5);}
void main(){vec2 d=vUv-.5;float r=length(d*vec2(asp,1.))/max(1.,asp*.62);vec3 c;
 float ca=(speed*.0035+hurt*.007+flash*.004)*r*r;
 if(ca>.0002){c=vec3(texture2D(t,vUv-d*ca).r,texture2D(t,vUv).g,texture2D(t,vUv+d*ca).b);}else c=texture2D(t,vUv).rgb;
 c+=texture2D(b,vUv).rgb*bl;c*=ex;
 if(speed>.02){float a=atan(d.y*1.,d.x*asp);float id=floor(a*46.);float rn=h(id),ph=fract(rn*7.+T*(1.6+rn));float e=smoothstep(.36+.3*rn,1.05,r)*step(.72,rn)*smoothstep(.0,.35,ph)*smoothstep(1.,.5,ph)*smoothstep(.5,.0,abs(fract(a*46.)-.5));c+=vec3(.8,.92,1.)*e*speed*.42;}
 c=mix(c,fc*(.55+.8*dot(c,vec3(.33))),flash*.55);
 c=aces(c*.82);
 float l=dot(c,vec3(.21,.72,.07));c=mix(vec3(l),c,1.09-desat*.85);c=mix(c,smoothstep(0.,1.,c),.22);
 c*=1.-smoothstep(.45,1.15,r)*(.24+focus*.45);
 float v=smoothstep(.42,1.02,r);c=mix(c,vec3(.85,.05,.16),v*(hurt*.6+low*.3*(.7+.3*sin(T*7.))));
 c=mix(c*12.92,1.055*pow(max(c,vec3(0.)),vec3(1./2.4))-.055,step(.0031308,c));c+=(h(dot(vUv,vec2(12.9,78.2))+fract(T))-.5)/255.;gl_FragColor=vec4(c,1.);}`,
      { t: { value: null }, b: { value: null }, ex: { value: 1 }, bl: { value: 0.4 }, speed: { value: 0 }, hurt: { value: 0 }, flash: { value: 0 }, focus: { value: 0 }, low: { value: 0 }, desat: { value: 0 }, T: { value: 0 }, asp: { value: 1 }, fc: { value: new THREE.Color(1, 1, 1) } });
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.lost = true; this.onLost?.(true); });
    canvas.addEventListener('webglcontextrestored', () => { this.lost = false; this.build(); this.onLost?.(false); });
    addEventListener('resize', () => this.resize()); this.setTier(tier);
  }
  setTier(t: Tier): void { this.q = QUALITY[t]; this.scale = 1; this.r.shadowMap.enabled = this.q.shadow > 0; this.resize(); }
  /** Resizing clears the canvas, so it waits for the next draw: otherwise the page can show one empty frame. */
  private stale = true;
  resize(): void { this.w = Math.max(1, innerWidth); this.h = Math.max(1, innerHeight); this.stale = true; }
  private fit(): void {
    this.stale = false;
    const pr = Math.min(devicePixelRatio || 1, this.q.ratio) * this.scale; this.r.setPixelRatio(pr); this.r.setSize(this.w, this.h, false); this.build();
  }
  private build(): void {
    this.rt?.dispose(); for (const c of this.chain) c.dispose(); this.chain = [];
    const s = this.r.getDrawingBufferSize(new THREE.Vector2()), W = Math.max(2, s.x), H = Math.max(2, s.y);
    this.rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: this.q.msaa, colorSpace: THREE.LinearSRGBColorSpace });
    for (let i = 0, w = W >> 1, h = H >> 1; i < this.q.bloom && w > 4 && h > 4; i++, w >>= 1, h >>= 1) this.chain.push(new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false }));
  }
  envFrom(sky: THREE.Mesh): THREE.Texture { const s = new THREE.Scene(), m = sky.clone(); s.add(m); const t = this.pm.fromScene(s, 0.02, 0.1, 2000, { size: this.q.envSize } as never); return t.texture; }
  private blit(m: THREE.ShaderMaterial, t: THREE.WebGLRenderTarget | null, clear = true): void { this.quad.material = m; this.r.autoClear = clear; this.r.setRenderTarget(t); this.r.render(this.sc, this.cam); this.r.autoClear = true; }

  render(scene: THREE.Scene, camera: THREE.Camera, t: number): void {
    if (this.lost) return; if (this.stale) this.fit();
    this.r.info.reset(); this.r.setRenderTarget(this.rt); this.r.render(scene, camera);
    const n = this.chain.length, u = this.comp.uniforms, g = this.grade;
    if (n) {
      let src: THREE.WebGLRenderTarget = this.rt;
      for (let i = 0; i < n; i++) { this.down.uniforms.t!.value = src.texture; (this.down.uniforms.px!.value as THREE.Vector2).set(1 / src.width, 1 / src.height); this.down.uniforms.first!.value = i === 0 ? 1 : 0; this.blit(this.down, this.chain[i]!); src = this.chain[i]!; }
      for (let i = n - 1; i > 0; i--) { const a = this.chain[i]!; this.up.uniforms.t!.value = a.texture; (this.up.uniforms.px!.value as THREE.Vector2).set(1 / a.width, 1 / a.height); this.up.uniforms.k!.value = 0.85; this.blit(this.up, this.chain[i - 1]!, false); }
    }
    u.t!.value = this.rt.texture; u.b!.value = n ? this.chain[0]!.texture : null; u.bl!.value = n ? this.bloom : 0; u.ex!.value = this.exposure; u.speed!.value = g.speed; u.hurt!.value = g.hurt; u.flash!.value = g.flash; u.focus!.value = g.focus; u.low!.value = g.low; u.desat!.value = g.desat; (u.fc!.value as THREE.Color).copy(g.flashCol); u.T!.value = t % 100; u.asp!.value = this.w / this.h;
    this.blit(this.comp, null);
  }
  /** Feeds the adaptive-resolution controller with real frame times. */
  tick(dt: number): void {
    if (dt > 0.25) return; // tab switch or hitch
    this.acc += dt; this.frames++;
    if (this.acc < 1) return;
    this.fps = this.frames / this.acc; this.acc = 0; this.frames = 0;
    if (!this.adaptive) return;
    if (this.fps < 48 && this.scale > 0.5) { this.scale = Math.max(0.5, this.scale - (this.fps < 32 ? 0.18 : 0.09)); this.good = 0; this.resize(); }
    else if (this.fps > 57 && this.scale < 1 && ++this.good > 6) { this.good = 0; this.scale = Math.min(1, this.scale + 0.07); this.resize(); }
  }
}
