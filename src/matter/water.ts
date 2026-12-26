import { SteelBall, limit } from './impact.ts'

// SI throughout. Cell-centred, reflecting walls. The five-point operator
// uses the cell itself across each closed face (zero normal flux).
export const W = 216,
  H = 144,
  DX = 1 / 180,
  WATER_DT = 1 / 240
export const baffleColumn = 84
export const slits = [
  [0, 47],
  [57, 87],
  [97, H]
] as const
export type Feed = 'manual' | 'pair' | 'rain'

export class Pool {
  readonly ball = new SteelBall('water')
  readonly h = new Float32Array(W * H)
  readonly v = new Float32Array(W * H)
  readonly wall = new Uint8Array(W * H)
  private neighbors = new Int32Array(W * H * 4)
  readonly falling: { u: number; z: number; power: number; r: number; t: number }[] = []
  private seed = 82954
  private phase = 0
  private barrier = false
  time = 0
  depth = 32 // mm
  decay = 1.55
  strength = 65
  frequency = 3.6
  private feed: Feed = 'rain'
  get source() {
    return this.feed
  }
  set source(value: Feed) {
    if (value === this.feed) return
    this.feed = value
    this.phase = 0
    this.falling.length = 0
  }

  constructor() {
    this.configure(false)
  }
  get speed() {
    return Math.sqrt(9.81 * this.depth * 0.001)
  }
  get baffle() {
    return this.barrier
  }
  configure(baffle: boolean) {
    this.barrier = baffle
    if (baffle && this.ball.visible && Math.abs(this.ball.x - this.barrierX) < this.ball.r + 0.008) {
      if (this.ball.aiming) this.aim(this.ball.x, this.ball.z)
      else this.ball.clear()
    }
    const { wall, neighbors: n } = this
    wall.fill(0)
    if (baffle)
      for (const [a, b] of slits)
        for (let j = a; j < b; j++) {
          const i = j * W + baffleColumn
          wall[i] = 1
          this.h[i] = this.v[i] = 0
        }
    for (let i = 0; i < wall.length; i++) {
      const x = i % W,
        outside = wall[i]
      n[4 * i] = outside || !x || wall[i - 1] ? i : i - 1
      n[4 * i + 1] = outside || x === W - 1 || wall[i + 1] ? i : i + 1
      n[4 * i + 2] = outside || i < W || wall[i - W] ? i : i - W
      n[4 * i + 3] = outside || i >= W * (H - 1) || wall[i + W] ? i : i + W
    }
  }
  clear() {
    this.ball.clear()
    this.h.fill(0)
    this.v.fill(0)
    this.time = this.phase = 0
    this.seed = 82954
    this.falling.length = 0
  }
  private random() {
    this.seed = (Math.imul(1664525, this.seed) + 1013904223) >>> 0
    return this.seed / 4294967296
  }
  // A local dip and a raised annulus. Subtract the discrete mean even
  // at an edge or slit, so tapping doesn't slowly fill the tank.
  drop(u: number, z: number, power = 1, r = 4.65, amplitude?: number) {
    const x = u * W - 0.5,
      y = z * H - 0.5
    const x0 = Math.max(0, Math.floor(x - r * 3)),
      x1 = Math.min(W - 1, Math.ceil(x + r * 3))
    const y0 = Math.max(0, Math.floor(y - r * 3)),
      y1 = Math.min(H - 1, Math.ceil(y + r * 3))
    const impact = Math.min(H - 1, Math.max(0, Math.floor(z * H)))
    const baffleStops = this.barrier && this.wall[impact * W + baffleColumn] > 0
    if (baffleStops && Math.floor(u * W) === baffleColumn) return
    const left = baffleStops && x > baffleColumn ? Math.max(x0, baffleColumn + 1) : x0
    const right = baffleStops && x < baffleColumn ? Math.min(x1, baffleColumn - 1) : x1
    const peak = amplitude ?? power * this.strength * 0.000125
    let sum = 0,
      num = 0
    for (let j = y0; j <= y1; j++)
      for (let k = left; k <= right; k++) {
        const i = k + j * W
        if (this.wall[i]) continue
        const q = ((k - x) ** 2 + (j - y) ** 2) / (r * r)
        const d = peak * (q - 1) * Math.exp(-q)
        this.h[i] += d
        sum += d
        num++
      }
    if (!num) return
    const mean = sum / num
    for (let j = y0; j <= y1; j++)
      for (let k = left; k <= right; k++) {
        const i = k + j * W
        if (!this.wall[i]) this.h[i] -= mean
      }
  }
  // The seed state is an ordinary solution advanced from rest, not an animation.
  prime() {
    this.clear()
    for (let i = 0; i < 194; i++) {
      if (i === 0) this.drop(0.34, 0.45, 1.36)
      if (i === 70) this.drop(0.72, 0.34, 1.12, 4)
      if (i === 117) this.drop(0.32, 0.49, 1.29)
      if (i === 156) this.drop(0.61, 0.68, 0.93, 3.7)
      this.evolve()
    }
  }
  private get barrierX() {
    return (baffleColumn + 0.5) * DX - 0.6
  }
  prepare(level: number) {
    const b = this.ball
    b.prepare(level, 0, 0.164)
    this.aim(b.aimX, b.aimZ)
  }
  aim(x: number, z: number) {
    const b = this.ball,
      r = b.r + 0.008
    x = limit(x, -0.6 + r, 0.6 - r)
    if (this.baffle && Math.abs(x - this.barrierX) < r) x = this.barrierX + (x < this.barrierX ? -r : r)
    b.aim(x, limit(z, -0.4 + r, 0.4 - r))
  }
  private impact() {
    const b = this.ball
    if (!b.active) return
    const dt = WATER_DT,
      depth = this.depth * 0.001
    const u = b.x / 1.2 + 0.5,
      z = b.z / 0.8 + 0.5
    const surface = (this.sample(u, z) ?? 0) * 0.001
    b.advance(dt, 9.81)
    // Drive the height field once, at water entry. The width of the
    // zero-mean pulse follows the impactor, independent of the rain dial.
    if (!b.hit && b.y - b.r <= Math.max(-depth, surface)) {
      const speed = Math.sqrt(Math.max(0, b.vy * b.vy - 2 * 9.81 * Math.max(0, surface + b.r - b.y)))
      b.touch(surface, speed)
      const amplitude = Math.min(0.0164, 0.8 * depth, 0.0056 * Math.sqrt(b.energy))
      this.drop(u, z, 1, (1.4 * b.r) / DX, amplitude)
    }
    if (b.hit) b.vy *= Math.exp(-dt * (4 + 1.6 * Math.abs(b.vy)))
    const bed = b.r - depth
    if (b.y <= bed) {
      b.y = bed
      b.vy = b.vy < -0.2 ? -0.097 * b.vy : 0
    }
  }
  step() {
    this.impact()
    for (let i = this.falling.length - 1; i >= 0; i--) {
      const d = this.falling[i]
      d.t += WATER_DT
      if (d.t >= 0.15) {
        this.drop(d.u, d.z, d.power, d.r)
        this.falling.splice(i, 1)
      }
    }
    if (this.source !== 'manual') {
      this.phase += this.frequency * WATER_DT
      if (this.phase >= 1) {
        this.phase -= 1
        if (this.source === 'rain') {
          this.falling.push({
            u: 0.08 + 0.84 * this.random(),
            z: 0.1 + 0.8 * this.random(),
            power: 0.76 + this.random() * 0.67,
            r: 3.3 + this.random() * 2.4,
            t: 0
          })
        } else {
          const u = this.baffle ? 0.19 : 0.5
          for (const z of [0.32, 0.68]) this.falling.push({ u, z, power: 1, r: 4.65, t: 0 })
        }
      }
    }
    this.evolve()
    this.time += WATER_DT
  }
  private evolve() {
    const h = this.h,
      v = this.v,
      n = this.neighbors
    const drive = (this.speed / DX) ** 2 * WATER_DT,
      damp = Math.exp(-this.decay * WATER_DT)
    // Symplectic Euler, dt*c/dx <= 0.576. Limit only the response to
    // exceptionally large repeated manual impulses.
    for (let i = 0; i < h.length; i++) {
      const k = 4 * i
      const lap = h[n[k]] + h[n[k + 1]] + h[n[k + 2]] + h[n[k + 3]] - 4 * h[i]
      v[i] = (v[i] + drive * lap) * damp
    }
    for (let i = 0; i < h.length; i++) {
      const a = h[i] + v[i] * WATER_DT
      if (Math.abs(a) > 0.018) {
        h[i] = Math.sign(a) * 0.018
        v[i] = 0
      } else h[i] = a
    }
  }
  sample(u: number, z: number) {
    const x = Math.max(0, Math.min(W - 1, Math.floor(u * W)))
    const y = Math.max(0, Math.min(H - 1, Math.floor(z * H)))
    return this.wall[y * W + x] ? null : 1000 * this.h[y * W + x]
  }
  peak() {
    let p = 0
    for (const a of this.h) p = Math.max(p, Math.abs(a))
    return p * 1000
  }
}
