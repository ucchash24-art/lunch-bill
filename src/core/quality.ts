export type Tier = 'low' | 'medium' | 'high' | 'ultra';
export interface Preset { pixelRatio: number; detail: number; msaa: number; ripple: number; waves: number; sky: number; foam: number; bloom: boolean; spray: number; shadow: number }
export const PRESETS: Record<Tier, Preset> = {
  low: { pixelRatio: 1, detail: 0.5, msaa: 0, ripple: 256, waves: 20, sky: 1024, foam: 512, bloom: false, spray: 0.35, shadow: 0 },
  medium: { pixelRatio: 1.25, detail: 0.75, msaa: 2, ripple: 512, waves: 28, sky: 1536, foam: 1024, bloom: true, spray: 0.65, shadow: 1024 },
  high: { pixelRatio: 1.6, detail: 1, msaa: 4, ripple: 512, waves: 40, sky: 2048, foam: 1024, bloom: true, spray: 1, shadow: 2048 },
  ultra: { pixelRatio: 2, detail: 1.35, msaa: 4, ripple: 512, waves: 48, sky: 4096, foam: 2048, bloom: true, spray: 1.5, shadow: 2048 },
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
/**
 * Trims render resolution when frames run long, and tries to win it back later. A screen never reports frames faster than its refresh,
 * so headroom cannot be seen, only tested: after a calm spell go one step sharper, and if that proves too much step back and wait longer.
 */
export class Adaptive {
  scale = 1; private avg = 16; private wait = 1; private calm = 0; private patience = 8; private trial = 0;
  /** Still too slow at the lowest resolution */
  get stuck() { return this.scale <= 0.61 && this.avg > 24 && this.wait <= 0; }
  update(ms: number): boolean {
    if (ms > 250) return false; // tab switch or stall
    const s = ms / 1000; this.avg += (ms - this.avg) * 0.07; this.wait -= s; this.trial -= s; this.calm = this.avg < 18.2 ? this.calm + s : 0;
    if (this.wait > 0) return false;
    if (this.avg > 19.5 && this.scale > 0.6) {
      if (this.trial > 0) this.patience = Math.min(120, this.patience * 2.5);
      this.scale = Math.max(0.6, this.scale * (this.avg > 30 && this.trial <= 0 ? 0.72 : 0.9)); this.wait = 0.8; this.calm = 0; return true;
    }
    if (this.calm > this.patience && this.scale < 1) { this.scale = Math.min(1, this.scale * 1.09); this.wait = 1; this.calm = 0; this.trial = 4; return true; }
    return false;
  }
  reset() { this.scale = 1; this.avg = 16; this.wait = 1; this.calm = 0; this.patience = 8; this.trial = 0; }
}
