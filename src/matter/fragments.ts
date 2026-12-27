import { fractureCells } from './cells.ts'
import { limit, pressHeight, SteelBall } from './impact.ts'
import { Triangle, Vector3 } from 'three'
import type { Cell, ImpactLoad } from './cells'

export interface Piece {
  start: number
  end: number
  cell: Cell
  mass: number
  planes: Float64Array
  box: Float64Array
  nodalMass: number
}
type Grab = { piece: Piece; dx: number; dy: number; dz: number; x: number; y: number; z: number }

// Independent deformable pieces created in material space at failure.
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
  private atCut: Float32Array
  private memory = 0
  private relaxation = 0
  private hold?: Grab
  private pressTime = 0
  private startPlane = 0
  private platen = Infinity
  private edge: number
  readonly load: ImpactLoad
  constructor(edge: number, load: ImpactLoad) {
    this.load = load
    this.edge = edge
    const q: number[] = [],
      links: number[] = [],
      lengths: number[] = [],
      wire: number[] = []
    const add = (v: Vector3) => q.push(v.x, v.y, v.z)
    for (const cell of fractureCells(edge, load)) {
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
        planes: new Float64Array(cell.faces.length * 4),
        box: new Float64Array(6),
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
    this.atCut = new Float32Array(this.length.length)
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
  split(grid: Float32Array, velocity: Float32Array, res: number) {
    this.release()
    this.pressTime = 0
    const { p, v } = this
    for (let i = 0; i < p.length; i += 3) {
      this.sample(i, grid, res, p)
      this.sample(i, velocity, res, v)
    }
    // Store the strain at separation. Restore the unstrained lengths over
    // a finite relaxation time so a compressed cell cannot snap back in one tick.
    this.memory = 1
    // Large chunks keep their bulk compression much longer than small chips.
    this.relaxation = 0.025 + 0.18 * Math.max(...this.pieces.map((piece) => piece.mass))
    for (let k = 0; k < this.length.length; k++) {
      const a = this.links[k * 2],
        b = this.links[k * 2 + 1]
      this.atCut[k] = Math.hypot(p[a] - p[b], p[a + 1] - p[b + 1], p[a + 2] - p[b + 2]) - this.length[k]
    }
    // Transfer the pre-cut velocity field, not a prescribed burst. Resampling
    // from equal-mass nodes to unequal cells changes quadrature; restore the
    // three components of momentum and cap only excess internal kinetic energy.
    const mean = [0, 0, 0],
      mapped = [0, 0, 0]
    const inv = 3 / velocity.length
    for (let i = 0; i < velocity.length; i++) mean[i % 3] += velocity[i] * inv
    for (const part of this.pieces)
      for (let i = part.start; i < part.end; i++) mapped[i % 3] += part.nodalMass * v[i]
    let source = 0,
      target = 0
    for (let i = 0; i < velocity.length; i++) source += inv * (velocity[i] - mean[i % 3]) ** 2
    for (const part of this.pieces)
      for (let i = part.start; i < part.end; i++) target += part.nodalMass * (v[i] - mapped[i % 3]) ** 2
    const scale = target > source ? Math.sqrt(source / target) : 1
    for (let i = 0; i < v.length; i++) v[i] = mean[i % 3] + scale * (v[i] - mapped[i % 3])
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
  press(height: number) {
    if (this.pressTime > 0) return
    this.startPlane = Math.max(0.06, height)
    this.pressTime = 0.34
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
  // Split geometric depenetration from the velocity-level impact. A pair
  // already separating can have residual overlap after the cut. Correcting
  // it must not accelerate either body. All travels below are in metres.
  private travel(part: Piece, n: Vector3) {
    const { p, prev } = this
    let sum = 0
    for (let i = part.start; i < part.end; i += 3)
      sum += (p[i] - prev[i]) * n.x + (p[i + 1] - prev[i + 1]) * n.y + (p[i + 2] - prev[i + 2]) * n.z
    return (3 * sum) / (part.end - part.start)
  }
  private translate(part: Piece, x: number, y: number, z: number, split = 0) {
    for (let i = part.start; i < part.end; i += 3) {
      this.p[i] += x
      this.p[i + 1] += y
      this.p[i + 2] += z
      this.prev[i] += x * split
      this.prev[i + 1] += y * split
      this.prev[i + 2] += z * split
    }
  }
  // Refit each face plane and broad-phase box to the moving vertices.
  // The normal is the oriented area vector of the whole face. It remains
  // well defined even if the first three points become almost collinear.
  private refit(part: Piece) {
    const { p } = this,
      { start, end, planes, box, cell } = part
    box[0] = box[1] = box[2] = Infinity
    box[3] = box[4] = box[5] = -Infinity
    for (let i = start + 3; i < end; i += 3) {
      for (let k = 0; k < 3; k++) {
        box[k] = Math.min(box[k], p[i + k])
        box[k + 3] = Math.max(box[k + 3], p[i + k])
      }
    }
    let j = 0
    for (const face of cell.faces) {
      let x = 0,
        y = 0,
        z = 0,
        cx = 0,
        cy = 0,
        cz = 0
      let a = start + 3 + 3 * face[face.length - 1]
      for (let k = 0; k < face.length; k++) {
        const b = start + 3 + 3 * face[k]
        x += (p[a + 1] - p[b + 1]) * (p[a + 2] + p[b + 2])
        y += (p[a + 2] - p[b + 2]) * (p[a] + p[b])
        z += (p[a] - p[b]) * (p[a + 1] + p[b + 1])
        cx += p[b] - p[start]
        cy += p[b + 1] - p[start + 1]
        cz += p[b + 2] - p[start + 2]
        a = b
      }
      const f = 1 / Math.sqrt(x * x + y * y + z * z + 1e-24)
      planes[j++] = x * f
      planes[j++] = y * f
      planes[j++] = z * f
      planes[j++] = ((x * cx + y * cy + z * cz) * f) / face.length
    }
  }
  private normal = new Vector3()
  // Test the face normals of both cells. This is a soft convex contact
  // approximation; it intentionally omits the full edge-edge axes.
  private overlap(a: Piece, b: Piece, sign: number, best: number) {
    const { p } = this,
      { planes, start } = a
    for (let j = 0; j < planes.length; j += 4) {
      const x = planes[j],
        y = planes[j + 1],
        z = planes[j + 2]
      if (planes[j + 3] <= 0) continue
      const plane = planes[j + 3] + p[start] * x + p[start + 1] * y + p[start + 2] * z
      let depth = -Infinity
      for (let i = b.start + 3; i < b.end; i += 3) {
        depth = Math.max(depth, plane - p[i] * x - p[i + 1] * y - p[i + 2] * z)
        if (depth >= best) break
      }
      if (depth <= 0.00018) return 0
      if (depth < best) {
        best = depth
        this.normal.set(sign * x, sign * y, sign * z)
      }
    }
    return best
  }
  private separate() {
    const { pieces, normal: n } = this
    for (const piece of pieces) this.refit(piece)
    for (let i = 0; i < pieces.length; i++) {
      const a = pieces[i],
        A = a.box
      for (let j = 0; j < i; j++) {
        const b = pieces[j],
          B = b.box
        if (A[0] >= B[3] || B[0] >= A[3] || A[1] >= B[4] || B[1] >= A[4] || A[2] >= B[5] || B[2] >= A[5])
          continue
        let d = this.overlap(a, b, 1, Infinity)
        if (!d) continue
        d = this.overlap(b, a, -1, d)
        if (!d || !Number.isFinite(d)) continue
        const w = b.mass / (a.mass + b.mass)
        const s = Math.min(0.0024, 0.52 * (d - 0.00018))
        const closing = this.travel(a, n) - this.travel(b, n)
        const split = 1 - limit(closing / s, 0, 1)
        this.translate(a, -n.x * w * s, -n.y * w * s, -n.z * w * s, split)
        this.translate(b, n.x * (1 - w) * s, n.y * (1 - w) * s, n.z * (1 - w) * s, split)
      }
    }
  }
  private ballStart = new Vector3()
  private readonly patch = new Vector3()
  private readonly lever = new Vector3()
  private readonly com = new Vector3()
  private readonly spin = new Vector3()
  private readonly dp = new Vector3()
  private tri = new Triangle()
  private near = new Vector3()
  private centre = new Vector3()
  // Closest point on the current triangulated skin. Apply one correction
  // per cell so a small vertex or a shared seam cannot multiply the impulse.
  private contact(part: Piece, ball: SteelBall) {
    const { p, tri, near, centre, normal } = this,
      { box, cell, start } = part
    const { x, y, z, r } = ball
    if (
      x + r < box[0] ||
      x - r > box[3] ||
      y + r < box[1] ||
      y - r > box[4] ||
      z + r < box[2] ||
      z - r > box[5]
    )
      return
    centre.set(x, y, z)
    let d2 = r * r
    for (const face of cell.faces) {
      tri.a.fromArray(p, start + 3 + 3 * face[0])
      for (let k = 2; k < face.length; k++) {
        tri.b.fromArray(p, start + 3 + 3 * face[k - 1])
        tri.c.fromArray(p, start + 3 + 3 * face[k])
        tri.closestPointToPoint(centre, near)
        const d = centre.distanceToSquared(near)
        if (d < d2 && d > 1e-16) {
          d2 = d
          this.patch.copy(near)
          normal.subVectors(centre, near)
        }
      }
    }
    if (d2 >= r * r) return
    const d = Math.sqrt(d2)
    normal.divideScalar(d)
    const behind =
      (x - p[start]) * normal.x + (y - p[start + 1]) * normal.y + (z - p[start + 2]) * normal.z < 0
    if (behind) normal.negate()
    const penetration = behind ? r + d : r - d
    const s = Math.min(r * 0.5, penetration * 0.86)
    // Rigid component of a localized impulse on an otherwise soft piece.
    // Use the **mass** centroid of its nodes and the moment about the
    // contact torque axis. A hit on the rim can now tip a chunk over.
    const { com, lever, spin, dp, prev } = this
    const inv = 3 / (part.end - start)
    com.set(0, 0, 0)
    for (let i = start; i < part.end; i += 3) com.add(dp.fromArray(p, i))
    com.multiplyScalar(inv)
    spin.subVectors(this.patch, com).cross(normal)
    const axis2 = spin.lengthSq()
    let moment = 0
    for (let i = start; i < part.end; i += 3) moment += lever.fromArray(p, i).sub(com).cross(spin).lengthSq()
    const inertia = axis2 > 1e-16 ? Math.max((moment * inv) / axis2, axis2 / 3, 1e-10) : Infinity
    spin.multiplyScalar(1 / inertia)
    const k = 1 + axis2 / inertia
    const delta = s / (k / part.mass + 1 / ball.mass)
    let closing = 0
    for (let i = start; i < part.end; i += 3) {
      lever.fromArray(p, i).sub(com)
      lever.crossVectors(spin, lever).add(normal)
      closing +=
        (p[i] - prev[i]) * lever.x + (p[i + 1] - prev[i + 1]) * lever.y + (p[i + 2] - prev[i + 2]) * lever.z
    }
    closing = closing * inv - centre.sub(this.ballStart).dot(normal)
    const split = 1 - limit(closing / s, 0, 1)
    for (let i = start; i < part.end; i += 3) {
      lever.fromArray(p, i).sub(com)
      lever
        .crossVectors(spin, lever)
        .add(normal)
        .multiplyScalar(-delta / part.mass)
      p[i] += lever.x
      p[i + 1] += lever.y
      p[i + 2] += lever.z
      prev[i] += lever.x * split
      prev[i + 1] += lever.y * split
      prev[i + 2] += lever.z * split
    }
    normal.multiplyScalar(delta / ball.mass)
    this.ballStart.addScaledVector(normal, split)
    ball.x += normal.x
    ball.y += normal.y
    ball.z += normal.z
  }
  private boundaries(ball: SteelBall) {
    const { p } = this
    for (const part of this.pieces) {
      if (ball.active) this.contact(part, ball)
      for (let i = part.start; i < part.end; i += 3) {
        const d2 = p[i] * p[i] + p[i + 2] * p[i + 2]
        if (d2 > 0.153 ** 2) {
          const k = 0.153 / Math.sqrt(d2)
          p[i] *= k
          p[i + 2] *= k
        }
        p[i + 1] = Math.max(p[i + 1], 0)
        // A geometric overlap correction must not move the reference
        // below the tray, or the next projection creates a launch impulse.
        this.prev[i + 1] = Math.max(this.prev[i + 1], 0)
        if (this.pressTime > 0 && p[i + 1] > this.platen)
          p[i + 1] -= Math.min(0.001, (p[i + 1] - this.platen) * 0.075)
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
      const relaxed = length[k] + this.memory * this.atCut[k]
      const s = stiffness * (relaxed / Math.sqrt(x * x + y * y + z * z + 1e-14) - 1)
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
    this.ballStart.set(ball.x - ball.vx * dt, ball.y - (ball.vy + 0.5 * g * dt) * dt, ball.z - ball.vz * dt)
    this.pressTime = Math.max(0, this.pressTime - dt)
    if (this.pressTime > 0) this.platen = pressHeight(this.pressTime, this.startPlane, 0.024)
    prev.set(p)
    for (let i = 0; i < p.length; i += 3) {
      p[i] += v[i] * dt
      p[i + 1] += (v[i + 1] - 0.5 * g * dt) * dt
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
    this.memory *= Math.exp(-dt / this.relaxation)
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
        const f = ground ? 0.62 : 1
        v[i] = limit((((p[i] - prev[i]) * dampingFactor) / dt + x * w) * f, -2.8, 2.8)
        v[i + 1] = ground
          ? Math.max(0, -0.13 * v[i + 1])
          : limit(((p[i + 1] - prev[i + 1]) * dampingFactor) / dt + y * w - 0.5 * g * dt, -5, 5)
        v[i + 2] = limit((((p[i + 2] - prev[i + 2]) * dampingFactor) / dt + z * w) * f, -2.8, 2.8)
      }
    }
    return this.ballStart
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
