import * as THREE from 'three';

/** Runs a fragment shader over a whole render target */
export class Quad {
  private scene = new THREE.Scene(); private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); private mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  constructor() { this.mesh.frustumCulled = false; this.scene.add(this.mesh); }
  run(r: THREE.WebGLRenderer, m: THREE.Material, t: THREE.WebGLRenderTarget | null) { const was = r.getRenderTarget(), ac = r.autoClear; this.mesh.material = m; r.autoClear = false; r.setRenderTarget(t); r.render(this.scene, this.cam); r.setRenderTarget(was); r.autoClear = ac; }
}
export const VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy,0.,1.); }`;
export const full = (fragmentShader: string, uniforms: Record<string, THREE.IUniform> = {}, extra: THREE.ShaderMaterialParameters = {}) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, ...extra });

/** Tiling foam: R = lace left on the surface, G = dense bubbles, B = soft large noise, A = fine noise */
export function foamTexture(r: THREE.WebGLRenderer, q: Quad, size: number) {
  const t = new THREE.WebGLRenderTarget(size, size, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 8, depthBuffer: false });
  q.run(r, full(`varying vec2 vUv;
vec2 h2(vec2 p){ vec3 a = fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); a += dot(a,a.yzx+33.33); return fract((a.xx+a.yz)*a.zy); }
vec2 worley(vec2 p, float per){ vec2 i = floor(p), f = fract(p); float a = 9., b = 9.; for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g = vec2(x,y), o = h2(mod(i+g,per)+per*3.1); float d = length(g+o-f); if(d<a){ b = a; a = d; } else if(d<b) b = d; } return vec2(a,b); }
float vn(vec2 p, float per){ vec2 i = floor(p), f = fract(p); f = f*f*f*(f*(f*6.-15.)+10.); float a = h2(mod(i,per)+per).x, b = h2(mod(i+vec2(1,0),per)+per).x, c = h2(mod(i+vec2(0,1),per)+per).x, d = h2(mod(i+vec2(1,1),per)+per).x; return mix(mix(a,b,f.x),mix(c,d,f.x),f.y); }
float fbm(vec2 u, float per){ float s = 0., a = .5; for(int i=0;i<6;i++){ s += a*vn(u*per,per); per *= 2.; a *= .5; } return s; }
void main(){ vec2 u = vUv; vec2 w = vec2(fbm(u,4.),fbm(u+.37,4.))-.5; vec2 v = u+w*.13;
  vec2 a = worley(v*7.,7.), b = worley((v+w*.05)*15.,15.), c = worley((u+w*.03)*34.,34.), d = worley(u*80.,80.);
  float la = 1.-smoothstep(.0,.2,a.y-a.x), lb = 1.-smoothstep(.0,.24,b.y-b.x), lc = 1.-smoothstep(0.,.3,c.y-c.x);
  float m = fbm(u+.61,5.), lace = max(la*(.75+.5*m), lb*(.35+.8*fbm(u+.2,6.))); lace = lace*(.62+.5*lc)+lc*.16;
  float bub = (1.-c.x)*.42+(1.-d.x)*.36+fbm(u+.13,16.)*.4;
  gl_FragColor = vec4(clamp(lace,0.,1.), clamp(bub-.12,0.,1.), clamp((fbm(u+.77,3.)-.5)*1.7+.5,0.,1.), clamp((fbm(u+.5,24.)-.5)*1.6+.5,0.,1.)); }`), t);
  return t.texture;
}
/** Tiling 3D noise for clouds: R = billowy, G = fine erosion */
export function cloudNoise(n = 48) {
  const d = new Uint8Array(n * n * n * 2), hash = (x: number, y: number, z: number, s: number) => { let h = (x * 374761393 + y * 668265263 + z * 2147483647 + s * 1274126177) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const cells = (f: number) => { const p = new Float32Array(f * f * f * 3); for (let i = 0; i < f ** 3; i++) for (let c = 0; c < 3; c++) p[i * 3 + c] = hash(i, c, f, 7); return p; }, F = [4, 8, 16], P = F.map(cells);
  const worley = (o: number, x: number, y: number, z: number) => { const f = F[o], pt = P[o], X = x * f, Y = y * f, Z = z * f, i = Math.floor(X), j = Math.floor(Y), k = Math.floor(Z); let m = 9; for (let c = -1; c <= 1; c++) for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const q = (((i + a + f) % f) + f * (((j + b + f) % f) + f * ((k + c + f) % f))) * 3, dx = i + a + pt[q] - X, dy = j + b + pt[q + 1] - Y, dz = k + c + pt[q + 2] - Z, l = dx * dx + dy * dy + dz * dz; if (l < m) m = l; } return 1 - Math.min(1, Math.sqrt(m)); };
  for (let z = 0, i = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const a = worley(0, x / n, y / n, z / n), b = worley(1, x / n, y / n, z / n), c = worley(2, x / n, y / n, z / n); d[i++] = 255 * (a * 0.6 + b * 0.28 + c * 0.12); d[i++] = 255 * (b * 0.5 + c * 0.5); }
  const t = new THREE.Data3DTexture(d, n, n, n); t.format = THREE.RGFormat; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.unpackAlignment = 1; t.needsUpdate = true; return t;
}
