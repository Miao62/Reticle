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
const contactTolerance = 1e-9 // m
type Row = {
  i: number
  j: number
  nx: number
  nz: number
  wa: number
  wb: number
  limit: number
  lambda: number
}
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
  simultaneous: number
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
  readonly events: Contact[] = []
  saturated = 0
  initial = 0
  grip?: { index: number; x: number; z: number; u: number; v: number; sling: boolean; origin: Origin }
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
    this.events.length = this.saturated = 0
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
  // With dv/dt = -k v every ball follows the same reparameterised
  // straight line. Sweep *distance per initial velocity*, then recover
  // the physical impact time before applying any impulse.
  private distance(dt: number) {
    return this.drag > 0 ? -Math.expm1(-this.drag * dt) / this.drag : dt
  }
  private drift(dt: number) {
    const s = this.distance(dt)
    const decay = Math.exp(-this.drag * dt)
    for (const b of this.balls) {
      b.x += b.vx * s
      b.z += b.vz * s
      b.vx *= decay
      b.vz *= decay
      b.age += dt
    }
    this.time += dt
  }
  private firstContact() {
    const { balls } = this
    let first = Infinity
    for (let i = 0; i < balls.length; i++) {
      const a = balls[i]
      for (let axis = 0; axis < 2; axis++) {
        const v = axis ? a.vz : a.vx
        if (Math.abs(v) <= EPS) continue
        const t = (Math.sign(v) * ((axis ? HALF_Z : HALF_X) - RADIUS) - (axis ? a.z : a.x)) / v
        first = Math.min(first, Math.max(0, t))
      }
      for (let j = i + 1; j < balls.length; j++) {
        const b = balls[j],
          dx = b.x - a.x,
          dz = b.z - a.z
        const vx = b.vx - a.vx,
          vz = b.vz - a.vz
        const proj = dx * vx + dz * vz
        if (proj >= -EPS * diameter) continue
        const c = dx * dx + dz * dz - diameter * diameter
        const disc = proj * proj - (vx * vx + vz * vz) * c
        if (disc <= (EPS * diameter) ** 2) continue
        first = Math.min(first, Math.max(0, c / (-proj + Math.sqrt(disc))))
      }
    }
    return first
  }

  // Assemble all touching neighbours and rails at this instant, including
  // resting supports. Capture restitution targets from the SAME pre-impact
  // velocities. A unilateral constraint can push but can never pull.
  private resolve(merging: boolean) {
    const { balls } = this
    const tolerance = merging ? 8e-7 : contactTolerance
    const rows: Row[] = []
    const add = (i: number, j: number, nx: number, nz: number) => {
      const a = balls[i],
        b = balls[j]
      const incoming = (a.vx - (b?.vx ?? 0)) * nx + (a.vz - (b?.vz ?? 0)) * nz
      // A receding ball is not a support: if a later impulse catches it,
      // the sweep will see another (possibly zero-time) impact. Only during
      // inelastic collapse do we coalesce the whole near-contact set.
      if (incoming < -EPS && !merging) return
      const wa = 1 / a.mass,
        wb = b ? 1 / b.mass : 0
      // Preserve the signed speed during coalescence. Replacing a negative
      // speed with zero here can inject kinetic energy into a cluster.
      rows.push({ i, j, nx, nz, wa, wb, limit: -incoming * this.bounce * 0.01, lambda: 0 })
    }
    // Order by position, not by creation or selection history. This also
    // makes convergence at a nearly jammed contact independent of ball IDs.
    const order = balls.map((_, i) => i).sort((i, j) => balls[i].x - balls[j].x || balls[i].z - balls[j].z)
    for (let k = 0; k < order.length; k++) {
      const i = order[k]
      const a = balls[i]
      if (Math.abs(a.x) >= HALF_X - RADIUS - tolerance) add(i, -1, Math.sign(a.x), 0)
      if (Math.abs(a.z) >= HALF_Z - RADIUS - tolerance) add(i, -2, 0, Math.sign(a.z))
      for (let l = k + 1; l < order.length; l++) {
        const j = order[l]
        const b = balls[j],
          dx = b.x - a.x,
          dz = b.z - a.z,
          d = Math.hypot(dx, dz)
        if (d <= diameter + tolerance && d > EPS) add(i, j, dx / d, dz / d)
      }
    }
    const before = this.energy
    // Projected Gauss-Seidel on J M^-1 J^T; accumulate lambda so preceding
    // iterates can be undone. Sweep both ways to convergence, not just once.
    for (let pass = 0; pass < 1024; pass++) {
      let change = 0
      for (let k = 0; k < rows.length; k++) {
        const r = rows[pass % 2 ? rows.length - 1 - k : k]
        const a = balls[r.i],
          b = balls[r.j]
        const speed = (a.vx - (b?.vx ?? 0)) * r.nx + (a.vz - (b?.vz ?? 0)) * r.nz
        const next = Math.max(0, r.lambda + (speed - r.limit) / (r.wa + r.wb))
        const dl = next - r.lambda
        if (!dl) continue
        r.lambda = next
        change = Math.max(change, Math.abs(dl) * (r.wa + r.wb))
        a.vx -= r.nx * dl * r.wa
        a.vz -= r.nz * dl * r.wa
        if (b) {
          b.vx += r.nx * dl * r.wb
          b.vz += r.nz * dl * r.wb
        }
      }
      if (change < 2e-14) break
    }
    const after = this.energy
    const hits = rows.filter((r) => r.lambda > 1e-6)
    const pairs = hits.filter((r) => r.j >= 0)
    this.wallHits += hits.length - pairs.length
    this.collisions += pairs.length
    let strongest: Contact | undefined
    for (const { i, j, nx, nz, lambda } of pairs) {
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
        time: this.time,
        before,
        after,
        impulse: lambda,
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
    let left = RIGID_DT
    // The guard is only for degenerate contact sets; in normal operation
    // each sweep consumes an entire interval or a distinct impact event.
    for (let sweep = 0; left > 1e-14 && sweep < 64; sweep++) {
      const first = this.firstContact()
      if (first > this.distance(left)) {
        this.drift(left)
        left = 0
        break
      }
      const dt = this.drag > 0 ? -Math.log1p(-this.drag * first) / this.drag : first
      this.drift(dt)
      left -= dt
      // Inelastic collapse against a wall can accumulate infinitely many
      // rebounds. Coalesce sub-micrometre gaps only in a dense burst.
      this.resolve(sweep >= 20)
    }
    if (left > 1e-14) this.saturated++
    this.time += left
    while (this.events.length && this.time - this.events[0].time > 0.18) this.events.shift()
    for (const b of this.balls) {
      if (this.drag > 0 && b.speed < 1e-5) b.vx = b.vz = 0
      if (this.ticks % 3 === 0) b.record()
    }
    this.ticks++
  }
}
