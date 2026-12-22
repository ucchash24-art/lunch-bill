import * as THREE from 'three';
import { SEA, mat } from './common';
import { DAY_ONLY, Kit, NIGHT_ONLY, snakeMaterial, type Place } from './kit';
import { SCREENS, TALL, WIDE, forkTexture, type SignRect } from './textures';
import { heightAt } from './terrain';
import { Rng } from '../sim/rng';
import { DISTRICTS } from '../sim/config';
import type { Segment, Track } from '../sim/track';

/** Shared layout for buildings. iA = x, base y, s, yaw. iB = width, height, depth, style. iC = colour, seed. */
const blockVertex = /* glsl */ `
attribute float aRoof;attribute vec4 iA,iB,iC;
varying vec3 vP,vN,vQ,vL;varying vec4 vI;varying vec3 vTint;varying float vRoof;
void main(){
  vec3 size=iB.xyz,p=position*size,n=normal;float over=0.;
  if(aRoof>.5){float rise=min(size.x,size.z)*.24;p.y=size.y+(position.y)*rise;p.xz+=sign(position.xz)*(1.-step(.5,position.y))*.55;n=normalize(vec3(normal.x,max(normal.y,.75)+abs(normal.x)*0.,normal.z));}
  vQ=vec3(abs(normal.x)>.5?p.z+size.z*.5:p.x+size.x*.5,p.y,iC.w);
  float c=cos(iA.w),s=sin(iA.w);p.xz=mat2(c,-s,s,c)*p.xz;n.xz=mat2(c,-s,s,c)*n.xz;
  p+=vec3(iA.x,iA.y,-(iA.z-uS));vP=p;vN=n;vL=normal;vI=vec4(size,iB.w);vTint=iC.rgb;vRoof=aRoof;
  gl_Position=projectionMatrix*viewMatrix*vec4(bend(p),1.);
}`;
/** Day: plastered harbour houses with shutters and clay tiles. */
const houseFragment = /* glsl */ `
varying vec3 vP,vN,vQ,vL;varying vec4 vI;varying vec3 vTint;varying float vRoof;
void main(){
  if(uMirror>.5&&vP.y<0.)discard;float day=dayAt(vP);if(day<.5)discard;if(uDepth>.5){gl_FragColor=vec4(1.);return;}
  float seed=vQ.z;vec3 v=normalize(cameraPosition-vP),n=normalize(vN),alb;float rough=.88;vec3 glow=vec3(0.);
  vec4 nz=texture2D(uNoise,vec2(vQ.x*.047+seed,vQ.y*.047)),nf=texture2D(uNoise,vQ.xy*.33);
  if(vRoof>.5){
    float along=abs(vL.x)>.5?vQ.x:vQ.x,down=vQ.y*3.4;float t=fract(along*3.2),row=fract(down);float aa=smoothstep(.2,.8,fwidth(along*3.2));float k=h21(floor(vec2(along*3.2,down))+seed*30.);
    alb=mix(vec3(.46,.175,.085),vec3(.68,.33,.18),k)*(.6+.55*nz.r)*mix(.55+.75*sin(t*3.14),1.,aa)*mix(.75+.25*smoothstep(0.,.25,row),.95,aa);n=normalize(n+vec3(vL.z,0.,-vL.x)*(t-.5)*.7*(1.-aa));
  }else{
    float W=abs(vL.x)>.5?vI.z:vI.x;alb=vTint*(.80+.30*nz.r)*(.90+.2*nf.g);
    alb=mix(alb,alb*vec3(.60,.52,.44),smoothstep(.55,.80,nz.a)*.55);alb*=1.-.45*smoothstep(1.4,0.,vQ.y)*nz.g*1.4;alb*=1.-.35*smoothstep(.62,.85,texture2D(uNoise,vec2(vQ.x*.4,vQ.y*.03+seed)).r)*smoothstep(0.,vI.y,vQ.y);
    float storey=floor(vQ.y/3.2),fy=vQ.y-storey*3.2,cw=2.55,cx=(vQ.x-W*.5)/cw+.5*step(.5,fract(seed*7.));float col=floor(cx),fx=(fract(cx)-.5)*cw;float edge=step(1.1,vQ.x)*step(vQ.x,W-1.1),h=h21(vec2(col,storey)+seed*50.);float px=fwidth(vQ.x)+.004;
    bool ground=storey<.5&&vI.y>5.;
    if(!ground){float top=2.45,bot=storey>.5&&h>.55?.12:.85;float open=.42;float pane=smoothstep(open+px,open,abs(fx))*smoothstep(bot-px,bot,fy)*smoothstep(top+px,top,fy)*edge*step(vQ.y,vI.y-.7);
      float shut=smoothstep(open+.02,open+.03,abs(fx))*smoothstep(open+.48+px,open+.48,abs(fx))*smoothstep(bot-px,bot,fy)*smoothstep(top+px,top,fy)*edge*step(vQ.y,vI.y-.7);float closed=step(.72,h);
      float fr=smoothstep(open+.62+px,open+.6,abs(fx))*smoothstep(bot-.16-px,bot-.14,fy)*smoothstep(top+.2+px,top+.18,fy)*edge*step(vQ.y,vI.y-.7);
      alb=mix(alb,vTint*1.15+.06,fr*.7);vec3 sh=(h11(seed*19.)<.45?vec3(.075,.16,.13):h11(seed*19.)<.75?vec3(.085,.17,.25):vec3(.27,.13,.07))*(.72+.28*step(.4,fract(fy*9.)));alb=mix(alb,sh,shut);
      if(closed>.5)alb=mix(alb,sh,pane);else{float bar=max(step(abs(fx),.03),step(abs(fract(fy*.8)-.5),.025));alb=mix(alb,mix(vec3(.018,.024,.030),vec3(.5,.46,.40),bar),pane);rough=mix(rough,.08,pane*(1.-bar));n=normalize(n+pane*(vec3(h,fract(h*7.),fract(h*13.))-.5)*.05);}
      if(storey>.5&&h>.55&&closed<.5){float bal=smoothstep(1.05,1.0,abs(fx))*step(fy,1.02)*edge*step(vQ.y,vI.y-.7);float bars=max(step(.72,fract(fx*7.)),step(.94,fy));alb=mix(alb,vec3(.02,.022,.025),bal*bars*.9);}
      alb*=1.-.35*smoothstep(.25,.0,vI.y-vQ.y-.05)-.18*smoothstep(.10,.0,abs(fy-3.1));
    }else{ // ground floor: arches, shop doors, striped awnings
      float bw=3.4,bx=(vQ.x-W*.5)/bw;float bc=floor(bx),gx=(fract(bx)-.5)*bw,k=h21(vec2(bc,seed*77.));float arch=step(length(vec2(gx,max(fy-1.75,0.)*1.25)),1.05)*step(.0,fy)*edge;float ring=step(length(vec2(gx,max(fy-1.75,0.)*1.25)),1.28)*edge-arch;
      alb=mix(alb,vec3(.52,.44,.34),ring);float back=step(.35,k);vec3 inside=mix(vec3(.10,.055,.030)*(.7+.5*step(.5,fract(gx*3.))),vec3(.03,.028,.026),back);alb=mix(alb,inside,arch);rough=mix(rough,.3,arch*back);glow+=arch*back*vec3(1.,.55,.22)*(.10+.35*smoothstep(1.,.0,abs(fy-2.1))*step(.4,h21(floor(vec2(gx*4.,fy*3.))+bc)));
      float aw=step(.5,k)*smoothstep(1.55,1.5,abs(gx))*step(2.35,fy)*step(fy,3.05)*edge;vec3 ac=(k>.83?vec3(.42,.07,.05):k>.66?vec3(.05,.18,.24):vec3(.5,.33,.09));alb=mix(alb,mix(vec3(.78,.72,.62),ac,step(.5,fract(gx*2.2))),aw);n=normalize(mix(n,n+vec3(0.,1.1,0.),aw));
    }
  }
  vec3 c=cityLight(vP,n,v,alb,rough,0.,1.)+glow;gl_FragColor=vec4(fogged(c,vP,v,1.)+waveCol()*waveEdge(vP)*1.6,1.);
}`;
/** Night: the same plots, a century on. */
const towerFragment = /* glsl */ `
varying vec3 vP,vN,vQ,vL;varying vec4 vI;varying vec3 vTint;varying float vRoof;
void main(){
  if(uMirror>.5&&vP.y<0.)discard;if(vRoof>.5||dayAt(vP)>.5||uDepth>.5)discard;
  float seed=vQ.z,style=vI.w;vec3 v=normalize(cameraPosition-vP),n=normalize(vN);
  bool roof=abs(n.y)>.5;vec4 nz=texture2D(uNoise,vec2(vQ.x*.021+seed,vQ.y*.021));
    vec3 alb=mix(vec3(.055,.06,.07),vec3(.12,.11,.105),h11(seed*7.))*(.65+.7*nz.r),glow=vec3(0.);float rough=.75,metal=0.;vec3 nn=n;
    if(!roof&&style<3.5){
      float H=vI.y-vQ.y;
      if(vQ.y<5.&&vI.y>9.&&vP.y<9.&&style<2.5){ // shopfronts
        float bay=6.5,b=floor(vQ.x/bay),h=h21(vec2(b,seed*50.));vec2 f=vec2(fract(vQ.x/bay)*bay,vQ.y);
        vec3 col=h<.3?vec3(1.,.62,.3):h<.55?vec3(.35,.85,1.):h<.75?vec3(1.,.28,.5):vec3(.95,.9,.8);
        float glass=smoothstep(.25,.33,f.x)*smoothstep(bay-.25,bay-.33,f.x)*smoothstep(.45,.53,f.y)*smoothstep(3.5,3.42,f.y);
        float open=step(.22,h11(h*77.));vec3 r=vec3(dot(-v,abs(n.x)>.5?vec3(0.,0.,1.):vec3(1.,0.,0.)),-v.y,max(dot(v,n),.12));vec2 back=f+r.xy/r.z*2.6;
        float shelf=step(.45,fract(back.y*1.1))*step(.35,h21(floor(vec2(back.x*2.6,back.y*1.1))+b));
        glow+=glass*open*col*(.55+.9*shelf*step(back.y,3.)+.8*smoothstep(2.6,3.4,back.y))*.17;alb=mix(alb,vec3(.02),glass);rough=mix(rough,.12,glass);
        float band=smoothstep(3.7,3.76,f.y)*smoothstep(4.5,4.44,f.y)*smoothstep(.2,.3,f.x)*smoothstep(bay-.2,bay-.3,f.x);
        float glyph=step(.42,h21(floor(vec2(f.x*2.3,1.))+b*9.))*smoothstep(3.86,3.9,f.y)*smoothstep(4.34,4.3,f.y)*step(.12,abs(fract(f.x*2.3)-.5)*2.-.0);
        glow+=band*open*col.brg*(.10+2.4*glyph*step(.6,f.x)*step(f.x,bay-.6));
      }else{
        float cw=style<.5?1.5:style<1.5?1.9:style<2.5?2.6:2.2,ch=3.2;vec2 g=vec2(vQ.x/cw,(vQ.y-5.)/ch),id=floor(g),f=fract(g);
        vec2 m=style<.5?vec2(.05,.07):style<1.5?vec2(.24,.2):style<2.5?vec2(.0,.24):vec2(.16,.17);
        vec2 aa=fwidth(g)*1.1+.002;float far=smoothstep(.25,.9,max(aa.x,aa.y));
        float w=smoothstep(m.x-aa.x,m.x+aa.x,f.x)*smoothstep(1.-m.x+aa.x,1.-m.x-aa.x,f.x)*smoothstep(m.y-aa.y,m.y+aa.y,f.y)*smoothstep(1.-m.y+aa.y,1.-m.y-aa.y,f.y);
        if(style>1.5&&style<2.5)w=smoothstep(m.y-aa.y,m.y+aa.y,f.y)*smoothstep(1.-m.y+aa.y,1.-m.y-aa.y,f.y);
        float occupancy=.14+.30*h11(seed*31.);float floorOn=step(.80,h21(vec2(id.y,seed*9.)));float h=h21(id+seed*100.);
        float lit=step(h,occupancy)+floorOn*step(h,.9);lit=min(lit,1.);float t=h21(id.yx+seed*40.);
        vec3 lc=t<.70?vec3(1.,.66,.36):t<.95?vec3(.72,.88,1.):t<.98?vec3(1.,.32,.6):vec3(.25,.85,1.);
        // A room behind each pane, seen in parallax.
        vec3 T=abs(n.x)>.5?vec3(0.,0.,1.):vec3(1.,0.,0.);vec3 rd=vec3(-dot(v,T),-v.y,max(dot(v,n),.08));vec3 rp=vec3(f.x*cw,f.y*ch,0.);
        vec3 rt=vec3((rd.x>0.?cw-rp.x:-rp.x)/(abs(rd.x)<1e-3?1e-3:rd.x),(rd.y>0.?ch-rp.y:-rp.y)/(abs(rd.y)<1e-3?1e-3:rd.y),4.2/rd.z);float tt=min(rt.x,min(rt.y,rt.z));vec3 q=rp+rd*tt;
        float shade=rt.y<=tt+.001?(rd.y>0.?1.5+2.5*step(abs(q.x/cw-.5),.16):.22):rt.z<=tt+.001?.75-.5*step(q.y,1.1+h)*step(.35,h21(floor(vec2(q.x*1.6,1.))+id)):.5;
        shade*=1.-.09*q.z;float blind=step(.78,h11(t*50.));shade=mix(shade,(.22+.35*f.y)*(.7+.3*step(.5,fract(f.y*14.))),blind*step(1.-f.y,.2+t*.7));
        vec3 room=lc*shade*(.35+.95*h21(id*1.7+seed));float avg=(1.-2.*m.x)*(1.-2.*m.y);
        glow+=mix(w*lit*room,vec3(1.,.72,.46)*avg*(occupancy+.18*floorOn)*.62*(.55+.9*h),far);
        float gl=mix(w,avg,far);alb=mix(alb,vec3(.012,.018,.026),gl);rough=mix(rough,.09,gl);metal=mix(metal,.35,gl);nn=normalize(n+gl*(vec3(h,h21(id+3.),t)-.5)*.018);
        if(style>2.5){float rail=smoothstep(.0,.02,f.y)*smoothstep(.3,.28,f.y)*(1.-far);alb=mix(alb,vec3(.09),rail);glow*=1.-rail*.7;}
        float dome=h11(seed*53.);if(dome>.74){float e=min(vQ.x,(abs(n.x)>.5?vI.z:vI.x)-vQ.x);glow+=vTint*smoothstep(.28,.16,e)*1.7*(.75+.25*sin(vQ.y*.12-uTime*2.));}
        if(dome<.34)glow+=vTint*smoothstep(1.,.7,H)*1.7;else if(dome<.5)glow+=vec3(1.,.8,.58)*smoothstep(9.,0.,H)*.16*step(.4,abs(fract(vQ.x*.3)-.5)*2.);
        if(dome>.88){float s=fract(vQ.y*.016-uTime*.18+seed);glow+=vTint*pow(s,14.)*1.6;}
      }

      // Setback ledges catch the light and break up tall faces.
      float led=fract(vQ.y/22.4+seed);alb*=1.-.6*smoothstep(.02,.0,led);glow+=vTint*step(.72,h11(seed*61.))*smoothstep(.018,.010,led)*1.6;
    }else{alb=vec3(.035,.038,.045);rough=.7;}
  vec3 c=cityLight(vP,nn,v,alb,rough,metal,0.)+glow;gl_FragColor=vec4(fogged(c,vP,v,0.)+waveCol()*waveEdge(vP)*1.6,1.);
}`;
const signVertex = /* glsl */ `
attribute vec4 iA,iB,iC;varying vec3 vP,vN;varying vec2 vUv;varying vec4 vR;varying float vSeed;
void main(){vec3 p=position*iB.xyz,n=normal;float c=cos(iA.w),s=sin(iA.w);p.xz=mat2(c,-s,s,c)*p.xz;n.xz=mat2(c,-s,s,c)*n.xz;p+=vec3(iA.x,iA.y,-(iA.z-uS));
  vP=p;vN=n;vUv=abs(normal.z)>.5?uv:vec2(-1.);vR=iC;vSeed=iB.w;gl_Position=projectionMatrix*viewMatrix*vec4(bend(p),1.);}`;
