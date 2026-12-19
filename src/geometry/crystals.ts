import { Vector3, Vector4, Ray } from 'three'
import { Builder, vec, circle } from './primitives.ts'
import type { Station } from './primitives.ts'
import { spec } from '../optics/constants.ts'

const v = (p: Vector4) => new Vector3(p.x, p.y, p.z)
const rad = Math.PI / 180
/** Intersection of oriented halfspaces n·x <= w. Each ring stays convex as
 * slope monotonically decreases toward the crown / keel. */
export function rubyPlanes() {
  const planes: Vector4[] = []
  const { length, width, girdle, table } = spec.ruby
  const dTable = width * 0.5 * (1 - table),
    g = girdle * 0.5
  let crown = 0
  const bottomSlope = spec.ruby.angles.map((a) => Math.tan(a * rad))
  const run = width / 6 // three equal runs per half-width terminate at a closed keel
  for (let i = 0; i < 8; i++) {
    const c = Math.cos((i * Math.PI) / 4),
      s = Math.sin((i * Math.PI) / 4)
    const dist = (Math.abs(c) * length) / 2 + (Math.abs(s) * width) / 2 - (i % 2 ? 1.42 / Math.SQRT2 : 0)
    planes.push(new Vector4(c, 0, s, dist))
    for (const sign of [-1, 1]) {
      let x = dist,
        y = sign * g
      for (let k = 0; k < 3; k++) {
        const slope = sign > 0 ? Math.tan([34, 31, 28][k] * rad) : bottomSlope[k]
        const d = sign > 0 ? dTable * [0.31, 0.36, 0.33][k] : run
        const kLen = Math.hypot(1, slope)
        planes.push(
          new Vector4((c * slope) / kLen, sign / kLen, (s * slope) / kLen, (x * slope + y * sign) / kLen)
        )
        y += sign * d * slope
        x -= d
      }
      if (sign > 0) crown = y
    }
  }
  return [new Vector4(0, 1, 0, crown), ...planes]
}
export const facets = rubyPlanes()
/** Round mixed cut. Offsetting the two sets of half facets creates the
 * repeating eight-point return pattern, quite different from the ruby steps. */
export function brilliantPlanes() {
  const R = 4.5,
    g = 0.105,
    table = R * 0.54
  const crownSlope = Math.tan(34 * rad),
    pavSlope = Math.tan(43.1 * rad)
  const crown = g + (R - table) * crownSlope
  const list = [new Vector4(0, 1, 0, crown)]
  const circlePlanes = (count: number, phase: number, slope: number, sign: number, d: number) => {
    const k = Math.hypot(slope, sign)
    for (let i = 0; i < count; i++) {
      const a = ((i + phase) * Math.PI * 2) / count
      list.push(new Vector4((Math.cos(a) * slope) / k, sign / k, (Math.sin(a) * slope) / k, d / k))
    }
  }
  circlePlanes(16, 0.5, 1, 0, R * Math.cos(Math.PI / 16))
  circlePlanes(8, 0, crownSlope, 1, g + R * crownSlope)
  const starSlope = Math.tan(21.5 * rad)
  circlePlanes(8, 0.5, starSlope, 1, crown + (starSlope * table * 0.938) / Math.cos(Math.PI / 8))
  const upper = Math.tan(40 * rad)
  circlePlanes(16, 0.5, upper, 1, g + upper * R * Math.cos(Math.PI / 16))
  circlePlanes(8, 0, pavSlope, -1, g + R * pavSlope)
  const lower = Math.tan(45.2 * rad)
  circlePlanes(16, 0.5, lower, -1, g + lower * R * Math.cos(Math.PI / 16))
  return list
}
export const sapphireFacets = brilliantPlanes()
export const ruby = () => faceted(facets)
export const blueSapphire = () => faceted(sapphireFacets)
function faceted(facets: Vector4[]) {
  const b = new Builder()
  for (const plane of facets) {
    const n = v(plane),
      origin = n.clone().multiplyScalar(plane.w)
    const t = new Vector3(0, 0, 1)
    if (Math.abs(n.z) > 0.95) t.set(1, 0, 0)
    t.cross(n).normalize()
    const bitangent = n.clone().cross(t)
    let points = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1]
    ].map(([x, y]) =>
      origin
        .clone()
        .addScaledVector(t, 20 * x)
        .addScaledVector(bitangent, 20 * y)
    )
    for (const clip of facets) {
      if (clip === plane) continue
      const next: Vector3[] = [],
        pn = v(clip)
      for (let j = 0; j < points.length; j++) {
        const a = points[j],
          c = points[(j + 1) % points.length],
          da = a.dot(pn) - clip.w,
          dc = c.dot(pn) - clip.w
        if (da <= 1e-9) next.push(a)
        if (da > 1e-9 !== dc > 1e-9) next.push(a.clone().lerp(c, da / (da - dc)))
      }
      points = next
    }
    for (let i = 1; i + 1 < points.length; i++) {
      const [a, c, d] = [points[0], points[i], points[i + 1]]
      if (c.clone().sub(a).cross(d.clone().sub(a)).lengthSq() < 1e-17) continue
      for (const point of [a, c, d]) b.vertex(vec(point), vec(n), vec(t), n.y < 0 ? 2 : n.y === 0 ? 1 : 0)
    }
  }
  return b.build(true)
}
export function crystalExit(ray: Ray, planes = facets) {
  let index = -1,
    distance = Infinity
  for (let i = 0; i < planes.length; i++) {
    const p = planes[i],
      n = v(p),
      den = n.dot(ray.direction)
    if (den <= 1e-8) continue
    const t = (p.w - n.dot(ray.origin)) / den
    if (t > 1e-7 && t < distance) {
      index = i
      distance = t
    }
  }
  return { distance, index, normal: index < 0 ? new Vector3() : v(planes[index]) }
}
/** Outer envelope of the sealed capillary. Rotating the whole parametric
 * surface also rotates its machining direction. Inner wall is ray intersected
 * in the glass shader, with separately rounded seals. */
export function tube() {
  const profile: Station[] = []
  for (let j = 0; j <= 40; j++) {
    const a = (j / 40 - 1) * Math.PI * 0.5
    profile.push([Math.max(0, Math.cos(a)), -5 + Math.sin(a), 1])
  }
  profile[0][0] = 0
  profile[40][2] = 0
  profile.push([1, 5, 1])
  for (let j = 1; j <= 40; j++) {
    const a = (j / 40) * Math.PI * 0.5
    profile.push([j === 40 ? 0 : Math.cos(a), 5 + Math.sin(a), 1])
  }
  const g = new Builder().turn(profile, 288, circle, [0, 0], true).build()
  g.rotateZ(-Math.PI / 2)
  const t = g.getAttribute('aGrain')
  for (let i = 0; i < t.count; i++) t.setXYZ(i, 1, 0, 0)
  return g
}
