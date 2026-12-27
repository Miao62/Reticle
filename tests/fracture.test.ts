import { describe, expect, it } from 'vitest'
import { Vector3 } from 'three'
import { EDGE, Gel } from '../src/matter/gel'
import { fractureCells, tensileField } from '../src/matter/cells'
import { FragmentSkin } from '../src/matter/fragment-skin'
import { contactShadow, mapSize } from '../src/matter/contact-shadow'

function drop(speed: number, x = 0, z = 0, tx = 0) {
  const g = new Gel()
  g.reset()
  for (let i = 0; i < 120; i++) g.step()
  if (tx) for (let i = 0; i < g.p.length; i += 3) g.p[i] += tx
  g.prepare(3)
  g.aim(x + tx, z)
  g.launchSpeed = speed
  g.ball.fire()
  for (let i = 0; i < 70 && !g.broken; i++) g.step()
  return g
}
describe('Impact-driven fracture', () => {
  it('goes from rebound to a first crack, then refines with increasing energy for the same steel sphere', () => {
    const shots = [1.35, 1.52, 1.9, 2.2, 2.62, 3.4].map((v) => drop(v))
    expect(shots.every((g) => g.ball.mass === shots[0].ball.mass)).toBe(true)
    expect(shots[0].ball.energy).toBeLessThan(shots[0].threshold)
    expect(shots[0].broken).toBe(false)
    expect(shots[1].fragments?.pieces).toHaveLength(2)
    for (let i = 2; i < shots.length; i++) {
      const parts = shots[i].fragments!.pieces
      expect(parts.length).toBeGreaterThan(shots[i - 1].fragments!.pieces.length)
      expect(parts.length).toBeLessThanOrEqual(42)
      expect(shots[i].fragments!.load.ratio).toBeCloseTo(
        (0.5 * shots[i].ball.mass * shots[i].ball.entry ** 2) / shots[i].threshold,
        12
      )
    }
    const biggest = (g: Gel) => Math.max(...g.fragments!.pieces.map((p) => p.mass))
    expect(biggest(shots[5])).toBeLessThan(0.3 * biggest(shots[1]))
  })
  it('measures the hit in material coordinates and concentrates small pieces on the struck side', () => {
    const mid = drop(2.62).fragments!,
      edge = drop(2.62, 0.034, 0.033).fragments!
    const left = drop(2.62, -0.03, -0.025).fragments!
    const shifted = drop(2.62, 0.023, -0.011, 0.024).fragments!
    expect(edge.load.point.x).toBeCloseTo(0.034, 3)
    expect(edge.load.inward.y).toBeCloseTo(-1, 8)
    expect(shifted.load.point.x).toBeCloseTo(0.023, 3)
    expect(shifted.load.point.z).toBeCloseTo(-0.011, 3)
    expect(mid.pieces.length).toBeGreaterThan(edge.pieces.length)
    expect(edge.load.ratio).toBeCloseTo(mid.load.ratio, 3)
    for (const f of [mid, left, edge, shifted]) {
      const weighted = new Vector3(),
        samples = new Vector3()
      for (const { cell, mass } of f.pieces) {
        weighted.addScaledVector(cell.center, mass)
        samples.add(cell.center)
      }
      expect(weighted.distanceTo(new Vector3(0, 0.05, 0))).toBeLessThan(1e-12)
      if (f !== mid) expect(samples.x * f.load.point.x + samples.z * f.load.point.z).toBeGreaterThan(0)
    }
  })
  it('is repeatable, including crack planes and velocities, with no retained topology after reset', () => {
    const a = drop(2.62, 0.006, -0.01),
      b = drop(2.62, 0.006, -0.01)
    const f = a.fragments!
    expect(f.p).toEqual(b.fragments!.p)
    expect(f.v).toEqual(b.fragments!.v)
    expect(f.load.tension.length).toBeGreaterThan(0)
    a.prepare(3)
    expect(a.fragments).toBeUndefined()
    expect(a.fracturing).toBe(false)
    expect(a.ball.aiming).toBe(true)
    expect(a.broken).toBe(false)
    a.ball.fire()
    for (let i = 0; i < 45 && !a.broken; i++) a.step()
    expect(a.fragments).toBeDefined()
    expect(a.fragments).not.toBe(f)
  })
  it('uses tensile strain, ignores compression and redirects the first opening when the tension rotates', () => {
    const v = new Float32Array([0, 0.05, 0, 0.01, 0.05, 0])
    const l = new Uint16Array([0, 3]),
      p = v.slice()
    p[3] = 0.008
    expect(tensileField(v, p, l)).toHaveLength(0)
    p[3] = 0.015
    const strain = tensileField(v, p, l)
    expect(strain).toHaveLength(1)
    const cut = (axis: Vector3) => {
      const defs = {
        point: new Vector3(0, 0.1, 0),
        inward: new Vector3(0, -1, 0),
        radius: 0.027,
        ratio: 1.0001,
        tension: [{ at: new Vector3(0, 0.08, 0), axis, weight: 100 }]
      }
      const pieces = fractureCells(EDGE, defs)
      expect(pieces.length).toBe(2)
      const { faces, vertices } = pieces[0]
      const [a, b, c] = faces.at(-1)!.map((i) => vertices[i])
      return b.clone().sub(a).cross(c.clone().sub(a)).normalize()
    }
    const u = cut(new Vector3(1, 0, 0)),
      w = cut(new Vector3(0, 0, 1))
    expect(Math.abs(u.x)).toBeGreaterThan(Math.abs(w.x))
    expect(Math.abs(w.z)).toBeGreaterThan(Math.abs(u.z))
  })
  it('keeps the pending speed separate from a ball already in free fall', () => {
    const g = new Gel()
    g.reset()
    g.prepare(3)
    g.launchSpeed = 2.11
    expect(g.ball.initialSpeed).toBe(2.11)
    g.ball.fire()
    g.step()
    g.launchSpeed = 3.15
    expect(g.ball.initialSpeed).toBe(2.11)
    g.prepare(3, true)
    expect(g.ball.initialSpeed).toBe(3.15)
    g.prepare(2)
    expect(g.launchSpeed).not.toBe(3.15)
  })
  it('keeps the subdivided mesh closed and the contact shadows saturated at high load', () => {
    const g = drop(3.4),
      f = g.fragments!
    const skin = new FragmentSkin(f)
    try {
      const mesh = skin.geometry,
        pos = mesh.getAttribute('position')
      const index = mesh.index!.array
      const edges = new Set<number>()
      for (let i = 0; i < index.length; i += 3)
        for (let k = 0; k < 3; k++) {
          const a = index[i + k],
            b = index[i + ((k + 1) % 3)]
          if (!edges.delete(b * pos.count + a)) edges.add(a * pos.count + b)
        }
      expect(edges.size).toBe(0)
      // Each topological component is a closed genus-zero manifold.
      expect(pos.count - index.length / 6).toBe(2 * f.pieces.length)
      skin.update(f.p)
      expect(Array.from(pos.array).every(Number.isFinite)).toBe(true)
      const data = new Uint8Array(4 * mapSize ** 2),
        sum = new Uint16Array(data.length)
      contactShadow(data, new Float32Array(3 * 1024), sum)
      const pixel = 4 * (mapSize ** 2 / 2 + mapSize / 2)
      expect([...data.slice(pixel, pixel + 3)]).toEqual([255, 255, 255])
    } finally {
      skin.geometry.dispose()
    }
  })
})
