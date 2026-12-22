import * as THREE from 'three';

/**
 * Uniforms shared by every material. Change a value here and the whole world follows.
 * Shaders call the present "day" (1) and the echo night (0): the same road at golden hour and in a future blue hour.
 */
export const U = {
  uTime: { value: 0 }, uS: { value: 0 }, uBend: { value: new THREE.Vector2() }, uMirror: { value: 0 }, uDepth: { value: 0 },
  uDayNow: { value: 1 }, uDayPrev: { value: 1 }, uWave: { value: 9999 }, uWaveAt: { value: new THREE.Vector3() }, uWaveOn: { value: 0 },
  uLamp: { value: new THREE.Color(1, 0.62, 0.3) }, uTunnel: { value: 0 }, uWet: { value: 1 }, uRain: { value: 0.6 }, uFlash: { value: 0 },
  uSun: { value: new THREE.Vector3(-0.95, 0.3, -0.8).normalize() }, uHead: { value: 0 }, uHeadlight: { value: 1 }, uCarX: { value: new THREE.Vector2() },
  uPt: { value: Array.from({ length: 4 }, () => new THREE.Vector4(0, -99, 0, 1)) }, uPc: { value: Array.from({ length: 4 }, () => new THREE.Color(0, 0, 0)) },
  uSeg: { value: Array.from({ length: 4 }, () => new THREE.Vector4(-1, -1, 0, 0)) },
  uNoise: { value: null as THREE.Texture | null }, uShadow: { value: null as THREE.Texture | null }, uShadowM: { value: new THREE.Matrix4() }, uShadowOn: { value: 0 },
};
export const LAMP_GAP = 40;
export const SEA = -17;

