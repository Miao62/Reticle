import { sapphire, spec } from './constants.ts'
const { sqrt, abs, cos, sin, max, min, exp, hypot } = Math

/** Unpolarised complex Fresnel power for illumination from air. c = cos θ. */
export function fresnel(n: number, k: number, c: number) {
  if (c <= 1e-9) return 1
  const s2 = 1 - c * c,
    u = n * n - k * k - s2,
    v = hypot(u, 2 * n * k),
    b = 2 * c * sqrt(max(0, (v + u) / 2))
  const rs = (v + c * c - b) / (v + c * c + b),
    p = v * c * c + s2 * s2
  return 0.5 * rs * (1 + (p - b * s2) / (p + b * s2))
}
export function sellmeier(um: number, axis: 'o' | 'e' = 'o') {
  const a = sapphire[axis],
    l = um * um
  return sqrt(1 + (a[0] * l) / (l - a[1] ** 2) + (a[2] * l) / (l - a[3] ** 2) + (a[4] * l) / (l - a[5] ** 2))
}
export function slabShift(i: number, n: number, t: number = sapphire.thickness) {
  const r = Math.asin(sin(i) / n)
  return (t * sin(i - r)) / cos(r)
}
export function slabPower(n: number, c = 1) {
  const r = fresnel(n, 0, c)
  return { R: (2 * r) / (1 + r), T: (1 - r) / (1 + r) }
}
export const tritiumPower = (years: number) => 2 ** (-years / spec.tube.halfLife)
export const emission = (j: number, sigma: number, s: number) =>
  sigma > 1e-9 ? (j / sigma) * -Math.expm1(-sigma * s) : j * s
export const beer = (sigma: number, d: number) => exp(-sigma * d)
export const grating = (nm: number, m = 1, pitch: number = spec.si.pitch) => Math.asin((nm * m) / pitch)
export const targetWidth = (g: number, e: number) => 0.5 * 2 ** (-g - (e - 1) / 6)
export function filmIndex(material: 'Ti' | 'Si', nm: number) {
  const l2 = (nm * 0.001) ** 2
  // Cauchy proxy for a dense anodic oxide. Fused silica from Malitson (1965).
  return material === 'Ti'
    ? 2.22 + 0.056 / l2
    : sqrt(
        1 +
          (0.6961663 * l2) / (l2 - 0.0684043 ** 2) +
          (0.4079426 * l2) / (l2 - 0.1162414 ** 2) +
          (0.8974794 * l2) / (l2 - 9.896161 ** 2)
      )
}
/** Air / nonabsorbing oxide / complex bulk. Optical admittances q and N²/q.
 * exp(+iδ) goes with the n+ik convention. Do not add a substrate lobe again. */
export function airy(n: number, k: number, c: number, nf: number, t: number, nm: number) {
  if (c < 1e-7) return 1
  const s2 = 1 - c * c,
    qf = sqrt(nf * nf - s2),
    u = n * n - k * k - s2,
    v = 2 * n * k,
    h = hypot(u, v)
  const qr = sqrt(max(0, (h + u) * 0.5)),
    qi = sqrt(max(0, (h - u) * 0.5))
  const phase = (4 * Math.PI * t * qf) / nm,
    cs = cos(phase),
    sn = sin(phase)
  function power(y0: number, yf: number, yr: number, yi: number) {
    const a = (y0 - yf) / (y0 + yf),
      d = (yf + yr) ** 2 + yi * yi
    const x = (yf * yf - yr * yr - yi * yi) / d,
      y = (-2 * yf * yi) / d
    const b = x * cs - y * sn,
      z = x * sn + y * cs
    return ((a + b) ** 2 + z * z) / ((1 + a * b) ** 2 + (a * z) ** 2)
  }
  return 0.5 * (power(c, qf, qr, qi) + power(1 / c, (nf * nf) / qf, qr * (1 + s2 / h), qi * (1 - s2 / h)))
}
export function smithG1(vx: number, vy: number, vz: number, ax: number, ay: number) {
  return vz <= 0 ? 0 : (2 * vz) / (vz + hypot(ax * vx, ay * vy, vz))
}
export function ggxD(x: number, y: number, z: number, ax: number, ay: number) {
  return 1 / (Math.PI * ax * ay * ((x / ax) ** 2 + (y / ay) ** 2 + z * z) ** 2)
}
export function radicalInverse(i: number, base = 2) {
  let value = 0,
    p = 1 / base
  while (i > 0) {
    value += p * (i % base)
    i = Math.floor(i / base)
    p /= base
  }
  return value
}
/** Integrate single bounce directional albedo using GGX NDF importance samples.
 * The first moment and Schlick tail provide a split-sum BRDF for the IBL. */
export function brdfIntegral(c: number, rough: number, count = 2048, phase = 0) {
  const a = max(0.001, rough * rough),
    vx = sqrt(1 - c * c)
  let weight = 0,
    tail = 0
  const gv = smithG1(vx, 0, c, a, a)
  for (let i = 0; i < count; i++) {
    const u = (i + 0.5) / count,
      phi = 2 * Math.PI * (radicalInverse(i) + phase)
    const hz = sqrt((1 - u) / (1 + (a * a - 1) * u)),
      hr = sqrt(max(0, 1 - hz * hz))
    const vh = vx * hr * cos(phi) + c * hz,
      lz = 2 * vh * hz - c
    if (lz <= 0 || vh <= 0) continue
    const gl = (2 * lz) / (lz + sqrt(a * a + (1 - a * a) * lz * lz))
    const w = (gv * gl * vh) / (c * hz)
    weight += w
    tail += w * (1 - vh) ** 5
  }
  return [min(1, weight / count), tail / count]
}
export function compensated(single: number, albedo: number, f0: number) {
  return single * (1 + f0 * (1 / max(0.001, albedo) - 1))
}
export const closeTo = (x: number, y: number, e: number) => Number.isFinite(x) && abs(x - y) <= e
