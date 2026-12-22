import * as THREE from 'three';
import { ENV_GLSL, type Env } from './env';

/** Torn sheets of water thrown out in a ring: around the direction of travel for wave hits, or straight up for landings. */
export class Crowns {
  readonly group = new THREE.Group(); private list: { m: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>; t: number; life: number; drift: number }[]; private next = 0;
  constructor(env: Env, n = 10) {
    const g = new THREE.CylinderGeometry(1, 1, 1, 72, 12, true);
    this.list = Array.from({ length: n }, () => {
      const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide,
        uniforms: { ...env.u, uK: { value: 0 }, uSize: { value: new THREE.Vector4() }, uUp: { value: 0 } },
        vertexShader: ENV_GLSL + `uniform float uK, uUp; uniform vec4 uSize; varying vec2 vU; varying vec3 vP;
void main(){ float a = uv.x*6.28318, v = uv.y, g = 1.-pow(1.-uK,2.6); vU = vec2(uv.x, v);
  float j = texture2D(uTex, vec2(uv.x*3.+uSize.w, uSize.w)).a, reach = (.55+1.0*j)*uSize.x*g;
  float r = uSize.z+(.12+v)*reach, h = v*(1.-.35*v)*uSize.y*g*(.6+.8*j);
  // ring in the plane across the direction of travel, or flat on the water
  vec3 p = mix(vec3(cos(a)*r, sin(a)*r, -h), vec3(cos(a)*r*.7, h, sin(a)*r*.7), uUp); p.y -= 9.*uK*uK*v*(1.-.5*uUp);
  vec4 w = modelMatrix*vec4(p,1.); vP = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
        fragmentShader: ENV_GLSL + `uniform float uK; uniform vec4 uSize; varying vec2 vU; varying vec3 vP;
void main(){ float v = vU.y;
  float a = texture2D(uTex, vec2(vU.x*5.+uSize.w, v*.42-uK*.35+uSize.w)).a, b = texture2D(uTex, vec2(vU.x*17.+uSize.w*3., v*1.1-uK*.7)).a, c = texture2D(uTex, vec2(vU.x*41., v*3.2-uK)).a;
  float d = a*.5+b*.34+c*.22-(.26+v*.36+uK*.52); float k = smoothstep(0.,.045,d)*smoothstep(0.,.1,v+.04); if(k<.01) discard;
  float foam = smoothstep(.0,.2,.17-d+b*.16);
  vec3 light = uHorizon*.38+uZenith*.55+uSunCol*(.42+.6*pow(max(dot(normalize(vP-cameraPosition),uSunDir),0.),3.))+uFlash+.1+uGlow*uLumen*.5;
  vec3 col = mix(mix(uDeep,uGlow,.55)*1.1+uSunCol*.05, light*.95, .35+.65*foam);
  gl_FragColor = vec4(applyFog(col,vP,cameraPosition), k*mix(.72,.96,foam)*smoothstep(.6,2.2,distance(cameraPosition,vP)));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}` })); m.frustumCulled = false; m.visible = false; m.renderOrder = 4; this.group.add(m); return { m, t: 0, life: 1, drift: 0 };
    });
  }
  /** `drift` is the fraction of the surfer's speed the water keeps, so it hangs in view instead of vanishing behind */
  burst(x: number, y: number, z: number, o: { reach: number; height: number; hole?: number; up?: boolean; life?: number; drift?: number }) {
    const c = this.list[this.next]; this.next = (this.next + 1) % this.list.length; c.t = 0; c.life = o.life ?? 0.9; c.drift = o.drift ?? 0; c.m.visible = true; c.m.position.set(x, y, z);
    const u = c.m.material.uniforms; u.uUp.value = o.up ? 1 : 0; u.uK.value = 0; (u.uSize.value as THREE.Vector4).set(o.reach, o.height, o.hole ?? 0.3, Math.random() * 9);
  }
  clear() { for (const c of this.list) c.m.visible = false; }
  update(dt: number, moved: number) { for (const c of this.list) { if (!c.m.visible) continue; c.t += dt; c.m.position.z += moved * (1 - c.drift); const k = c.t / c.life; if (k >= 1) c.m.visible = false; else c.m.material.uniforms.uK.value = k; } }
}
