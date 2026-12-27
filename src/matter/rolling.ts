import { Quaternion } from 'three'

// SI units. The centres move in the x-z plane. Angular velocity is in
// world axes (y points up). Each sphere has I = 2 m r² / 5.
const EPS = 1e-10
const contactTolerance = 1e-9
const gravity = 9.81
export const RIGID_DT = 1 / 240
export type Surface = {
  slide: number
  roll: number
  spinLoss: number
  ballFriction: number
  railFriction: number
  restitution: number
  railRestitution: number
}
const dq = new Quaternion()
export class Sphere {
  x: number
  z: number
  readonly radius: number
  readonly mass: number
  vx = 0
  vz = 0
  wx = 0
  wy = 0
  wz = 0
  readonly orientation = new Quaternion()
  out = false
  age = Infinity
  constructor(x: number, z: number, radius: number, mass: number) {
    this.x = x
    this.z = z
    this.radius = radius
    this.mass = mass
  }
  get speed() {
    return Math.hypot(this.vx, this.vz)
  }
  get angularSpeed() {
    return Math.hypot(this.wx, this.wy, this.wz)
  }
  get slip() {
    return Math.hypot(this.vx + this.wz * this.radius, this.vz - this.wx * this.radius)
  }
  get inertia() {
    return 0.4 * this.mass * this.radius ** 2
  }
  get rotationEnergy() {
    return 0.5 * this.inertia * (this.wx ** 2 + this.wy ** 2 + this.wz ** 2)
  }
  get energy() {
    return 0.5 * this.mass * (this.vx ** 2 + this.vz ** 2) + this.rotationEnergy
  }
  stop() {
    this.vx = this.vz = this.wx = this.wy = this.wz = 0
  }
  advance(dt: number) {
    this.x += this.vx * dt
    this.z += this.vz * dt
    this.age += dt
    const rate = Math.sqrt(this.wx ** 2 + this.wy ** 2 + this.wz ** 2)
    if (rate < 1e-11) return
    const angle = 0.5 * dt * rate,
      k = Math.sin(angle) / rate
    dq.set(this.wx * k, this.wy * k, this.wz * k, Math.cos(angle))
    this.orientation.premultiply(dq).normalize()
  }
  // A tangential impulse changes slip by (1 + m r²/I) Δv. Clamp its
  // duration to the transition to rolling. The rest of the interval is
  // rolling resistance; it must never reverse the ball or reintroduce slip.
  support(dt: number, s: Surface) {
    if (this.out || dt <= 0) return
    this.wy = Math.sign(this.wy) * Math.max(0, Math.abs(this.wy) - s.spinLoss * dt)
    const r = this.radius
    const ux = this.vx + r * this.wz,
      uz = this.vz - r * this.wx
    const slip = Math.sqrt(ux * ux + uz * uz)
    if (slip > 1e-11) {
      if (s.slide <= 0) return
      const stop = slip / (3.5 * gravity * s.slide)
      const q = -Math.min(dt / stop, 1) / 3.5
      this.vx += q * ux
      this.vz += q * uz
      this.wx -= (q * uz * 2.5) / r
      this.wz += (q * ux * 2.5) / r
      if (dt < stop) return
      dt -= stop
    }
    const speed = Math.sqrt(this.vx * this.vx + this.vz * this.vz)
    const scale = speed > 0 ? Math.max(0, 1 - (s.roll * gravity * dt) / speed) : 0
    this.vx *= scale
    this.vz *= scale
    this.wx = this.vz / r
    this.wz = -this.vx / r
  }
}
export type Point = { x: number; z: number }
export type Hole = Point & { radius: number }
export type Segment = Point & { dx: number; dz: number; length: number }
export function segment(a: Point, b: Point): Segment {
  const x = b.x - a.x,
    z = b.z - a.z,
    length = Math.hypot(x, z)
  return { ...a, dx: x / length, dz: z / length, length }
}

// Positive-time root for approaching circles using the cancellation-free
// form. The return value is seconds for velocities, metres for unit rays.
export function entry(x: number, z: number, vx: number, vz: number, radius: number) {
  const proj = x * vx + z * vz
  if (proj >= -EPS * radius) return Infinity
  const c = x * x + z * z - radius * radius
  const disc = proj * proj - (vx * vx + vz * vz) * c
  if (disc <= (EPS * radius) ** 2) return Infinity
  return Math.max(0, c / (-proj + Math.sqrt(disc)))
}

