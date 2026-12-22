import * as THREE from 'three';
import type { Sea } from './sea';
import { SEA_GLSL } from './sea';
import { SKY_GLSL, type Sky } from './sky';
import { TILES, type Ripples } from './ripples';
import { TRAIL_L, TRAIL_W, type Trail } from './trail';

const V = `
varying vec3 vP, vN, vA; varying vec2 vG; varying vec4 vS;
void main(){
  vec2 g = position.xy; float e = mix(.16,.5,smoothstep(14.,80.,length(g)))+length(g)*.004;
  vec3 p = seaAt(g), du = (seaAt(g+vec2(e,0.))-seaAt(g-vec2(e,0.)))/(2.*e), dz = (seaAt(g+vec2(0.,e))-seaAt(g-vec2(0.,e)))/(2.*e);
  vN = normalize(cross(dz,du)); vA = du; float st = stageAt(g.y), h = heightAt(g.y), q = (g.x-uWave.y)/uH;
  // broken water heaves and tumbles
  float wild = smoothstep(2.35,3.1,st)*smoothstep(-1.5,-.7,q)*smoothstep(1.9,1.1,q)*step(.01,h);
  if(wild>0.){ vec2 m = vec2(g.x+uDrift*.45, g.y-uDist); float n = textureLod(tFoam, m*.021+vec2(uTime*.03,0.),1.).b*.62+textureLod(tFoam, m*.067+vec2(uTime*.06,.3),1.).b*.38; p += (vN+vec3(.35,.5,0.))*(n-.36)*2.7*wild*smoothstep(.0,3.,h); }
  vP = p; vG = g; vS = vec4(st,q,h,wild); gl_Position = projectionMatrix*viewMatrix*vec4(p,1.);
}`;
const F = `
varying vec3 vP, vN, vA; varying vec2 vG; varying vec4 vS;
uniform sampler2D tRip0, tRip1, tTrail; uniform vec4 uRider; uniform float uGlass, uUnder;
vec2 soft(vec2 u, sampler2D t){ vec2 z = vec2(textureSize(t,0)), p = u*z+.5, i = floor(p), f = p-i; f = f*f*f*(f*(f*6.-15.)+10.); return (i+f-.5)/z; }
vec4 rip(sampler2D t, vec2 u, float k){ vec2 a = dFdx(u), b = dFdy(u); return textureGrad(t, mix(u,soft(u,t),k), a, b); }
const vec3 ABS = vec3(.42,.082,.032);
void main(){
  vec3 V = cameraPosition-vP; float dist = length(V); V /= dist; float st = vS.x, q = vS.y, h = vS.z; vec2 m = vec2(vG.x+uDrift, vG.y-uDist);
  vec3 N0 = normalize(vN), T = normalize(vA), B = normalize(cross(T,N0)); // B points along +z
  float inside = smoothstep(1.35,2.1,st)*smoothstep(-.28,-.02,q)*smoothstep(1.35,.55,q)*smoothstep(.5,3.,h);
  float face = smoothstep(.12,.5,1.-N0.y)*smoothstep(.5,3.,h);
  // ripples
  float mag = .5*smoothstep(22.,6.,dist); vec4 a = rip(tRip0, m/${TILES[0].toFixed(1)}, mag), b = texture(tRip1, m.yx/${TILES[1].toFixed(1)}+.31), c = texture(tRip0, vec2(m.x*.31+m.y*.05,m.y*1.0)/17.3+.57);
  vec4 wn = texture(tFoam, m*.043); vec2 mw = m+(wn.ba-.5)*vec2(2.6,1.1); vec4 dd = texture(tRip1, vec2(mw.x*.8-mw.y*.6,mw.x*.6+mw.y*.8)/3.7+.13); float nearK = smoothstep(32.,5.,dist);
  float calm = mix(1.,.5,face)*(1.-.35*inside)*uGlass; vec2 slope = (a.xy*1.05+b.yx*.8+c.xy*vec2(.12,.55)*face+dd.xy*(.25+.7*wn.b)*nearK)*calm; float var = max(0.,(a.z-dot(a.xy,a.xy))+(b.z-dot(b.xy,b.xy))*.64)*calm*calm;
  float gust = texture(tFoam, m*.0041).b; slope *= .62+.8*gust; var *= .5+.9*gust; float far = smoothstep(30.,900.,dist); var += .0008+.011*far*far;
  vec3 N = normalize(N0-T*slope.x-B*slope.y); if(!gl_FrontFacing) N = -N; float nv = dot(N,V); if(nv<.03) N = normalize(N+V*(.03-nv)); nv = max(dot(N,V),.03);
  // foam ----------------------------------------------------------
  vec2 fm = m; vec4 f0 = texture(tFoam, fm*.052), f1 = texture(tFoam, fm.yx*.137+.4), f2 = texture(tFoam, fm*.0113+.2);
  float cover = .05+.16*smoothstep(.45,.8,f2.b)+.12*face*smoothstep(.35,.7,f2.b)+.2*smoothstep(1.2,2.,st)*smoothstep(.35,1.1,q)*smoothstep(2.2,1.2,q)*smoothstep(.5,3.,h);
  float dense = vS.w*1.25*(1.-.85*inside);                                                              // broken water
  float edgeN = f1.b*.5+f0.a*.5; float lip = smoothstep(-.62,-.30,q+(edgeN-.5)*.4)*smoothstep(-.16,-.24,q+(edgeN-.5)*.1)*smoothstep(1.12,1.65,st)*smoothstep(.5,3.,h);
  dense = max(dense, lip*(.55+.5*smoothstep(1.4,2.1,st)));
  float splash = smoothstep(2.35,2.9,st+(f0.b-.5)*.8)*smoothstep(.45,.8,q)*smoothstep(1.9,1.,q); dense = max(dense, splash*1.1);
  float feather = smoothstep(.75,1.25,st)*smoothstep(-.6,-.42,q)*smoothstep(-.24,-.36,q)*smoothstep(.5,3.,h); cover += feather*.42;
  // streaks drawn up inside the wave
  float streak = texture(tFoam, vec2(m.x*.011+m.y*.004, m.y*.085)).r; cover += face*.16*smoothstep(.3,.8,streak);
  float trail = texture(tTrail, m/vec2(${TRAIL_W}.,${TRAIL_L}.)).r*step(abs(vG.y-45.),75.)*step(abs(vG.x),30.);
  float tr = trail*(.34+.62*f0.r+.42*f1.r+.34*texture(tFoam,fm*.31+.7).r+.3*f0.a); 
  float lace = smoothstep(1.02-cover*1.45, 1.32-cover*1.05, f0.r*.8+f1.r*.36+f2.b*.12);
  float foam = clamp(lace*.85*smoothstep(700.,60.,dist), 0., 1.); foam = max(foam, smoothstep(.34,.98,tr*(.75+.5*f2.b))*.9); float body = f0.g*.55+f1.g*.45; foam = max(foam, smoothstep(.62,.36, body+.72-dense*1.12+ (1.-dense)*.3)*step(.02,dense));
  foam = clamp(foam,0.,1.);
  // light ---------------------------------------------------------
  vec3 L = uSun, Rs = uSunCol*21., Rb = mix(Rs, vec3(dot(Rs,vec3(.33))), .8); float shade = 1.;
  if(h>.3){ float run = max(0.,vP.x-(uWave.y-.36*h)), k = max(.05,-L.x), z2 = vP.z+run/k*L.z, need = heightAt(z2)*.97; shade = smoothstep(-.7,.9, vP.y+run/k*L.y-need); shade = mix(shade, shade*.12, inside); }
  float open = 1.; vec3 R = reflect(-V,N); if(inside>0.) open = mix(1., .14+.86*smoothstep(-.05,.8,-R.z-.55*R.y+R.x*.45), inside);
  float nl = max(dot(N,L),0.);
  float fres = .02+.98*pow(1.-max(nv,.62*max(dot(gl_FrontFacing?N0:-N0,V),0.)), 5.*exp(-2.69*sqrt(var)))/(1.+22.7*pow(var,.75));
  float below = smoothstep(.02,-.22,R.y); vec3 Ru = normalize(vec3(R.x,abs(R.y)+.015+sqrt(var)*.35,R.z)); vec3 refl = sky(Ru, clamp(4.3+sqrt(var)*14.-log2(2048./float(textureSize(tSky0,0).x)),3.,7.)).rgb*vec3(.66,.90,1.12);
  // body colour: daylight scattered back out of deep water, bluer and brighter where the wave is thin
  vec3 deep = vec3(.0022,.026,.075)*(Rb*(.16+.3*max(L.y,0.))*mix(.45,1.,shade)+uAmb*3.2);
  float hy = clamp(vP.y/max(h,.5),0.,1.15), sheet = smoothstep(-.62,-.38,q)*smoothstep(-.0,-.2,q)*smoothstep(1.2,1.9,st); float thick = mix(26.,.9,pow(hy,1.25)); thick = mix(thick, 1.1, sheet); thick = mix(thick, 5.5, inside*(1.-sheet)*smoothstep(.25,.75,hy));
  float fwd = max(dot(-V,L),0.); vec3 through = Rb*exp(-ABS*thick)*(.012+.05*fwd*fwd+.075*pow(fwd,7.))*smoothstep(.4,3.,h)*smoothstep(.12,.6,hy)*vec3(.15,.64,1.12);
  through *= clamp(1.+slope.x*2.6-slope.y*1.5+(f2.b-.5)*.55+(streak-.35)*.5, .45, 1.7);
  // crests of ordinary swell glow too
  through += Rb*vec3(.004,.05,.085)*pow(fwd,3.)*smoothstep(.4,2.8,vP.y)*(1.-smoothstep(.2,2.,h))*.55*(.4+slope.y*2.+.6*N0.z);
  vec3 col = (deep+max(through,0.))*(1.-fres)*mix(1.,.72,inside); refl = mix(refl, deep*1.6+refl*.12, below); col += refl*fres*open;
  { vec3 H = normalize(L+V); float al = clamp(var*2.+.0006,.0006,.3), nh = max(dot(N,H),0.), d = nh*nh*(al-1.)+1.; float D = al/(3.14159*d*d), vis = .25/max(mix(nl*nv,1.,sqrt(al))*1.,.08); float Fh = .02+.98*pow(1.-max(dot(V,H),0.),5.); float gl = texture(tRip1, m/2.3+uTime*.02).a*.5+texture(tRip1, m.yx/3.1).x; float tw = mix(1., smoothstep(-.02,.2,gl)*2.2, smoothstep(160.,20.,dist)); col += min(Rs*D*vis*Fh*nl*shade*.42*tw*step(.0,L.y), vec3(9.)); }
  // foam shading: rough, bright, glowing where the sun is behind it
  { float relief = (f0.g-.5)*.9+(f1.g-.5)*.7; float w = max(0.,(dot(N0,L)+.35)/1.35); vec3 e = Rs*.3183*(w*shade*(.75+.5*relief)+.11*fwd*fwd*(shade*.6+.4)+.05)+uAmb*(1.15+.6*relief)*(.55+.45*N0.y); e = mix(e, vec3(.30,.62,.82)*(uAmb*1.6+Rs*.035)*(.7+.6*relief), inside); e *= mix(.72,1.,f1.g); vec3 thin = mix(vec3(.45,.8,.95),vec3(1.),smoothstep(.25,.8,foam)); col = mix(col, e*vec3(.93,.96,.98)*thin, foam*.97); }
  // the rider's shadow
  { vec2 s = -L.xz/max(L.y,.12); vec2 p = vP.xz-uRider.xz; float t = clamp(dot(p,s)/max(dot(s,s),1e-3),0.,1.8), d = length(p-s*t); col *= 1.-.42*uRider.w*smoothstep(.55+.2*t,.05,d)*smoothstep(1.9,.2,t); }
  float ag = airAt(dist); col = mix(col, haze(-V), ag); if(uUnder>0.) col = mix(col, vec3(.01,.12,.22)*(uAmb*2.+Rs*.05), uUnder);
  gl_FragColor = vec4(max(col,0.),1.);
}`;

