import { SteelBall } from './impact.ts'

// Two-dimensional position-based liquid. Internal distances use the
// nominal 1 cm particle spacing, velocities use cm/s, time uses seconds.
export const TW = 84,
  TH = 46,
  TANK_DT = 1 / 240
const cap = TW * TH,
  h = 1.86,
  h2 = h * h,
  bin = 2.12,
  bw = Math.ceil(TW / bin) + 2,
  bh = Math.ceil(TH / bin) + 2
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x))
export const restDensity = (() => {
  let sum = 0
  for (let y = -2; y <= 2; y++)
    for (let x = -2; x <= 2; x++) sum += Math.max(0, 1 - (x * x + y * y) / h2) ** 3
  return sum
})()
const column = () => new Float32Array(cap)
export class Tank {
  readonly ball = new SteelBall('tank')
  count = 0
  time = 0
  fill = 40
  viscosity = 24
  gravity = 9.81
  particles = false
  rocking = false
  readonly x = column()
  readonly y = column()
  readonly vx = column()
  readonly vy = column()
  private nextX = column()
  private nextY = column()
  private dx = column()
  private dy = column()
  private rho = column()
  private norm = column()
  private lambda = column()
  private heads = new Int32Array(bw * bh)
  private link = new Int32Array(cap)
  private pairI = new Uint16Array(cap * 22)
  private pairJ = new Uint16Array(cap * 22)
  private grad = new Float32Array(cap * 22)
  private pairs = 0
  private swing = 0
  private swingTime = 0
  readonly paddle = { on: false, x: 0, y: 0, r: 4.25, tx: 0, ty: 0 }
  constructor() {
    this.reset()
  }
  reset(dam = false) {
    this.ball.clear()
    this.time = this.swing = this.swingTime = 0
    this.release()
    this.vx.fill(0)
    this.vy.fill(0)
    this.count = Math.round((TH * this.fill) / 100) * TW
    const columns = dam ? Math.ceil(this.count / (TH - 3)) : TW
    for (let i = 0; i < this.count; i++) {
      this.x[i] = 0.5 + (i % columns)
      this.y[i] = 0.5 + Math.floor(i / columns)
    }
  }
  prepare(level: number) {
    const b = this.ball
    b.prepare(level, 0, 0)
    b.y = TH * 0.01 - b.r - 0.004
    this.aim(b.aimX)
  }
  aim(x: number) {
    const b = this.ball
    const margin = b.r + 0.006,
      bound = TW * 0.005 - margin
    x = clamp(x, -bound, bound)
    // A raised dam can occupy the space under the lid. Place the
    // cradle at the closest clear opening instead of spawning in water.
    const open = (u: number) => {
      if (Math.abs(u) > bound) return false
      for (let i = 0; i < this.count; i++) {
        if (this.y[i] < 100 * (b.y - margin)) continue
        const dx = (this.x[i] - TW * 0.5) * 0.01 - u,
          dy = this.y[i] * 0.01 - b.y
        if (dx * dx + dy * dy < margin * margin) return false
      }
      return true
    }
    if (!open(x)) {
      for (let j = 1; j < 2 * TW; j++) {
        if (open(x + j * 0.005)) {
          x += j * 0.005
          break
        }
        if (open(x - j * 0.005)) {
          x -= j * 0.005
          break
        }
      }
    }
    b.aim(x, 0)
    this.target()
  }
  private target() {
    const b = this.ball
    b.targetY = 0
    for (let i = 0; i < this.count; i++)
      if (Math.abs(this.x[i] - TW / 2 - b.x * 100) <= b.r * 100)
        b.targetY = Math.max(b.targetY, Math.min(b.y - b.r, (this.y[i] + 0.46) * 0.01))
  }
  shake() {
    this.swing = 1.6
  }
  grab(x: number, y: number) {
    Object.assign(this.paddle, { on: true, x, tx: x, y, ty: y })
  }
  drag(x: number, y: number) {
    this.paddle.tx = clamp(x, 0, TW)
    this.paddle.ty = clamp(y, 0, TH)
  }
  release() {
    this.paddle.on = false
  }