// Sweep a circle against the straight nose AND the two round ends of a
// finite cushion. The preview and the physical shot use the same geometry.
export function railEntry(p: Point, vx: number, vz: number, r: number, rail: Segment) {
  const x = p.x - rail.x,
    z = p.z - rail.z
  const across = x * rail.dz - z * rail.dx,
    speed = vx * rail.dz - vz * rail.dx
  if (across * speed < 0 && Math.abs(speed) > EPS) {
    const t = Math.max(0, (Math.sign(across) * r - across) / speed)
    const along = (x + vx * t) * rail.dx + (z + vz * t) * rail.dz
    if (along >= 0 && along <= rail.length) return t
  }
  return Math.min(
    entry(x, z, vx, vz, r),
    entry(x - rail.dx * rail.length, z - rail.dz * rail.length, vx, vz, r)
  )
}
export function railPoint(p: Point, rail: Segment, out: Point) {
  const u = Math.max(0, Math.min(rail.length, (p.x - rail.x) * rail.dx + (p.z - rail.z) * rail.dz))
  out.x = rail.x + rail.dx * u
  out.z = rail.z + rail.dz * u
  return out
}
export type Row = {
  i: number
  j: number
  nx: number
  nz: number
  wa: number
  wb: number
  limit: number
  lambda: number
  tangent: number
  vertical: number
}
export type Strike = (hits: Row[], time: number, before: number, after: number) => void
export type Sink = (ball: number, hole: number, time: number) => void
export const totalEnergy = (balls: Sphere[]) => balls.reduce((sum, b) => (b.out ? sum : sum + b.energy), 0)

// Project the tangential impulses onto |Jt| <= μ Jn after solving the
// normal block. The two slip directions are horizontal and vertical.
// The bed supplies the vertical centre reactions, but the vertical impulse
// still transfers top/back spin. A common Lipschitz bound 3.5*(wa+wb)
// keeps each projected update dissipative even in simultaneous contact.
function friction(balls: Sphere[], rows: Row[], s: Surface) {
  if (!s.ballFriction && !s.railFriction) return
  for (let pass = 0; pass < 48; pass++) {
    let change = 0
    for (let k = 0; k < rows.length; k++) {
      const r = rows[pass % 2 ? rows.length - 1 - k : k]
      const a = balls[r.i],
        b = balls[r.j]
      const cap = (b ? s.ballFriction : s.railFriction) * r.lambda
      if (cap < 1e-15) continue
      const { nx, nz, wa, wb } = r
      const ra = a.radius,
        rb = b?.radius ?? 0
      const slip = -(a.vx - (b?.vx ?? 0)) * nz + (a.vz - (b?.vz ?? 0)) * nx - ra * a.wy - rb * (b?.wy ?? 0)
      const vert = ra * (a.wz * nx - a.wx * nz) + (b ? rb * (b.wz * nx - b.wx * nz) : 0)
      const L = 3.5 * (wa + wb)
      const t = r.tangent + slip / L,
        y = r.vertical + vert / L
      const scale = Math.min(1, cap / (Math.sqrt(t * t + y * y) || 1e-30))
      const jt = t * scale - r.tangent,
        jy = y * scale - r.vertical
      r.tangent = t * scale
      r.vertical = y * scale
      change = Math.max(change, (Math.abs(jt) + Math.abs(jy)) * L)
      a.vx += jt * nz * wa
      a.vz -= jt * nx * wa
      a.wy += (jt * 2.5 * wa) / ra
      a.wx += (jy * nz * 2.5 * wa) / ra
      a.wz -= (jy * nx * 2.5 * wa) / ra
      if (b) {
        b.vx -= jt * nz * wb
        b.vz += jt * nx * wb
        b.wy += (jt * 2.5 * wb) / rb
        b.wx += (jy * nz * 2.5 * wb) / rb
        b.wz -= (jy * nx * 2.5 * wb) / rb
      }
    }
    if (change < 1e-13) break
  }
}

export class RollingWorld {
  readonly rails: Segment[]
  readonly holes: Hole[]
  readonly surface: Surface
  private readonly closest: Point = { x: 0, z: 0 }
  saturated = 0
  constructor(rails: Segment[], surface: Surface, holes: Hole[] = []) {
    this.rails = rails
    this.surface = surface
    this.holes = holes
  }
  private firstContact(balls: Sphere[], dt: number) {
    let first = Infinity
    for (let i = 0; i < balls.length; i++) {
      const a = balls[i]
      if (a.out) continue
      const speed2 = a.vx * a.vx + a.vz * a.vz
      if (speed2 > EPS * EPS) {
        const reach = a.radius + Math.sqrt(speed2) * dt
        for (const rail of this.rails) {
          const q = railPoint(a, rail, this.closest)
          if ((q.x - a.x) ** 2 + (q.z - a.z) ** 2 > reach ** 2 + 1e-14) continue
          first = Math.min(first, railEntry(a, a.vx, a.vz, a.radius, rail))
        }
        for (const h of this.holes) first = Math.min(first, entry(a.x - h.x, a.z - h.z, a.vx, a.vz, h.radius))
      }
      for (let j = i + 1; j < balls.length; j++) {
        const b = balls[j]
        if (b.out) continue
        const dx = b.x - a.x,
          dz = b.z - a.z
        const vx = b.vx - a.vx,
          vz = b.vz - a.vz,
          r = a.radius + b.radius
        if (Math.abs(dx) > r + Math.abs(vx) * dt + 1e-12 || Math.abs(dz) > r + Math.abs(vz) * dt + 1e-12)
          continue
        first = Math.min(first, entry(dx, dz, vx, vz, r))
      }
    }
    return first
  }