/** The single mesh that draws the whole ocean, dense where the rider is */
export class Water {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>; readonly u;
  constructor(sea: Sea, sky: Sky, rip: Ripples, trail: Trail, foam: THREE.Texture) {
    this.u = { ...sea.u, ...sky.u, tFoam: { value: foam }, tRip0: { value: rip.maps[0].texture }, tRip1: { value: rip.maps[1].texture }, tTrail: { value: trail.rt.texture }, uRider: { value: new THREE.Vector4() }, uGlass: { value: 1 }, uUnder: { value: 0 } };
    const head = '#define texture2D texture\nuniform sampler2D tFoam;\n';
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial({ uniforms: this.u, side: THREE.DoubleSide, vertexShader: head + SEA_GLSL + V, fragmentShader: head + SEA_GLSL + SKY_GLSL + F })); this.mesh.frustumCulled = false;
  }
  setRipples(r: Ripples) { this.u.tRip0.value = r.maps[0].texture; this.u.tRip1.value = r.maps[1].texture; }
  setDetail(k: number) {
    const xs: number[] = [], zs: number[] = [], grow = (a: number[], from: number, to: number, step: number, rate: number) => { let x = from, s = step; const d = Math.sign(to - from); while ((to - x) * d > 0) { a.push(x); x += s * d; s *= rate; } a.push(to); };
    const g = 1 + 0.085 / k, su = 0.13 / k, sz = 0.3 / k, L: number[] = [], R: number[] = []; grow(L, -8, -9000, su, g); for (let x = -8 + su; x < 14; x += su) xs.push(x); grow(R, 14, 9000, su, g); xs.unshift(...L.reverse()); xs.push(...R);
    const A: number[] = [], Z: number[] = []; grow(A, -22, -9000, sz, 1 + 0.045 / k); for (let z = -22 + sz; z < 16; z += sz) zs.push(z); grow(Z, 16, 420, sz, 1 + 0.07 / k); zs.unshift(...A.reverse()); zs.push(...Z);
    const nx = xs.length, nz = zs.length, p = new Float32Array(nx * nz * 3), idx = new Uint32Array((nx - 1) * (nz - 1) * 6); let o = 0;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { p[o++] = xs[i]; p[o++] = zs[j]; o++; } o = 0;
    for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) { const a = j * nx + i; idx.set([a, a + nx, a + 1, a + 1, a + nx, a + nx + 1], o); o += 6; }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(p, 3)); geo.setIndex(new THREE.BufferAttribute(idx, 1)); this.mesh.geometry.dispose(); this.mesh.geometry = geo; return nx * nz;
  }
}
