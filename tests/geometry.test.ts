import { test, expect, describe } from 'vitest'
import { Vector3, Ray } from 'three'
import type { BufferGeometry } from 'three'
import { blueSapphire } from '../src/geometry/crystals'
import { medal, optic } from '../src/geometry/optics'
import { lenses, substrates } from '../src/optics/bench'
import { wafer } from '../src/geometry/wafers'
import { flange, ingot, platinum, steel } from '../src/geometry/metals'
import { ruby, tube, facets, crystalExit } from '../src/geometry/crystals'
import { csgHit, polish, radii, centers, normalAt } from '../src/geometry/obsidian'
import { controlSample } from '../src/geometry/primitives'
function audit(g: BufferGeometry) {
  const pos = g.getAttribute('position'),
    normal = g.getAttribute('normal')
  const ids = new Map<string, number>(),
    edges = new Map<number, number>()
  const uniq = Array.from({ length: pos.count }, (_, i) => {
    const key = [pos.getX(i), pos.getY(i), pos.getZ(i)].map((v) => Math.round(v * 1e5)).join('/')
    if (!ids.has(key)) ids.set(key, ids.size)
    return ids.get(key)!
  })
  let flipped = 0,
    bad = 0,
    volume = 0,
    degenerate = 0
  const count = g.index ? g.index.count : pos.count
  const a = new Vector3(),
    b = new Vector3(),
    c = new Vector3(),
    n = new Vector3(),
    u = new Vector3(),
    v = new Vector3()
  for (let i = 0; i < count; i += 3) {
    const vertex = (j: number) => (g.index ? g.index.getX(i + j) : i + j)
    const A = vertex(0),
      B = vertex(1),
      C = vertex(2)
    a.fromBufferAttribute(pos, A)
    b.fromBufferAttribute(pos, B)
    c.fromBufferAttribute(pos, C)
    const area = u.subVectors(b, a).cross(v.subVectors(c, a))
    volume += a.dot(area) / 6
    if (area.lengthSq() < 1e-24) {
      degenerate++
      continue
    }
    n.set(0, 0, 0)
    for (let j = 0; j < 3; j++) {
      const k = vertex(j)
      v.fromBufferAttribute(normal, k)
      if (Math.abs(v.length() - 1) > 1e-4 || !Number.isFinite(v.length())) bad++
      n.add(v)
      const x = uniq[k],
        y = uniq[vertex((j + 1) % 3)],
        key = Math.min(x, y) * ids.size + Math.max(x, y)
      edges.set(key, (edges.get(key) ?? 0) + (x < y ? 1 : -1))
    }
    if (n.dot(area) <= 0) flipped++
  }
  return { bad, flipped, volume, degenerate, open: [...edges.values()].filter((x) => x !== 0).length }
}
describe('physical mesh boundaries', () => {
  for (const [name, create] of Object.entries({
    silicon: () => wafer(),
    sapphire: () => wafer(true),
    flange,
    ingot,
    platinum,
    steel,
    ruby,
    tube,
    blueSapphire,
    medal,
    siliconCarbide: () => wafer(true, substrates[0]),
    galliumNitride: () => wafer(true, substrates[1]),
    biconvex: () => optic(lenses[0]),
    plano: () => optic(lenses[1]),
    concave: () => optic(lenses[2]),
    meniscus: () => optic(lenses[3]),
    controlSample
  })) {
    test(name + ' closed / oriented', () => {
      const m = create(),
        stats = audit(m)
      expect(stats).toMatchObject({ bad: 0, flipped: 0, open: 0, degenerate: 0 })
      expect(stats.volume).toBeGreaterThan(0)
      if (name === 'ruby') expect(m.index).toBeNull()
      m.dispose()
    })
  }
})
test('facet mesh uses identical optical boundaries', () => {
  const g = ruby(),
    p = g.getAttribute('position')
  expect(facets.length).toBeLessThanOrEqual(64)
  for (let i = 0; i < p.count; i++) {
    const v = new Vector3().fromBufferAttribute(p, i)
    const ds = facets.map((f) => f.x * v.x + f.y * v.y + f.z * v.z - f.w)
    expect(Math.abs(Math.max(...ds))).toBeLessThan(0.000002)
  }
})
test('no direct pavilion window through table at ±15°', () => {
  const n = 1.76809
  let total = 0,
    leak = 0
  for (let a = -15; a <= 15; a += 5)
    for (let j = 0; j < 8; j++)
      for (let x = -12; x <= 12; x += 2)
        for (let z = -9; z <= 9; z += 2) {
          const p = new Vector3(x * 0.22, facets[0].w - 0.0001, z * 0.21)
          if (facets.some((f) => f.x * p.x + f.y * p.y + f.z * p.z > f.w)) continue
          const k = Math.sin((a * Math.PI) / 180) / n,
            t = (j * Math.PI) / 4
          const d = new Vector3(k * Math.cos(t), -Math.sqrt(1 - k * k), k * Math.sin(t))
          const hit = crystalExit(new Ray(p, d))
          if (hit.normal.dot(d) > Math.sqrt(1 - 1 / n ** 2)) leak++
          total++
        }
  expect(total).toBeGreaterThan(5000)
  expect(leak).toBe(0)
  console.log('Table direct escape', leak, total, leak / total)
})
test('CSG intervals and negative gradients, including origins inside proxy box', () => {
  const n = new Vector3(polish.x, polish.y, polish.z)
  const visible = new Set<number>()
  for (let x = -23; x < 24; x += 1)
    for (let z = -16; z < 17; z += 1) {
      const ray = new Ray(new Vector3(x, 9.8, z), new Vector3(0, -1, 0))
      const h = csgHit(ray)
      if (!h) continue
      visible.add(h.enter)
      const p = ray.at((h.hi + h.lo) / 2, new Vector3())
      expect(n.dot(p)).toBeLessThan(polish.w)
      for (let i = 0; i < 7; i++)
        expect((p.clone().sub(centers[i]).divide(radii[i]).length() - 1) * (i ? 1 : -1)).toBeGreaterThan(
          -1e-7
        )
      expect(normalAt(h.point, h.enter).dot(ray.direction)).toBeLessThan(0.00001)
    }
  expect(visible.has(-1)).toBe(true)
  expect(visible.size).toBeGreaterThanOrEqual(6)
})