const signFragment = /* glsl */ `
uniform sampler2D uSigns;varying vec3 vP,vN;varying vec2 vUv;varying vec4 vR;varying float vSeed;
void main(){if(uMirror>.5&&vP.y<0.)discard;if(dayAt(vP)>.5||uDepth>.5)discard;float dim=0.;vec3 v=normalize(cameraPosition-vP);vec3 c=vec3(.012);
  if(vUv.x>=0.){vec2 u=vec2(vUv.x,1.-vUv.y);float tick=floor(uTime*9.+vSeed*50.);
    float glitch=dim>.5?1.:step(.992,h11(tick*.37+vSeed));u.x=fract(u.x+glitch*(h21(vec2(floor(u.y*22.),tick))-.5)*(.08+.35*dim)*step(.55,h21(vec2(floor(u.y*13.),tick+3.))));
    vec3 t=texture2D(uSigns,(vR.xy+u*vR.zw)/2048.).rgb;float flick=.86+.14*step(.12,h11(floor(uTime*17.)+vSeed*90.));
    float led=vR.z>600.?.72+.28*step(.25,fract(u.x*170.))*step(.25,fract(u.y*85.)):1.;float d=length(vP);led=mix(led,.85,smoothstep(20.,70.,d));
    vec3 a=t*(vR.z>600.?1.05:1.75)*flick*led;c=a;}
  gl_FragColor=vec4(fogged(c,vP,v,0.)+waveCol()*waveEdge(vP),1.);}`;

