import { describe, it, expect } from 'vitest'
import { SteelBall } from '../src/matter/impact'
import { Pool, W, H, DX, WATER_DT, baffleColumn } from '../src/matter/water'
import { Tank, TW, TH } from '../src/matter/tank'
import { Gel, EDGE, GEL_DT, N } from '../src/matter/gel'
import { Fragments } from '../src/matter/fragments'
import { FragmentSkin } from '../src/matter/fragment-skin'
import { ImpactTable, HALF_X, HALF_Z, RADIUS, RIGID_DT } from '../src/matter/collisions'
import { Laboratory } from '../src/matter/lab'

const steps = (system: { step(): void }, n: number) => {
  for (let i = 0; i < n; i++) system.step()
}
describe('Four steel projectile settings', () => {
  it('holds the selected position until firing and follows a ballistic arc in SI', () => {
    const t = new Pool()
    t.source = 'manual'
    t.prepare(3)
    t.aim(0.27, 0.19)
    const b = t.ball,
      start = b.y
    steps(t, 40)
    expect(b.y).toBe(start)
    expect(b.mass).toBeCloseTo((7800 * Math.PI * 0.08 ** 3) / 6, 10)
    expect(t.peak()).toBe(0)
    b.fire()
    steps(t, 6)
    const dt = 6 * WATER_DT
    expect(b.y).toBeCloseTo(start - 2.3 * dt - 4.905 * dt * dt, 10)
    expect(t.peak()).toBe(0)
    expect(b.hit).toBe(false)
    steps(t, 135)
    expect(b.hit).toBe(true)
    expect(b.hitX).toBeCloseTo(0.27, 8)
    expect(b.hitZ).toBeCloseTo(0.19, 8)
    expect(b.energy).toBeCloseTo(0.5 * b.mass * 2.3 ** 2 + b.mass * 9.81 * (start - b.r), 8)
    expect(b.y).toBeCloseTo(b.r - 0.032, 6)
    t.clear()
    expect(b.visible).toBe(false)
  })
  it('separates four wave amplitudes and preserves the discrete water volume', () => {
    let peak = 0,
      energy = 0
    for (let level = 0; level < 4; level++) {
      const t = new Pool()
      t.source = 'manual'
      t.strength = 5
      t.prepare(level)
      t.ball.fire()
      let current = 0
      for (let j = 0; j < 124; j++) {
        t.step()
        current = Math.max(current, t.peak())
      }
      expect(current).toBeGreaterThan(peak + 1.4)
      expect(t.ball.energy).toBeGreaterThan(energy)
      expect(Math.abs(t.h.reduce((a, b) => a + b, 0)) * DX * DX).toBeLessThan(1e-9)
      peak = current
      energy = t.ball.energy
    }
  })
  it('keeps the ball inside the basin, off the baffle, and disturbances on the correct side', () => {
    const t = new Pool()
    t.source = 'manual'
    t.configure(true)
    t.prepare(3)
    const wall = (baffleColumn + 0.5) * DX - 0.6
    t.aim(wall, -0.9)
    expect(Math.abs(t.ball.x - wall)).toBeGreaterThan(t.ball.r)
    expect(Math.abs(t.ball.z) + t.ball.r).toBeLessThan(0.4)
    t.ball.fire()
    // Inspect the first impulse before it has propagated to the open slit.
    for (let j = 0; !t.ball.hit && j < 30; j++) t.step()
    expect(t.ball.hit).toBe(true)
    expect(t.peak()).toBeGreaterThan(1)
    for (let j = 0; j < H; j++) {
      expect(t.h[j * W + baffleColumn]).toBe(0)
      expect(t.h[j * W + baffleColumn - 1]).toBe(0)
    }
  })
  it('does not ignore a submerged particle or transfer momentum after recall', () => {
    const t = new Tank()
    t.count = 1
    t.x[0] = TW / 2 + 0.6
    t.y[0] = 26
    t.prepare(3)
    t.ball.fire()
    steps(t, 16)
    expect(t.ball.hit).toBe(true)
    expect(t.vx[0]).toBeGreaterThan(1)
    expect(t.ball.vx).toBeLessThan(0)
    t.reset()
    expect(t.ball.active).toBe(false)
  })
  it('distinguishes a dry landing ahead of the dam from a normal water entry', () => {
    const t = new Tank()
    t.fill = 15
    t.reset(true)
    t.prepare(3)
    t.aim(0.33)
    t.ball.fire()
    steps(t, 44)
    expect(t.ball.hit).toBe(true)
    expect(t.ball.baseFirst).toBe(true)
    expect(t.ball.hitY).toBe(0)
    t.reset()
    t.prepare(3)
    t.ball.fire()
    steps(t, 44)
    expect(t.ball.hit).toBe(true)
    expect(t.ball.baseFirst).toBe(false)
    expect(t.ball.hitY).toBeGreaterThan(0)
  })
  it('couples every tier to the fluid, with no particle loss or penetration at the floor', () => {
    let previous = 0
    for (let k = 0; k < 4; k++) {
      const t = new Tank()
      t.prepare(k)
      t.ball.fire()
      const b = t.ball
      let peak = 0,
        gap = 100
      for (let i = 0; i < 140; i++) {
        t.step()
        peak = Math.max(t.meanSpeed(), peak)
        for (let j = 0; j < t.count; j++)
          gap = Math.min(gap, Math.hypot(t.x[j] - (42 + 100 * b.x), t.y[j] - 100 * b.y) - b.r * 100 - 0.46)
      }
      expect(b.hit).toBe(true)
      expect(t.count).toBe(1512)
      expect(b.y).toBeGreaterThanOrEqual(b.r - 1e-8)
      expect(gap).toBeGreaterThan(-0.00001)
      expect(peak).toBeGreaterThan(previous)
      previous = peak
    }
  })
  it('finds a clear release point above a dam and respects the rails while rocking', () => {
    const t = new Tank()
    t.fill = 60
    t.gravity = 20
    t.viscosity = 0
    t.reset(true)
    t.prepare(3)
    t.aim(-1)
    const b = t.ball
    for (let j = 0; j < t.count; j++)
      expect(Math.hypot(t.x[j] - 42 - 100 * b.x, t.y[j] - 100 * b.y)).toBeGreaterThan(100 * b.r + 0.46)
    b.fire()
    t.rocking = true
    t.shake()
    for (let i = 0; i < 270; i++) {
      t.step()
      expect(Math.abs(b.x) + b.r).toBeLessThanOrEqual(TW / 200 + 1e-8)
      expect(b.y).toBeGreaterThanOrEqual(b.r - 1e-8)
      expect(b.y + b.r).toBeLessThanOrEqual(TH / 100 + 1e-8)
    }
    expect(t.count).toBe(2352)
    expect(Number.isFinite(t.meanSpeed())).toBe(true)
  })
})
describe('Gel deformation and fracture', () => {
  it('increases elastic strain without cutting the gel at the first three default levels', () => {
    let peak = 0
    for (let k = 0; k < 3; k++) {
      const g = new Gel()
      g.reset()
      steps(g, 130)
      g.prepare(k)
      g.ball.fire()
      let high = 0
      for (let j = 0; j < 170; j++) {
        g.step()
        high = Math.max(high, g.strain())
      }
      expect(g.ball.hit).toBe(true)
      expect(g.ball.energy).toBeLessThan(g.threshold)
      expect(g.broken).toBe(false)
      expect(high).toBeGreaterThan(peak + 1)
      expect(g.strain()).toBeLessThan(high)
      peak = high
    }
  })
  it('fractures only on an energetic contact, then releases independently moving pieces', () => {
    const g = new Gel()
    g.reset()
    steps(g, 130)
    g.prepare(3)
    steps(g, 26)
    expect(g.broken).toBe(false)
    g.ball.fire()
    steps(g, 4)
    expect(g.broken).toBe(false)
    expect(g.ball.hit).toBe(false)
    steps(g, 4)
    expect(g.ball.hit).toBe(true)
    expect(g.broken).toBe(false)
    steps(g, 3)
    expect(g.broken).toBe(true)
    const f = g.fragments!
    expect(f.pieces.length).toBe(27)
    const move = f.p.slice()
    steps(g, 27)
    let moving = 0
    for (const { start: i } of f.pieces)
      if (Math.hypot(move[i] - f.p[i], move[i + 2] - f.p[i + 2]) > 0.03) moving++
    expect(moving).toBeGreaterThan(12)
    steps(g, 230)
    expect(g.ball.y).toBeCloseTo(g.ball.r, 3)
    expect(g.height()).toBeLessThan(8)
    expect(g.strain()).toBeLessThan(6)
    expect(g.broken).toBe(true)
  })
  it('partitions the reference volume into closed cells with positive oriented volumes', () => {
    const f = new Fragments(EDGE)
    let volume = 0
    for (const part of f.pieces) {
      const { faces, vertices, center } = part.cell
      const edges = new Set<string>()
      let total = 0
      for (const face of faces) {
        for (let j = 0; j < face.length; j++) edges.add([face[j], face[(j + 1) % face.length]].join(':'))
        for (let j = 2; j < face.length; j++) {
          const a = vertices[face[0]],
            b = vertices[face[j - 1]],
            c = vertices[face[j]]
          const normal = b.clone().sub(a).cross(c.clone().sub(a))
          expect(normal.dot(a.clone().sub(center))).toBeGreaterThan(0)
          total += a.dot(normal) / 6
        }
      }
      for (const key of edges) expect(edges.has(key.split(':').reverse().join(':'))).toBe(true)
      expect(total).toBeCloseTo(part.cell.volume, 12)
      volume += total
    }
    expect(volume).toBeCloseTo(0.001, 12)
    expect(f.pieces.reduce((sum, p) => sum + p.mass, 0)).toBeCloseTo(1, 12)
  })
  it('maps the initial cut to the deformed parent and keeps each crack face closed while rendering', () => {
    const f = new Fragments(EDGE),
      g = new Gel()
    g.reset(0.012)
    f.split(g.p, g.v, N, new SteelBall('gel'))
    for (const q of f.pieces) {
      expect(f.p[q.start + 1]).toBeCloseTo(q.cell.center.y + 0.012, 6)
      for (let j = 0; j < q.cell.vertices.length; j++)
        expect(f.p[q.start + 3 + j * 3]).toBeCloseTo(q.cell.vertices[j].x, 6)
    }
    const skin = new FragmentSkin(f)
    skin.update(f.p)
    const geo = skin.geometry
    expect(geo.attributes.position.count).toBeGreaterThan(3000)
    expect(Array.from(geo.attributes.normal.array).every(Number.isFinite)).toBe(true)
    expect(geo.boundingSphere!.radius).toBeLessThan(9)
    geo.dispose()
  })
  it('supports grasp, release and restore with retained controls at edge impacts', () => {
    for (const gravity of [1, 20])
      for (const firm of [1, 100]) {
        const g = new Gel()
        g.gravity = gravity
        g.firmness = firm
        g.reset()
        steps(g, 120)
        g.prepare(3)
        g.aim(0.09, -0.08)
        g.ball.fire()
        steps(g, 100)
        expect(g.broken).toBe(true)
        const f = g.fragments!,
          a = f.pieces[0].start
        g.grab([f.p[a], f.p[a + 1], f.p[a + 2]])
        g.drag(0.04, 0.16, 0)
        expect(g.held).toBe(true)
        steps(g, 44)
        expect(f.p[a + 1]).toBeGreaterThan(0.085)
        g.release()
        steps(g, 80)
        expect(g.held).toBe(false)
        expect(f.p.every(Number.isFinite)).toBe(true)
        for (let i = 0; i < f.p.length; i += 3) {
          expect(f.p[i + 1]).toBeGreaterThanOrEqual(0)
          expect(Math.hypot(f.p[i], f.p[i + 2])).toBeLessThan(0.15301)
        }
        g.prepare(1)
        expect(g.broken).toBe(false)
        expect(g.height()).toBeCloseTo(10, 4)
        expect(g.firmness).toBe(firm)
        expect(g.ball.aiming).toBe(true)
      }
  })
  it('can also fracture softer gel at a lower level when gravity is high', () => {
    const g = new Gel()
    g.reset()
    g.firmness = 1
    g.gravity = 20
    steps(g, 120)
    g.prepare(2)
    g.ball.fire()
    steps(g, Math.ceil(0.24 / GEL_DT))
    expect(g.ball.energy).toBeGreaterThan(g.threshold)
    expect(g.broken).toBe(true)
  })
})
describe('Continuous collision detection and impulse response', () => {
  it('matches an independent 1D solution for unequal masses and a substep impact time', () => {
    for (const metal of ['steel', 'aluminium', 'brass'] as const)
      for (const e of [0, 0.56, 1]) {
        const t = new ImpactTable()
        t.arrange('head')
        t.setMaterial(metal)
        t.speed = 1.91
        t.bounce = e * 100
        t.drag = 0
        t.launch()
        const [a, b] = t.balls
        const d = b.x - a.x - 2 * RADIUS
        const dt = d / t.speed,
          m1 = a.mass,
          m2 = b.mass
        const u1 = ((m1 - e * m2) * t.speed) / (m1 + m2)
        const u2 = ((1 + e) * m1 * t.speed) / (m1 + m2)
        steps(t, Math.ceil(dt / RIGID_DT) + 2)
        expect(t.collisions).toBe(1)
        expect(t.last!.time).toBeCloseTo(dt, 11)
        expect(a.vx).toBeCloseTo(u1, 11)
        expect(b.vx).toBeCloseTo(u2, 11)
        expect(t.totalMomentum.x).toBeCloseTo(t.speed * m1, 10)
        expect(t.last!.impulse).toBeCloseTo(u2 * m2, 10)
        expect(t.last!.before - t.last!.after).toBeCloseTo(
          ((0.5 * m1 * m2) / (m1 + m2)) * (1 - e ** 2) * t.speed ** 2,
          10
        )
      }
  })
  it('conserves vector momentum and tangential velocities for a glancing blow', () => {
    const t = new ImpactTable()
    t.arrange('glance')
    t.drag = 0
    t.bounce = 100
    t.launch()
    const energy = t.energy,
      p = t.totalMomentum
    const contactTime = (0.339 - Math.sqrt((2 * RADIUS) ** 2 - 0.044 ** 2)) / t.speed
    steps(t, Math.ceil(contactTime / RIGID_DT))
    expect(t.collisions).toBe(1)
    expect(t.last!.time).toBeCloseTo(contactTime, 11)
    expect(t.totalMomentum.x).toBeCloseTo(p.x, 10)
    expect(t.totalMomentum.z).toBeCloseTo(p.z, 10)
    expect(t.energy).toBeCloseTo(energy, 10)
    const nZ = 0.044 / (2 * RADIUS),
      nX = Math.sqrt(1 - nZ * nZ)
    const [a, b] = t.balls
    expect(a.vz * nX - a.vx * nZ).toBeCloseTo(-nZ * t.speed, 9)
    expect(b.vz * nX - b.vx * nZ).toBeCloseTo(0, 9)
    expect(a.vz * b.vz).toBeLessThan(0)
  })
  it('detects a high speed impact even when the free step exceeds a diameter', () => {
    const t = new ImpactTable()
    t.arrange('head')
    t.setMaterial('steel')
    t.drag = 0
    t.bounce = 100
    t.speed = 38
    t.launch()
    steps(t, 2)
    expect(t.collisions).toBe(1)
    expect(t.balls[0].vx).toBeCloseTo(0, 9)
    expect(t.balls[1].vx).toBeCloseTo(38, 9)
  })
  it('transfers motion along a line and preserves energy with ideal rails', () => {
    const t = new ImpactTable()
    t.arrange('chain')
    t.setMaterial('steel')
    t.drag = 0
    t.bounce = 100
    t.launch()
    steps(t, 26)
    expect(t.collisions).toBe(5)
    expect(t.balls.at(-1)!.vx).toBeCloseTo(t.speed, 10)
    steps(t, 2200)
    expect(t.wallHits).toBeGreaterThan(2)
    expect(t.energy).toBeCloseTo(t.initial, 9)
  })
  it('never gains energy in a rack and keeps every centre in bounds', () => {
    for (const e of [0, 52, 100]) {
      const t = new ImpactTable()
      t.drag = 0
      t.bounce = e
      t.speed = 2.5
      t.launch()
      let gain = 0,
        wall = 0,
        penetration = 0
      for (let i = 0; i < 2400; i++) {
        const energy = t.energy
        t.step()
        gain = Math.max(gain, t.energy - energy)
        for (const a of t.balls) {
          wall = Math.max(wall, Math.abs(a.x) + RADIUS - HALF_X, Math.abs(a.z) + RADIUS - HALF_Z)
          for (const b of t.balls)
            if (a !== b) penetration = Math.max(penetration, RADIUS * 2 - Math.hypot(a.x - b.x, a.z - b.z))
        }
      }
      expect(gain).toBeLessThan(1e-10)
      expect(wall).toBeLessThan(1e-9)
      expect(penetration).toBeLessThan(1e-6)
    }
  })
  it('separates overlapping placements, cancels an unfinished shot and supports a pull launch', () => {
    const t = new ImpactTable()
    t.arrange('head')
    const [a, b] = t.balls
    t.grab(0, a.x, a.z)
    t.dragTo(b.x, b.z)
    t.release()
    expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThanOrEqual(2 * RADIUS - 1e-9)
    t.sling = true
    t.grab(1, b.x, b.z)
    t.dragTo(b.x, b.z - 0.3)
    t.release(true)
    expect(t.energy).toBe(0)
    t.grab(1, b.x, b.z)
    t.dragTo(b.x, b.z - 0.3)
    t.release()
    expect(t.balls[1].vz).toBeCloseTo(t.speed, 9)
    expect(t.balls[0].speed).toBe(0)
  })
})
describe('Impact clock and workspace isolation', () => {
  it('slows only a live shot, stays completely still on pause and counts four microsteps per frame', () => {
    const lab = new Laboratory()
    lab.select('gel')
    lab.prepare(3)
    lab.paused = true
    lab.launch()
    expect(lab.advance(0.2)).toBe(0)
    expect(lab.ball!.age).toBe(0)
    lab.paused = false
    lab.advance(1 / 60)
    expect(lab.ball!.age).toBeCloseTo(1 / 240, 10)
    lab.advance(3 / 60)
    expect(lab.trace.index).toBe(1)
    lab.step()
    expect(lab.trace.index).toBe(2)
    const t = lab.time
    lab.select('collision')
    lab.launch()
    steps(lab, 24)
    expect(lab.collision.collisions).toBeGreaterThan(0)
    lab.reset()
    expect(lab.collision.energy).toBe(0)
    lab.select('gel')
    expect(lab.time).toBe(t)
    lab.step()
    expect(lab.gel.broken).toBe(true)
    lab.recall()
    expect(lab.gel.broken).toBe(true)
    lab.restoreGel()
    expect(lab.gel.broken).toBe(false)
    expect(lab.time).toBe(0)
  })
})
