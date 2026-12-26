import { Vector3 } from 'three'

// Clip a solid cube by the half spaces closer to a given seed than to
// each neighbour. Winding is outward on both the inherited and cut faces.
export type Cell = { vertices: Vector3[]; faces: number[][]; volume: number; center: Vector3 }

const centerOf = (points: Vector3[]) =>
  points.reduce((c, p) => c.add(p), new Vector3()).divideScalar(points.length)
function cap(points: Vector3[], normal: Vector3) {
  const c = centerOf(points)
  const x = new Vector3().subVectors(points[0], c).normalize()
  const y = new Vector3().crossVectors(normal, x).normalize()
  const angle = (p: Vector3) => Math.atan2(p.dot(y) - c.dot(y), p.dot(x) - c.dot(x))
  return points.sort((a, b) => angle(a) - angle(b))
}
function cube(edge: number) {
  const v: Vector3[] = []
  for (const x of [-0.5, 0.5])
    for (const y of [0, 1]) for (const z of [-0.5, 0.5]) v.push(new Vector3(x, y, z).multiplyScalar(edge))
  const out: Vector3[][] = []
  for (const axis of [0, 1, 2])
    for (const side of [-1, 1]) {
      const n = new Vector3().setComponent(axis, side)
      out.push(
        cap(
          v.filter((p) => side * (p.getComponent(axis) - (axis === 1 ? 0.5 * edge : 0)) > 0),
          n
        )
      )
    }
  return out
}
function cut(faces: Vector3[][], n: Vector3, dist: number) {
  const out: Vector3[][] = [],
    edge: Vector3[] = []
  for (const face of faces) {
    const poly: Vector3[] = []
    let a = face[face.length - 1],
      u = a.dot(n) - dist
    for (const b of face) {
      const v = b.dot(n) - dist
      if (v > 0 !== u > 0) {
        const p = a.clone().lerp(b, u / (u - v))
        if (!edge.some((q) => q.distanceToSquared(p) < 1e-18)) edge.push(p)
        poly.push(p)
      }
      if (v <= 0) poly.push(b)
      a = b
      u = v
    }
    if (poly.length >= 3) out.push(poly)
  }
  if (edge.length >= 3) out.push(cap(edge, n))
  return out
}
function cell(seed: Vector3, sites: Vector3[], edge: number): Cell {
  let hull = cube(edge)
  for (const other of sites)
    if (other !== seed) {
      const n = other.clone().sub(seed).normalize()
      hull = cut(hull, n, 0.5 * (other.dot(n) + seed.dot(n)))
    }
  const vertices: Vector3[] = []
  const faces = hull.map((f) =>
    f.map((v) => {
      const k = vertices.findIndex((p) => p.distanceToSquared(v) < 1e-18)
      if (k >= 0) return k
      return vertices.push(v) - 1
    })
  )
  const center = new Vector3()
  let volume = 0
  // Sum tetrahedra about the interior site. No mass is created by
  // the visual bevel which is applied later, only in the renderer.
  for (const f of hull)
    for (let i = 2; i < f.length; i++) {
      const a = f[0],
        b = f[i - 1],
        c = f[i]
      const dv =
        a
          .clone()
          .sub(seed)
          .dot(b.clone().sub(seed).cross(c.clone().sub(seed))) / 6
      center.addScaledVector(seed, dv).addScaledVector(a, dv).addScaledVector(b, dv).addScaledVector(c, dv)
      volume += dv
    }
  center.multiplyScalar(0.25 / volume)
  return { vertices, faces, volume, center }
}
export function fractureCells(edge: number) {
  let seed = 1289
  const jitter = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296 - 0.5) * 0.86
  const sites: Vector3[] = []
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++)
      for (let k = 0; k < 3; k++)
        sites.push(
          new Vector3(i - 1 + jitter(), j + 0.5 + jitter(), k - 1 + jitter()).multiplyScalar(edge / 3)
        )
  return sites.map((s) => cell(s, sites, edge))
}
