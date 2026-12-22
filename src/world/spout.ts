import * as THREE from 'three';
import { ENV_GLSL, type Env } from './env';

/** Twisting waterspouts that mark whirlpools from board level. */
export class Spouts {
  readonly group = new THREE.Group(); private pool: THREE.Mesh<THREE.CylinderGeometry, THREE.ShaderMaterial>[];
  constructor(env: Env, n: number) {
    const g = new THREE.CylinderGeometry(1, 1, 1, 28, 24, true); g.translate(0, 0.5, 0);
    this.pool = Array.from({ length: n }, () => {
      const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { ...env.u, uK: { value: 0 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
        vertexShader: ENV_GLSL + `varying vec2 vU; varying vec3 vP; varying float vE; void main(){ vU = uv; float h = position.y;
  float r = 1.1+h*h*5.2+.5*exp(-h*14.)*5.; vec3 p = vec3(position.x*r, h*34., position.z*r); p.x += sin(h*4.+uTime*2.3)*h*2.6; p.z += cos(h*3.4+uTime*1.9)*h*2.;
  vec4 w = modelMatrix*vec4(p,1.); vP = w.xyz; vE = abs(dot(normalize(vec3(position.x,0.,position.z)),normalize(vec3(cameraPosition.x-w.x,0.,cameraPosition.z-w.z)))); gl_Position = projectionMatrix*viewMatrix*w; }`,
        fragmentShader: ENV_GLSL + `varying vec2 vU; varying vec3 vP; varying float vE; uniform float uK; void main(){
  float a = texture2D(uTex, vec2(vU.x*1.+vU.y*1.6-uTime*.9, vU.y*.5-uTime*.12)).a, b = texture2D(uTex, vec2(vU.x*3.+vU.y*4.-uTime*2.2, vU.y*1.3)).a;
  float d = smoothstep(.28,.6,a*.6+b*.45)*smoothstep(0.,.45,vE)*(1.-smoothstep(.45,1.,vU.y));
  vec3 c = uHorizon*.5+uZenith*.7+uSunCol*.4+.14+uFlash*.4+uGlow*uLumen*.7;
  gl_FragColor = vec4(applyFog(c*(.6+.7*b),vP,cameraPosition), d*uK);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}` })); m.frustumCulled = false; m.visible = false; m.renderOrder = 4; this.group.add(m); return m;
    });
  }
  set(i: number, x: number, y: number, z: number, k: number) { const m = this.pool[i]; m.visible = k > 0.01; m.position.set(x, y, z); m.material.uniforms.uK.value = k; }
}
