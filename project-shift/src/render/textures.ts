import * as THREE from 'three';
import { Rng } from '../sim/rng';

/** Tileable noise: R soft fbm, G fine fbm, B crack lines, A blotchy puddles. */
export function noiseTexture(size = 512): THREE.DataTexture {
  const rng = new Rng(77), lattice = (n: number) => Float32Array.from({ length: n * n }, () => rng.next());
  const layer = (n: number) => { const g = lattice(n); return (x: number, y: number) => { x *= n; y *= n; const xi = Math.floor(x), yi = Math.floor(y); let fx = x - xi, fy = y - yi; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); const a = (xi % n), b = (xi + 1) % n, c = (yi % n) * n, d = ((yi + 1) % n) * n; return (g[a + c] * (1 - fx) + g[b + c] * fx) * (1 - fy) + (g[a + d] * (1 - fx) + g[b + d] * fx) * fy; }; };
  const A = [4, 8, 16, 32].map(layer), B = [32, 64, 128, 256].map(layer), C = [3, 6, 13, 29].map(layer), fbm = (l: ReturnType<typeof layer>[], x: number, y: number) => l.reduce((s, f, i) => s + f(x, y) / 2 ** (i + 1), 0) / 0.9375;
  const N = 9, pts = Array.from({ length: N * N }, () => [rng.next(), rng.next()]), out = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const x = i / size, y = j / size, k = (j * size + i) * 4, a = fbm(A, x, y); let d1 = 9, d2 = 9; const px = x * N + (a - 0.5) * 0.9, py = y * N + (B[0](x, y) - 0.5) * 0.35, cx = Math.floor(px), cy = Math.floor(py);
    for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) { const q = pts[((cy + v + N) % N) * N + ((cx + u + N) % N)], d = Math.hypot(cx + u + q[0] - px, cy + v + q[1] - py); if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d; }
    out[k] = a * 255; out[k + 1] = fbm(B, x, y) * 255; out[k + 2] = Math.max(0, 1 - (d2 - d1) * 5) * 255; out[k + 3] = fbm(C, x, y) * 255;
  }
  const t = new THREE.DataTexture(out, size, size); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}