type Slot = { s0: number; s1: number; kit: string; p: Place };
const col = (h: string) => new THREE.Color(h);
const NEON = ['#ff3d7b', '#36c8ff', '#ff8a3a', '#ffd0a0', '#5b7bff', '#ff4a3a'].map(col), PLASTER = ['#d9a066', '#d98b5f', '#e6c79a', '#c9694a', '#e8d7b8', '#dba878', '#cf8f7a', '#e0b45f'].map(col);
/** Which statics are worth drawing in one dimension only. */
const ONLY: Record<string, 0 | 1> = { house: 1, cafe: 1, boat: 1, aqueduct: 1, lighthouse: 1, tower: 0, sign: 0, skyline: 0, stilt: 0, totem: 0, hoop: 0 };
const EACH = ['parapet', 'retain', 'walk', 'lamp', 'person', 'rail', 'cafe', 'totem', 'under'], WILD = ['pine', 'cypress', 'palm', 'shrub'], FEW = ['pier', 'pylon', 'gantry', 'arrows', 'portal', 'tube', 'cushion', 'aqueduct', 'skyline', 'stilt', 'boat', 'lighthouse', 'hoop'];

/** Box with a hipped lid. The lid is only used by the houses. */
function blockGeometry() {
  const b = new THREE.BoxGeometry(1, 1, 1).toNonIndexed().translate(0, 0.5, 0), v: number[] = [], n: number[] = [], p = [[-0.5, 0, 0.5], [0.5, 0, 0.5], [0.5, 0, -0.5], [-0.5, 0, -0.5]], t = [[-0.18, 1, 0.18], [0.18, 1, 0.18], [0.18, 1, -0.18], [-0.18, 1, -0.18]], N = [[0, 0.6, 1], [1, 0.6, 0], [0, 0.6, -1], [-1, 0.6, 0]];
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; v.push(...p[i], ...p[j], ...t[j], ...p[i], ...t[j], ...t[i]); for (let k = 0; k < 6; k++) n.push(...N[i]); } v.push(...t[0], ...t[1], ...t[2], ...t[0], ...t[2], ...t[3]); for (let k = 0; k < 6; k++) n.push(0, 1, 0);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([...b.attributes.position.array, ...v], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([...b.attributes.normal.array, ...n], 3)); g.setAttribute('aRoof', new THREE.Float32BufferAttribute([...Array(36).fill(0), ...Array(v.length / 3).fill(1)], 1)); return g;
}

