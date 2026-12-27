import { Triangle, Vector3 } from 'three'
import { SteelBall, pressHeight } from './impact.ts'
import { Fragments } from './fragments.ts'
import { tensileField, type ImpactLoad } from './cells.ts'

// A volume of equal-mass particles, not a deformed shell. All positions
// are in metres. The unitless firmness dial controls relative compliance.
export const N = 6,
  NODE_COUNT = N ** 3,
  EDGE = 0.1,
  SPACING = EDGE / (N - 1),
  GEL_DT = 1 / 240
export const node = (x: number, y: number, z: number) => 3 * (x + N * (y + N * z))
// Rotate the regular cage by half a turn about the vertical centreline.
// Keep the table in scalar offsets so a pair of projections allocates nothing.
const opposite = new Uint16Array(NODE_COUNT)
for (let z = 0; z < N; z++)
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) opposite[node(x, y, z) / 3] = node(N - 1 - x, y, N - 1 - z)
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x))
type Point = [number, number, number]
type Hold = { weights: Float32Array; offset: Float32Array; target: Point }

export class Gel {
  readonly ball = new SteelBall('gel')
  private cells?: Fragments
  private triangle = new Triangle()
  private center = new Vector3()
  private near = new Vector3()
  private weights = new Vector3()
  private load?: Omit<ImpactLoad, 'tension'>
  private nextSpeed?: number
  get launchSpeed() {
    return this.nextSpeed ?? this.ball.initialSpeed
  }
  set launchSpeed(speed: number) {
    this.nextSpeed = clamp(speed, 0, 3.4)
    if (this.ball.aiming) this.ball.setLaunch(this.nextSpeed)
  }
  broken = false
  get fragments() {
    return this.broken ? this.cells : undefined
  }
  get fracturing() {
    return !!this.load && this.ball.active
  }
  get threshold() {
    return 0.91 + 0.0055 * this.firmness
  }
  readonly p = new Float32Array(NODE_COUNT * 3)
  readonly v = new Float32Array(NODE_COUNT * 3)
  readonly rest = new Float32Array(NODE_COUNT * 3)
  readonly links: Uint16Array
  private lengths: Float32Array
  private tets: Uint16Array
  private lambda: Float32Array
  private previous = new Float32Array(NODE_COUNT * 3)
  private turnedP = new Float32Array(NODE_COUNT * 3)
  private first = new Float32Array(NODE_COUNT * 3)
  private predicted = new Float32Array(NODE_COUNT * 3)
  private squeeze = 0
  private platen = Infinity
  private startPlane = EDGE
  private grip?: Hold
  private skew = 1
  private surface = new Uint16Array(6 * (N - 1) ** 2 * 2 * 3)
  private normal = new Float32Array(NODE_COUNT * 3)
  time = 0
  firmness = 46
  private stiffness = this.firmness
  damping = 5.5
  gravity = 9.81
  cage = false