  // Solve the normal constraints together using the same pre-impact state.
  private resolve(balls: Sphere[], merging: boolean, time: number, onStrike: Strike) {
    const tolerance = merging ? 8e-7 : contactTolerance
    const rows: Row[] = []
    const add = (i: number, j: number, nx: number, nz: number) => {
      const a = balls[i],
        b = balls[j]
      const incoming = (a.vx - (b?.vx ?? 0)) * nx + (a.vz - (b?.vz ?? 0)) * nz
      if (incoming < -EPS && !merging) return
      const restitution = b ? this.surface.restitution : this.surface.railRestitution
      if (!b && rows.some((r) => r.i === i && r.j < 0 && r.nx * nx + r.nz * nz > 1 - 1e-10)) return
      rows.push({
        i,
        j,
        nx,
        nz,
        wa: 1 / a.mass,
        wb: b ? 1 / b.mass : 0,
        limit: -incoming * restitution,
        lambda: 0,
        tangent: 0,
        vertical: 0
      })
    }
    const order = balls
      .map((_, i) => i)
      .filter((i) => !balls[i].out)
      .sort((i, j) => balls[i].x - balls[j].x || balls[i].z - balls[j].z)
    for (let k = 0; k < order.length; k++) {
      const i = order[k],
        a = balls[i]
      for (let h = 0; h < this.rails.length; h++) {
        const q = railPoint(a, this.rails[h], this.closest)
        const x = q.x - a.x,
          z = q.z - a.z,
          d2 = x * x + z * z
        if (d2 > (a.radius + tolerance) ** 2 || d2 <= EPS ** 2) continue
        const d = Math.sqrt(d2)
        add(i, -1 - h, x / d, z / d)
      }
      for (let l = k + 1; l < order.length; l++) {
        const j = order[l],
          b = balls[j],
          dx = b.x - a.x,
          dz = b.z - a.z
        if (dx > a.radius + b.radius + tolerance) continue
        const d = Math.hypot(dx, dz)
        if (d <= a.radius + b.radius + tolerance && d > EPS) add(i, j, dx / d, dz / d)
      }
    }
    if (!rows.length) return
    const before = totalEnergy(balls)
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
    // A previous tangent impulse can trigger a new normal event at t=0.
    // Re-sweep it. Stop adding tangential corrections in a collapsing stack.
    if (!merging) friction(balls, rows, this.surface)
    const hits = rows.filter((r) => r.lambda > 1e-7)
    if (hits.length) onStrike(hits, time, before, totalEnergy(balls))
  }

  // Symmetric drift/kick splitting: support friction and spin are advanced
  // for half a step on each side of the continuous constant-velocity sweep.
  // Rail and ball impacts occur at their swept times, not frame boundaries.
  step(balls: Sphere[], time: number, dt: number, onStrike: Strike, onSink?: Sink) {
    for (const b of balls) b.support(0.5 * dt, this.surface)
    let left = dt
    for (let sweep = 0; left > 1e-14 && sweep < 64; sweep++) {
      const first = this.firstContact(balls, left)
      const delta = Math.min(first, left)
      if (delta > 0) for (const b of balls) if (!b.out) b.advance(delta)
      time += delta
      left -= delta
      if (this.holes.length)
        for (let i = 0; i < balls.length; i++) {
          const b = balls[i]
          if (b.out) continue
          for (let k = 0; k < this.holes.length; k++) {
            const hole = this.holes[k]
            if ((b.x - hole.x) ** 2 + (b.z - hole.z) ** 2 > (hole.radius + contactTolerance) ** 2) continue
            b.out = true
            onSink?.(i, k, time)
            break
          }
        }
      if (delta < first) break
      this.resolve(balls, sweep >= 20, time, onStrike)
    }
    if (left > 1e-14) this.saturated++
    for (const b of balls) b.support(0.5 * dt, this.surface)
  }
}