/** Dresses the road a stretch at a time, as far as the haze allows. Both dimensions are laid out together on the same plots. */
export class City {
  readonly group = new THREE.Group(); private slots: Slot[] = []; private cursor = -100; private near = [-100, -100]; private far = -100; private dirty = new Set<string>(); private rng = new Rng(4242);
  readonly statics: Record<string, Kit> = {}; private fork: THREE.Mesh | null = null; private forkFor: Segment | null = null;
  constructor(kits: Record<string, THREE.BufferGeometry>, signs: THREE.Texture, private reach: number) {
    const block = blockGeometry(), two = { side: THREE.DoubleSide };
    this.statics.tower = new Kit(block, 420, mat({ vertexShader: blockVertex, fragmentShader: towerFragment, ...two, defines: { LATE_DEPTH: 1 } })); this.statics.house = new Kit(block, 420, mat({ vertexShader: blockVertex, fragmentShader: houseFragment, ...two, defines: { LATE_DEPTH: 1 } }));
    this.statics.sign = new Kit(new THREE.BoxGeometry(1, 1, 1), 260, mat({ vertexShader: signVertex, fragmentShader: signFragment, uniforms: { uSigns: { value: signs } }, defines: { LATE_DEPTH: 1 } }));
    for (const k of EACH) this.statics[k] = new Kit(kits[k], 110); for (const k of WILD) this.statics[k] = new Kit(kits[k], 170); for (const k of FEW) this.statics[k] = new Kit(kits[k], 48, k === 'aqueduct' || k === 'skyline' || k === 'stilt' ? snakeMaterial() : undefined);
    for (const k of Object.values(this.statics)) this.group.add(k.mesh);
  }
  reset() { this.slots = []; this.cursor = this.near[0] = this.near[1] = this.far = -100; this.rng = new Rng(4242); for (const k in this.statics) this.dirty.add(k); this.forkFor = null; if (this.fork) this.fork.visible = false; }
  private add(kit: string, p: Place, len = 10) { if (ONLY[kit] !== undefined) p.mask = ONLY[kit] ? DAY_ONLY : NIGHT_ONLY; this.slots.push({ s0: p.s - len, s1: p.s + len, kit, p }); this.dirty.add(kit); }
  private block(kit: 'house' | 'tower', x: number, y: number, s: number, w: number, h: number, d: number, style: number, tint: THREE.Color, yaw = 0) { this.add(kit, { x, y, s, sx: w, sy: h, sz: d, roll: style, color: tint, seed: this.rng.next(), yaw }, d / 2 + 5); }
  private sign(r: SignRect, x: number, y: number, s: number, w: number, h: number, yaw: number) { this.add('sign', { x, y, s, sx: w, sy: h, sz: 0.35, yaw, roll: this.rng.next(), color: new THREE.Color(r.x, r.y, r.w), seed: r.h }, 4); }

