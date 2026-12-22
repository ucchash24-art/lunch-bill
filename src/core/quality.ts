export type Tier = 'low' | 'medium' | 'high' | 'ultra';
export interface Preset { pixelRatio: number; grid: [number, number]; post: boolean; msaa: number; particles: number; density: number }
export const PRESETS: Record<Tier, Preset> = {
  low: { pixelRatio: 1, grid: [90, 130], post: false, msaa: 0, particles: 1500, density: 0.35 },
  medium: { pixelRatio: 1.25, grid: [130, 190], post: true, msaa: 0, particles: 3000, density: 0.65 },
  high: { pixelRatio: 1.75, grid: [200, 280], post: true, msaa: 4, particles: 6000, density: 1 },
  ultra: { pixelRatio: 2, grid: [300, 420], post: true, msaa: 4, particles: 10000, density: 1.6 },
};
export function detectTier(gl: WebGL2RenderingContext): Tier {
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const gpu = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER)).toLowerCase();
  const mobile = matchMedia('(pointer: coarse)').matches;
  if (/swiftshader|llvmpipe|software/.test(gpu)) return 'low';
  if (mobile) return /apple|adreno \(tm\) (7|8)|mali-g(7[1-9]|[1-9]\d\d)|xclipse/.test(gpu) ? 'medium' : 'low';
  if (/rtx|radeon rx|apple m\d|arc/.test(gpu)) return 'ultra';
  if (/intel|uhd|iris|vega/.test(gpu)) return 'medium';
  return 'high';
}
/** Trims render resolution when frames run long and restores it when there is headroom. */
export class Adaptive {
  scale = 1; private avg = 16; private wait = 1;
  /** Still too slow at the lowest resolution */
  get stuck() { return this.scale <= 0.61 && this.avg > 24 && this.wait <= 0; }
  update(ms: number): boolean {
    if (ms > 250) return false; // tab switch or stall
    this.avg += (ms - this.avg) * 0.07; this.wait -= ms / 1000;
    if (this.wait > 0) return false;
    if (this.avg > 19.5 && this.scale > 0.6) { this.scale = Math.max(0.6, this.scale * (this.avg > 30 ? 0.72 : 0.88)); this.wait = 0.8; return true; }
    if (this.avg < 14.5 && this.scale < 1) { this.scale = Math.min(1, this.scale * 1.07); this.wait = 5; return true; }
    return false;
  }
  reset() { this.scale = 1; this.avg = 16; this.wait = 1; }
}
