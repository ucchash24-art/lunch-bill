export type Tier = 'low' | 'medium' | 'high' | 'ultra';
export interface Preset { pixelRatio: number; msaa: number; mirror: number; rain: number; reach: number; shadow: number; taps: number }
export const PRESETS: Record<Tier, Preset> = {
  low: { pixelRatio: 0.8, msaa: 0, mirror: 0, rain: 500, reach: 380, shadow: 0, taps: 5 },
  medium: { pixelRatio: 1, msaa: 2, mirror: 0.35, rain: 1100, reach: 460, shadow: 1024, taps: 7 },
  high: { pixelRatio: 1.25, msaa: 4, mirror: 0.5, rain: 2000, reach: 540, shadow: 2048, taps: 10 },
  ultra: { pixelRatio: 2, msaa: 4, mirror: 0.75, rain: 3200, reach: 580, shadow: 3072, taps: 14 },
};
export function detectTier(gl: WebGLRenderingContext | WebGL2RenderingContext): Tier {
  const ext = gl.getExtension('WEBGL_debug_renderer_info'), gpu = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER)).toLowerCase(), phone = matchMedia('(pointer: coarse)').matches;
  if (/swiftshader|llvmpipe|software/.test(gpu)) return 'low';
  if (phone) return /apple|adreno \(tm\) (7|8)|mali-g(7[1-9]|[1-9]\d\d)|xclipse/.test(gpu) ? 'medium' : 'low';
  if (/rtx|radeon rx [6-9]|apple m\d (pro|max|ultra)/.test(gpu)) return 'ultra';
  if (/intel|uhd|iris|vega/.test(gpu)) return 'medium';
  return 'high';
}
/** Trims resolution when frames run long and gives it back when there is room. */
export class Adaptive {
  scale = 1; private avg = 16; private wait = 2;
  get stuck() { return this.scale <= 0.61 && this.avg > 26 && this.wait <= 0; }
  update(ms: number): boolean {
    if (ms > 250) return false; this.avg += (ms - this.avg) * 0.07; if ((this.wait -= ms / 1000) > 0) return false;
    if (this.avg > 19.5 && this.scale > 0.6) { this.scale = Math.max(0.6, this.scale * (this.avg > 30 ? 0.75 : 0.88)); this.wait = 1; return true; }
    if (this.avg < 14 && this.scale < 1) { this.scale = Math.min(1, this.scale * 1.07); this.wait = 5; return true; }
    return false;
  }
  reset() { this.scale = 1; this.avg = 16; this.wait = 2; }
}
