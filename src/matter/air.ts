// Two-dimensional, staggered velocity field. Cell centres are [1..NX,1..NY],
// U and V live on the left and back edges respectively. +z points down
// on the screen's vertical axis. Only clean air enters at the left.
export const NX = 168,
  NY = 80,
  STRIDE = NX + 2,
  CELL = 0.01,
  AIR_DT = 1 / 60
const S = STRIDE,
  size = S * (NY + 2)
// Fixed axial velocity probe in fractional tunnel coordinates.
export const monitor = { x: 0.78, z: 0.5 } as const
export type Obstacle = 'circle' | 'wing' | 'none'
export type AirView = 'smoke' | 'speed' | 'curl'
const bound = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))
function sample(a: Float32Array, x: number, y: number) {
  x = bound(x, 1, NX + 0.999)
  y = bound(y, 1, NY + 0.999)
  const i = (x | 0) + (y | 0) * S,
    k = x - (x | 0),
    l = y - (y | 0)
  return (a[i] * (1 - k) + a[i + 1] * k) * (1 - l) + (a[i + S] * (1 - k) + a[i + S + 1] * k) * l
}
// A cambered obstacle with a unit chord and a rounded nose. Coordinates
// are shared with the tessellated solid in the visualization.
export function foil(t: number, upper: boolean) {
  const thickness =
    0.83 * (0.2969 * Math.sqrt(t) - 0.126 * t - 0.3516 * t * t + 0.2843 * t * t * t - 0.1036 * t * t * t * t)
  return -0.12 * t * (1 - t) + (upper ? -thickness : thickness)
}