  private neighbors() {
    const { heads, link, pairI, pairJ, nextX: X, nextY: Y, count } = this
    heads.fill(-1)
    let n = 0
    // Keep a small skin around the compact kernel while projecting. Pairs
    // are symmetric and visited exactly once per sweep.
    for (let i = 0; i < count; i++) {
      const x = X[i],
        y = Y[i]
      const key = 1 + ((x / bin) | 0) + (1 + ((y / bin) | 0)) * bw
      for (let r = key - bw; r <= key + bw; r += bw)
        for (let q = r - 1; q <= r + 1; q++) {
          for (let j = heads[q]; j >= 0; j = link[j]) {
            const a = x - X[j],
              b = y - Y[j]
            if (a * a + b * b < bin * bin && n < pairI.length) {
              pairI[n] = i
              pairJ[n] = j
              n++
            }
          }
        }
      link[i] = heads[key]
      heads[key] = i
    }
    this.pairs = n
  }
  // Project contact pairs in the same sweeps as pressure. A particle
  // represents 1 cm² of an effective slab one ball diameter thick.
  // Split displacement by inverse mass so pressure also slows the sphere.
  private constrain() {
    const { count, nextX: X, nextY: Y, paddle: p, ball: b } = this
    const ball = b.active,
      radius = b.r * 100 + 0.46
    const waterMass = 0.2 * b.r,
      share = waterMass / (waterMass + b.mass)
    let bx = b.x * 100 + TW / 2,
      by = b.y * 100
    for (let i = 0; i < count; i++) {
      let x = X[i],
        y = Y[i]
      if (p.on) {
        const dx = x - p.x,
          dy = y - p.y,
          d2 = dx * dx + dy * dy
        if (d2 < p.r * p.r) {
          const a = Math.min(1, 0.52 / Math.max(0.00001, p.r - Math.sqrt(d2)))
          const f = p.r / Math.sqrt(d2 + 0.00001)
          x += a * (dx * (f - 1) + 0.0005)
          y += a * (dy * (f - 1) + 0.0005)
        }
      }
      if (ball) {
        const a = x - bx,
          c = y - by,
          d2 = a * a + c * c
        if (d2 < radius * radius) {
          if (!b.hit) b.touch((y + 0.46) * 0.01)
          const d = Math.sqrt(d2)
          const push = radius - d,
            inv = 1 / Math.max(1e-7, d)
          const sx = push * (d < 1e-7 ? 1 : a * inv),
            sy = push * c * inv
          x += sx * (1 - share)
          y += sy * (1 - share)
          bx -= sx * share
          by -= sy * share
          // Squeeze a trapped floor particle sideways instead of leaving
          // an impossible normal constraint under a resting sphere.
          if (y < 0.46 && by < radius + 0.46) {
            y = 0.46
            const free = Math.sqrt(Math.max(0, radius * radius - (by - y) ** 2))
            const sign = bx < 0.46 + free ? 1 : bx > TW - 0.46 - free ? -1 : a < 0 ? -1 : 1
            x = bx + free * sign
          }
        }
      }
      X[i] = clamp(x, 0.46, TW - 0.46)
      Y[i] = clamp(y, 0.46, TH - 0.46)
    }
    if (ball) {
      b.x = clamp((bx - TW / 2) * 0.01, b.r - TW * 0.005, TW * 0.005 - b.r)
      b.y = clamp(by * 0.01, b.r, TH * 0.01 - b.r)
    }
  }
  // The last pressure sweep can move the ball slightly after an earlier
  // particle has been handled. Enforce the final disk/box intersection
  // against its settled position, including at the four rail corners.
  private clearBall() {
    const { ball: b, nextX: X, nextY: Y } = this
    const bx = b.x * 100 + TW * 0.5,
      by = b.y * 100,
      r = b.r * 100 + 0.46
    for (let i = 0; i < this.count; i++) {
      const dx = X[i] - bx,
        dy = Y[i] - by,
        d2 = dx * dx + dy * dy
      if (d2 >= r * r) continue
      const scale = r / Math.sqrt(d2 + 1e-14)
      let x = bx + dx * scale,
        y = by + dy * scale
      if (x < 0.46 || x > TW - 0.46 || d2 < 1e-10) {
        x = clamp(x, 0.46, TW - 0.46)
        const t = Math.sqrt(Math.max(0, r * r - (x - bx) ** 2))
        y = by + t * (by - t < 0.46 ? 1 : by + t > TH - 0.46 ? -1 : dy < 0 ? -1 : 1)
      }
      if (y < 0.46 || y > TH - 0.46) {
        y = clamp(y, 0.46, TH - 0.46)
        const t = Math.sqrt(Math.max(0, r * r - (y - by) ** 2))
        x = bx + t * (bx - t < 0.46 ? 1 : bx + t > TW - 0.46 ? -1 : dx < 0 ? -1 : 1)
      }
      X[i] = x
      Y[i] = y
    }
  }
  private relax() {
    const { pairs, pairI: I, pairJ: J, nextX: X, nextY: Y, dx, dy, grad, rho, norm, lambda, count } = this
    dx.fill(0, 0, count)
    dy.fill(0, 0, count)
    norm.fill(0, 0, count)
    rho.fill(1, 0, count)
    for (let k = 0; k < pairs; k++) {
      const i = I[k],
        j = J[k],
        x = X[i] - X[j],
        y = Y[i] - Y[j]
      const d = x * x + y * y,
        q = 1 - d / h2
      if (q <= 0) {
        grad[k] = 0
        continue
      }
      const w = q * q * q,
        g = (grad[k] = (6 * q * q) / h2),
        s = g * g * d
      rho[i] += w
      rho[j] += w
      norm[i] += s
      norm[j] += s
      dx[i] += g * x
      dx[j] -= g * x
      dy[i] += g * y
      dy[j] -= g * y
    }
    // Only compressive pressure: a free surface is allowed to have fewer
    // neighbours. A small repulsion resolves coincident pairs.
    for (let i = 0; i < count; i++) {
      lambda[i] = Math.max(0, rho[i] - restDensity) / (dx[i] * dx[i] + dy[i] * dy[i] + norm[i] + 0.18)
      dx[i] = dy[i] = 0
    }
    for (let k = 0; k < pairs; k++) {
      if (!grad[k]) continue
      const i = I[k],
        j = J[k],
        x = X[i] - X[j],
        y = Y[i] - Y[j],
        d = x * x + y * y
      const a =
        (lambda[i] + lambda[j]) * 0.5 * grad[k] + (d < 0.81 ? (0.9 / Math.sqrt(d + 0.00001) - 1) * 0.44 : 0)
      const mx = a * x + (d < 0.0001 ? 0.012 : 0),
        my = a * y
      dx[i] += mx
      dx[j] -= mx
      dy[i] += my
      dy[j] -= my
    }
    for (let i = 0; i < count; i++) {
      X[i] += clamp(dx[i], -0.31, 0.31)
      Y[i] += clamp(dy[i], -0.31, 0.31)
    }
    this.constrain()
  }
  step() {
    const { vx, vy, x, y, count, paddle: p, nextX: X, nextY: Y, dx, dy } = this,
      dt = TANK_DT
    if (p.on) {
      const a = p.tx - p.x,
        b = p.ty - p.y,
        t = Math.min(1, 2.1 / Math.max(0.001, Math.hypot(a, b)))
      p.x += a * t
      p.y += b * t
    }
    this.swing = Math.max(0, this.swing - dt)
    const acceleration =
      (this.rocking ? 467 * Math.cos(this.swingTime * 5.2) : 0) +
      (this.swing > 0 ? (765 * Math.sin(7.854 * this.swing) * this.swing) / 1.6 : 0)
    this.swingTime += dt
    const b = this.ball,
      oldX = b.x,
      oldY = b.y
    if (b.active) {
      b.vx += acceleration * dt * 0.01
      b.advance(dt, this.gravity)
      b.x = clamp(b.x, b.r - TW * 0.005, TW * 0.005 - b.r)
      if (b.y < b.r) {
        if (!b.hit) b.land()
        b.y = b.r
      }
    }
    for (let i = 0; i < count; i++) {
      X[i] = x[i] + (vx[i] + acceleration * dt) * dt
      Y[i] = y[i] + (vy[i] - this.gravity * 100 * dt) * dt
    }
    this.constrain()
    this.neighbors()
    this.relax()
    this.relax()
    this.relax()
    if (b.active) this.clearBall()
    for (let i = 0; i < count; i++) {
      const ux = (X[i] - x[i]) / dt,
        uy = (Y[i] - y[i]) / dt
      vx[i] = ux
      vy[i] = uy
      x[i] = X[i]
      y[i] = Y[i]
      dx[i] = dy[i] = 0
    }
    if (b.active) {
      const contact = b.y <= b.r + 0.0001,
        slide = contact ? 0.934 : 0.9998
      b.vx = clamp((b.x - oldX) / dt, -3.5, 3.5) * slide
      b.vy = contact ? Math.max(0, -b.vy * 0.085) : clamp((b.y - oldY) / dt - 0.5 * this.gravity * dt, -5, 3)
      if (b.hit) {
        const drag = Math.exp(-dt * (0.31 + this.viscosity * 0.014) * b.speed)
        b.vx *= drag
        b.vy *= drag
      }
    } else if (b.aiming) this.target()
    const amount = (0.07 + (0.76 * this.viscosity) / 100) / restDensity
    for (let k = 0; k < this.pairs; k++) {
      const i = this.pairI[k],
        j = this.pairJ[k]
      const q = Math.max(0, 1 - ((X[i] - X[j]) ** 2 + (Y[i] - Y[j]) ** 2) / h2)
      const w = amount * q * q * q,
        a = (vx[j] - vx[i]) * w,
        b = (vy[j] - vy[i]) * w
      dx[i] += a
      dx[j] -= a
      dy[i] += b
      dy[j] -= b
    }
    for (let i = 0; i < count; i++) {
      const floor = y[i] < 0.47
      vx[i] = clamp((vx[i] + dx[i]) * (floor ? 0.952 : 0.9996), -245, 245)
      vy[i] = clamp((vy[i] + dy[i]) * 0.9996, -245, 245)
      if (floor && vy[i] < 0) vy[i] = 0
    }
    this.time += dt
  }
  highest() {
    let high = 0
    for (let i = 0; i < this.count; i++) high = Math.max(high, this.y[i])
    return Math.min(TH, high + 0.46)
  }
  meanSpeed() {
    let sum = 0
    for (let i = 0; i < this.count; i++) sum += Math.sqrt(this.vx[i] ** 2 + this.vy[i] ** 2)
    return (0.01 * sum) / this.count
  }
}
