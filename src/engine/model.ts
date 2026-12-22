/** Loads baked .skb models and gives them the shared "sculpt" material (palette + AO + edge wear + rim). */
import * as THREE from 'three';

export interface ModelLod { geo: THREE.BufferGeometry }
const cache = new Map<string, Promise<ModelLod[]>>();
export const loadModel = (name: string): Promise<ModelLod[]> => {
  let p = cache.get(name);
  if (!p) {
    p = fetch(`${import.meta.env.BASE_URL}models/${name}.skb`).then(r => { if (!r.ok) throw new Error(`Model ${name}: HTTP ${r.status}`); return r.arrayBuffer(); }).then(parse);
    p.catch(() => cache.delete(name)); cache.set(name, p);
  }
  return p;
};
const parse = (buf: ArrayBuffer): ModelLod[] => {
  const hl = new DataView(buf).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl))) as { scale: number; lods: { v: number; i: number; off: number; wide: boolean }[] }, base = 4 + hl;
  return head.lods.map(({ v, i, off, wide }) => {
    const o = base + off, geo = new THREE.BufferGeometry(), src = new Int16Array(buf, o, v * 4), pos = new Float32Array(v * 3), mat = new Uint8Array(v * 4), u8 = new Uint8Array(buf, o, v * 8), n8 = new Int8Array(buf, o + v * 8, v * 4), e8 = new Uint8Array(buf, o + v * 8, v * 4), sk = new Uint8Array(buf, o + v * 12, v * 4), si = new Uint8Array(v * 4), sw = new Uint8Array(v * 4), nrm = new Int8Array(v * 4);
    for (let k = 0; k < v; k++) {
      for (let a = 0; a < 3; a++) { pos[k * 3 + a] = src[k * 4 + a]! * head.scale; nrm[k * 4 + a] = n8[k * 4 + a]!; }
      mat[k * 4] = u8[k * 8 + 6]!; mat[k * 4 + 1] = u8[k * 8 + 7]!; mat[k * 4 + 2] = e8[k * 4 + 3]!;
      si[k * 4] = sk[k * 4]!; si[k * 4 + 1] = sk[k * 4 + 1]!; sw[k * 4] = sk[k * 4 + 2]!; sw[k * 4 + 1] = sk[k * 4 + 3]!;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 4, true));
    geo.setAttribute('aData', new THREE.BufferAttribute(mat, 4));
    geo.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); geo.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4, true));
    geo.setIndex(new THREE.BufferAttribute(wide ? new Uint32Array(buf, o + v * 16, i) : new Uint16Array(buf, o + v * 16, i), 1));
    geo.computeBoundingSphere(); if (geo.boundingSphere) geo.boundingSphere.radius *= 1.3;
    return { geo };
  });
};

/** skin, hair, primary, secondary, metal, glow, dark, accent */
export type Palette = [number, number, number, number, number, number, number, number];
export interface SculptUniforms { uPal: { value: THREE.Color[] }; uGlow: { value: number }; uFlash: { value: THREE.Color }; uRim: { value: THREE.Color }; uFade: { value: number }; uTime: { value: number }; uPattern: { value: number } }
const ROUGH = 'float[8](0.62,0.55,0.38,0.72,0.28,0.4,0.66,0.3)', METAL = 'float[8](0.0,0.0,0.25,0.05,0.9,0.0,0.2,0.75)';

export const sculptMaterial = (pal: Palette, rim = 0x88bbff, pattern = 0): THREE.MeshStandardMaterial & { u: SculptUniforms } => {
  const u: SculptUniforms = { uPal: { value: pal.map(c => new THREE.Color(c)) }, uGlow: { value: 1 }, uFlash: { value: new THREE.Color(0) }, uRim: { value: new THREE.Color(rim) }, uFade: { value: 0 }, uTime: { value: 0 }, uPattern: { value: pattern } };
  const m = new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0.2, envMapIntensity: 1.1 }) as THREE.MeshStandardMaterial & { u: SculptUniforms };
  m.u = u;
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
attribute vec4 aData; uniform vec3 uPal[8]; varying vec3 vCol; varying vec4 vSurf; varying float vGlow; varying vec3 vObj; varying float vMatPri;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
int mi = int(aData.x + 0.5); float r8[8] = ${ROUGH}; float m8[8] = ${METAL};
vCol = uPal[mi]; vSurf = vec4(r8[mi], m8[mi], aData.y / 255.0, aData.z / 255.0); vGlow = mi == 5 ? 1.0 : 0.0; vMatPri = mi == 2 ? 1.0 : 0.0; vObj = position;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vCol; varying vec4 vSurf; varying float vGlow; varying vec3 vObj; varying float vMatPri; uniform vec3 uPal[8]; uniform float uGlow; uniform vec3 uFlash; uniform vec3 uRim; uniform float uFade; uniform float uTime; uniform float uPattern;
float h31(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
float ao = mix(0.42, 1.0, vSurf.z); float edge = smoothstep(0.35, 0.95, vSurf.w);
vec3 base = vCol;
if (uPattern > 0.5) { float pt = uPattern < 1.5 ? step(0.0, sin((vObj.y + vObj.x * 0.7) * 46.0)) : uPattern < 2.5 ? step(0.55, fract(vObj.y * 7.0 + abs(vObj.x) * 5.0)) : smoothstep(1.0, 1.75, vObj.y); base = mix(base, uPal[7], pt * vMatPri * (uPattern > 2.5 ? 0.85 : 0.6)); }
diffuseColor.rgb = base * ao * mix(1.0, 1.35, edge * (1.0 - vGlow)) + edge * 0.05;
if (uFade > 0.001) { float n = h31(floor(vObj * 38.0)); if (n < uFade) discard; }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(vSurf.x - edge * 0.12, 0.05, 1.0);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSurf.y;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
float fr = pow(1.0 - saturate(dot(normalize(vNormal), normalize(vViewPosition))), 3.0);
totalEmissiveRadiance += vCol * vGlow * uGlow * 2.6 + uRim * fr * 0.55 * ao + uFlash;
if (uFade > 0.001) { float n2 = h31(floor(vObj * 38.0)); totalEmissiveRadiance += uRim * 3.0 * step(n2, uFade + 0.09); }`)
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectDiffuse *= ao; reflectedLight.indirectSpecular *= ao * ao;');
  };
  m.customProgramCacheKey = () => 'sculpt1';
  return m;
};
