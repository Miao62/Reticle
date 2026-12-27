import { describe, expect, it } from 'vitest'
import { RollingWorld, Sphere, segment, totalEnergy, type Surface, type Row } from '../src/matter/rolling'
import { ImpactTable } from '../src/matter/collisions'

const frictionless: Surface = {
  slide: 0,
  roll: 0,
  spinLoss: 0,
  ballFriction: 0,
  railFriction: 0,
  restitution: 1,
  railRestitution: 1
}
const px = (bs: Sphere[]) => bs.reduce((t, b) => t + b.vx * b.mass, 0)
const pz = (bs: Sphere[]) => bs.reduce((t, b) => t + b.vz * b.mass, 0)
const ly = (bs: Sphere[]) =>
  bs.reduce((t, b) => t + b.mass * (b.z * b.vx - b.x * b.vz) + 0.4 * b.mass * b.radius ** 2 * b.wy, 0)

describe('Spinning solid spheres on a support plane', () => {
  it('matches the 5/7 rolling speed, transition time, travel and rotation for an initially sliding sphere', () => {
    const s = new Sphere(0, 0, 0.03, 0.2)
    const world = new RollingWorld([], { ...frictionless, slide: 0.19 })
    s.vx = 1.4
    const t = (2 * 1.4) / (7 * 0.19 * 9.81)
    const n = 100,
      dt = t / n
    for (let i = 0; i < n; i++) world.step([s], i * dt, dt, () => {})
    expect(s.slip).toBeLessThan(1e-12)
    expect(s.vx).toBeCloseTo(1, 12)
    expect(s.x).toBeCloseTo(1.2 * t, 12)
    expect(s.wz).toBeCloseTo(-1 / 0.03, 11)
    expect(s.orientation.z).toBeCloseTo(Math.sin((-0.5 * t) / (2 * 0.03)), 11)
    expect(s.energy).toBeCloseTo(0.14, 11)
  })
  it('can reverse translation under backspin and stop without flipping the rolling velocity', () => {
    const b = new Sphere(0, 0, 0.03, 0.2)
    b.vx = 0.1
    b.wz = 40
    b.wy = -15
    b.support(0.3, { ...frictionless, slide: 0.25, spinLoss: 2 })
    expect(b.vx).toBeLessThan(0)
    expect(b.slip).toBeLessThan(1e-13)
    expect(b.wy).toBeCloseTo(-14.4, 12)
    b.support(20, { ...frictionless, roll: 0.0125, spinLoss: 2 })
    expect(b.energy).toBe(0)
  })
  it('matches the closed-form tangential impulse for both sticking and slipping at a single contact', () => {
    for (const mu of [0.01, 0.45]) {
      const a = new Sphere(-0.06, 0, 0.03, 0.2),
        b = new Sphere(0.01, 0, 0.04, 0.33)
      const world = new RollingWorld([], { ...frictionless, ballFriction: mu, restitution: 0.89 })
      a.vx = 1.31
      a.wy = 15
      b.wy = -1.8
      const u = a.radius * a.wy + b.radius * b.wy
      const mass = 1 / (1 / a.mass + 1 / b.mass)
      const jn = mass * 1.89 * a.vx
      const jt = Math.min((mass * u) / 3.5, mu * jn)
      const before = [px([a, b]), pz([a, b]), ly([a, b]), totalEnergy([a, b])]
      let contact: Row | undefined
      world.step([a, b], 0, 0.0001, (rows) => {
        contact = rows[0]
      })
      expect(contact!.lambda).toBeCloseTo(jn, 11)
      expect(contact!.tangent).toBeCloseTo(-jt, 11)
      expect(a.vz).toBeCloseTo(jt / a.mass, 11)
      expect(b.vz).toBeCloseTo(-jt / b.mass, 11)
      expect(a.wy).toBeCloseTo(15 - jt / (0.4 * a.radius * a.mass), 11)
      expect(b.wy).toBeCloseTo(-1.8 - jt / (0.4 * b.radius * b.mass), 11)
      expect(px([a, b])).toBeCloseTo(before[0], 11)
      expect(pz([a, b])).toBeCloseTo(before[1], 11)
      expect(ly([a, b])).toBeCloseTo(before[2], 11)
      expect(totalEnergy([a, b])).toBeLessThan(before[3])
    }
  })
  it('uses one friction cone for vertical and lateral slip, with equal and opposite rail throw', () => {
    function bounce(spin: number) {
      const b = new Sphere(-0.041, 0, 0.04, 0.2)
      const world = new RollingWorld([segment({ x: 0, z: -2 }, { x: 0, z: 2 })], {
        ...frictionless,
        railFriction: 0.08,
        railRestitution: 0.75
      })
      b.vx = 2
      b.wy = spin
      b.wz = -48
      const initial = b.energy
      let n = 0
      world.step([b], 0, 0.003, ([r], time) => {
        expect(time).toBeCloseTo(0.0005, 11)
        expect(Math.hypot(r.vertical, r.tangent)).toBeCloseTo(r.lambda * 0.08, 12)
        n++
      })
      expect(n).toBe(1)
      expect(b.energy).toBeLessThan(initial)
      expect(b.vx).toBeCloseTo(-1.5, 12)
      expect(b.wz).toBeGreaterThan(-48)
      return b.vz
    }
    const u = bounce(70)
    expect(u).toBeGreaterThan(0)
    expect(bounce(-70)).toBeCloseTo(-u, 12)
  })
  it('keeps the collision bench label and initial energy tied to the slung ball, including a brass target', () => {
    const t = new ImpactTable()
    t.arrange('glance')
    t.sling = true
    t.spin = -33
    const b = t.balls[1]
    t.grab(1, b.x, b.z)
    t.dragTo(b.x + 0.14, b.z)
    expect(t.release()).toBe(true)
    expect(t.launcher).toBe(1)
    expect(b.wy).toBe(-33)
    expect(t.initial).toBeCloseTo(0.5 * b.mass * (t.speed ** 2 + 0.4 * b.radius ** 2 * 33 ** 2), 11)
    let energy = t.energy
    for (let i = 0; i < 1000; i++) {
      t.step()
      if (t.energy - energy > 1e-10) throw Error('Energy increased on step ' + i)
      energy = t.energy
    }
    expect(t.collisions).toBeGreaterThan(0)
    expect(t.last!.tangent).toBeGreaterThan(0)
    expect(t.last!.tangent).toBeLessThanOrEqual((t.drag / 2) * t.last!.impulse + 1e-12)
    expect(t.saturated).toBe(0)
    t.launch()
    expect(t.launcher).toBe(0)
    expect(t.balls[0].wy).toBe(-33)
    expect(t.balls[1].wy).toBe(0)
  })
})