/** One sheet holds every sign. All brands are invented. Rects are in atlas pixels (2048 square). */
export interface SignRect { x: number; y: number; w: number; h: number }
export const WIDE: SignRect[] = Array.from({ length: 8 }, (_, i) => ({ x: (i % 4) * 512, y: Math.floor(i / 4) * 256, w: 512, h: 256 }));
export const TALL: SignRect[] = Array.from({ length: 8 }, (_, i) => ({ x: i * 256, y: 512, w: 256, h: 1024 }));
export const SCREENS: SignRect[] = Array.from({ length: 2 }, (_, i) => ({ x: i * 1024, y: 1536, w: 1024, h: 512 }));
export function signAtlas(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = 2048; const g = c.getContext('2d')!; g.fillStyle = '#000'; g.fillRect(0, 0, 2048, 2048); g.textAlign = 'center'; g.textBaseline = 'middle';
  const font = (px: number, w = 800, wd = 100) => { g.font = `${w} ${px}px "Anybody Variable", sans-serif`; (g.canvas.style as CSSStyleDeclaration).fontStretch = wd + '%'; (g as unknown as { fontStretch: string }).fontStretch = wd > 110 ? 'expanded' : wd < 90 ? 'condensed' : 'normal'; };
  const fit = (t: string, max: number, px: number) => { font(px); while (g.measureText(t).width > max && px > 10) font((px -= 4)); return px; };
  const glow = (col: string, blur: number, f: () => void) => { g.save(); g.shadowColor = col; g.shadowBlur = blur; f(); f(); g.restore(); };
  const wide: [string, string, string, 'tube' | 'solid' | 'box'][] = [['Vanta Motors', '#dff4ff', '#06202e', 'box'], ['NOODLE 9', '#ff4b3a', '#120404', 'tube'], ['Halcyon', '#7be8ff', '#021018', 'tube'], ['Orbital Bank', '#0b1220', '#cfe9ff', 'solid'], ['LATE & CO', '#ffb347', '#1a0d02', 'box'], ['Kestrel Air', '#ffffff', '#c31f4a', 'solid'], ['Mirrorball', '#ff5fb0', '#16020e', 'tube'], ['open 25 hours', '#fff0c8', '#141005', 'tube']];
  wide.forEach(([t, ink, bg, k], i) => { const r = WIDE[i], cx = r.x + r.w / 2, cy = r.y + r.h / 2; g.fillStyle = bg; g.fillRect(r.x + 4, r.y + 4, r.w - 8, r.h - 8); const px = fit(t, r.w - 70, 130); if (k === 'solid') { g.fillStyle = ink; g.fillText(t, cx, cy); g.fillRect(cx - 90, cy + px * 0.62, 180, 8); } else glow(ink, k === 'tube' ? 34 : 12, () => { if (k === 'tube') { g.strokeStyle = ink; g.lineWidth = 7; g.strokeText(t, cx, cy); g.lineWidth = 5; g.strokeRect(r.x + 26, r.y + 26, r.w - 52, r.h - 52); } else { g.fillStyle = ink; g.fillText(t, cx, cy); } }); });
  const tall: [string, string, string][] = [['HOTEL', '#ff4f9a', '#15020c'], ['ARCADE', '#6ff0ff', '#021319'], ['SUSHI', '#ffd36b', '#1a0f00'], ['CINEMA', '#ff3b30', '#160202'], ['SPARE', '#7fa8ff', '#04081a'], ['TONIC', '#ffffff', '#101418'], ['VELVET', '#ff8ad0', '#17020f'], ['DEPOT', '#fff2d0', '#141008']];
  tall.forEach(([t, ink, bg], i) => { const r = TALL[i], cx = r.x + r.w / 2; g.fillStyle = bg; g.fillRect(r.x + 4, r.y + 4, r.w - 8, r.h - 8); const step = (r.h - 110) / t.length, px = Math.min(210, step * 1.12); font(px, 900); glow(ink, 26, () => { [...t].forEach((ch, j) => { g.fillStyle = ink; g.fillText(ch, cx, r.y + 65 + step * (j + 0.5)); }); g.strokeStyle = ink; g.lineWidth = 8; g.strokeRect(r.x + 18, r.y + 18, r.w - 36, r.h - 36); }); });
  SCREENS.forEach((r, i) => { const l = g.createLinearGradient(r.x, r.y, r.x + r.w, r.y + r.h); const cs = i ? ['#ff2e63', '#ff9a3c', '#ffe08a'] : ['#0c2bd8', '#1fb6ff', '#d9fbff']; cs.forEach((q, j) => l.addColorStop(j / 2, q)); g.fillStyle = l; g.fillRect(r.x, r.y, r.w, r.h); g.globalAlpha = 0.35; g.fillStyle = i ? '#3a0014' : '#00134a'; for (let j = 0; j < 9; j++) { g.beginPath(); g.arc(r.x + r.w * (i ? 0.74 : 0.27), r.y + r.h * 0.5, 230 - j * 25, 0, 7); g.fill(); } g.globalAlpha = 1; g.fillStyle = '#fff'; const t = i ? ['Feel', 'faster'] : ['Sleep', 'is a rumour']; const cx = r.x + r.w * (i ? 0.33 : 0.66); t.forEach((q, j) => { fit(q, r.w * 0.56, 170); g.fillText(q, cx, r.y + r.h * (0.34 + j * 0.34)); }); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.flipY = false; return t;
}
/** Overhead sign for the fork. */
export function forkTexture(left: string, right: string): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = 2048; c.height = 320; const g = c.getContext('2d')!; g.fillStyle = '#04131c'; g.fillRect(0, 0, 2048, 320); g.textBaseline = 'middle';
  [left, right].forEach((t, i) => { const x0 = i * 1024; g.strokeStyle = g.fillStyle = i ? '#ffc27a' : '#a8ecff'; g.lineWidth = 8; g.strokeRect(x0 + 18, 18, 988, 284); g.lineWidth = 26; g.lineCap = g.lineJoin = 'round'; const ax = i ? x0 + 900 : x0 + 124, d = i ? 1 : -1; g.beginPath(); g.moveTo(ax - d * 46, 226); g.lineTo(ax + d * 34, 112); g.moveTo(ax - d * 24, 104); g.lineTo(ax + d * 38, 106); g.lineTo(ax + d * 36, 172); g.stroke(); let px = 130; do g.font = `800 ${px}px "Anybody Variable", sans-serif`; while (g.measureText(t).width > 700 && (px -= 4)); g.textAlign = i ? 'right' : 'left'; g.fillText(t, i ? x0 + 800 : x0 + 224, 166); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
