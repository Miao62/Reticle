import { describe, it, expect } from 'vitest'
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
function energeticCut() {
  const g = new Gel()
  g.reset()
  steps(g, 130)
  g.prepare(3)
  g.launchSpeed = 3.4
  g.ball.fire()
  steps(g, 16)
  return g.fragments!.load
}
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
    expect(f.pieces.length).toBeGreaterThan(12)
    expect(f.pieces.length).toBeLessThan(new Fragments(EDGE, energeticCut()).pieces.length)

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
    const f = new Fragments(EDGE, energeticCut())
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
    const f = new Fragments(EDGE, energeticCut()),
      g = new Gel()
    g.reset(0.012)
    f.split(g.p, g.v, N)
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
  it('keeps manual slow motion, stays still on pause and counts four microsteps per manual frame', () => {
    const lab = new Laboratory()
    lab.select('gel')
    lab.prepare(3)
    lab.paused = true
    lab.launch()
    expect(lab.advance(0.2)).toBe(0)
    expect(lab.ball!.age).toBe(0)
    lab.paused = false
    lab.rate = 0.25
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

describe('Kinematics and contact regressions', () => {
  it('lets a separating neighbour move away until the new collision reaches it', () => {
    for (const reverse of [false, true]) {
      const t = new ImpactTable()
      t.setMaterial('steel')
      Object.assign(t, { speed: 1, drag: 0, bounce: 100 })
      t.launch()
      t.balls.length = 3
      const [a, b, c] = t.balls
      a.x = -2 * RADIUS
      b.x = 0
      c.x = 2 * RADIUS
      a.z = b.z = c.z = 0
      c.vx = 0.1
      const e = t.energy
      if (reverse) t.balls.reverse()
      t.step()
      expect(a.vx).toBeCloseTo(0, 12)
      expect(b.vx).toBeCloseTo(0.1, 12)
      expect(c.vx).toBeCloseTo(1, 12)
      expect(t.energy).toBeCloseTo(e, 12)
      expect(t.saturated).toBe(0)
      expect(t.collisions).toBe(2)
    }
  })
  it('does not create energy when two collisions on a rail meet at the same instant', () => {
    const t = new ImpactTable()
    t.setMaterial('steel')
    Object.assign(t, { speed: 2.5, drag: 0, bounce: 100 })
    t.launch()
    t.balls.length = 3
    for (const [i, b] of t.balls.entries()) {
      b.x = HALF_X - RADIUS - (2 - i) * 2 * RADIUS
      b.vx = i === 1 ? -2.5 : 2.5
      b.z = 0
    }
    const e = t.energy
    t.step()
    expect(t.energy).toBeCloseTo(e, 10)
    expect(t.saturated).toBe(0)
    expect(t.balls.every((b) => b.x <= HALF_X - RADIUS + 1e-9)).toBe(true)
    for (let i = 1; i < t.balls.length; i++) {
      expect(t.balls[i].x - t.balls[i - 1].x).toBeGreaterThan(2 * RADIUS - 1e-9)
    }
  })
  it('matches constant sliding acceleration and the first swept contact time', () => {
    const t = new ImpactTable()
    t.arrange('head')
    t.setMaterial('steel')
    t.bounce = 100
    t.drag = 0.12
    t.launch()
    const [a, b] = t.balls
    const origin = a.x
    const distance = b.x - origin - 2 * RADIUS
    const f = t.drag * 9.81
    const time = (2 * distance) / (t.speed + Math.sqrt(t.speed ** 2 - 2 * f * distance))
    expect(time).toBeLessThan((2 * t.speed) / (7 * f))
    steps(t, Math.floor(time * 240))
    expect(t.collisions).toBe(0)
    expect(a.x).toBeCloseTo(origin + t.speed * t.time - 0.5 * f * t.time ** 2, 11)
    expect(a.vx).toBeCloseTo(t.speed - f * t.time, 11)
    expect(a.wz).toBeCloseTo((-2.5 * f * t.time) / RADIUS, 10)
    t.step()
    // Bound the linear chord error of a uniformly accelerated sweep.
    expect(Math.abs(t.last!.time - time)).toBeLessThan(
      (f * RIGID_DT ** 2) / (8 * (t.speed - f * (time + RIGID_DT)))
    )
    expect(b.vx).toBeGreaterThan(1)
    expect(t.last!.tangent).toBeGreaterThan(0)
    expect(t.last!.after).toBeLessThan(t.last!.before)
  })
  it('resolves two simultaneous diagonal contacts analytically, independently of ball order', () => {
    for (const reverse of [true, false]) {
      const t = new ImpactTable()
      t.setMaterial('steel')
      t.drag = 0
      t.bounce = 100
      t.launch()
      t.balls.length = 3
      const [a, b, c] = t.balls
      a.x = 0
      const cos = Math.sqrt(3) / 2
      b.x = c.x = cos * 0.072
      b.z = 0.036
      c.z = -b.z
      if (reverse) t.balls.reverse()
      const impulsePerMass = (2 * cos * t.speed) / (1 + 2 * cos ** 2)
      t.step()
      expect(a.vx).toBeCloseTo(t.speed - 2 * cos * impulsePerMass, 11)
      expect(a.vz).toBeCloseTo(0, 11)
      expect(b.vx).toBeCloseTo(impulsePerMass * cos, 11)
      expect(c.vz).toBeCloseTo(-impulsePerMass * 0.5, 11)
      expect(t.last?.simultaneous).toBe(2)
      expect(t.events).toHaveLength(2)
      expect(t.totalMomentum.x).toBeCloseTo(a.mass * t.speed, 11)
      expect(t.energy).toBeCloseTo(t.initial, 11)
    }
  })
  it('preserves the centre line and a mirrored rack after multiple bounces', () => {
    for (const bounce of [0, 52, 92, 100]) {
      const t = new ImpactTable()
      t.bounce = bounce
      t.launch()
      let lateral = 0
      for (let k = 0; k < 240; k++) {
        t.step()
        for (const [i, j] of [
          [0, 0],
          [1, 1],
          [2, 3],
          [4, 6],
          [5, 5]
        ]) {
          const a = t.balls[i],
            b = t.balls[j]
          lateral = Math.max(lateral, Math.hypot(a.x - b.x, a.z + b.z))
        }
      }
      expect(lateral).toBeLessThan(1e-9)
      expect(t.saturated).toBe(0)
    }
  })
  it('supports a stationary ball at a rail and an exact corner strike', () => {
    const t = new ImpactTable()
    t.arrange('head')
    t.drag = 0
    t.bounce = 100
    t.launch()
    const [a, b] = t.balls
    b.x = HALF_X - RADIUS
    a.x = b.x - 2 * RADIUS
    t.step()
    expect(a.vx).toBeCloseTo(-t.speed, 10)
    expect(b.vx).toBeCloseTo(0, 10)
    expect(t.wallHits).toBe(1)
    expect(t.collisions).toBe(1)
    t.balls.length = 1
    a.x = HALF_X - RADIUS - 0.001
    a.z = HALF_Z - RADIUS - 0.002
    a.vx = 1
    a.vz = 2
    t.step()
    expect(t.wallHits).toBe(3)
    expect(a.vx).toBeCloseTo(-1, 11)
    expect(a.vz).toBeCloseTo(-2, 11)
  })
  it('resolves the inelastic stack of five aluminium targets against a rail without exhausting the step', () => {
    const t = new ImpactTable()
    t.arrange('chain')
    t.setMaterial('aluminium')
    Object.assign(t, { speed: 2.5, drag: 0, bounce: 60 })
    t.launch()
    let maxGain = 0,
      minGap = Infinity
    for (let i = 0; i < 2400; i++) {
      const e = t.energy
      t.step()
      maxGain = Math.max(maxGain, t.energy - e)
      for (let k = 1; k < t.balls.length; k++)
        minGap = Math.min(minGap, t.balls[k].x - t.balls[k - 1].x - 0.072)
    }
    expect(t.saturated).toBe(0)
    expect(t.time).toBeCloseTo(10, 9)
    expect(t.wallHits).toBeGreaterThan(0)
    expect(maxGain).toBeLessThan(1e-9)
    expect(minGap).toBeGreaterThan(-1e-8)
    expect(t.energy).toBeLessThan(t.initial)
  })
  it('does not erase a moving state on click, or overwrite placement on a pull', () => {
    const t = new ImpactTable()
    t.arrange('head')
    t.launch()
    const a = t.balls[0],
      home = a.x
    steps(t, 30)
    const time = t.time,
      energy = t.energy,
      x = a.x
    t.grab(0, a.x, 0)
    t.release()
    t.grab(0, a.x, 0)
    t.dragTo(0.01, 0.08)
    t.release(true)
    expect([a.x, t.time, t.energy]).toEqual([x, time, energy])
    t.sling = true
    t.grab(0, a.x, 0)
    t.dragTo(a.x - 0.01, -0.08)
    t.release()
    expect(t.balls[0].vz).toBeGreaterThan(0)
    t.restore()
    expect(t.balls[0].x).toBe(home)
  })
  it('keeps a constant clock through fracture for mixed refresh rates and uneven foreground frames', () => {
    const lab = new Laboratory()
    lab.select('gel')
    for (const rate of [1, 0.5, 0.25]) {
      lab.reset()
      lab.rate = rate
      lab.prepare(3)
      lab.launch()
      let wall = 0
      for (let i = 0; i < 28; i++) {
        const dt = [1 / 144, 1 / 60, 0.092, 0.024, 1 / 90, 1 / 165, 0.008][i % 7]
        wall += dt
        lab.advance(dt)
        expect(lab.playback).toBe(rate)
        expect(lab.time).toBeCloseTo(Math.floor(240 * rate * wall + 1e-9) / 240, 10)
        expect(lab.ball?.age).toBeCloseTo(lab.time, 10)
        expect(lab.trace.index).toBe(Math.floor(60 * rate * wall + 1e-9))
      }
      expect(lab.gel.broken).toBe(true)
    }
  })
  it('does not lose the substep remainder when a steel ball joins moving gel or water', () => {
    const lab = new Laboratory()
    for (const mode of ['water', 'tank', 'gel'] as const) {
      lab.select(mode)
      lab.reset()
      lab.prepare(1)
      const t0 = lab.time
      expect(lab.advance(0.003)).toBe(0)
      lab.launch()
      expect(lab.advance(0.002)).toBe(1)
      expect(lab.time - t0).toBeCloseTo(1 / 240, 9)
    }
  })
  it('uses the same g for the ball and gel and conserves flight time after impact', () => {
    for (const g of [1, 9.81, 20]) {
      const gel = new Gel()
      gel.gravity = g
      gel.reset(0.085)
      gel.prepare(0)
      const b = gel.ball,
        height = b.y
      b.fire()
      for (let i = 1; i <= 16; i++) {
        gel.step()
        const t = i / 240
        expect(b.y).toBeCloseTo(height - (g * t * t) / 2, 11)
        expect(b.vy).toBeCloseTo(-g * t, 11)
        expect(gel.height() / 100).toBeCloseTo(0.185 - (g * t * t) / 2, 5)
      }
      // A detached ball is again in free flight, with no air braking.
      b.y = 0.26
      b.touch(0.13)
      b.vx = 0.15
      b.vy = 0
      steps(gel, 18)
      expect(b.vx).toBeCloseTo(0.15, 11)
      expect(b.y).toBeCloseTo(0.26 - (g * (18 / 240) ** 2) / 2, 11)
    }
  })
  it('does not break a co-moving surface even in free fall at high g', () => {
    for (const gravity of [0, 1, 9.81, 20]) {
      const g = new Gel()
      g.reset(0.06)
      g.gravity = gravity
      g.prepare(3)
      g.ball.fire()
      g.ball.y = 0.16 + g.ball.r - 0.00001
      for (let i = 1; i < g.v.length; i += 3) g.v[i] = g.ball.vy
      steps(g, 4)
      expect(g.ball.hit).toBe(true)
      expect(g.ball.entry).toBeLessThan(0.00001)
      expect(g.broken).toBe(false)
    }
  })
  it('measures first contact against the unloaded surface at all four strengths', () => {
    const g = new Gel()
    for (const [gravity, firmness] of [
      [1, 46],
      [9.81, 46],
      [20, 1],
      [20, 100]
    ]) {
      for (let tier = 0; tier < 4; tier++) {
        Object.assign(g, { gravity, firmness })
        g.reset()
        steps(g, 180)
        g.prepare(tier)
        const b = g.ball,
          height = b.y
        b.fire()
        while (!b.hit && b.age < 1) g.step()
        expect(b.hit).toBe(true)
        expect(b.baseFirst).toBe(false)
        const reference = Math.sqrt(b.initialSpeed ** 2 + 2 * gravity * (height - b.hitY - b.r))
        // The indicated speed is a normal displacement over a 1/240 s
        // interval, compared here to a point crossing a stationary plane.
        expect(Math.abs(b.entry - reference)).toBeLessThan(gravity / 480 + 0.003)
      }
    }
  })
  it('matches the cut momentum, adds no kinetic energy or instantaneous braking', () => {
    const gel = new Gel()
    gel.reset()
    steps(gel, 120)
    gel.prepare(3)
    gel.ball.fire()
    let prev = 0
    for (let k = 0; k < 20 && !gel.broken; k++) {
      prev = gel.ball.vy
      gel.step()
    }
    expect(Math.abs(gel.ball.vy - prev)).toBeLessThan(0.4)
    const f = gel.fragments!
    const old = [0, 0, 0],
      actual = [0, 0, 0]
    let before = 0,
      after = 0
    gel.v.forEach((v, i) => {
      old[i % 3] += v / 216
      before += (v * v) / 432
    })
    for (const part of f.pieces) {
      for (let i = part.start; i < part.end; i++) {
        actual[i % 3] += f.v[i] * part.nodalMass
        after += 0.5 * f.v[i] ** 2 * part.nodalMass
      }
    }
    for (let k = 0; k < 3; k++) expect(actual[k]).toBeCloseTo(old[k], 7)
    expect(after).toBeLessThanOrEqual(before + 1e-7)
  })
})

describe('Impact symmetry and relaxation', () => {
  it('keeps centred elastic hits on axis and reflects eccentric hits through the centre', () => {
    const gel = new Gel()
    for (const tier of [0, 1, 2]) {
      gel.reset()
      steps(gel, 180)
      gel.prepare(tier)
      gel.ball.fire()
      let drift = 0
      for (let i = 0; i < 300; i++) {
        gel.step()
        drift = Math.max(drift, Math.hypot(gel.ball.x, gel.ball.z))
      }
      expect(drift).toBeLessThan(1e-8)
      expect(gel.ball.y).toBeGreaterThan(0.08)
    }
    const a = new Gel(),
      b = new Gel()
    for (const [sign, g] of [
      [1, a],
      [-1, b]
    ] as const) {
      g.reset()
      steps(g, 120)
      g.prepare(2)
      g.aim(0.028 * sign, -0.012 * sign)
      g.ball.fire()
      steps(g, 65)
    }
    expect(a.ball.x).toBeGreaterThan(0.035)
    expect(a.ball.x).toBeCloseTo(-b.ball.x, 8)
    expect(a.ball.y).toBeCloseTo(b.ball.y, 8)
    expect(a.ball.z).toBeCloseTo(-b.ball.z, 8)
    expect(a.ball.entry).toBeCloseTo(b.ball.entry, 8)
  })
  it('does not launch soft fragments with extra energy when compressed against the plate', () => {
    for (const tier of [2, 3]) {
      const gel = new Gel(),
        b = gel.ball
      gel.gravity = 20
      gel.firmness = 1
      gel.reset()
      steps(gel, 180)
      gel.prepare(tier)
      b.fire()
      // Compare kinetic + gravitational terms. The equilibrium cage also
      // stores elastic strain, so this bound is a regression check, not an
      // assertion of exact energy conservation by a dissipative XPBD solver.
      const energy = () => {
        const f = gel.fragments
        let sum = b.mass * (b.speed ** 2 / 2 + 20 * b.y)
        const { p, v } = f ?? gel
        const term = (i: number) => 20 * p[i + 1] + (v[i] ** 2 + v[i + 1] ** 2 + v[i + 2] ** 2) * 0.5
        if (!f) for (let i = 0; i < p.length; i += 3) sum += term(i) / 216
        else
          for (const part of f.pieces)
            for (let i = part.start; i < part.end; i += 3) sum += part.nodalMass * term(i)
        return sum
      }
      const initial = energy()
      let excess = 0,
        peak = 0
      for (let i = 0; i < 180; i++) {
        gel.step()
        if (!gel.broken) continue
        excess = Math.max(excess, energy() - initial)
        peak = Math.max(peak, gel.height())
      }
      expect(gel.broken).toBe(true)
      expect(excess).toBeLessThan(0.01)
      expect(peak).toBeLessThan(16)
    }
  })
  it('tosses the existing body without teleporting and permits flight above the old invisible ceiling', () => {
    const gel = new Gel()
    gel.reset(0.15)
    const before = gel.p.slice()
    gel.toss()
    expect(gel.p).toEqual(before)
    gel.gravity = 1
    steps(gel, 32)
    expect(gel.height()).toBeGreaterThan(34)
    expect(gel.strain()).toBeLessThan(0.01)
  })
})
