import * as THREE from 'three';
import { NOISE } from '../shaders/noise';
import type { Look } from './looks';

const col = (c: number): THREE.Color => new THREE.Color(c);
/** Sky dome with sun, layered clouds, stars, and arena-specific features (planet, storm wall). */
export const makeSky = (k: Look): THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial> => {
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false,
    uniforms: { uZ: { value: col(k.zenith) }, uH: { value: col(k.horizon) }, uN: { value: col(k.nadir) }, uS: { value: col(k.sunCol) }, uSun: { value: new THREE.Vector3(...k.sunDir).normalize() }, uC: { value: col(k.cloud) }, uCA: { value: k.cloudAmt }, uSt: { value: k.stars }, uT: { value: 0 }, uFlash: { value: 0 }, uPlanet: { value: k.feature === 'planet' ? 1 : 0 }, uStorm: { value: k.feature === 'storm' ? 1 : 0 } },
    vertexShader: 'varying vec3 vD;void main(){vD=normalize(position);vec4 p=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.);gl_Position=p.xyww;}',
    fragmentShader: `${NOISE}
uniform vec3 uZ,uH,uN,uS,uSun,uC;uniform float uCA,uSt,uT,uFlash,uPlanet,uStorm;varying vec3 vD;
void main(){vec3 d=normalize(vD);float h=d.y;
 vec3 c=mix(uH,uZ,pow(smoothstep(-.02,.75,h),.62));c=mix(c,uN,smoothstep(.02,-.45,h));
 float sd=max(dot(d,uSun),0.);c+=uS*(pow(sd,900.)*7.+pow(sd,60.)*.5+pow(sd,7.)*.22);
 if(uSt>.01){vec3 q=d*170.;vec3 id=floor(q);float r=hash1(id);float s=smoothstep(.45,.0,length(fract(q)-.5))*step(.985,r);c+=uSt*s*(1.2+.8*sin(uT*2.+r*400.))*mix(vec3(.7,.85,1.),vec3(1.,.8,.6),hash1(id+3.))*smoothstep(-.1,.25,h+uPlanet);}
 float hh=abs(h)+.09;vec3 cp=vec3(d.xz/hh*1.15,uT*.012);float n=fbm(cp+vec3(uT*.01,0.,0.)),n2=fbm(cp*1.9+vec3(4.,uT*.02,1.));
 float cl=smoothstep(1.02-uCA*.78,1.18-uCA*.4,n+n2*.38)*smoothstep(.0,.16,abs(h))*(1.-uPlanet*.55);
 float lit=.62+.38*smoothstep(.2,.75,n2)+pow(sd,3.)*.5;c=mix(c,uC*lit+uFlash*vec3(.7,.75,1.)*n2*2.,cl*.82);
 if(uStorm>.5){float a=atan(d.x,d.z);float w=fbm(vec3(a*3.+uT*.05,h*5.-uT*.03,2.));c=mix(c,c*.55+uFlash*.6*w,smoothstep(.45,-.1,h)*.6);}
 if(uPlanet>.5){vec3 pc=normalize(vec3(.35,-.42,-.84));float a=dot(d,pc);float R=.78;if(a>R){vec3 pn=normalize(d-pc*(a-sqrt(max(0.,a*a-(1.-(1.-R*R))))));vec3 e=normalize(pn-pc*.2);float land=fbm(e*3.2),cc=fbm(e*6.+uT*.004);vec3 s=mix(vec3(.02,.09,.24),vec3(.12,.2,.1),smoothstep(.5,.56,land));s=mix(s,vec3(.85),smoothstep(.5,.72,cc)*.85);float l=smoothstep(-.25,.7,dot(-e,-uSun)*-.6+.35);float edge=smoothstep(R,R+.05,a);c=s*l*1.3*edge+vec3(.25,.55,1.)*(1.-smoothstep(R,R+.09,a))*1.1*l;}c+=vec3(.2,.5,1.)*smoothstep(R-.07,R,a)*step(a,R)*.6;}
 gl_FragColor=vec4(c,1.);}` });
  const s = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), m); s.scale.setScalar(900); s.frustumCulled = false; s.renderOrder = -10;
  return s;
};

/** Slow rolling cloud sea far below the arena. Hides the "floor" and sells altitude. */
export const makeSea = (k: Look): THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> => {
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uA: { value: col(k.seaCol) }, uB: { value: col(k.seaCol2) }, uF: { value: col(k.horizon) }, uT: { value: 0 }, uFlash: { value: 0 } },
    vertexShader: 'varying vec3 vP;void main(){vec4 w=modelMatrix*vec4(position,1.);vP=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}',
    fragmentShader: `${NOISE}uniform vec3 uA,uB,uF;uniform float uT,uFlash;varying vec3 vP;void main(){vec3 p=vec3(vP.xz*.011,uT*.03);float n=fbm(p+vec3(uT*.015,0.,0.)),m=fbm(p*2.7+n);float v=n*.65+m*.45;vec3 c=mix(uA,uB,smoothstep(.34,.78,v))+uFlash*vec3(.4,.45,.7)*m;float r=length(vP.xz);c=mix(c,uF,smoothstep(150.,640.,r));gl_FragColor=vec4(c,smoothstep(.18,.5,v+smoothstep(120.,320.,r)*.5)*(1.-smoothstep(520.,700.,r)));}` });
  const s = new THREE.Mesh(new THREE.PlaneGeometry(1500, 1500), m); s.rotation.x = -Math.PI / 2; s.position.y = -26; s.renderOrder = -5; return s;
};