  constructor() {
    const edges: number[] = [],
      lengths: number[] = [],
      tets: number[] = []
    for (let z = 0; z < N; z++)
      for (let y = 0; y < N; y++)
        for (let x = 0; x < N; x++) {
          const i = node(x, y, z)
          this.rest.set([x * SPACING - EDGE / 2, y * SPACING, z * SPACING - EDGE / 2], i)
          // Structural and symmetric shear links. Long body diagonals are
          // regularised by six positive-oriented tetrahedra in each cell.
          for (let c = -1; c <= 1; c++)
            for (let b = -1; b <= 1; b++)
              for (let a = -1; a <= 1; a++) {
                const q = a * a + b * b + c * c
                const j = node(x + a, y + b, z + c)
                if (
                  i >= j ||
                  q > 2 ||
                  x + a < 0 ||
                  x + a >= N ||
                  y + b < 0 ||
                  y + b >= N ||
                  z + c < 0 ||
                  z + c >= N
                )
                  continue
                edges.push(i, j)
                lengths.push(Math.sqrt(q) * SPACING)
              }
          if (x === N - 1 || y === N - 1 || z === N - 1) continue
          const x1 = i + 3,
            y1 = i + 3 * N,
            z1 = i + 3 * N * N,
            end = node(x + 1, y + 1, z + 1)
          const ring = [x1, x1 + 3 * N, y1, y1 + 3 * N * N, z1, z1 + 3, x1]
          for (let k = 0; k < 6; k++) tets.push(i, ring[k], ring[k + 1], end)
        }
    this.links = Uint16Array.from(edges)
    this.lengths = Float32Array.from(lengths)
    this.tets = Uint16Array.from(tets)
    this.lambda = new Float32Array(lengths.length + tets.length / 4)
    // Boundary faces follow the same face diagonals as the tetrahedra.
    const strides = [3, 3 * N, 3 * N * N]
    let offset = 0
    for (let axis = 0; axis < 3; axis++)
      for (const end of [0, N - 1]) {
        const du = strides[(axis + 1) % 3],
          dv = strides[(axis + 2) % 3]
        for (let y = 0; y < N - 1; y++)
          for (let x = 0; x < N - 1; x++) {
            const a = strides[axis] * end + du * x + dv * y,
              b = a + du,
              c = b + dv,
              d = a + dv
            this.surface.set(end ? [a, b, c, a, c, d] : [a, d, c, a, c, b], offset)
            offset += 6
          }
      }
    this.reset(0.022)
  }
  reset(lift = 0) {
    this.release()
    this.ball.clear()
    this.cells = this.load = undefined
    this.broken = false
    this.p.set(this.rest)
    this.v.fill(0)
    this.time = this.squeeze = 0
    this.skew = 1
    for (let i = 1; i < this.p.length; i += 3) this.p[i] += lift
  }
  prepare(level: number, repeat = false) {
    if (this.broken) this.reset()
    this.release()
    this.load = undefined
    if (!repeat) this.nextSpeed = undefined
    this.squeeze = 0
    const b = this.ball
    const h = this.height() * 0.01
    b.prepare(level, h, Math.max(0.193, h + 0.081))
    if (this.nextSpeed !== undefined) b.setLaunch(this.nextSpeed)
    this.aim(b.aimX, b.aimZ)
  }
  private top() {
    let x = 0,
      z = 0
    for (let a = 0; a < N; a++)
      for (let c = 0; c < N; c++) {
        const i = node(a, N - 1, c)
        x += this.p[i]
        z += this.p[i + 2]
      }
    return { x: x / (N * N), z: z / (N * N) }
  }
  aim(x: number, z: number) {
    const c = this.top(),
      b = this.ball
    const dx = clamp(x - c.x, -0.034, 0.034),
      dz = clamp(z - c.z, -0.034, 0.034)
    b.aim(c.x + dx, c.z + dz)
    b.targetY = this.height() * 0.01
  }
  toss() {
    this.release()
    // Launch from the current pose without teleporting or flattening the gel.
    const kick = Math.min(1.45, Math.sqrt(2 * this.gravity * 0.068))
    if (this.fragments) return this.fragments.nudge(0, kick)
    this.ball.clear()
    this.squeeze = 0
    for (let i = 1; i < this.v.length; i += 3) this.v[i] = Math.min(1.6, this.v[i] + kick)
  }
  press() {
    this.release()
    if (this.fragments) return this.fragments.press(this.height() * 0.01)
    if (this.squeeze > 0) return
    this.startPlane = Math.max(EDGE, this.height() * 0.01)
    this.squeeze = 0.34
  }
  push() {
    this.skew *= -1
    if (this.fragments) return this.fragments.nudge(this.skew * 0.83, 0.19)
    for (let i = 0; i < this.p.length; i += 3) {
      this.v[i] += this.skew * (this.rest[i + 1] / EDGE - 0.26) * 1.54
    }
  }
  poke() {
    if (this.fragments) return this.fragments.nudge(0.28, -1.32, true)
    if (!this.grip) return
    for (let i = 0; i < NODE_COUNT; i++) {
      const s = this.grip.weights[i]
      this.v[i * 3 + 1] -= s * 1.45
      this.v[i * 3] -= s * this.p[i * 3] * 12
      this.v[i * 3 + 2] -= s * this.p[i * 3 + 2] * 12
    }
  }
  get held() {
    return this.fragments?.held ?? !!this.grip
  }
  grab(point: Point) {
    if (this.fragments) return this.fragments.grab(...point)
    const weights = new Float32Array(NODE_COUNT),
      offset = new Float32Array(this.p.length)
    let best = 0
    for (let i = 0; i < this.p.length; i += 3) {
      let d = 0
      for (let k = 0; k < 3; k++) {
        const x = this.p[i + k] - point[k]
        offset[i + k] = x
        d += x * x
      }
      best = Math.max(best, (weights[i / 3] = Math.exp(-d / 0.029 ** 2)))
    }
    if (best < 0.001) return
    for (let j = 0; j < weights.length; j++) weights[j] = Math.max(0, (weights[j] / best - 0.09) / 0.91)
    this.grip = { weights, offset, target: point }
    this.squeeze = 0
  }
  drag(x: number, y: number, z: number) {
    if (this.fragments)
      return this.fragments.drag(clamp(x, -0.15, 0.15), clamp(y, 0, 0.23), clamp(z, -0.15, 0.15))
    if (this.grip) this.grip.target = [clamp(x, -0.095, 0.095), clamp(y, 0, 0.24), clamp(z, -0.095, 0.095)]
  }
  release() {
    this.grip = undefined
    this.fragments?.release()
  }
  private attract(turned: boolean) {
    const { grip: g, p } = this
    if (!g) return
    for (let j = 0; j < g.weights.length; j++) {
      const w = g.weights[j] * 0.16
      if (w <= 0) continue
      const i = turned ? opposite[j] : j * 3
      for (let k = 0; k < 3; k++) {
        const sign = turned && k !== 1 ? -1 : 1
        p[i + k] += w * clamp(sign * (g.target[k] + g.offset[3 * j + k]) - p[i + k], -0.008, 0.008)
      }
    }
  }
  private stretch(alpha: number) {
    const { p, links, lengths, lambda } = this
    for (let k = 0; k < lengths.length; k++) {
      const i = links[2 * k],
        j = links[2 * k + 1]
      const dx = p[i] - p[j],
        dy = p[i + 1] - p[j + 1],
        dz = p[i + 2] - p[j + 2]
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz + 1e-16)
      const dl = (lengths[k] - d - alpha * lambda[k]) / (2 + alpha)
      lambda[k] += dl
      const a = dl / d
      p[i] += a * dx
      p[i + 1] += a * dy
      p[i + 2] += a * dz
      p[j] -= a * dx
      p[j + 1] -= a * dy
      p[j + 2] -= a * dz
    }
  }
  // Signed tetrahedron volume, scaled to a length. This constraint resists
  // both compression and inversion while the distance links allow shear.
  private volume(alpha: number) {
    const { p, tets: t, lengths, lambda } = this,
      scale = 1 / (SPACING * SPACING)
    for (let j = 0; j < t.length; j += 4) {
      const a = t[j],
        b = t[j + 1],
        c = t[j + 2],
        d = t[j + 3],
        k = lengths.length + j / 4
      const bx = p[b] - p[a],
        by = p[b + 1] - p[a + 1],
        bz = p[b + 2] - p[a + 2]
      const cx = p[c] - p[a],
        cy = p[c + 1] - p[a + 1],
        cz = p[c + 2] - p[a + 2]
      const dx = p[d] - p[a],
        dy = p[d + 1] - p[a + 1],
        dz = p[d + 2] - p[a + 2]
      const ux = (cy * dz - cz * dy) * scale,
        uy = (cz * dx - cx * dz) * scale,
        uz = (cx * dy - cy * dx) * scale
      const vx = (dy * bz - dz * by) * scale,
        vy = (dz * bx - dx * bz) * scale,
        vz = (dx * by - dy * bx) * scale
      const wx = (by * cz - bz * cy) * scale,
        wy = (bz * cx - bx * cz) * scale,
        wz = (bx * cy - by * cx) * scale
      const ax = -ux - vx - wx,
        ay = -uy - vy - wy,
        az = -uz - vz - wz
      const norm =
        ax * ax +
        ay * ay +
        az * az +
        ux * ux +
        uy * uy +
        uz * uz +
        vx * vx +
        vy * vy +
        vz * vz +
        wx * wx +
        wy * wy +
        wz * wz
      const dl = (SPACING - bx * ux - by * uy - bz * uz - alpha * lambda[k]) / (norm + alpha)
      lambda[k] += dl
      p[a] += dl * ax
      p[a + 1] += dl * ay
      p[a + 2] += dl * az
      p[b] += dl * ux
      p[b + 1] += dl * uy
      p[b + 2] += dl * uz
      p[c] += dl * vx
      p[c + 1] += dl * vy
      p[c + 2] += dl * vz
      p[d] += dl * wx
      p[d + 1] += dl * wy
      p[d + 2] += dl * wz
    }
  }
  // Project a single bulk-volume constraint on the closed outer mesh.
  // The sum of a dot ((b-a) cross (c-a)) is six times the signed volume.
  // Its gradient at each vertex is the sum of adjacent face normals.
  private preserveVolume(hold: boolean) {
    const { p, surface: t, normal: n } = this
    n.fill(0)
    let total = 0
    for (let j = 0; j < t.length; j += 3) {
      const a = t[j],
        b = t[j + 1],
        c = t[j + 2]
      const x = p[b] - p[a],
        y = p[b + 1] - p[a + 1],
        z = p[b + 2] - p[a + 2]
      const u = p[c] - p[a],
        v = p[c + 1] - p[a + 1],
        w = p[c + 2] - p[a + 2]
      const dx = y * w - z * v,
        dy = z * u - x * w,
        dz = x * v - y * u
      total += p[a] * dx + p[a + 1] * dy + p[a + 2] * dz
      n[a] += dx
      n[b] += dx
      n[c] += dx
      n[a + 1] += dy
      n[b + 1] += dy
      n[c + 1] += dy
      n[a + 2] += dz
      n[b + 2] += dz
      n[c + 2] += dz
    }
    const error = 6 * EDGE ** 3 - total
    // Don't count displacement through the plate or the pressing surface.
    let denom = 0
    for (let i = 0; i < n.length; i += 3) {
      if ((p[i + 1] <= 0 && n[i + 1] * error < 0) || (hold && p[i + 1] > this.platen && n[i + 1] * error > 0))
        n[i + 1] = 0
      denom += n[i] * n[i] + n[i + 1] * n[i + 1] + n[i + 2] * n[i + 2]
    }
    const multiplier = error / (denom + 1e-9)
    for (let i = 0; i < p.length; i++) p[i] += clamp(n[i] * multiplier, -0.0045, 0.0045)
  }
  private projectBounds(hold: boolean) {
    const p = this.p
    for (let i = 0; i < p.length; i += 3) {
      const r2 = p[i] * p[i] + p[i + 2] * p[i + 2]
      if (r2 > 0.154 ** 2) {
        const f = 0.154 / Math.sqrt(r2)
        p[i] *= f
        p[i + 2] *= f
      }
      if (p[i + 1] < 0) p[i + 1] = 0
      if (hold && p[i + 1] > this.platen) p[i + 1] -= 0.17 * Math.min(p[i + 1] - this.platen, 0.008)
    }
  }
  // Closest-point triangle contact distributes a sphere correction over
  // three nodes. This also catches the smallest ball between grid nodes.
  private contact(measure: boolean) {
    const { p, ball: b, triangle: t, near, center, weights: w, surface: f } = this
    const inv = 1 / (NODE_COUNT * b.mass),
      r = b.r
    let closest = r,
      closing = 0,
      contactY = 0,
      face = -1
    const bary = measure ? new Vector3() : undefined
    for (let k = 0; k < f.length; k += 3) {
      const i = f[k],
        j = f[k + 1],
        l = f[k + 2]
      if (
        Math.max(p[i + 1], p[j + 1], p[l + 1]) < b.y - r ||
        Math.min(p[i + 1], p[j + 1], p[l + 1]) > b.y + r ||
        Math.max(p[i], p[j], p[l]) < b.x - r ||
        Math.min(p[i], p[j], p[l]) > b.x + r ||
        Math.max(p[i + 2], p[j + 2], p[l + 2]) < b.z - r ||
        Math.min(p[i + 2], p[j + 2], p[l + 2]) > b.z + r
      )
        continue
      t.a.fromArray(p, i)
      t.b.fromArray(p, j)
      t.c.fromArray(p, l)
      center.set(b.x, b.y, b.z)
      t.closestPointToPoint(center, near)
      const d2 = center.distanceToSquared(near)
      if (!(d2 < r * r) || !t.getBarycoord(near, w)) continue
      const dist = Math.sqrt(d2)
      if (dist < 1e-9) t.getNormal(center)
      else center.sub(near).divideScalar(dist)
      if (measure && dist < closest) {
        // The same material point on the previous surface, sampled with
        // the current barycentric weights. Use mean velocities over the
        // same substep so common gravitational acceleration cancels out.
        const last = this.previous
        const dx = (near.x - last[i] * w.x - last[j] * w.y - last[l] * w.z) / GEL_DT - b.vx
        const dy =
          (near.y - last[i + 1] * w.x - last[j + 1] * w.y - last[l + 1] * w.z) / GEL_DT -
          (b.vy + 0.5 * this.gravity * GEL_DT)
        const dz = (near.z - last[i + 2] * w.x - last[j + 2] * w.y - last[l + 2] * w.z) / GEL_DT - b.vz
        closing = Math.max(0, dx * center.x + dy * center.y + dz * center.z)
        closest = dist
        contactY = near.y
        face = k
        bary!.copy(w)
      }
      if (measure) continue
      const delta = (r - dist) / (inv + w.lengthSq())
      center.multiplyScalar(delta)
      b.x += center.x * inv
      b.y += center.y * inv
      b.z += center.z * inv
      p[i] -= center.x * w.x
      p[i + 1] -= center.y * w.x
      p[i + 2] -= center.z * w.x
      p[j] -= center.x * w.y
      p[j + 1] -= center.y * w.y
      p[j + 2] -= center.z * w.y
      p[l] -= center.x * w.z
      p[l + 1] -= center.y * w.z
      p[l + 2] -= center.z * w.z
    }
    if (measure && closest < r) {
      b.touch(contactY, closing)
      if (b.energy >= this.threshold && face >= 0) {
        // Map the actual closest point back to the original material. A
        // translated or tilted gel must not fracture at the world-space aim.
        t.a.fromArray(this.rest, f[face])
        t.b.fromArray(this.rest, f[face + 1])
        t.c.fromArray(this.rest, f[face + 2])
        const point = t.a
          .clone()
          .multiplyScalar(bary!.x)
          .addScaledVector(t.b, bary!.y)
          .addScaledVector(t.c, bary!.z)
        this.load = {
          point,
          inward: t.getNormal(new Vector3()).negate(),
          radius: r,
          ratio: b.energy / this.threshold
        }
      }
    }
  }
  private solve(alpha: number, hold: boolean, turned: boolean) {
    this.lambda.fill(0)
    for (let k = 0; k < 3; k++) {
      this.attract(turned)
      this.stretch(alpha)
      this.volume(0.32 + alpha * 0.085)
      if (this.ball.hit) this.contact(false)
      this.projectBounds(hold)
    }
    this.preserveVolume(hold)
    if (this.ball.hit) this.contact(false)
    this.projectBounds(false)
  }
  // XPBD sweeps and a tetrahedral mesh diagonal otherwise give the block
  // a preferred direction. Average two conjugate solves of the *same*
  // predicted positions. No centre constraint or velocity clamp is applied
  // to off-axis impacts. On a symmetric state the second input is identical.
  private project(alpha: number, hold: boolean) {
    const { p, turnedP, first, ball: b } = this
    const x = b.x,
      y = b.y,
      z = b.z
    let identical = !this.grip && (!b.hit || (x === 0 && z === 0))
    for (let i = 0; i < p.length; i += 3) {
      const j = opposite[i / 3]
      turnedP[i] = -p[j]
      turnedP[i + 1] = p[j + 1]
      turnedP[i + 2] = -p[j + 2]
      if (identical && (turnedP[i] !== p[i] || turnedP[i + 1] !== p[i + 1] || turnedP[i + 2] !== p[i + 2]))
        identical = false
    }
    this.solve(alpha, hold, false)
    first.set(p)
    const fx = b.x,
      fy = b.y,
      fz = b.z
    if (!identical) {
      p.set(turnedP)
      b.x = -x
      b.y = y
      b.z = -z
      this.solve(alpha, hold, true)
    }
    if (b.hit) {
      b.x = (fx - b.x) / 2
      b.y = (fy + b.y) / 2
      b.z = (fz - b.z) / 2
    } else {
      b.x = x
      b.y = y
      b.z = z
    }
    turnedP.set(p)
    for (let i = 0; i < p.length; i += 3) {
      const j = opposite[i / 3]
      p[i] = (first[i] - turnedP[j]) * 0.5
      p[i + 1] = (first[i + 1] + turnedP[j + 1]) * 0.5
      p[i + 2] = (first[i + 2] - turnedP[j + 2]) * 0.5
    }
  }
  // Account only for constraint displacement. In free flight the values
  // from SteelBall.advance are already the exact constant-g solution.
  private finishBall(b: SteelBall, x: number, y: number, z: number) {
    const dt = GEL_DT,
      g = this.gravity
    b.vx += (b.x - (x + b.vx * dt)) / dt
    b.vy += (b.y - (y + (b.vy + 0.5 * g * dt) * dt)) / dt
    b.vz += (b.z - (z + b.vz * dt)) / dt
    const r = Math.hypot(b.x, b.z),
      edge = 0.153 - b.r
    if (r > edge) {
      const nx = b.x / r,
        nz = b.z / r
      const outward = Math.max(0, b.vx * nx + b.vz * nz)
      b.x = nx * edge
      b.z = nz * edge
      b.vx -= 1.26 * outward * nx
      b.vz -= 1.26 * outward * nz
    }
    if (b.y > b.r) return
    if (!b.hit) b.land()
    // Solve the crossing of the base inside the step. A resting contact
    // must not convert a gravity increment into a new bounce.
    const h = Math.max(0, y - b.r)
    const u = b.vy + g * dt
    const incoming = Math.sqrt(u * u + 2 * g * h)
    const t = clamp((2 * h) / Math.max(1e-12, incoming - u), 0, dt)
    const rest = dt - t
    const out = h > 1e-7 && incoming > 0.14 ? 0.24 * incoming : 0
    b.y = b.r + Math.max(0, rest * (out - 0.5 * g * rest))
    b.vy = b.y > b.r ? out - g * rest : 0
    const slip = Math.hypot(b.vx, b.vz)
    const friction = Math.max(0, 1 - (0.16 * (incoming + out + g * rest)) / Math.max(slip, 1e-10))
    b.vx *= friction
    b.vz *= friction
  }
  step() {
    const dt = GEL_DT,
      { p, v, previous, gravity } = this
    const b = this.ball,
      x0 = b.x,
      y0 = b.y,
      z0 = b.z
    if (b.aiming) this.aim(b.aimX, b.aimZ)
    // Abruptly stiffening a compressed lattice can turn a dial change
    // into a launch impulse. Limit changes to two points per tick
    // (at most 209 ms across the dial). Initial conditions apply at once.
    this.stiffness =
      this.time === 0 ? this.firmness : this.stiffness + clamp(this.firmness - this.stiffness, -2, 2)
    if (b.active) b.advance(dt, gravity)
    if (this.fragments) {
      const start = this.fragments.step(b, dt, gravity, this.stiffness, this.damping)
      if (b.active) this.finishBall(b, start.x, start.y, start.z)
      this.time += dt
      return
    }
    const alpha = 32 * Math.exp(-0.042 * this.stiffness)
    previous.set(p)
    let mx = 0,
      my = 0,
      mz = 0
    for (let i = 0; i < p.length; i += 3) {
      mx += v[i]
      my += v[i + 1]
      mz += v[i + 2]
      p[i] += v[i] * dt
      p[i + 1] += (v[i + 1] - 0.5 * dt * gravity) * dt
      p[i + 2] += v[i + 2] * dt
    }
    const hold = this.squeeze > 0
    this.squeeze = Math.max(0, this.squeeze - dt)
    // A pressing tool travels down, holds, then withdraws. It must not
    // vanish while a stiff body is still fully compressed.
    if (hold) this.platen = pressHeight(this.squeeze, this.startPlane, 0.046)
    // First predict the free surface under all its other constraints.
    // Repeat only the first contact substep with the sphere coupled.
    // The probe cannot see displacements caused by the impact itself.
    const probing = b.active && !b.hit
    if (probing) this.predicted.set(p)
    this.project(alpha, hold)
    if (probing) {
      this.contact(true)
      if (b.hit) {
        p.set(this.predicted)
        this.project(alpha, hold)
      }
    }
    // Internal damping acts relative to the mean velocity so it does not
    // slow free fall. Coulomb-like sliding loss is confined to contact.
    const drag = Math.exp(-this.damping * dt),
      mean = (1 - drag) / NODE_COUNT
    mx *= mean
    my = (my - 0.5 * gravity * dt * NODE_COUNT) * mean - 0.5 * gravity * dt
    mz *= mean
    for (let i = 0; i < p.length; i += 3) {
      const ground = p[i + 1] === 0,
        friction = ground ? 0.52 : 1
      v[i] = clamp((((p[i] - previous[i]) * drag) / dt + mx) * friction, -2.8, 2.8)
      v[i + 1] = ground
        ? Math.max(0, -v[i + 1] * 0.05)
        : clamp(((p[i + 1] - previous[i + 1]) * drag) / dt + my, -5, 5)
      v[i + 2] = clamp((((p[i + 2] - previous[i + 2]) * drag) / dt + mz) * friction, -2.8, 2.8)
    }
    if (b.active) {
      this.finishBall(b, x0, y0, z0)
      // Trigger only after a real surface hit and a short compression
      // interval. Changing hardness afterwards cannot undo a fracture.
      if (this.load && b.hit && b.sinceHit >= 2 * dt) {
        this.release()
        const tension = tensileField(this.rest, p, this.links)
        this.cells = new Fragments(EDGE, { ...this.load, tension })
        this.cells.split(p, v, N)
        this.load = undefined
        this.broken = true
      }
    }
    this.time += dt
  }
  // Root mean square axial strain on structural and shear links.
  strain() {
    if (this.fragments) return this.fragments.strain()
    const { p, links: l, lengths: r } = this
    let s = 0
    for (let k = 0; k < r.length; k++) {
      const a = l[2 * k],
        b = l[2 * k + 1]
      const dx = p[a] - p[b],
        dy = p[a + 1] - p[b + 1],
        dz = p[a + 2] - p[b + 2]
      s += (Math.sqrt(dx * dx + dy * dy + dz * dz) / r[k] - 1) ** 2
    }
    return 100 * Math.sqrt(s / r.length)
  }
  height() {
    const p = this.fragments?.p ?? this.p
    let y = 0
    for (let i = 1; i < p.length; i += 3) y = Math.max(y, p[i])
    return y * 100
  }
}
