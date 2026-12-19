import { airy, fresnel, filmIndex } from './reference.ts'
import type { Substance, Triple } from './constants.ts'
export type Series = number[][]
export type Spectra = Record<Substance, Series>
export function interpolate(table: Series, nm: number) {
  let i = 1
  while (i < table.length - 1 && table[i][0] * 1000 < nm) i++
  const [lo, n, k] = table[i - 1],
    [hi, n1, k1] = table[i]
  if (nm < lo * 1000 - 0.0001 || nm > hi * 1000 + 0.0001)
    throw new RangeError('Outside measured spectrum: ' + nm)
  const w = (nm * 0.001 - lo) / (hi - lo)
  return [n + (n1 - n) * w, k + (k1 - k) * w]
}
function rgb(x: number, y: number, z: number): Triple {
  return [
    3.2404542 * x - 1.5371385 * y - 0.4985314 * z,
    -0.969266 * x + 1.8760108 * y + 0.041556 * z,
    0.0556434 * x - 0.2040259 * y + 1.0572252 * z
  ]
}
export function makeSpectrometer(cie: Series, data: Spectra) {
  const sum = cie.reduce((s, [, , y, , d]) => s + y * d, 0)
  const weights = cie.map(([nm, x, y, z, d]) => [nm, ...rgb((x * d) / sum, (y * d) / sum, (z * d) / sum)])
  const samples = Object.fromEntries(
    Object.entries(data).map(([id, table]) => [
      id,
      weights.map(([nm, r, g, b]) => [
        nm,
        r,
        g,
        b,
        ...interpolate(table, nm),
        filmIndex(id === 'Si' ? 'Si' : 'Ti', nm)
      ])
    ])
  ) as Spectra
  const reflect = (id: Substance, c: number, t?: number): Triple => {
    let r = 0,
      g = 0,
      b = 0
    for (const [nm, x, y, z, n, k, nf] of samples[id]) {
      const a = t === undefined ? fresnel(n, k, c) : airy(n, k, c, nf, t, nm)
      r += a * x
      g += a * y
      b += a * z
    }
    return [r, g, b]
  }
  // Equal integrated radiant power. Normalise luminance *before* gamut clipping.
  const gaussian = (peak: number, width = 19) => {
    let X = 0,
      Y = 0,
      Z = 0,
      P = 0
    for (const [nm, x, y, z] of cie) {
      const w = Math.exp(-0.5 * ((nm - peak) / width) ** 2)
      X += x * w
      Y += y * w
      Z += z * w
      P += w
    }
    const value = rgb(X / P, Y / P, Z / P)
    // For the broader phosphors, compress chroma toward equal-energy white.
    const lift = width > 12 ? Math.max(0, -Math.min(...value)) + (0.016 * Y) / P : 0
    const col = value.map((c) => Math.max(0, c + lift))
    const gain = Y / P / (col[0] * 0.2126 + col[1] * 0.7152 + col[2] * 0.0722)
    return { luminance: Y / P, rgb: col.map((c) => c * gain) }
  }
  return { reflect, gaussian, weights }
}
