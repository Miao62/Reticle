import { test, expect } from 'vitest'
import { Vector3 as V } from 'three'

// Scalar reference for the conservative wavelength bounds in wafer.glsl.
// Check the resulting interval against independent ray/rectangle hits.
const { abs, sqrt, min, max, sign } = Math
function candidateBands(a: V, b: V, c: V, order: number, base: number, linear: number, edge: V) {
  const ratio = order / 1200
  const t0 = (order > 0 ? 390 : 710) * ratio,
    t1 = (order > 0 ? 710 : 390) * ratio
  const vertex = min(t1, max(t0, linear * 0.5))
  const h2 = (t: number) => base + t * (linear - t)
  if (h2(vertex) <= 0.00001) return []
  const high = sqrt(h2(vertex)),
    low = sqrt(max(0, min(h2(t0), h2(t1))))
  const mid = (low + high) / 2,
    dr = (high - low) / 2
  const z = a.z + mid * c.z + dr * abs(c.z) + max(b.z * t0, b.z * t1)
  if (z <= 0) return []
  let lo = t0,
    hi = t1
  for (const j of ['x', 'y'] as const) {
    const ab = max(0.00001, abs(b[j]))
    const root = (-(a[j] + c[j] * mid) * sign(b[j])) / ab
    const span = (abs(c[j]) * dr + edge[j] * z + 0.0001) / ab
    lo = max(lo, root - span)
    hi = min(hi, root + span)
  }
  if (lo > hi) return []
  const f = (t: number) => (t / ratio - 390) / 20
  return [max(0, Math.ceil(min(f(lo), f(hi)) - 0.001)), min(16, Math.floor(max(f(lo), f(hi)) + 0.001))]
}

test('finite grating lights / the spectral interval retains every true footprint hit', () => {
  let seed = 17791,
    hits = 0,
    candidates = 0,
    rays = 0
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  const sphere = () => new V(random() - 0.5, random() - 0.5, random() - 0.5).normalize()
  for (let j = 0; j < 3600; j++) {
    const view = sphere()
    view.y = abs(view.y)
    const theta = random() * Math.PI * 2
    const g = new V(Math.cos(theta), 0, Math.sin(theta))
    const n = new V(0, 1, 0),
      start = new V((random() - 0.5) * 0.7, 0, (random() - 0.5) * 0.7)
    const vp = view.clone().setY(0)
    const center = sphere().multiplyScalar(1.35)
    const normal = center.clone().normalize().negate()
    const u = normal.clone().cross(sphere()).normalize(),
      v = normal.clone().cross(u)
    const dx = j % 2 === 0 ? 0.043 : 0.185,
      dy = 0.7 + 0.48 * random()
    const blur = 0.004 + random() * 0.052
    const bounds = new V(1 + blur / dx, 1 + blur / dy, 0)
    const local = start.clone().sub(center),
      k = local.dot(normal)
    const proj = (d: V) =>
      new V(
        (k * d.dot(u) - d.dot(normal) * local.dot(u)) / dx,
        (k * d.dot(v) - d.dot(normal) * local.dot(v)) / dy,
        -d.dot(normal)
      )
    const a = proj(vp.clone().negate()),
      b = proj(g),
      c = proj(n)
    for (const order of [-2, -1, 1, 2]) {
      const range = candidateBands(a, b, c, order, 1 - vp.lengthSq(), 2 * vp.dot(g), bounds)
      if (range.length) candidates += max(0, range[1] - range[0] + 1)
      for (let i = 0; i < 17; i++) {
        rays++
        const d = g
          .clone()
          .multiplyScalar((order * (390 + 20 * i)) / 1200)
          .sub(vp)
        const h2 = 1 - d.lengthSq()
        if (h2 <= 0.00001) continue
        d.y = sqrt(h2)
        const den = d.dot(normal)
        if (den >= -0.00001) continue
        const toLight = -k / den
        if (toLight <= 0) continue
        const p = start.clone().addScaledVector(d, toLight).sub(center)
        if (abs(p.dot(u)) >= bounds.x * dx || abs(p.dot(v)) >= bounds.y * dy) continue
        hits++
        if (!range.length || i < range[0] || i > range[1])
          throw Error('Missing wavelength at ' + [j, order, i])
      }
    }
  }
  console.log('Grating rays, candidates, actual hits', rays, candidates, hits)
  expect(hits).toBeGreaterThan(1000)
  expect(candidates).toBeGreaterThanOrEqual(hits)
  expect(candidates).toBeLessThan(0.75 * rays)
})
