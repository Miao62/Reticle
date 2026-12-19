import { BoxGeometry, Ray, Vector3, Vector4 } from 'three'
// Positive solid B0, then six negative ellipsoids. Coordinates in local mm.
const shapes = [
  [0, 0, 0, 24, 9.5, 16.2],
  [-16, 11, 7.8, 15.8, 11.6, 10.8],
  [7.2, 10.3, 16.9, 16.4, 12.8, 13.6],
  [22.7, 6, -2.4, 13.2, 10.6, 9.7],
  [-3.5, 8, -19.4, 16.4, 11.4, 11.7],
  [-25.4, 1, -10.8, 10, 13.3, 10.6],
  [5.8, -10.3, 16.8, 25.6, 9, 14.3]
]
export const centers = shapes.map(([x, y, z]) => new Vector3(x, y, z))
export const radii = shapes.map((a) => new Vector3(a[3], a[4], a[5]))
const pn = new Vector3(0.135, 1, -0.11).normalize()
export const polish = new Vector4(pn.x, pn.y, pn.z, 3.15)
export function obsidian() {
  return new BoxGeometry(49, 20, 33)
}
function interval(ray: Ray, i: number) {
  const q = ray.origin.clone().sub(centers[i]).divide(radii[i]),
    u = ray.direction.clone().divide(radii[i])
  const a = u.lengthSq(),
    b = q.dot(u),
    c = q.lengthSq() - 1,
    disc = b * b - a * c
  if (disc < 0) return [Infinity, -Infinity]
  const h = Math.sqrt(disc)
  return [(-b - h) / a, (-b + h) / a]
}
export function normalAt(p: Vector3, id: number) {
  if (id < 0) return pn.clone()
  return p
    .clone()
    .sub(centers[id])
    .divide(radii[id])
    .divide(radii[id])
    .normalize()
    .multiplyScalar(id ? -1 : 1)
}
/** Keep the nearest connected solid interval. A union of overlapping negative
 * volumes can push the entry forward several times. The exit is then the first
 * cutter entry or the remaining base/plane boundary, whichever is nearer. */
export function csgHit(ray: Ray) {
  let [lo, hi] = interval(ray, 0),
    enter = 0,
    leave = 0
  if (!Number.isFinite(lo)) return null
  const den = pn.dot(ray.direction),
    delta = polish.w - pn.dot(ray.origin)
  if (Math.abs(den) < 1e-10) {
    if (delta < 0) return null
  } else if (den > 0 && delta / den < hi) {
    hi = delta / den
    leave = -1
  } else if (den < 0 && delta / den > lo) {
    lo = delta / den
    enter = -1
  }
  lo = Math.max(lo, 0)
  if (lo >= hi) return null
  const cuts = centers.map((_, i) => interval(ray, i))
  for (let j = 0; j < 6; j++) {
    let changed = false
    for (let i = 1; i <= 6; i++) {
      const [a, b] = cuts[i]
      if (a <= lo + 1e-8 && lo < b) {
        lo = b
        enter = i
        changed = true
      }
    }
    if (!changed) break
  }
  for (let i = 1; i <= 6; i++) {
    const a = cuts[i][0]
    if (a > lo && a < hi) {
      hi = a
      leave = i
    }
  }
  if (hi - lo < 1e-7) return null
  const point = ray.at(lo, new Vector3())
  return { point, enter, leave, lo, hi, normal: normalAt(point, enter) }
}
export function obsidianSupport(down: Vector3) {
  // Orthographic support search about the unconstrained extremum.
  const u = new Vector3(Math.abs(down.y) > 0.9 ? 1 : 0, Math.abs(down.y) > 0.9 ? 0 : 1, 0)
      .cross(down)
      .normalize(),
    v = down.clone().cross(u)
  const ray = new Ray(new Vector3(), down.clone().negate())
  let step = 3,
    x = 0,
    y = 0,
    deep = -Infinity
  for (let pass = 0; pass < 5; pass++) {
    const h = pass === 0 ? 8 : 3,
      ox = x,
      oy = y
    for (let j = -h; j <= h; j++)
      for (let k = -h; k <= h; k++) {
        const a = ox + j * step,
          b = oy + k * step
        ray.origin.copy(down).multiplyScalar(35).addScaledVector(u, a).addScaledVector(v, b)
        const hit = csgHit(ray)
        if (hit && 35 - hit.lo > deep) {
          deep = 35 - hit.lo
          x = a
          y = b
        }
      }
    step *= 0.35
  }
  return deep
}
