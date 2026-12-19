/** All optical dimensions in mm. Positive radii have centres toward the
 * outgoing (+axial) direction. Zero designates a plane, never a small sphere. */
export type Lens = {
  name: string
  en: string
  r1: number
  r2: number
  d: number
  radius: number
  note: string
}
export const lenses: Lens[] = [
  {
    name: '双凸透镜',
    en: 'Biconvex lens',
    r1: 27,
    r2: -27,
    d: 8.6,
    radius: 12.5,
    note: '两面曲率相同。沿轴看靶，移动靶板，先是放大的正像，越过共轭位置后图案倒转。'
  },
  {
    name: '平凸透镜',
    en: 'Plano-convex lens',
    r1: 20.5,
    r2: 0,
    d: 6.8,
    radius: 12.5,
    note: '让平行光先入射凸面，再试试翻面。近轴焦距相同，边缘光的交点却会移动。'
  },
  {
    name: '双凹透镜',
    en: 'Biconcave lens',
    r1: -24,
    r2: 24,
    d: 2.6,
    radius: 12.5,
    note: '双凹面把平行光散开，反向延长线在入射侧相交。拉远靶板，观察正立虚像继续缩小。'
  },
  {
    name: '正弯月透镜',
    en: 'Positive meniscus',
    r1: 18,
    r2: 42,
    d: 6.2,
    radius: 12.5,
    note: '两面向同一侧弯曲，较强的凸面使总光焦度为正。转动镜片，寻找相互分离的两道弧形反光。'
  }
]
export const firstLens = 13
export const designLines = [656.2725, 587.5618, 486.1327]
export function bk7(nm: number) {
  const l = (nm / 1000) ** 2
  return Math.sqrt(
    1 +
      (1.03961212 * l) / (l - 0.00600069867) +
      (0.231792344 * l) / (l - 0.0200179144) +
      (1.01046945 * l) / (l - 103.560653)
  )
}
export const substrates = [
  { radius: 50, thickness: 0.35, flat: 32.5, lip: 0.065 },
  { radius: 25.4, thickness: 0.4, flat: 16, lip: 0.05 }
] as const
/** Wang et al. 2013 (4H-SiC, ordinary) and Barker & Ilegems 1973 (wurtzite GaN, ordinary). */
export function plateIndex(id: number, nm: number) {
  const l = (nm * 0.001) ** 2
  if (id === 11) {
    if (nm < 404.7 || nm > 5000) throw new RangeError('SiC outside dispersion fit')
    return Math.sqrt(
      1 + (0.20075 * l) / (l + 12.07224) + (5.54861 * l) / (l - 0.02641) + (35.65066 * l) / (l - 1268.24708)
    )
  }
  if (id !== 12 || nm < 350 || nm > 10000) throw new RangeError('GaN outside dispersion fit')
  return Math.sqrt(3.6 + (1.75 * l) / (l - 0.256 ** 2) + (4.1 * l) / (l - 17.86 ** 2))
}
export const sag = (r: number, R: number) => (R === 0 ? 0 : (r * r) / (R * (1 + Math.sqrt(1 - (r / R) ** 2))))
export function edge(l: Lens) {
  return l.d + sag(l.radius, l.r2) - sag(l.radius, l.r1)
}
export function flipped(l: Lens): Lens {
  return { ...l, r1: -l.r2, r2: -l.r1 }
}
export function paraxial(l: Lens, nm = designLines[1]) {
  const n = bk7(nm),
    first = l.r1 ? (n - 1) / l.r1 : 0,
    second = l.r2 ? (1 - n) / l.r2 : 0
  const power = first + second - (first * second * l.d) / n
  return { n, efl: 1 / power, bfl: (1 - (first * l.d) / n) / power, ffl: (1 - (second * l.d) / n) / power }
}
/** Exact meridional Snell trace, independent of GPU math. Both coordinates
 * refer to the optical axis (x=0 at surface 1) and signed height h. */
export function traceParallel(l: Lens, h: number, nm = designLines[1]) {
  const n = bk7(nm)
  if (Math.abs(h) > l.radius) return null
  const x1 = sag(h, l.r1)
  const normal1 = l.r1 ? -Math.asin(h / l.r1) : 0
  const inside = normal1 + Math.asin(-Math.sin(normal1) / n)
  const m = Math.tan(inside)
  let x2 = l.d + sag(h, l.r2)
  for (let i = 0; i < 14; i++) {
    const hh = h + m * (x2 - x1)
    if (Math.abs(hh) > l.radius) return null
    x2 = l.d + sag(hh, l.r2)
  }
  const h2 = h + m * (x2 - x1)
  if (x2 <= x1 || Math.abs(h2) > l.radius) return null
  const normal2 = l.r2 ? -Math.asin(h2 / l.r2) : 0
  const sinOut = Math.sin(inside - normal2) * n
  if (Math.abs(sinOut) >= 1) return null
  const slope = Math.tan(normal2 + Math.asin(sinOut))
  return { x1, h, x2, h2, slope, intercept: slope === 0 ? Infinity : x2 - h2 / slope }
}
export const bandIndices = designLines.map(bk7)
