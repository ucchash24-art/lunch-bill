import * as THREE from 'three';

const SEG = 18, V = () => new THREE.Vector3();
/** Pool of jagged bolts, bright enough to bloom. */
export class Lightning {
  readonly group = new THREE.Group();
  private pool: { m: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; t: number; a: THREE.Vector3; b: THREE.Vector3; w: number; next: number }[] = [];
  private i = 0;
  constructor(n = 10) {
    for (let k = 0; k < n; k++) {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((SEG + 1) * 4 * 3), 3));
      const idx: number[] = []; for (let s = 0; s < SEG; s++) for (const o of [0, 2]) { const a = s * 4 + o; idx.push(a, a + 1, a + 4, a + 1, a + 5, a + 4); } g.setIndex(idx);
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 3.4, 5), side: THREE.DoubleSide, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      m.frustumCulled = false; m.visible = false; this.group.add(m); this.pool.push({ m, t: 0, a: V(), b: V(), w: 1, next: 0 });
    }
  }
  strike(a: THREE.Vector3, b: THREE.Vector3, width = 0.5, life = 0.4) { const p = this.pool[this.i = (this.i + 1) % this.pool.length]; p.a.copy(a); p.b.copy(b); p.w = width; p.t = life; p.next = 0; p.m.visible = true; }
  update(dt: number) {
    for (const p of this.pool) {
      if (p.t <= 0) { p.m.visible = false; continue; }
      p.t -= dt; p.next -= dt; p.m.material.opacity = Math.min(1, p.t * 5) * (Math.random() < 0.2 ? 0.4 : 1);
      if (p.next > 0) continue; p.next = 0.06;
      const pos = p.m.geometry.attributes.position as THREE.BufferAttribute, L = p.a.distanceTo(p.b), j = L * 0.055; let jx = 0, jy = 0, jz = 0;
      for (let s = 0; s <= SEG; s++) {
        const k = s / SEG, env = Math.sin(k * Math.PI); jx = jx * 0.6 + (Math.random() * 2 - 1) * j; jy = (Math.random() * 2 - 1) * j * 0.3; jz = jz * 0.6 + (Math.random() * 2 - 1) * j;
        const x = p.a.x + (p.b.x - p.a.x) * k + jx * env, y = p.a.y + (p.b.y - p.a.y) * k + jy * env, z = p.a.z + (p.b.z - p.a.z) * k + jz * env, w = p.w * (0.6 + 0.4 * env);
        pos.setXYZ(s * 4, x - w, y, z); pos.setXYZ(s * 4 + 1, x + w, y, z); pos.setXYZ(s * 4 + 2, x, y - w, z); pos.setXYZ(s * 4 + 3, x, y + w, z);
      }
      pos.needsUpdate = true;
    }
  }
}
