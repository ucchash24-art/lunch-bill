import * as THREE from 'three';
import { SEA, U, mat } from './common';
import { ROAD_HALF } from '../sim/config';

const STEP = 4, ROWS = 176;
/** A strip mesh that follows the road, with its rows locked to the world so hills never swim. */
function grid(cols: number[]) {
  const pos: number[] = [], idx: number[] = [], n = cols.length;
  for (let i = 0; i <= ROWS; i++) for (const x of cols) pos.push(x, 0, i);
  for (let i = 0; i < ROWS; i++) for (let j = 0; j < n - 1; j++) { const a = i * n + j, b = a + n; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); return g;
}
export function makeTerrain() {
  const half = [10.3, 10.62, 11.4, 12.4, 13.6, 15, 16.8, 19, 21.5, 24.5, 28, 32, 37, 43, 50, 58, 68, 80, 95, 113, 135, 162, 195, 235, 285, 350], m = new THREE.Mesh(grid([...half.map(x => -x).reverse(), -5, 0, 5, ...half]), mat({
    side: THREE.DoubleSide, defines: { LATE_DEPTH: 1 },
    vertexShader: `varying vec3 vP,vN;varying float vG;void main(){float s=(floor(uS/${STEP}.)-9.+position.z)*${STEP}.;float x=position.x;float h=terrainH(x,s),e=1.6;
      vN=normalize(vec3(h-terrainH(x+e*sign(x+.01),s),e,0.)*vec3(sign(x+.01),1.,1.)+vec3(0.,0.,(terrainH(x,s+4.)-terrainH(x,s-4.))*.2));vG=segAt(s);vP=vec3(x,h,uS-s);gl_Position=projectionMatrix*viewMatrix*vec4(bend(vP),1.);}`,
    fragmentShader: /* glsl */ `varying vec3 vP,vN;varying float vG;
void main(){if(abs(vP.x)<10.5&&vP.y<8.6)discard;if(vP.y<${SEA}.-7.||(uMirror>.5&&vP.y<0.))discard;if(uDepth>.5){gl_FragColor=vec4(1.);return;}
  float day=dayAt(vP),s=uS-vP.z;vec3 v=normalize(cameraPosition-vP);vec3 n0=normalize(vN);
  vec4 a=texture2D(uNoise,vec2(s,vP.x)*.031),b=texture2D(uNoise,vec2(s*.11,vP.y*.16+vP.x*.05)),c4=texture2D(uNoise,vec2(s,vP.x)*.23);
  // Layered cliff: beds that dip, broken by joints, with a fine tooth up close.
  vec2 fc=vec2(s+vP.x*.35,vP.y);float dip=vP.y+sin(s*.013)*3.+a.r*5.;vec4 f1=texture2D(uNoise,fc*vec2(.055,.16)),f2=texture2D(uNoise,fc*vec2(.29,.41)),f3=texture2D(uNoise,vec2(s*.017,dip*.22));
  float bed=fract(dip*.42+f1.g*.5),ledge=smoothstep(.0,.10,bed)*smoothstep(1.,.72,bed),joint=smoothstep(.70,1.,f1.b),near=smoothstep(140.,10.,length(vP));
  vec3 n=normalize(n0+vec3((b.r-.5)*.8+(f2.r-.5)*1.3*near,(ledge-.6)*.55+(f2.g-.5)*.6*near,(f1.r-.5)*1.5+(f2.g-.5)*1.3*near)*mix(.35,1.15,1.-n0.y));
  vec3 rock=mix(vec3(.225,.135,.080),vec3(.475,.325,.205),clamp(f3.r*1.25-.12+(f1.g-.5)*.5,0.,1.));rock=mix(rock,vec3(.36,.18,.095),smoothstep(.52,.72,f3.a)*.6);rock*=(.50+.55*ledge)*(.62+.72*f2.r)*(1.-.62*joint);
  vec3 scrub=mix(vec3(.115,.135,.045),vec3(.29,.235,.10),smoothstep(.35,.65,a.g))*(.55+.9*c4.g);scrub=mix(scrub,vec3(.050,.080,.030),smoothstep(.52,.60,c4.r*.5+a.r*.5));
  float veg=smoothstep(.50,.78,n0.y+(a.r-.5)*.55)*smoothstep(${SEA}.+3.,${SEA}.+8.,vP.y);vec3 alb=mix(rock,scrub,veg);
  float wet=smoothstep(${SEA}.+3.2,${SEA}.+.6,vP.y);alb=mix(alb,alb*.35,wet);float foam=smoothstep(.55,.75,b.r+.35*sin(uTime*.9+s*.08))*smoothstep(${SEA}.+1.6,${SEA}.+.2,vP.y);alb=mix(alb,vec3(.85),foam*.8);
  if(vG>.5&&vG<1.5&&abs(vP.x)<57.)alb=mix(vec3(.24,.21,.18),alb,.25);
  alb=mix(alb*vec3(.55,.62,.72),alb,day);
  vec3 c=cityLight(vP,n,v,alb,mix(.92,.35,wet),0.,day);
  gl_FragColor=vec4(fogged(c,vP,v,day)+waveCol()*waveEdge(vP)*1.6,1.);}` }));
  m.frustumCulled = false; return m;
}
export function makeSea() {
  const g = new THREE.PlaneGeometry(2600, 1500, 1, 1).rotateX(-Math.PI / 2).translate(0, SEA, -640), m = new THREE.Mesh(g, mat({
    vertexShader: `varying vec3 vP;void main(){vP=position;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`,
    fragmentShader: /* glsl */ `varying vec3 vP;void main(){float day=dayAt(vP);vec3 v=normalize(cameraPosition-vP);vec2 w=vec2(vP.x,uS-vP.z);float d=length(vP-cameraPosition);
  vec4 a=texture2D(uNoise,w*.012+vec2(uTime*.006,uTime*.004)),b=texture2D(uNoise,w*.047-vec2(uTime*.013,uTime*.009)),c4=texture2D(uNoise,w*.0021+.3);
  float amp=mix(.42,.05,smoothstep(30.,520.,d));vec3 n=normalize(vec3((a.r-.5)*1.1+(b.g-.5)*.8,1./max(amp,.01)*.28,(a.g-.5)*1.1+(b.r-.5)*.8));
  vec3 r=reflect(-v,n);r.y=abs(r.y)+.004;float F=.02+.98*pow(1.-max(dot(n,v),0.),5.);
  vec3 body=mix(vec3(.006,.016,.040),mix(vec3(.012,.105,.165),vec3(.02,.20,.235),smoothstep(.45,.7,c4.r)),day);
  vec3 sky=skyBase(r,day);if(day<.98){vec3 q=normalize(vec3(r.x,r.y*.55,r.z));sky=skyline(q,0.,sky)*(1.-day)+sky*day;}
  vec3 c=mix(body,min(sky,vec3(1.6)),F*.92);float sg=pow(max(dot(r,uSun),0.),220.)*(.4+1.4*step(.55,b.r));c+=day*vec3(3.4,1.75,.75)*sg*3.;c+=day*vec3(1.,.5,.2)*.10*pow(max(dot(normalize(vec3(r.x,.12,r.z)),normalize(vec3(uSun.x,.12,uSun.z))),0.),24.);
  c+=mix(.05,.5,day)*smoothstep(.70,.80,b.g*.6+a.g*.5)*vec3(.8,.85,.9)*smoothstep(260.,20.,d);
  gl_FragColor=vec4(fogged(c,vP,v,day)+waveCol()*waveEdge(vP),1.);}` }));
  m.frustumCulled = false; return m;
}

