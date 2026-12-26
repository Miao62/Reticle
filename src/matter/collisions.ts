import { limit, sphereMass } from './impact.ts'
import type { Metal } from './impact'

// Equal radii keep the centres coplanar. Only planar translational motion is
// integrated. This is a low-friction impact table, not rolling billiards.
export const HALF_X = 0.36,
  HALF_Z = 0.195,
  RADIUS = 0.036,
  RIGID_DT = 1 / 240
export const TRAIL = 60,
  MAX_BALLS = 7
export type Pattern = 'head' | 'glance' | 'chain' | 'rack'
export class Orb {
  vx = 0
  vz = 0
  age = Infinity
  marks = 0
  readonly path = new Float32Array(TRAIL * 2)
  x: number
  z: number
  metal: Metal
  constructor(x: number, z: number, metal: Metal) {
    this.x = x
    this.z = z
    this.metal = metal
  }
  get mass() {
    return sphereMass(RADIUS, this.metal)
  }
  get speed() {
    return Math.hypot(this.vx, this.vz)
  }
  get energy() {
    return 0.5 * this.mass * (this.vx ** 2 + this.vz ** 2)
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
  impulse: number
}
type Origin = { x: number; z: number }
export class ImpactTable {
  time = 0
  pattern: Pattern = 'rack'
  metal: Metal = 'brass'
  speed = 1.35
  bounce = 92
  drag = 0.38
  arrows = true
  trails = true
  sling = false
  shots = 0
  fired = false
  collisions = 0
  wallHits = 0
  last?: Contact
  initial = 0
  grip?: { index: number; x: number; z: number; u: number; v: number; sling: boolean }
  private initialPlace: Origin[] = []
  private ticks = 0
  balls: Orb[] = []
  constructor() {
    this.arrange(this.pattern)
  }
  get energy() {
    return this.balls.reduce((s, b) => s + b.energy, 0)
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
    this.drag = 0.38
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
    this.initial = this.wallHits = this.collisions = this.time = this.ticks = 0
    this.grip = this.last = undefined
    for (const b of this.balls) {
      b.vx = b.vz = b.marks = 0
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
    this.balls[index].vx = vx
    this.balls[index].vz = vz
    this.initial = this.energy
    this.fired = true
    this.shots++
  }
  grab(index: number, x: number, z: number) {
    const b = this.balls[index]
    if (!b) return
    this.restart()
    this.grip = { index, x, z, u: 0, v: 0, sling: this.sling }
    this.remember()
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
    if (!g) return
    this.grip = undefined
    if (cancel) {
      this.restore()
      return
    }
    this.remember()
    this.restart()
    if (g.sling && Math.hypot(g.u, g.v) > 0.02) this.fire(g.index, g.u, g.v)
  }
  private translate(dt: number) {
    for (const b of this.balls) {
      b.x += b.vx * dt
      b.z += b.vz * dt
    }
    this.time += dt
  }
  private pair(i: number, j: number) {
    const a = this.balls[i],
      b = this.balls[j]
    const dx = b.x - a.x,
      dz = b.z - a.z
    const d = Math.max(EPS, Math.hypot(dx, dz)),
      nx = dx / d,
      nz = dz / d
    const speed = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz
    if (speed <= EPS) return
    const before = a.energy + b.energy
    const impulse = ((1 + this.bounce * 0.01) * speed) / (1 / a.mass + 1 / b.mass)
    a.vx -= (nx * impulse) / a.mass
    a.vz -= (nz * impulse) / a.mass
    b.vx += (nx * impulse) / b.mass
    b.vz += (nz * impulse) / b.mass
    if (speed < 0.00001) return
    a.age = b.age = 0
    this.collisions++
    this.last = {
      a: i,
      b: j,
      x: (a.x + b.x) / 2,
      z: (a.z + b.z) / 2,
      nx,
      nz,
      time: this.time,
      before,
      after: a.energy + b.energy,
      impulse
    }
  }
  // Solve |d+t v|^2=(2r)^2 and wall crossing times. Always advance to
  // the first contact, resolve it, then sweep again over the remaining time.
  // Simultaneous contacts are processed sequentially in index order.
  step() {
    if (this.grip) return
    const balls = this.balls,
      dt = RIGID_DT
    let left = dt
    if (this.fired) {
      for (let sweep = 0; left > EPS && sweep < 48; sweep++) {
        let first = left,
          one = -1,
          two = -1
        for (let i = 0; i < balls.length; i++) {
          const a = balls[i]
          for (let axis = 0; axis < 2; axis++) {
            const v = axis ? a.vz : a.vx
            if (Math.abs(v) < EPS) continue
            const t = (Math.sign(v) * ((axis ? HALF_Z : HALF_X) - RADIUS) - (axis ? a.z : a.x)) / v
            if (t >= -EPS && t <= first) {
              first = Math.max(0, t)
              one = i
              two = axis ? -2 : -1
            }
          }
          for (let j = i + 1; j < balls.length; j++) {
            const b = balls[j],
              dx = b.x - a.x,
              dz = b.z - a.z
            const vx = b.vx - a.vx,
              vz = b.vz - a.vz
            const proj = dx * vx + dz * vz
            if (proj >= -EPS) continue
            const c = dx * dx + dz * dz - diameter * diameter
            const disc = proj * proj - (vx * vx + vz * vz) * c
            if (disc <= 1e-20) continue
            const t = Math.max(0, c / (-proj + Math.sqrt(disc)))
            if (t <= first) {
              first = t
              one = i
              two = j
            }
          }
        }
        this.translate(first)
        left -= first
        if (one < 0) break
        if (two >= 0) this.pair(one, two)
        else {
          const a = balls[one],
            e = this.bounce * 0.01
          if (two === -1) a.vx *= -e
          else a.vz *= -e
          this.wallHits++
        }
      }
      // At a jammed multipoint contact the event cap trades time resolution
      // for nonpenetration. The small remaining time is never swept blindly.
      const friction = Math.exp(-this.drag * dt)
      for (const b of balls) {
        b.vx *= friction
        b.vz *= friction
        if (this.drag > 0 && b.speed < 0.0015) b.vx = b.vz = 0
        b.age += dt
        if (this.ticks % 3 === 0) b.record()
      }
    }
    this.time += left
    this.ticks++
  }
}