export const GLSL = /* glsl */ `
uniform float uTime,uS,uMirror,uDepth,uDayNow,uDayPrev,uWave,uWaveOn,uTunnel,uWet,uRain,uFlash,uHead,uHeadlight,uShadowOn;
uniform vec2 uBend,uCarX;uniform vec3 uWaveAt,uLamp,uSun;uniform vec4 uPt[4],uSeg[4];uniform vec3 uPc[4];uniform sampler2D uNoise,uShadow;uniform mat4 uShadowM;
float h11(float p){p=fract(p*.1031);p*=p+33.33;p*=p+p;return fract(p);}
float h21(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
// World space is straight, z = -(s - uS). The road's curve is applied last: a parabola that settles into a straight line.
vec3 bend(vec3 p){float d=max(0.,-p.z);float x=d<240.?d*d:480.*d-57600.;p.x+=uBend.x*x;p.y+=uBend.y*57600.*(1.-exp(-d*d/57600.))*(1.-2.*uMirror);return p;}
// 1 in the present, 0 in the echo. The boundary is a sphere racing out from the car.
float dayAt(vec3 p){float d=length(p-uWaveAt)+sin(p.y*1.7+p.x*.9)*.6;return mix(uDayNow,uDayPrev,smoothstep(uWave-1.,uWave+1.,d));}
float waveEdge(vec3 p){float d=length(p-uWaveAt)-uWave;return uWaveOn*exp(-d*d/(4.+uWave*.12));}
vec3 waveCol(){return mix(vec3(.30,.85,1.5),vec3(1.6,.80,.32),uDayNow);}
// 0 cliff road (sea left, rock right), 1 town, 2 bridge, 3 tunnel
float segAt(float s){for(int i=0;i<4;i++)if(s>=uSeg[i].x&&s<uSeg[i].y)return uSeg[i].z;return 1.;}
// How close the road is to a tunnel mouth: headlands climb out of the sea to meet the portal.
float mouth(float s){for(int i=0;i<4;i++)if(s>=uSeg[i].x&&s<uSeg[i].y)return max(smoothstep(uSeg[i].y-130.,uSeg[i].y-14.,s),smoothstep(uSeg[i].x+110.,uSeg[i].x+10.,s));return 0.;}
float terrainH(float x,float s){
  float g=segAt(s),a=abs(x)-10.6,sd=sign(x);if(a<-.3&&g<2.5)return -.7;vec4 n=textureLod(uNoise,vec2(s*.0042+sd*.31,x*.0052),0.),m=textureLod(uNoise,vec2(s*.021,x*.026+.4),0.);
  float crag=(m.r-.5)*9.+(m.g-.5)*2.4;
  float up=smoothstep(1.5,8.+9.*n.r,a);float hill=up*(7.+30.*n.r)+max(a-9.,0.)*(.30+.55*n.a)+crag*up;
  float down=smoothstep(.6,13.+12.*n.a,a);float shore=-.35-down*27.+crag*down*1.3;
  if(g<.5)return sd>0.?hill:mix(shore,mix(hill,-30.,smoothstep(40.,190.,a)),mouth(s));
  if(g<1.5)return sd>0.?-.4+max(a-46.,0.)*(.5+.4*n.r)+crag*smoothstep(46.,60.,a)*.6:-.4-smoothstep(38.,62.,a)*24.;
  if(g<2.5)return mix(-46.,mix(hill-1.,-30.,smoothstep(50.,200.,a)),mouth(s));
  float t=14.5+max(0.,14.*n.r+a*.55)*step(-1.,a)+crag*.55;return sd<0.?mix(t,-30.,smoothstep(50.,220.,a)):t;
}
vec3 skyBase(vec3 d,float day){
  float h=max(d.y,0.);vec2 z=normalize(d.xz+1e-4);
  vec3 a=mix(vec3(.060,.098,.230),vec3(.008,.024,.098),pow(h,.40));
  a+=vec3(.20,.045,.12)*exp(-h*9.)*smoothstep(-.3,1.,dot(z,normalize(vec2(-.9,-1.))));a+=vec3(.015,.10,.14)*exp(-h*7.);
  a+=uFlash*vec3(.5,.6,.9)*(.35+.65*h);
  float s=max(dot(d,uSun),0.);
  vec3 b=mix(vec3(.84,.50,.31),vec3(.33,.47,.67),smoothstep(0.,.24,h));b=mix(b,vec3(.105,.235,.46),smoothstep(.16,.85,h));
  b=mix(b,vec3(1.40,.70,.30),pow(s,6.)*exp(-h*4.)*.7);b+=vec3(2.2,1.15,.45)*pow(s,42.)*.55;
  return mix(a,b,day);
}
// A dense far city across the water at night; ranges of blue headlands by day.
vec3 skyline(vec3 d,float day,vec3 c){
  float az=atan(d.x,-d.z),h=d.y;az=(abs(az)>1.5708?sign(az)*3.14159-az:az)+uHead;if(h>.36||h<-.02)return c;vec3 rim=skyBase(normalize(vec3(d.x,.02,d.z)),day);
  vec3 a=c,b=c;
  if(day<.99)for(int i=3;i>=0;i--){float f=float(i),N=46.+f*24.,x=az*N+f*9.7,k=floor(x),w=fract(x);float mass=texture2D(uNoise,vec2(az*.35+f*.21,.37)).r;
    float top=(.016+f*.012)+(.085+f*.028)*pow(h11(k*1.7+f*37.),1.7)*smoothstep(.30,.62,mass)*1.35;float in1=step(.05,w)*step(w,.95);float spire=step(.86,h11(k*5.3+f))*step(abs(w-.5),.035)*.02;
    if(h<top*(w<.28||w>.72?.82:1.)+spire&&in1>.5){vec3 body=mix(vec3(.012,.020,.050),rim,.12+f*.17);vec2 g=vec2(w*(5.+f),h*(330.-f*30.));vec2 id=floor(g);float r=h21(id+vec2(k*7.,f*31.));float strip=step(.84,h21(vec2(id.y,k+f*3.)));
      float lit=max(step(.60,r),strip*step(.2,r))*step(.18,fract(g.x))*step(.30,fract(g.y));float t=h11(k*3.1+f);vec3 lc=t<.55?vec3(1.,.70,.42):t<.86?vec3(.62,.86,1.):vec3(1.,.32,.52);body+=lit*lc*(.95-.17*f)*(.35+.65*r);
      float sign_=step(.80,h11(k*8.7+f*2.))*step(.30,w)*step(w,.46)*step(top*.35,h)*step(h,top*.8);body+=sign_*(h11(k*2.2)>.5?vec3(1.8,.16,.30):vec3(.14,1.2,1.6))*(.5+.5*step(.3,fract(h*240.)));
      body+=vec3(3.,.3,.2)*step(.7,h11(k*4.4+f))*smoothstep(.006,.0,length(vec2((w-.5)*.03,h-top-spire)))*step(.5,fract(uTime*.5+h11(k)));a=body;}}
  if(day>.01)for(int i=3;i>=0;i--){float f=float(i);vec4 n=texture2D(uNoise,vec2(az*.19+f*.27,.13+f*.2)),m=texture2D(uNoise,vec2(az*1.3+f*.4,.6));float top=(n.r-.36)*(.20+.10*f)+(m.r-.5)*.012+.006*f;if(h<top)b=mix(mix(vec3(.17,.20,.235),vec3(.20,.17,.16),smoothstep(0.,.05,h)),rim,.34+.17*f)*(1.+.25*smoothstep(.0,.03,top-h)*0.);}
  return mix(a,b,day);
}
vec3 fogged(vec3 c,vec3 p,vec3 v,float day){
  float d=length(p.xz);float f=1.-exp(-pow(d*mix(.0021+.0011*uRain,.00105,day),1.3));f*=mix(1.,exp(-max(p.y,0.)*.008),.75);
  vec3 q=-v;q.y=max(q.y,.02);vec3 fc=skyBase(normalize(q),day)*mix(1.,.92,day);fc=mix(fc,mix(vec3(.02,.05,.07),vec3(.07,.045,.02),day),uTunnel*.85);
  return mix(c,fc,clamp(f,0.,1.));
}
float sunShadow(vec3 p,vec3 n){
  if(uShadowOn<.5)return 1.;vec4 q=uShadowM*vec4(bend(p+n*.06),1.);vec3 s=q.xyz*.5+.5;vec2 e=min(s.xy,1.-s.xy);if(min(e.x,e.y)<0.||s.z>1.)return 1.;
  float a=h21(gl_FragCoord.xy)*6.28;mat2 r=mat2(cos(a),sin(a),-sin(a),cos(a));float o=0.;
  o+=step(s.z-.0011,texture2D(uShadow,s.xy+r*vec2(.0004,.0002)).r);o+=step(s.z-.0011,texture2D(uShadow,s.xy+r*vec2(-.0007,.0004)).r);o+=step(s.z-.0011,texture2D(uShadow,s.xy+r*vec2(.0003,-.0010)).r);
  o+=step(s.z-.0011,texture2D(uShadow,s.xy+r*vec2(-.0009,-.0009)).r);o+=step(s.z-.0011,texture2D(uShadow,s.xy+r*vec2(.0012,.0009)).r);
  return mix(1.,o*.2,smoothstep(0.,.06,min(e.x,e.y)));
}
vec3 envAt(vec3 p,vec3 r,float rough,float day){
  vec3 rr=normalize(vec3(r.x,abs(r.y)+.015,r.z));vec3 c=skyBase(rr,day);
  float g=segAt(uS-p.z);
  if(day>.01){float land=smoothstep(.0,.05+rough*.2,(p.x*.0+r.x>0.?1.:g>.5&&g<1.5?1.:0.)*(.34-r.y));if(g>1.5)land=0.;c=mix(c,mix(c,vec3(.30,.20,.13)+.12*texture2D(uNoise,vec2(r.y*1.4,(uS-p.z)*.02+atan(r.x,-r.z))).r,land*.85),day);c=mix(c,vec3(.10,.085,.075),smoothstep(.0,-.15,r.y)*day);}
  if(day<.99){vec3 n=c*0.;
    if(r.y>.02){float t=(8.4-p.y)/max(r.y,.02);vec3 q=p+r*t;float s=uS-q.z,k=abs(fract(s/${LAMP_GAP}.+.5)-.5)*${LAMP_GAP}.;float w=mix(.4,3.,rough);n+=uLamp*exp(-k*k/(w*w))*exp(-pow((abs(q.x)-8.6)/(1.2+rough*2.),2.))*mix(10.,2.,rough)*(1.-uTunnel);
      n+=uTunnel*vec3(.6,.9,1.)*exp(-pow(q.x/(1.+rough*2.),2.))*4.*smoothstep(.4,.5,abs(fract(s/10.)-.5)+.25);}
    float x=atan(r.x,-r.z)*17.+(uS-p.z)*.09,id=floor(x),k=h11(id*3.7);float band=smoothstep(.0,.06,r.y)*smoothstep(.7,.12,r.y)*smoothstep(.05,.3,fract(x))*smoothstep(.95,.7,fract(x));
    n+=mix(vec3(1.,.62,.34),mix(vec3(.10,.65,1.),vec3(1.,.12,.36),step(.8,k)),step(.55,k))*band*step(.5,h11(id*9.1))*(.35+.65*smoothstep(.2,.6,fract(r.y*9.+k*5.)))*.7*(1.-uTunnel);c+=n*(1.-day);}
  return c;
}
vec3 brdf(vec3 n,vec3 v,vec3 l,vec3 alb,float rough,float metal){
  float nl=max(dot(n,l),0.);vec3 h=normalize(v+l);float nh=max(dot(n,h),0.),vh=max(dot(v,h),0.);float a=max(rough*rough,.02),a2=a*a;float d=nh*nh*(a2-1.)+1.;float D=min(a2/(3.14*d*d),24.);
  vec3 f0=mix(vec3(.04),alb,metal);vec3 F=f0+(1.-f0)*pow(1.-vh,5.);return nl*(alb*(1.-metal)*.32+F*D*.25);
}
vec3 cityLight(vec3 p,vec3 n,vec3 v,vec3 alb,float rough,float metal,float day){
  float up=n.y*.5+.5;vec3 c=vec3(0.);
  if(day<.99){ // blue hour: soft sky, street lamps every ${LAMP_GAP} m, neon bounce
    vec3 amb=mix(vec3(.030,.036,.062),vec3(.070,.115,.235),up)*(1.-.8*uTunnel);amb+=exp(-max(p.y,0.)*.045)*(1.-uTunnel)*(vec3(.085,.020,.055)*max(-n.x*sign(p.x)+.4,0.)+vec3(.012,.055,.075)*max(n.x*sign(p.x)+.5,0.));amb+=uFlash*vec3(.5,.6,.9)*up;
    vec3 a=alb*amb*(1.-metal*.6);
    if(p.y<30.){float k=floor((uS-p.z)/${LAMP_GAP}.+.5)*${LAMP_GAP}.;vec3 lc=mix(uLamp,vec3(.62,.88,1.),uTunnel);for(int i=0;i<2;i++){float sd=i==0?-1.:1.;vec3 L=mix(vec3(sd*8.6,8.2,uS-k),vec3(sd*2.6,6.6,p.z),uTunnel)-p;float d2=dot(L,L);vec3 l=L/sqrt(d2);a+=lc*brdf(n,v,l,alb,rough,metal)*mix(smoothstep(.0,.7,l.y),1.,.25+.75*uTunnel)*(mix(520.,190.,uTunnel)/(d2+30.));}}
    c+=a*(1.-day);}
  if(day>.01){ // golden hour: one low sun, cool sky fill, warm bounce off the road
    float nl=max(dot(n,uSun),0.);float sh=nl>.0?sunShadow(p,n):0.;sh*=1.-uTunnel;vec3 fill=mix(vec3(.30,.205,.14),vec3(.40,.52,.74),up)*(.66+.34*up);fill+=vec3(.30,.16,.07)*max(dot(n,normalize(vec3(-uSun.x,.0,-uSun.z))),0.)*.35;
    vec3 b=alb*fill*(1.-metal*.45)*.78+vec3(1.,.585,.285)*brdf(n,v,uSun,alb,rough,metal)*7.6*sh;b*=mix(1.,.10,uTunnel);
    if(uTunnel>.01){for(int i=0;i<2;i++){vec3 L=vec3(i==0?-2.6:2.6,6.6,p.z)-p;float d2=dot(L,L);b+=uTunnel*vec3(1.,.62,.26)*brdf(n,v,L/sqrt(d2),alb,rough,metal)*(62./(d2+30.));}}
    c+=b*day;}
  for(int i=0;i<4;i++){vec3 L=uPt[i].xyz-p;float d2=dot(L,L);if(d2<uPt[i].w*uPt[i].w){float w=1.-sqrt(d2)/uPt[i].w;c+=uPc[i]*brdf(n,v,normalize(L),alb,rough,metal)*w*w*(30./(d2*.4+5.));}}
  float hl=uHeadlight*max(1.-day,uTunnel);if(hl>.01){vec3 H=vec3(uCarX.x,uCarX.y+.75,-2.1)-p;if(H.z>0.){float d=length(H);vec3 l=H/d;vec2 q=l.xy/max(l.z,.05);c+=vec3(1.,.95,.86)*brdf(n,v,l,alb,max(rough,.5),metal)*exp(-pow(abs(q.x)*3.1,2.))*exp(-pow((q.y-.02)*7.5,2.))*hl*330./(d*d*.35+190.)*smoothstep(150.,40.,d);}}
  float fr=pow(1.-max(dot(n,v),0.),5.);vec3 f0=mix(vec3(.04),alb,metal);c+=envAt(p,reflect(-v,n),rough,day)*(1.-.88*uTunnel*day)*(f0+(1.-f0)*fr*(1.-rough*.6))*(1.-rough*.8);
  return c;
}
`;
/** Every world material also knows how to write plain depth, which is how it casts a shadow. */
const DEPTH = 'if(uDepth>.5){gl_FragColor=vec4(1.);return;}';
export const mat = (p: THREE.ShaderMaterialParameters & { flat?: boolean }) => { const { flat, ...rest } = p; let f = p.fragmentShader!; if (!flat) { const i = f.lastIndexOf('void main(){') + 12; f = f.slice(0, i) + (rest.defines?.LATE_DEPTH ? '' : DEPTH) + f.slice(i); } return new THREE.ShaderMaterial({ ...rest, uniforms: { ...U, ...p.uniforms }, vertexShader: GLSL.replace('float sunShadow(vec3 p,vec3 n){', 'float sunShadow(vec3 p,vec3 n){return 1.;}float unusedShadow(vec3 p,vec3 n){').replace('h21(gl_FragCoord.xy)', '0.') + p.vertexShader, fragmentShader: GLSL + f }); };
