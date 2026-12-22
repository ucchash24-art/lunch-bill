import * as THREE from 'three';
import { ENV_GLSL, type Env } from './env';

/** Sky dome with sun, layered clouds and stars. */
export function makeSky(env: Env) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: env.u,
    vertexShader: `varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); gl_Position = p.xyww; }`,
    fragmentShader: ENV_GLSL + `
varying vec3 vD;
void main(){
  vec3 d = normalize(vD); vec3 c = skyBase(d);
  float s = max(dot(d,uSunDir),0.), up = max(d.y,0.);
  c += uSunCol*(smoothstep(.99935,.9997,s)*9. + pow(s,420.)*2.4)*(1.-uStorm*.85);
  vec2 uv = d.xz/(up+.16);
  float t = uTime*.004;
  float a = texture2D(uTex, uv*.09+vec2(t,t*1.7)).a, b = texture2D(uTex, uv*.27+vec2(-t,t*2.6)).a, e = texture2D(uTex, uv*.8+vec2(t*2.,0.)).a;
  float n = a*.62+b*.28+e*.1;
  float cov = mix(.52,.3,uStorm);
  float cl = smoothstep(cov, cov+.2, n)*smoothstep(.0,.12,d.y);
  float edge = 1.-smoothstep(cov+.03, cov+.26, n);
  vec3 lit = mix(uCloud*mix(.32,.13,uStorm)+uZenith*.4, uCloud*.75+uSunCol*(.35+2.*pow(s,8.)), edge*(.35+.65*pow(s,2.)));
  lit += vec3(.6,.75,1.)*uFlash*(.4+a);
  c = mix(c, lit, cl*(.75+.2*uStorm));
  vec3 sp = floor(d*190.); float st = fract(sin(dot(sp,vec3(12.98,78.2,37.7)))*43758.5);
  c += step(.9972,st)*smoothstep(.1,.5,d.y)*uLumen*(1.-cl)*(.5+.5*sin(uTime*2.+st*900.))*.9;
  gl_FragColor = vec4(c,1.);
  finish
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 24), mat);
  m.frustumCulled = false; m.renderOrder = -10;
  return m;
}