export class Wind {
  time = 0
  speed = 0.68
  diameter = 21 // cm (wing uses twice this as chord)
  angle = 13
  cx = 0.325
  cz = 0.5
  shape: Obstacle = 'circle'
  view: AirView = 'smoke'
  streams = true
  readonly open = new Uint8Array(size)
  readonly u = new Float32Array(size)
  readonly v = new Float32Array(size)
  readonly curl = new Float32Array(size)
  private a = new Float32Array(size)
  private b = new Float32Array(size)
  private weight = new Float32Array(size)
  private previousPressure = new Float32Array(size)
  private fluid = new Uint16Array(size)
  private count = 0
  private gust = 0
  private seed = 11
  constructor() {
    this.reset()
  }
  reset() {
    this.u.fill(this.speed)
    this.v.fill(0)
    this.time = 0
    this.gust = 0
    this.seed = 11
    this.configure()
  }
  private random() {
    this.seed = (Math.imul(1664525, this.seed) + 1013904223) >>> 0
    return this.seed / 4294967296
  }
  configure(passes = 96) {
    const { open, shape, u, v } = this
    this.cx = bound(this.cx, 0.21, 0.79)
    this.cz = bound(this.cz, 0.245, 0.755)
    const d = this.diameter,
      angle = (this.angle * Math.PI) / 180
    const c = Math.cos(angle),
      s = Math.sin(angle)
    open.fill(0)
    for (let y = 1; y <= NY; y++) {
      const dy = y - 0.5 - this.cz * NY
      // Pressure release on the far end. The other three edges have
      // prescribed normal flux so they don't participate in projection.
      open[y * S + NX + 1] = 1
      for (let x = 1; x <= NX; x++) {
        const dx = x - 0.5 - this.cx * NX
        const q = (dx * c + dy * s) / (2 * d) + 0.5,
          r = (dy * c - dx * s) / (2 * d)
        const solid =
          shape === 'circle'
            ? dx * dx + dy * dy <= d * d * 0.25
            : shape === 'wing' && q >= 0 && q <= 1 && r >= foil(q, true) && r <= foil(q, false)
        open[x + y * S] = solid ? 0 : 1
      }
    }
    this.count = 0
    this.weight.fill(0)
    for (let y = 1; y <= NY; y++)
      for (let x = 1; x <= NX; x++) {
        const i = x + y * S
        if (!open[i] || !open[i - 1]) u[i] = 0
        if (!open[i] || !open[i - S]) v[i] = 0
        if (!open[i]) continue
        const n = open[i + 1] + open[i - 1] + open[i + S] + open[i - S]
        if (n) {
          this.weight[i] = 1.82 / n
          this.fluid[this.count++] = i
        }
      }
    this.boundary()
    this.previousPressure.fill(0)
    this.project(passes)
    this.previousPressure.fill(0)
    this.vorticity()
  }
  private boundary() {
    for (let y = 1; y <= NY; y++) {
      const i = y * S
      this.u[i + 1] = this.inflow
      this.u[i + NX + 1] = Math.max(0, this.u[i + NX])
      this.v[i + NX + 1] = this.v[i + NX]
    }
    for (let x = 1; x <= NX + 1; x++) {
      this.v[x + S] = this.v[x + (NY + 1) * S] = 0
      this.u[x + (NY + 1) * S] = this.u[x + NY * S]
      this.u[x] = this.u[x + S]
    }
  }
  // In a closed channel, every transverse cut must carry the inlet flux.
  // This is a cheap correction for the slowest pressure modes that would
  // otherwise take many local sweeps to propagate from inlet to outlet.
  private balance() {
    const { open, u } = this,
      speed = this.inflow
    for (let x = 2; x <= NX + 1; x++) {
      let sum = 0,
        m = 0
      for (let j = x + S; j <= x + S * NY; j += S) {
        sum += u[j]
        m += open[j] & open[j - 1]
      }
      if (!m) continue
      const p = (speed * NY - sum) / m
      for (let j = x + S; j <= x + S * NY; j += S) u[j] += p * (open[j] & open[j - 1])
    }
  }
  // Direct face corrections are equivalent to over-relaxed pressure sweeps.
  project(passes = 12) {
    this.balance()
    const { u, v, fluid, open, weight, count, previousPressure: P } = this
    for (let t = 0; t < count; t++) {
      const i = fluid[t],
        p = (P[i] *= 0.94)
      u[i] += p * open[i - 1]
      u[i + 1] -= p * open[i + 1]
      v[i] += p * open[i - S]
      v[i + S] -= p * open[i + S]
    }
    for (let k = 0; k < passes; k++)
      for (let t = 0; t < count; t++) {
        const i = fluid[t]
        const p = (u[i + 1] - u[i] + v[i + S] - v[i]) * weight[i]
        P[i] += p
        u[i] += p * open[i - 1]
        u[i + 1] -= p * open[i + 1]
        v[i] += p * open[i - S]
        v[i + S] -= p * open[i + S]
      }
    this.balance()
  }
  divergence() {
    let sum = 0
    for (let t = 0; t < this.count; t++) {
      const i = this.fluid[t]
      sum += (this.u[i + 1] - this.u[i] + this.v[i + S] - this.v[i]) ** 2
    }
    return Math.sqrt(sum / this.count) / CELL
  }
  private vorticity() {
    const { u, v, curl, open } = this
    for (let y = 1; y <= NY; y++)
      for (let x = 1; x <= NX; x++) {
        const i = x + y * S
        curl[i] =
          (open[i] *
            (v[i + 1] +
              v[i + 1 + S] -
              v[i - 1] -
              v[i - 1 + S] -
              u[i + S] -
              u[i + S + 1] +
              u[i - S] +
              u[i - S + 1])) /
          (4 * CELL)
      }
  }
  // Local tangential impulse and pointer entrainment. Obstacle-normal
  // components are never written. A subsequent projection redistributes flux.
  stir(x: number, z: number, dx = 0, dz = 0, spin = 1) {
    const { u, v, open } = this
    for (let y = 1; y <= NY; y++)
      for (let k = 2; k <= NX; k++) {
        const i = k + y * S
        if (!open[i]) continue
        const a = k - 0.5 - x * NX,
          b = y - 0.5 - z * NY,
          r2 = (a * a + b * b) / 78
        if (r2 > 5) continue
        const f = Math.exp(-r2) * 0.22
        if (open[i - 1]) u[i] = bound(u[i] + (dx - b * spin) * f, -2.6, 2.6)
        if (open[i - S]) v[i] = bound(v[i] + (dz + a * spin) * f, -2.6, 2.6)
      }
  }
  private get inflow() {
    return this.speed * (1 + 0.76 * Math.sin((this.gust * Math.PI) / 0.75) ** 2)
  }
  gustNow() {
    this.gust = 0.75
  }
  step() {
    const { a, b, u, v, open, curl } = this,
      shift = AIR_DT / CELL
    this.gust = Math.max(0, this.gust - AIR_DT)
    const confinement = 0.043 * Math.min(1, this.speed / 0.68)
    // Break exact symmetry with a small, reproducible inlet disturbance.
    if (this.speed > 0) {
      const i = 2 + S * (NY / 2)
      v[i] += this.speed * 0.11 * (this.random() - 0.5)
    }
    for (let k = 0; k < this.count; k++) {
      const i = this.fluid[k],
        x = i % S,
        y = (i / S) | 0
      // A bounded circulation correction offsets some interpolation loss.
      const cx = Math.abs(curl[i + 1]) - Math.abs(curl[i - 1])
      const cy = Math.abs(curl[i + S]) - Math.abs(curl[i - S])
      const conf = bound(confinement * CELL * curl[i], -0.085, 0.085) / Math.sqrt(cx * cx + cy * cy + 0.001)
      if (open[i - 1]) {
        const dz = 0.25 * (v[i] + v[i - 1] + v[i + S] + v[i + S - 1])
        a[i] = bound(sample(u, x - shift * u[i], y - shift * dz) + conf * cy, -3.5, 3.5)
      }
      if (open[i - S]) {
        const dx = 0.25 * (u[i] + u[i + 1] + u[i - S] + u[i - S + 1])
        b[i] = bound(sample(v, x - shift * dx, y - shift * v[i]) - conf * cx, -3.5, 3.5)
      }
    }
    for (let k = 0; k < this.count; k++) {
      const i = this.fluid[k]
      if (open[i - 1]) u[i] = a[i]
      if (open[i - S]) v[i] = b[i]
    }
    this.boundary()
    this.project()
    this.vorticity()
    this.time += AIR_DT
  }
  at(x: number, z: number) {
    const a = x * NX + 0.5,
      b = z * NY + 0.5
    return [sample(this.u, a + 0.5, b), sample(this.v, a, b + 0.5)]
  }
  downstream() {
    const { x, z } = monitor
    const k = 1 + Math.floor(x * NX) + S * (1 + Math.floor(z * NY))
    return this.open[k] ? this.at(x, z)[0] : null
  }
  peak() {
    let m = 0
    const { u, v } = this
    for (let k = 0; k < this.count; k++) {
      const i = this.fluid[k]
      m = Math.max(m, (u[i] + u[i + 1]) ** 2 + (v[i] + v[i + S]) ** 2)
    }
    return 0.5 * Math.sqrt(m)
  }
}
