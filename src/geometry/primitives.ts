import { BufferGeometry, Float32BufferAttribute, ShapeUtils, Vector2, Vector3 } from 'three'
export type V3 = [number, number, number]
export const TAU = 2 * Math.PI
export const unit = ([x, y, z]: V3): V3 => {
  const s = Math.hypot(x, y, z) || 1
  return [x / s, y / s, z / s]
}
export const vec = (v: Vector3) => v.toArray() as V3
export type Station = [r: number, y: number, zone?: number]
export type ProfilePoint = (angle: number, r: number, y: number) => [x: number, z: number]
export const circle: ProfilePoint = (a, r) => [r * Math.cos(a), r * Math.sin(a)]

/** Shared vertices within a patch. Duplicate seams only where normals or finish IDs change. */
export class Builder {
  p: number[] = []
  n: number[] = []
  t: number[] = []
  zone: number[] = []
  uv: number[] = []
  faces: number[] = []
  vertex(p: V3, n: V3, t: V3, zone = 0, uv: [number, number] = [0, 0]) {
    this.p.push(...p)
    this.n.push(...n)
    this.t.push(...t)
    this.zone.push(zone)
    this.uv.push(...uv)
    return this.zone.length - 1
  }
  quad(a: number, b: number, c: number, d: number, reverse = false) {
    if (reverse) this.faces.push(a, c, b, a, d, c)
    else this.faces.push(a, b, c, a, c, d)
  }
  /** Positive (r,y) winding. Each station gives the surface extending from it.
   * Smooth patches use a central normal. A repeated endpoint starts a new patch. */
  turn(
    profile: Station[],
    segs = 320,
    fn: ProfilePoint = circle,
    offset: [number, number] = [0, 0],
    smooth = false
  ) {
    const [cx, cz] = offset
    const at = (a: number, i: number): V3 => {
      const [r, y] = profile[i],
        [x, z] = fn(a, r, y)
      return [x + cx, y, z + cz]
    }
    const angles = Array.from({ length: segs }, (_, j) => (TAU * j) / segs)
    for (let i = 0; i < profile.length - 1; i++) {
      const first = this.zone.length
      for (const a of angles) {
        for (const k of [i, i + 1]) {
          const p = at(a, k)
          const h = Math.abs(profile[k][0]) < 1e-8 ? (k === i ? i + 1 : i) : k
          const L = at(a - 0.00005, h),
            R = at(a + 0.00005, h)
          const t = unit([R[0] - L[0], 0, R[2] - L[2]])
          const P = at(a, smooth ? Math.max(0, k - 1) : i),
            Q = at(a, smooth ? Math.min(profile.length - 1, k + 1) : i + 1)
          const dx = Q[0] - P[0],
            dy = Q[1] - P[1],
            dz = Q[2] - P[2]
          const n = unit([dy * t[2], dz * t[0] - dx * t[2], -dy * t[0]])
          this.vertex(p, n, t, profile[i][2] ?? 0, [a * profile[k][0], p[1]])
        }
      }
      for (let j = 0; j < segs; j++) {
        const a = first + 2 * j,
          b = first + 2 * ((j + 1) % segs)
        if (profile[i + 1][0] > 0) this.faces.push(a, a + 1, b + 1)
        if (profile[i][0] > 0) this.faces.push(a, b + 1, b)
      }
    }
    return this
  }
  plate(y: number, side: 1 | -1, outer: number, holes: [number, number, number][], zone = 0, segs = 320) {
    const loop = (x: number, z: number, r: number) =>
      Array.from({ length: segs }, (_, i) => {
        const a = (i * TAU) / segs
        return new Vector2(x + r * Math.cos(a), z + r * Math.sin(a))
      })
    const contour = loop(0, 0, outer),
      cuts = holes.map((h) => loop(...h))
    const triangles = ShapeUtils.triangulateShape(contour, cuts)
    const points = contour.concat(...cuts),
      offset = this.zone.length
    for (const q of points) this.vertex([q.x, y, q.y], [0, side, 0], [1, 0, 0], zone, [q.x, q.y])
    for (const [a, b, c] of triangles) {
      const A = points[a],
        B = points[b],
        C = points[c]
      const up = (B.y - A.y) * (C.x - A.x) - (B.x - A.x) * (C.y - A.y)
      if (Math.abs(up) > 1e-12)
        this.faces.push(offset + a, offset + (up * side > 0 ? b : c), offset + (up * side > 0 ? c : b))
    }
    return this
  }
  build(flat = false) {
    const g = new BufferGeometry()
    for (const [name, data, k] of [
      ['position', this.p, 3],
      ['normal', this.n, 3],
      ['aGrain', this.t, 3],
      ['aZone', this.zone, 1],
      ['uv', this.uv, 2]
    ] as const)
      g.setAttribute(name, new Float32BufferAttribute(data, k))
    if (!flat) g.setIndex(this.faces)
    g.computeBoundingBox()
    g.computeBoundingSphere()
    return g
  }
}
export function controlSample() {
  const p: Station[] = [
    [0, -3],
    [11.5, -3]
  ]
  for (let i = 1; i <= 40; i++) {
    const a = (i / 40 - 0.5) * Math.PI
    p.push([11.5 + 3 * Math.cos(a), 3 * Math.sin(a)])
  }
  p.push([0, 3])
  return new Builder().turn(p, 384, circle, [0, 0], true).build()
}
export function support(g: BufferGeometry, down: Vector3) {
  const pos = g.getAttribute('position'),
    p = pos.array
  let best = -Infinity
  for (let i = 0; i < p.length; i += 3)
    best = Math.max(best, p[i] * down.x + p[i + 1] * down.y + p[i + 2] * down.z)
  return best
}
