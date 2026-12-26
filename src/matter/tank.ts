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
  private constrain() {
    const { count, nextX: X, nextY: Y, paddle: p } = this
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
      X[i] = clamp(x, 0.46, TW - 0.46)
      Y[i] = clamp(y, 0.46, TH - 0.46)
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
    for (let i = 0; i < count; i++) {
      X[i] = x[i] + (vx[i] + acceleration * dt) * dt
      Y[i] = y[i] + (vy[i] - this.gravity * 100 * dt) * dt
    }
    this.constrain()
    this.neighbors()
    this.relax()
    this.relax()
    this.relax()
    for (let i = 0; i < count; i++) {
      const ux = (X[i] - x[i]) / dt,
        uy = (Y[i] - y[i]) / dt
      vx[i] = ux
      vy[i] = uy
      x[i] = X[i]
      y[i] = Y[i]
      dx[i] = dy[i] = 0
    }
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
