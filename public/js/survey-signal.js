// Table-local phase. Both shader dialects and the landmark illumination use
// the same curved wavefront. It travels, rather than flashing the whole image.
export function surveySweepShader(wg) {
  return `${wg ? 'fn sweep(p:vec2f,t:f32)->f32' : 'float sweep(vec2 p,float t)'} {
    ${wg ? 'let' : 'float'} s=.91*p.x+.41*p.y+.075*cos(3.2*p.y);
    ${wg ? 'let' : 'float'} d=s-(fract(t/6.8+.49)*2.82-1.41);
    return exp(-d*d*270.0)+.32*exp(-(d+.145)*(d+.145)*640.0);
  }`;
}
export function surveySweep(x, y, t) {
  const s = 0.91 * x + 0.41 * y + 0.075 * Math.cos(3.2 * y),
    p = t / 6.8 + 0.49,
    d = s - ((p - Math.floor(p)) * 2.82 - 1.41);
  return Math.exp(-d * d * 270) + 0.32 * Math.exp(-640 * (d + 0.145) ** 2);
}
export const sitePulse = t => 0.5 + 0.5 * Math.sin(t * ((2 * Math.PI) / 3.4));
