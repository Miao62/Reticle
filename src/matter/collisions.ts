import { limit, sphereMass } from './impact.ts'
import type { Metal } from './impact'

import { RollingWorld, segment, Sphere, totalEnergy, RIGID_DT, type Strike } from './rolling.ts'
export { RIGID_DT }
export const HALF_X = 0.36,
  HALF_Z = 0.195,
  RADIUS = 0.036
export const TRAIL = 60,
  MAX_BALLS = 7
export type Pattern = 'head' | 'glance' | 'chain' | 'rack'
export class Orb extends Sphere {
  marks = 0
  readonly path = new Float32Array(TRAIL * 2)
  readonly metal: Metal
  constructor(x: number, z: number, metal: Metal) {
    super(x, z, RADIUS, sphereMass(RADIUS, metal))
    this.metal = metal
  }
  record() {
    const i = (this.marks++ % TRAIL) * 2
    this.path[i] = this.x
    this.path[i + 1] = this.z
  }
}

const EPS = 1e-10
const diameter = RADIUS * 2
export type Contact = {
  a: number
  b: number
  x: number
  z: number
  nx: number
  nz: number
  time: number
  before: number
  after: number
  tangent: number
  impulse: number
  simultaneous: number
}
type Origin = { x: number; z: number }
export class ImpactTable {
  time = 0
  pattern: Pattern = 'rack'
  metal: Metal = 'brass'
  speed = 1.35
  bounce = 92
  drag = 0.12
  spin = 0
  private readonly dynamics = new RollingWorld(
    [
      segment({ x: -HALF_X, z: -HALF_Z }, { x: -HALF_X, z: HALF_Z }),
      segment({ x: HALF_X, z: -HALF_Z }, { x: HALF_X, z: HALF_Z }),
      segment({ x: -HALF_X, z: -HALF_Z }, { x: HALF_X, z: -HALF_Z }),
      segment({ x: -HALF_X, z: HALF_Z }, { x: HALF_X, z: HALF_Z })
    ],
    { slide: 0, roll: 0, spinLoss: 0, ballFriction: 0, railFriction: 0, restitution: 0, railRestitution: 0 }
  )
  arrows = true
  trails = true
  sling = false
  shots = 0
  launcher = 0
  fired = false
  collisions = 0
  wallHits = 0
  last?: Contact
  readonly events: Contact[] = []
  get saturated() {
    return this.dynamics.saturated
  }
  initial = 0
  grip?: { index: number; x: number; z: number; u: number; v: number; sling: boolean; origin: Origin }
  private initialPlace: Origin[] = []
  private ticks = 0
  balls: Orb[] = []
  constructor() {
    this.arrange(this.pattern)
  }
  get energy() {
    return totalEnergy(this.balls)
  }
  get totalMomentum() {
    let px = 0,
      pz = 0
    for (const b of this.balls) {
      px += b.mass * b.vx
      pz += b.mass * b.vz
    }
    return { x: px, z: pz }
  }
  reset() {
    this.speed = 1.35
    this.bounce = 92
    this.drag = 0.12
    this.spin = 0
    this.metal = 'brass'
    this.trails = this.arrows = true
    this.sling = false
    this.shots = 0
    this.arrange('rack')
  }
  arrange(pattern: Pattern) {
    this.pattern = pattern
    const places: Origin[] = [{ x: -0.244, z: 0 }]
    if (pattern === 'rack') {
      const gap = diameter + 0.004
      for (let i = 0; i < 3; i++)
        for (let j = 0; j <= i; j++)
          places.push({ x: 0.039 + i * gap * Math.sqrt(0.75), z: (j - i * 0.5) * gap })
    } else if (pattern === 'chain') {
      for (let i = 0; i < 5; i++) places.push({ x: -0.083 + i * 0.078, z: 0 })
    } else places.push({ x: 0.095, z: pattern === 'glance' ? 0.044 : 0 })
    this.initialPlace = places
    this.restore()
  }
  private restart() {
    this.fired = false
    this.launcher = 0
    this.initial = this.wallHits = this.collisions = this.time = this.ticks = 0
    this.grip = this.last = undefined
    this.events.length = this.dynamics.saturated = 0
    for (const b of this.balls) {
      b.stop()
      b.orientation.identity()
      b.marks = 0
      b.age = Infinity
      b.record()
    }
  }
  restore() {
    this.balls = this.initialPlace.map((p, i) => new Orb(p.x, p.z, i ? this.metal : 'steel'))
    this.restart()
  }
  setMaterial(m: Metal) {
    this.metal = m
    this.restore()
  }
  // Aim the first ball down the x axis or use a slingshot on any ball.
  launch() {
    this.restore()
    this.fire(0, this.speed, 0)
  }
  private fire(index: number, vx: number, vz: number) {
    this.launcher = index
    this.balls[index].vx = vx
    this.balls[index].vz = vz
    this.balls[index].wy = this.spin
    this.initial = this.energy
    this.fired = true
    this.shots++
  }
  grab(index: number, x: number, z: number) {
    const b = this.balls[index]
    if (!b) return
    this.grip = { index, x, z, u: 0, v: 0, sling: this.sling, origin: { x: b.x, z: b.z } }
  }
  private remember() {
    this.initialPlace = this.balls.map(({ x, z }) => ({ x, z }))
  }
  dragTo(x: number, z: number) {
    const g = this.grip
    if (!g) return
    const b = this.balls[g.index]
    if (g.sling) {
      const dx = g.x - x,
        dz = g.z - z
      const k = this.speed / Math.max(0.104, Math.hypot(dx, dz))
      g.u = dx * k
      g.v = dz * k
      return
    }
    const x0 = b.x,
      z0 = b.z
    b.x += x - g.x
    b.z += z - g.z
    g.x = x
    g.z = z
    // Project onto the feasible set. If the slot is blocked on all sides
    // keep the last non-overlapping placement, including at a rail corner.
    for (let k = 0; k < 12; k++) {
      b.x = limit(b.x, -HALF_X + RADIUS, HALF_X - RADIUS)
      b.z = limit(b.z, -HALF_Z + RADIUS, HALF_Z - RADIUS)
      let clear = true
      for (const q of this.balls)
        if (q !== b) {
          const dx = b.x - q.x,
            dz = b.z - q.z,
            d = Math.hypot(dx, dz)
          if (d >= diameter - EPS) continue
          clear = false
          b.x = q.x + (d > EPS ? dx / d : 1) * (diameter + 1e-7)
          b.z = q.z + (d > EPS ? dz / d : 0) * (diameter + 1e-7)
        }
      if (clear) return
    }
    b.x = x0
    b.z = z0
  }
  release(cancel = false) {
    const g = this.grip
    if (!g) return false
    this.grip = undefined
    const b = this.balls[g.index]
    if (cancel) {
      Object.assign(b, g.origin)
      return false
    }
    if (g.sling) {
      if (Math.hypot(g.u, g.v) <= 0.02) return false
      this.restart()
      this.fire(g.index, g.u, g.v)
    } else {
      if (Math.hypot(b.x - g.origin.x, b.z - g.origin.z) < 1e-8) return false
      this.remember()
      this.restart()
    }
    return true
  }
  private onStrike: Strike = (hits, time, before, after) => {
    const { balls } = this
    const pairs = hits.filter((r) => r.j >= 0)
    this.wallHits += hits.length - pairs.length
    this.collisions += pairs.length
    let strongest: Contact | undefined
    for (const { i, j, nx, nz, lambda, tangent, vertical } of pairs) {
      const a = balls[i],
        b = balls[j]
      a.age = b.age = 0
      const event = {
        a: i,
        b: j,
        x: (a.x + b.x) / 2,
        z: (a.z + b.z) / 2,
        nx,
        nz,
        time,
        before,
        after,
        impulse: lambda,
        tangent: Math.hypot(tangent, vertical),
        simultaneous: pairs.length
      }
      if (!strongest || strongest.impulse < lambda) strongest = event
      this.events.push(event)
    }
    if (strongest) this.last = strongest
  }
  step() {
    if (this.grip) return
    if (!this.fired) {
      this.time += RIGID_DT
      return
    }
    // One dial scales the contact coefficients together. At zero the
    // table is the analytical frictionless reference, including its rails.
    const s = this.dynamics.surface
    s.slide = this.drag
    s.roll = this.drag / 20
    s.spinLoss = this.drag * 50
    s.ballFriction = this.drag / 2
    s.railFriction = this.drag
    s.restitution = s.railRestitution = this.bounce * 0.01
    this.dynamics.step(this.balls, this.time, RIGID_DT, this.onStrike)
    this.time += RIGID_DT
    while (this.events.length && this.time - this.events[0].time > 0.18) this.events.shift()
    for (const b of this.balls) {
      if (this.ticks % 3 === 0) b.record()
    }
    this.ticks++
  }
}