/** The road, plus the mirrored view that makes it look wet at night. */
export class Ground {
  readonly mesh: THREE.Mesh; readonly target: THREE.WebGLRenderTarget; private cam = new THREE.PerspectiveCamera(); private m = new THREE.Matrix4(); private uHas = { value: 1 }; private on = true;
  constructor() {
    this.target = new THREE.WebGLRenderTarget(512, 288, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    const rows = 150, cols = 6, pos: number[] = [], idx: number[] = [];
    for (let i = 0; i <= rows; i++) { const z = i === 0 ? 110 : 14 - 720 * ((i - 1) / (rows - 1)) ** 1.7; for (let j = 0; j <= cols; j++) pos.push((j / cols - 0.5) * (ROAD_HALF * 2 + 1.2), 0, z); }
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) { const a = i * (cols + 1) + j, b = a + cols + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx);
    this.mesh = new THREE.Mesh(geo, mat({
      uniforms: { uRefl: { value: this.target.texture }, uReflM: { value: this.m }, uHas: this.uHas }, side: THREE.DoubleSide,
      vertexShader: `uniform mat4 uReflM;varying vec3 vP;varying vec4 vR;void main(){vP=position;vec3 b=bend(position);vR=uReflM*vec4(b.x,-b.y,b.z,1.);gl_Position=projectionMatrix*viewMatrix*vec4(b,1.);}`,
      fragmentShader: /* glsl */ `
uniform sampler2D uRefl;uniform float uHas;varying vec3 vP;varying vec4 vR;
vec2 ripple(vec2 p,float t){vec2 o=vec2(0.);for(int k=0;k<2;k++){vec2 q=p*(1.1+float(k)*.7)+float(k)*7.3;vec2 id=floor(q);float h=h21(id);float a=fract(t*1.1+h);vec2 c=vec2(h21(id+3.),h21(id+9.))*.6+.2;vec2 d=fract(q)-c;float r=length(d);float w=sin((r-a*.55)*42.)*smoothstep(.12,.0,abs(r-a*.55))*(1.-a);o+=normalize(d+1e-4)*w;}return o;}
void main(){
  float day=dayAt(vP),wetN=uWet*(1.-day)*(1.-uTunnel*.8);vec3 v=normalize(cameraPosition-vP);vec2 w=vec2(vP.x,uS-vP.z);float dist=length(vP.xz),x=abs(vP.x);
  vec4 n1=texture2D(uNoise,w*.028),n2=texture2D(uNoise,w*.31),n3=texture2D(uNoise,w*vec2(.05,.012)+.3),n4=texture2D(uNoise,w*vec2(.9,.9));
  float puddle=smoothstep(.54,.68,n1.a*.75+n3.r*.35)*wetN,lane=abs(fract((vP.x+8.5)/3.4)-.5),wheel=exp(-pow((abs(lane-.24))*9.,2.));
  // Sun-bleached asphalt: aggregate, repairs, tar seams, polished wheel tracks.
  vec3 alb=mix(vec3(.082,.085,.094),vec3(.27,.25,.235),day)*(.62+.42*n2.g+.38*n4.g)*(1.-.17*wheel)*(.86+.3*n3.r);
  float patchy=step(.80,h21(floor(w*vec2(.294,.045)+vec2(.5,0.))));alb*=1.-.20*patchy;
  float tar=smoothstep(.90,1.,texture2D(uNoise,w*.045+.17).b)*step(.48,n1.r);alb*=1.-.6*tar;
  float aa=fwidth(vP.x)+.010,s=w.y,wear=smoothstep(.20,.46,n2.r*.7+n4.r*.35),line=0.;
  for(int i=0;i<4;i++){float lx=-5.1+float(i)*3.4;line+=smoothstep(.065+aa,.065,abs(vP.x-lx))*step(fract(s/12.),.36);}
  line+=smoothstep(.075+aa,.075,abs(x-8.75));float paint=min(line,1.)*wear;alb=mix(alb,vec3(.74,.73,.70),paint*.86);
  float dust=smoothstep(8.5,9.5,x+n1.r*.7)*day;alb=mix(alb,vec3(.42,.32,.22),dust*.5);
  float rough=mix(mix(.86,.72,wheel*day),.30,wetN);rough=mix(rough,.05,puddle);
  vec2 rp=ripple(w,uTime)*uRain*(1.-day)*smoothstep(45.,8.,dist);float gr=(1.-puddle)*mix(.26,.10,wetN)*smoothstep(90.,5.,dist);
  vec3 n=normalize(vec3((n4.r-.5)*gr+rp.x*.09,1.,(n4.g-.5)*gr+rp.y*.09));
  vec3 c=cityLight(vP,n,v,alb,max(rough,.14),0.,day);
  // Low sun rakes across the asphalt.
  c+=day*(1.-uTunnel)*vec3(1.,.55,.26)*pow(max(dot(reflect(-v,n),uSun),0.),7.)*.55*(.4+.6*wheel)*sunShadow(vP,n);
  float F=.03+.97*pow(1.-max(dot(n,v),0.),5.),mirror=clamp((mix(.34,.96,puddle)*wetN+.03*(1.-day))*(.12+F*1.15),0.,1.);
  if(uHas>.5&&day<.99){vec2 uv=vR.xy/vR.w;uv+=n.xz*vec2(.30,.5)*mix(1.,.35,smoothstep(0.,90.,dist));float sp=mix(.095,.018,puddle)*smoothstep(0.,14.,dist);vec3 q;float lod=mix(3.2,.5,puddle);
    q=textureLod(uRefl,uv,lod).rgb*.34+textureLod(uRefl,uv+vec2(0.,sp*.7),lod+.4).rgb*.26+textureLod(uRefl,uv-vec2(0.,sp*.7),lod+.4).rgb*.2+textureLod(uRefl,uv+vec2(0.,sp*1.9),lod+1.).rgb*.2;
    c=mix(c,q*1.05,mirror)+q*.11*wetN;}
  else c+=envAt(vP,reflect(-v,n),rough,day)*mirror*.8;
  c*=1.-smoothstep(9.2,9.75,x)*.45;
  gl_FragColor=vec4(fogged(c,vP,v,day)+waveCol()*waveEdge(vP)*2.2,1.);
}` })); this.mesh.frustumCulled = false; }
  set enabled(on: boolean) { this.on = on; }
  resize(w: number, h: number) { this.target.setSize(Math.max(2, Math.round(w)), Math.max(2, Math.round(h))); }
  /** Draw the world from under the road, with the hill flipped, so the reflection lines up on slopes too. */
  render(gl: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.PerspectiveCamera, hide: THREE.Object3D[], need: boolean) {
    this.uHas.value = this.on && need ? 1 : 0; if (!this.uHas.value) return; const c = this.cam, p = cam.position, dir = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion), up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
    c.position.set(p.x, -p.y, p.z); c.up.set(up.x, -up.y, up.z); c.lookAt(p.x + dir.x, -p.y - dir.y, p.z + dir.z); c.projectionMatrix.copy(cam.projectionMatrix); c.projectionMatrixInverse.copy(cam.projectionMatrixInverse); c.updateMatrixWorld();
    this.m.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    const was = hide.map(o => o.visible); hide.forEach(o => (o.visible = false)); this.mesh.visible = false; U.uMirror.value = 1; gl.setRenderTarget(this.target); gl.clear(); gl.render(scene, c); U.uMirror.value = 0; this.mesh.visible = true; hide.forEach((o, i) => (o.visible = was[i]));
  }
}