  update(s: number, track: Track, day: boolean, night: boolean) {
    const until = Math.min(s + this.reach, track.end); this.tiles(until, track);
    for (const side of [0, 1]) while (this.near[side] < until) this.plot(side, track); while (this.far < until) this.horizon(track);
    if (this.slots.some(q => q.s1 < s - 90)) this.slots = this.slots.filter(q => { const keep = q.s1 >= s - 90; if (!keep) this.dirty.add(q.kit); return keep; });
    if (this.dirty.size) { for (const name of this.dirty) { const k = this.statics[name]; k.begin(); for (const q of this.slots) if (q.kit === name) k.put(q.p); k.end(); } this.dirty.clear(); }
    for (const k in ONLY) { const q = this.statics[k]; q.mesh.visible = q.count > 0 && (ONLY[k] ? day : night); }
    const f = track.forkAhead(s); if (f && f !== this.forkFor && f.s0 - s < this.reach) { this.forkFor = f; this.board(f); }
    if (this.fork) this.fork.visible = this.fork.userData.s - s > -12;
  }
  /** 20 m tiles: walls, rails, pavements, lamps, tunnel rings and the elevated line. */
  private tiles(until: number, track: Track) {
    const r = this.rng;
    while (this.cursor < until) {
      const s = this.cursor, seg = track.at(Math.max(0, s)), i = Math.round(s / 20), c = s + 10, L = Math.PI, one = (k: string, yaw = 0, mask = 2) => this.add(k, { x: 0, s: c, yaw, seed: r.next(), mask });
      if (seg.tunnel) { if (s < seg.s0 + 20) this.add('portal', { x: 0, s: seg.s0 }, 12); this.add('tube', { x: 0, s: c, seed: 0.5 }); if (s + 20 >= seg.s1) this.add('portal', { x: 0, s: seg.s1, yaw: L }, 12); }
      else if (seg.district === 'cliff') { one('parapet', L); one('retain'); for (let k = 0; k < 3; k++) { const x = 13 + r.next() ** 1.6 * 62, q = c + r.range(-10, 10), y = heightAt(x, q, 0) - 0.2; const kind = x < 18 ? 'shrub' : r.pick(['pine', 'cypress', 'pine', 'shrub']); this.add(kind, { x, y, s: q, yaw: r.range(0, 6), sy: r.range(0.8, 1.35), sx: 1.1, sz: 1.1, seed: r.next() }); } if (r.chance(0.55)) { const q = c + r.range(-8, 8); this.add(r.chance(0.6) ? 'shrub' : 'pine', { x: -r.range(11.6, 14.5), y: -1.6, s: q, yaw: r.range(0, 6), seed: r.next(), sy: r.range(0.7, 1) }); } }
      else if (seg.district === 'bridge') { one('rail'); one('rail', L); if (i % 4 === 0) this.add('pier', { x: 0, s: c }); else one('under'); if (i % 11 === 5) this.add('pylon', { x: 0, s: c, mask: 2 }, 62); }
      else { one('walk'); one('walk', L); for (const y of [0, L]) { if (r.chance(0.6)) { const x = 10.9 * (y ? -1 : 1); this.add('palm', { x, y: 0.1, s: c + 4, yaw: r.range(0, 6), sy: r.range(0.85, 1.2), seed: r.next() }); } if (r.chance(0.7)) one('person', y); if (r.chance(0.45)) one('cafe', y); if (r.chance(0.5)) one('totem', y); } if (i % 9 === 4) this.add('hoop', { x: 0, s: c }); }
      if (!seg.tunnel && i % 2 === 0) for (const y of [0, L]) if (seg.district !== 'cliff' || y === L || i % 4 === 0) this.add('lamp', { x: 0, s, yaw: y });
      // The elevated line keeps to the seaward side, high enough to see the water under it.
      if (seg.district !== 'town' && s > seg.s0 + 60 && s < seg.s1 - 80) { this.add('skyline', { x: -27, y: 15, s: c }); if (i % 3 === 0) this.add('stilt', { x: -27, y: 15, s: c }); if (seg.district === 'cliff' && i % 60 > 25 && i % 60 < 35) this.add('aqueduct', { x: -27, y: 15, s: c }); }
      if (!seg.tunnel && i % 23 === 14 && s < seg.s1 - 200) { this.add('gantry', { x: 0, s: c, mask: NIGHT_ONLY }); for (const x of [-5.2, 5.2]) this.sign(r.pick(WIDE), x, 7.8, c - 0.5, 5.4, 2.7, 0); }
      this.cursor += 20;
    }
  }
  /** The front row in town, villas on the hills, neon on the cliffs. */
  private plot(side: number, track: Track) {
    const r = this.rng, sg = side ? 1 : -1, s = this.near[side], seg = track.at(Math.max(0, s));
    if (seg.tunnel || s < seg.s0 + 14 || s > seg.s1 - 22) { this.near[side] += 8; return; }
    if (seg.district === 'bridge') { this.near[side] += 60; return; }
    if (seg.district === 'cliff') {
      if (side) { const x = r.range(26, 75), len = r.range(8, 13), y = heightAt(x - 5, s + 7, 0) - 1.5; if (r.chance(0.55)) { this.block('house', x, y, s + 7, r.range(8, 12), r.range(6.5, 10), len, 0, r.pick(PLASTER), r.range(-0.25, 0.25)); if (r.chance(0.5)) this.block('house', x + 7, y + 1, s + 9 + len / 2, 7, r.range(4, 7), 8, 0, r.pick(PLASTER)); } if (r.chance(0.6)) this.block('tower', x + 8, y - 4, s + 7, r.range(12, 20), r.range(26, 74), r.range(12, 20), r.int(0, 3), r.pick(NEON)); if (r.chance(0.35)) this.sign(r.pick(r.chance(0.5) ? WIDE : SCREENS), 14.5, r.range(6, 9), s + 6, 9, 4.5, -1.0); this.near[1] += r.range(15, 34); }
      else { if (r.chance(0.4)) this.sign(r.pick(TALL), -12.2, 4.6, s, 1.9, 7.6, 0); this.near[0] += r.range(50, 90); }
      return;
    }
    // Town: a terrace of narrow houses by day, one tower on the same frontage at night.
    const len = r.range(17, 30), depth = r.range(13, 18), x = sg * (15.2 + depth / 2), n = Math.max(2, Math.round(len / 9)); for (let i = 0; i < n; i++) { const w = len / n, st = r.int(2, 4); this.block('house', x + sg * r.range(0, 1.2), 0, s + w * (i + 0.5), depth, 3.2 * st + 0.9, w - 0.05, 0, r.pick(PLASTER)); if (r.chance(0.6)) this.block('house', sg * (15.2 + depth + 8), side ? 2 : -1, s + w * (i + 0.5), 13, 3.2 * (st + r.int(0, 2)) + 1, w, 0, r.pick(PLASTER)); }
    if (side) for (let i = 0; i < 2; i++) { const hx = r.range(58, 130), hs = s + r.range(0, len); this.block('house', hx, heightAt(hx - 4, hs, 1) - 1.5, hs, r.range(9, 13), r.range(7, 12), r.range(9, 12), 0, r.pick(PLASTER)); }
    const tall = r.next(), h = tall > 0.7 ? r.range(80, 150) : tall > 0.3 ? r.range(36, 78) : r.range(18, 30), tint = r.pick(NEON), mid = s + len / 2, st = r.int(0, 3);
    if (h > 50) { const ph = r.range(9, 18); this.block('tower', x, 0, mid, depth, ph, len, r.int(1, 2), tint); this.block('tower', x + sg * 2, ph, mid, depth - 4, h * 0.65, len - 5, st, tint); this.block('tower', x + sg * 3, ph + h * 0.65, mid, depth - 7, h * 0.35, len - 10, st, tint); } else this.block('tower', x, 0, mid, depth, h, len, r.int(0, 2), tint);
    const q = r.int(1, 3); for (let i = 0; i < q; i++) this.sign(r.pick(TALL), sg * (13.9 - (i % 2) * 0.2), r.range(8.5, 14), s + 2 + (i + r.next()) * (len - 4) / q, 1.9, 7.6, 0);
    if (r.chance(0.45)) this.sign(r.pick(WIDE), sg * 14.9, r.range(6.5, 11), mid, 9, 4.5, -sg * 1.35); if (r.chance(0.2)) this.sign(r.pick(SCREENS), sg * 14.4, r.range(17, 24), mid, 17, 8.5, -sg * 1.05);
    this.near[side] += len + (r.chance(0.25) ? 6 : 0.3);
  }
  /** Mid-distance: towers standing in the bay at night, sails and a lighthouse by day. */
  private horizon(track: Track) {
    const r = this.rng, s = this.far, seg = track.at(Math.max(0, s)); this.far += r.range(26, 46); if (seg.tunnel) return;
    for (const sg of seg.district === 'bridge' ? [-1, 1] : [-1]) { const w = r.range(16, 34); this.block('tower', sg * r.range(105, 260), SEA - 2, s, w, r.range(50, 170), w, r.int(0, 3), r.pick(NEON)); if (r.chance(0.5)) this.block('tower', sg * r.range(85, 130), SEA - 2, s + 14, w * 0.7, r.range(24, 60), w * 0.7, r.int(0, 3), r.pick(NEON)); if (r.chance(0.35)) this.add('boat', { x: sg * r.range(60, 220), y: SEA, s, yaw: r.range(0, 6), sx: 1.3, sy: 1.3, sz: 1.3, seed: r.next() }); }
    if (seg.district === 'town') for (let k = 0; k < 2; k++) { const w = r.range(20, 34); this.block('tower', r.range(60, 150), -2, s + k * 12, w, r.range(70, 200), w, r.int(0, 3), r.pick(NEON)); }
    if (r.chance(0.05)) this.add('lighthouse', { x: -r.range(70, 90), y: SEA - 1, s }, 10);
  }
  private board(f: Segment) {
    const l = DISTRICTS[f.left!].name, r = DISTRICTS[f.right!].name; const t = forkTexture(l, r);
    if (!this.fork) { const m = mat({ vertexShader: `uniform float uAt;varying vec2 vUv;varying vec3 vP;void main(){vUv=uv;vP=position+vec3(0.,7.9,-(uAt-uS));gl_Position=projectionMatrix*viewMatrix*vec4(bend(vP),1.);}`, fragmentShader: `uniform sampler2D uTex;varying vec2 vUv;varying vec3 vP;void main(){if(uMirror>.5&&vP.y<0.)discard;if(uDepth>.5)discard;float d=dayAt(vP);vec3 t=texture2D(uTex,vUv).rgb;vec3 c=mix(t*3.,vec3(.02,.10,.16)*(1.-step(.25,max(t.r,t.g)))+vec3(.85)*step(.25,max(t.r,t.g)),d);gl_FragColor=vec4(c,1.);}`, uniforms: { uTex: { value: t }, uAt: { value: 0 } } }); this.fork = new THREE.Mesh(new THREE.PlaneGeometry(19.2, 3), m); this.fork.frustumCulled = false; this.group.add(this.fork); }
    const m = this.fork.material as THREE.ShaderMaterial; (m.uniforms.uTex.value as THREE.Texture).dispose(); m.uniforms.uTex.value = t; m.uniforms.uAt.value = f.s0 - 150.4; this.fork.userData.s = f.s0 - 150.4; this.add('gantry', { x: 0, s: f.s0 - 150 }); this.add('arrows', { x: 0, s: f.s0 - 150 }); this.add('cushion', { x: 0, s: f.s0 - 2 }, 8);
  }
}
