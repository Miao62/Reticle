import { fractureCells } from './cells.ts'
import { limit, SteelBall } from './impact.ts'
import type { Vector3 } from 'three'
import type { Cell } from './cells'

export interface Piece {
  start: number
  end: number
  cell: Cell
  mass: number
  radius: number
  nodalMass: number
}
type Grab = { piece: Piece; dx: number; dy: number; dz: number; x: number; y: number; z: number }

// A precomputed Voronoi partition with independent deformable pieces.
// Vertices are no longer shared once the fracture criterion is met.
// The first particle of each piece is its volumetric centroid at rest.
export class Fragments {
  readonly pieces: Piece[] = []
  readonly p: Float32Array
  readonly v: Float32Array
  readonly links: Uint16Array
  readonly wire: Uint16Array
  private prev: Float32Array
  private rest: Float32Array
  private length: Float32Array
  private hold?: Grab
  private age = 0
  private pressTime = 0
  private edge: number
  constructor(edge: number) {
    this.edge = edge
    const q: number[] = [],
      links: number[] = [],
      lengths: number[] = [],
      wire: number[] = []
    const add = (v: Vector3) => q.push(v.x, v.y, v.z)
    for (const cell of fractureCells(edge)) {
      const start = q.length
      add(cell.center)
      cell.vertices.forEach(add)
      const end = q.length
      const mass = cell.volume / edge ** 3
      this.pieces.push({
        start,
        end,
        cell,
        mass,
        radius: 0.49 * Math.cbrt(cell.volume),
        nodalMass: (mass * 3) / (end - start)
      })
      for (const face of cell.faces) {
        for (let j = 0; j < face.length; j++) {
          const a = face[j],
            b = face[(j + 1) % face.length]
          if (a < b) wire.push(start / 3 + 1 + a, start / 3 + 1 + b)
        }
      }
      // Chords across each convex piece keep the interior from folding.
      for (let a = start; a < end; a += 3)
        for (let b = start; b < a; b += 3) {
          links.push(a, b)
          lengths.push(Math.hypot(q[a] - q[b], q[a + 1] - q[b + 1], q[a + 2] - q[b + 2]))
        }
    }
    this.rest = Float32Array.from(q)
    this.p = new Float32Array(q.length)
    this.prev = new Float32Array(q.length)
    this.v = new Float32Array(q.length)
    this.links = Uint16Array.from(links)
    this.wire = Uint16Array.from(wire)
    this.length = Float32Array.from(lengths)
  }
  // Evaluate the deformed parent at the reference point by trilinear
  // interpolation. Both sides of every cut start in the same place.
  private sample(i: number, grid: Float32Array, res: number, out: Float32Array) {
    const s = (res - 1) / this.edge
    const x = (this.rest[i] + this.edge / 2) * s,
      y = this.rest[i + 1] * s,
      z = (this.rest[i + 2] + this.edge / 2) * s
    const a = limit(Math.floor(x), 0, res - 2),
      b = limit(Math.floor(y), 0, res - 2),
      c = limit(Math.floor(z), 0, res - 2)
    let u = 0,
      v = 0,
      w = 0
    for (let k = 0; k < 8; k++) {
      const dx = k & 1,
        dy = (k >> 1) & 1,
        dz = (k >> 2) & 1
      const j = 3 * (a + dx + res * (b + dy + res * (c + dz)))
      const weight = (dx ? x - a : 1 - x + a) * (dy ? y - b : 1 - y + b) * (dz ? z - c : 1 - z + c)
      u += weight * grid[j]
      v += weight * grid[j + 1]
      w += weight * grid[j + 2]
    }
    out[i] = u
    out[i + 1] = v
    out[i + 2] = w
  }
  split(grid: Float32Array, velocity: Float32Array, res: number, ball: SteelBall) {
    this.release()
    this.age = this.pressTime = 0
    const { p, v } = this
    for (let i = 0; i < p.length; i += 3) {
      this.sample(i, grid, res, p)
      this.sample(i, velocity, res, v)
    }
    // A fraction of the normal impact energy launches the fragments.
    // Remove the mass-weighted lateral bias of the fan, then normalise it
    // to the available budget. The plate can supply a vertical reaction.
    let mx = 0,
      mz = 0
    const fan = this.pieces.map(({ start: i, mass }) => {
      const dx = p[i] - ball.x,
        dz = p[i + 2] - ball.z
      const d = Math.sqrt(dx * dx + dz * dz + 0.00006)
      const k = (0.44 + 5.1 * p[i + 1]) / (1 + 10 * d)
      const x = (dx * k) / d,
        z = (dz * k) / d,
        y = k * (0.18 + 5.8 * p[i + 1])
      mx += mass * x
      mz += mass * z
      return { x, y, z }
    })
    let norm = 0
    for (let j = 0; j < fan.length; j++) {
      const f = fan[j]
      f.x -= mx
      f.z -= mz
      norm += this.pieces[j].mass * (f.x * f.x + f.z * f.z + f.y * f.y)
    }
    const factor = Math.sqrt((0.27 * ball.energy) / Math.max(norm, 1e-9))
    for (let j = 0; j < fan.length; j++) {
      const f = fan[j],
        part = this.pieces[j]
      for (let i = part.start; i < part.end; i += 3) {
        v[i] = v[i] * 0.44 + factor * f.x
        v[i + 1] = v[i + 1] * 0.44 + factor * f.y
        v[i + 2] = v[i + 2] * 0.44 + factor * f.z
      }
    }
    ball.vy *= 0.57
  }
  grab(x: number, y: number, z: number) {
    let nearest = Infinity
    for (const piece of this.pieces)
      for (let i = piece.start; i < piece.end; i += 3) {
        const d = (this.p[i] - x) ** 2 + (this.p[i + 1] - y) ** 2 + (this.p[i + 2] - z) ** 2
        if (d >= nearest) continue
        nearest = d
        const j = piece.start
        this.hold = { piece, x, y, z, dx: this.p[j] - x, dy: this.p[j + 1] - y, dz: this.p[j + 2] - z }
      }
    this.pressTime = 0
  }
  get held() {
    return !!this.hold
  }
  release() {
    this.hold = undefined
  }
  drag(x: number, y: number, z: number) {
    if (this.hold) Object.assign(this.hold, { x, y, z })
  }
  press() {
    this.pressTime = 0.35
  }
  nudge(dx: number, dy: number, onlyHeld = false) {
    for (const part of this.pieces) {
      if (onlyHeld && part !== this.hold?.piece) continue
      for (let i = part.start; i < part.end; i += 3) {
        this.v[i] += dx
        this.v[i + 1] += dy
      }
    }
  }
  private translate(part: Piece, x: number, y: number, z: number) {
    for (let i = part.start; i < part.end; i += 3) {
      this.p[i] += x
      this.p[i + 1] += y
      this.p[i + 2] += z
    }
  }
  private separate() {
    const { p, pieces } = this
    const growth = 0.74 + 0.26 * Math.min(1, this.age / 0.06)
    for (let a = 0; a < pieces.length; a++) {
      const one = pieces[a],
        i = one.start
      for (let b = 0; b < a; b++) {
        const two = pieces[b],
          j = two.start
        const x = p[i] - p[j],
          y = p[i + 1] - p[j + 1],
          z = p[i + 2] - p[j + 2]
        const r = (one.radius + two.radius) * growth,
          d2 = x * x + y * y + z * z
        if (d2 >= r * r) continue
        const d = Math.sqrt(d2 + 1e-15)
        const weight = two.mass / (one.mass + two.mass),
          s = (0.85 * (r - d)) / d
        this.translate(one, x * s * weight, y * s * weight, z * s * weight)
        this.translate(two, x * s * (weight - 1), y * s * (weight - 1), z * s * (weight - 1))
      }
    }
  }
  private boundaries(ball: SteelBall) {
    const { p } = this
    for (const part of this.pieces) {
      for (let i = part.start; i < part.end; i += 3) {
        if (ball.active) {
          const x = p[i] - ball.x,
            y = p[i + 1] - ball.y,
            z = p[i + 2] - ball.z
          const r = ball.r + (i === part.start ? part.radius * 0.86 : 0.0006),
            d2 = x * x + y * y + z * z
          if (d2 < r * r) {
            const s = r / Math.sqrt(d2 + 1e-14) - 1
            if (i === part.start) {
              const w = ball.mass / (ball.mass + part.mass)
              this.translate(part, x * s * w, y * s * w, z * s * w)
              ball.x -= x * s * (1 - w)
              ball.y -= y * s * (1 - w)
              ball.z -= z * s * (1 - w)
            } else {
              const w = ball.mass / (ball.mass + part.nodalMass)
              p[i] += x * s * w
              p[i + 1] += y * s * w
              p[i + 2] += z * s * w
              ball.x -= x * s * (1 - w)
              ball.y -= y * s * (1 - w)
              ball.z -= z * s * (1 - w)
            }
          }
        }
        const d2 = p[i] * p[i] + p[i + 2] * p[i + 2]
        if (d2 > 0.153 ** 2) {
          const k = 0.153 / Math.sqrt(d2)
          p[i] *= k
          p[i + 2] *= k
        }
        p[i + 1] = limit(p[i + 1], 0, 0.32)
        if (this.pressTime > 0 && p[i + 1] > 0.024) p[i + 1] -= Math.min(0.001, (p[i + 1] - 0.024) * 0.075)
      }
    }
  }
  private elastic(stiffness: number) {
    const { links, length, p } = this
    for (let k = 0; k < length.length; k++) {
      const a = links[k * 2],
        b = links[k * 2 + 1]
      const x = p[a] - p[b],
        y = p[a + 1] - p[b + 1],
        z = p[a + 2] - p[b + 2]
      const s = stiffness * (length[k] / Math.sqrt(x * x + y * y + z * z + 1e-14) - 1)
      p[a] += s * x
      p[a + 1] += s * y
      p[a + 2] += s * z
      p[b] -= s * x
      p[b + 1] -= s * y
      p[b + 2] -= s * z
    }
  }
  step(ball: SteelBall, dt: number, g: number, firmness: number, damping: number) {
    const { p, v, prev, hold: h } = this
    this.age += dt
    this.pressTime = Math.max(0, this.pressTime - dt)
    prev.set(p)
    for (let i = 0; i < p.length; i += 3) {
      p[i] += v[i] * dt
      p[i + 1] += (v[i + 1] - g * dt) * dt
      p[i + 2] += v[i + 2] * dt
    }
    if (h) {
      const j = h.piece.start
      this.translate(
        h.piece,
        limit(h.x + h.dx - p[j], -0.017, 0.017) * 0.22,
        limit(h.y + h.dy - p[j + 1], -0.017, 0.017) * 0.22,
        limit(h.z + h.dz - p[j + 2], -0.017, 0.017) * 0.22
      )
    }
    const k = 0.052 + 0.0016 * firmness
    for (let pass = 0; pass < 3; pass++) {
      this.elastic(k)
      this.separate()
      this.boundaries(ball)
    }
    const dampingFactor = Math.exp(-damping * dt)
    for (const piece of this.pieces) {
      const { start, end } = piece
      let x = 0,
        y = 0,
        z = 0
      for (let i = start; i < end; i += 3) {
        x += p[i] - prev[i]
        y += p[i + 1] - prev[i + 1]
        z += p[i + 2] - prev[i + 2]
      }
      const w = (3 * (1 - dampingFactor)) / (end - start) / dt
      for (let i = start; i < end; i += 3) {
        const ground = p[i + 1] === 0
        const f = ground ? 0.62 : 0.999
        v[i] = limit((((p[i] - prev[i]) * dampingFactor) / dt + x * w) * f, -2.8, 2.8)
        v[i + 1] = ground
          ? Math.max(0, -0.13 * v[i + 1])
          : limit(((p[i + 1] - prev[i + 1]) * dampingFactor) / dt + y * w, -3, 3)
        v[i + 2] = limit((((p[i + 2] - prev[i + 2]) * dampingFactor) / dt + z * w) * f, -2.8, 2.8)
      }
    }
  }
  strain() {
    const { links, length, p } = this
    let sum = 0
    for (let k = 0; k < length.length; k++) {
      const a = links[k * 2],
        b = links[k * 2 + 1]
      const x = p[a] - p[b],
        y = p[a + 1] - p[b + 1],
        z = p[a + 2] - p[b + 2]
      sum += (Math.sqrt(x * x + y * y + z * z) / length[k] - 1) ** 2
    }
    return 100 * Math.sqrt(sum / length.length)
  }
}