/** One sun, one depth map, wrapped round the part of the road the player can read. */
export class Shadow {
  readonly target: THREE.WebGLRenderTarget; private cam = new THREE.OrthographicCamera(-64, 64, 44, -44, 1, 320); private q = new THREE.Vector3(); private blank = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  constructor(private size: number) { const n = Math.max(2, size); this.target = new THREE.WebGLRenderTarget(n, n); this.target.depthTexture = new THREE.DepthTexture(n, n, THREE.UnsignedIntType); this.blank.needsUpdate = true; U.uShadow.value = this.target.depthTexture; }
  render(gl: THREE.WebGLRenderer, scene: THREE.Scene, hide: THREE.Object3D[], day: boolean) {
    U.uShadowOn.value = 0; if (!day || this.size < 16) return; const c = this.cam, sun = U.uSun.value; c.position.set(0, 0, -42).addScaledVector(sun, 150); c.lookAt(0, 0, -42); c.updateMatrixWorld();
    // Hold the texels still relative to the road, or every edge crawls.
    const q = this.q.set(0, 0, U.uS.value % 1024).applyQuaternion(c.quaternion.clone().invert()), tx = 128 / this.size, ty = 88 / this.size, ox = q.x % tx, oy = q.y % ty; c.left = -64 + ox; c.right = 64 + ox; c.top = 44 + oy; c.bottom = -44 + oy; c.updateProjectionMatrix();
    U.uShadowM.value.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); const was = hide.map(o => o.visible); hide.forEach(o => (o.visible = false)); U.uDepth.value = 1; U.uShadow.value = this.blank; gl.setRenderTarget(this.target); gl.clear(); gl.render(scene, c); U.uDepth.value = 0; hide.forEach((o, i) => (o.visible = was[i])); U.uShadow.value = this.target.depthTexture; U.uShadowOn.value = 1;
  }
}
