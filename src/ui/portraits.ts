/** Portraits are photographed from the actual in-game models, so they can never drift from what you fly against. */
import * as THREE from 'three';
import type { Gfx } from '../engine/gfx';
import { loadModel, sculptMaterial } from '../engine/model';
import { RunnerRig } from '../characters/animator';
import { palette, patternOf, SKINS } from '../characters/skins';
import { BONE } from '../characters/rig';
export type Shot = 'face' | 'bust' | 'full';
const aces = (x: number): number => { const v = Math.max(0, x) * 0.9, y = (v * (2.51 * v + 0.03)) / (v * (2.43 * v + 0.59) + 0.14), c = Math.min(1, Math.max(0, y)); return c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055; };
export class Portraits {
  private cache = new Map<string, string>(); private busy = new Map<string, Promise<string>>(); private env: THREE.Texture | null = null;
  constructor(private g: Gfx) {}
  peek(id: string, skin = 'default', shot: Shot = 'face'): string { return this.cache.get(`${id}:${skin}:${shot}`) ?? BLANK; }
  get(id: string, skin = 'default', shot: Shot = 'face'): Promise<string> {
    const k = `${id}:${skin}:${shot}`, c = this.cache.get(k); if (c) return Promise.resolve(c); let p = this.busy.get(k); if (!p) { p = this.shoot(id, skin, shot).then(u => { this.cache.set(k, u); return u; }).catch(() => BLANK).finally(() => this.busy.delete(k)); this.busy.set(k, p); } return p;
  }
  /** fills an <img> now if cached, later if not */
  img(e: HTMLImageElement, id: string, skin = 'default', shot: Shot = 'face'): HTMLImageElement { e.src = this.peek(id, skin, shot); void this.get(id, skin, shot).then(u => { e.src = u; }); return e; }
  private async shoot(id: string, skin: string, shot: Shot): Promise<string> {
    const lods = await loadModel(id), r = this.g.r, sk = SKINS[id]!.some(s => s.id === skin) ? skin : 'default', mat = sculptMaterial(palette(id, sk), 0x9fc8ff, patternOf(id, sk)); mat.u.uGlow.value = 1; const rig = new RunnerRig(id, lods, mat), sc = new THREE.Scene(); sc.add(rig.root);
    if (!this.env) { const s = new THREE.Scene(); s.background = new THREE.Color(0x9fb8e0); const pm = new THREE.PMREMGenerator(r); this.env = pm.fromScene(s).texture; pm.dispose(); } sc.environment = this.env; sc.environmentIntensity = 0.7;
    const key = new THREE.DirectionalLight(0xfff1dc, 3.4); key.position.set(-3, 4, -5); const rim = new THREE.DirectionalLight(0x6fa8ff, 2.6); rim.position.set(4, 3, 5); sc.add(key, rim);
    for (let i = 0; i < 90; i++) rig.update({ st: 'fly', stT: 0, stD: 0, step: 0, wind: 0, act: 0, speed: 0, cruise: 25, boosting: false, guard: false, evading: false, evX: 0, yaw: 0, pitch: 0, slip: 0, cast: '', rushing: false, near: false, preview: 'idle' }, 1 / 40); sc.updateMatrixWorld(true);
    const head = rig.bone(BONE.head, new THREE.Vector3()), W = shot === 'full' ? 300 : 192, H = shot === 'full' ? 440 : 192, cam = new THREE.PerspectiveCamera(24, W / H, 0.1, 60), at = head.clone(); if (shot === 'face') { at.y += 0.12; cam.position.set(at.x - 0.75, at.y + 0.12, at.z - 2.7); } else if (shot === 'bust') { at.y -= 0.35; cam.position.set(at.x - 1.1, at.y + 0.2, at.z - 5); } else { at.set(0, 0.05, 0); cam.position.set(-2.4, 0.5, -10.2); } cam.lookAt(at);
    const S = 2, rt = new THREE.WebGLRenderTarget(W * S, H * S, { type: THREE.HalfFloatType }), oc = new THREE.Color(), oa = r.getClearAlpha(); r.getClearColor(oc); const os = r.shadowMap.enabled; r.shadowMap.enabled = false; r.setRenderTarget(rt); r.setClearColor(0, 0); r.clear(); r.render(sc, cam); const px = new Uint16Array(W * S * H * S * 4); r.readRenderTargetPixels(rt, 0, 0, W * S, H * S, px); r.setRenderTarget(null); r.setClearColor(oc, oa); r.shadowMap.enabled = os; rt.dispose(); mat.dispose();
    const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d')!, im = g.createImageData(W, H), F = THREE.DataUtils.fromHalfFloat;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let R = 0, G = 0, B = 0, A = 0; for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const o = (((H - 1 - y) * S + j) * W * S + x * S + i) * 4, a = Math.min(1, F(px[o + 3]!)); if (a > 0) { R += aces(F(px[o]!)); G += aces(F(px[o + 1]!)); B += aces(F(px[o + 2]!)); A += a; } } const q = (y * W + x) * 4, n = A || 1; im.data[q] = (R / n) * 255; im.data[q + 1] = (G / n) * 255; im.data[q + 2] = (B / n) * 255; im.data[q + 3] = (A / (S * S)) * 255; }
    g.putImageData(im, 0, 0); return c.toDataURL();
  }
}
const BLANK = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
