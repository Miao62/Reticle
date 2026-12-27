import { Vector3 } from 'three'

// Cell coordinates are in the unloaded material, measured in metres.
// No cuts or sites exist before the steel ball makes contact.
export type Cell = { vertices: Vector3[]; faces: number[][]; volume: number; center: Vector3 }
type Strain = { at: Vector3; axis: Vector3; weight: number }
export type ImpactLoad = {
  point: Vector3
  inward: Vector3
  radius: number
  ratio: number
  tension: Strain[]
}

export function tensileField(rest: Float32Array, p: Float32Array, links: Uint16Array) {
  const tension: Strain[] = []
  for (let k = 0; k < links.length; k += 2) {
    const i = links[k],
      j = links[k + 1]
    const x = rest[j] - rest[i],
      y = rest[j + 1] - rest[i + 1],
      z = rest[j + 2] - rest[i + 2]
    const d2 = x * x + y * y + z * z
    const stretch =
      Math.sqrt(((p[i] - p[j]) ** 2 + (p[i + 1] - p[j + 1]) ** 2 + (p[i + 2] - p[j + 2]) ** 2) / d2) - 1
    if (stretch <= 0.01) continue
    tension.push({
      at: new Vector3().fromArray(rest, i).lerp(new Vector3().fromArray(rest, j), 0.5),
      axis: new Vector3(x, y, z).normalize(),
      weight: Math.min(1, stretch) ** 2
    })
  }
  return tension
}

const mean = (points: Vector3[]) =>
  points.reduce((c, p) => c.add(p), new Vector3()).divideScalar(points.length)

function cap(points: Vector3[], normal: Vector3) {
  const c = mean(points)
  const x = new Vector3().subVectors(points[0], c).normalize()
  const y = new Vector3().crossVectors(normal, x).normalize()
  const angle = (p: Vector3) => Math.atan2(p.dot(y) - c.dot(y), p.dot(x) - c.dot(x))
  return points.sort((a, b) => angle(a) - angle(b))
}

function solid(hull: Vector3[][]): Cell {
  // Each cut computes its two children together. Adjacent faces use
  // the same vertex objects, so no epsilon welding is needed here.
  const vertices = Array.from(new Set(hull.flat()))
  const faces = hull.map((f) => f.map((v) => vertices.indexOf(v)))
  const inside = mean(vertices),
    center = new Vector3()
  const u = new Vector3(),
    v = new Vector3(),
    w = new Vector3()
  let volume = 0
  for (const face of hull) {
    const a = face[0]
    u.subVectors(a, inside)
    for (let i = 2; i < face.length; i++) {
      const b = face[i - 1],
        c = face[i]
      const dv = u.dot(v.subVectors(b, inside).cross(w.subVectors(c, inside))) / 6
      center.addScaledVector(inside, dv).addScaledVector(a, dv).addScaledVector(b, dv).addScaledVector(c, dv)
      volume += dv
    }
  }
  center.multiplyScalar(0.25 / volume)
  return { vertices, faces, volume, center }
}

function cube(edge: number) {
  const v: Vector3[] = []
  for (const x of [-0.5, 0.5])
    for (const y of [0, 1]) for (const z of [-0.5, 0.5]) v.push(new Vector3(x, y, z).multiplyScalar(edge))
  const faces: Vector3[][] = []
  for (const axis of [0, 1, 2])
    for (const side of [-1, 1]) {
      const n = new Vector3().setComponent(axis, side)
      faces.push(
        cap(
          v.filter((p) => side * (p.getComponent(axis) - (axis === 1 ? 0.5 * edge : 0)) > 0),
          n
        )
      )
    }
  return solid(faces)
}

function cleave(cell: Cell, n: Vector3, offset: number, minimum: number) {
  const positive: Vector3[][] = [],
    negative: Vector3[][] = []
  const verts = cell.vertices,
    signed = verts.map((p) => n.dot(p) - offset)
  // Avoid crack tips exactly on a vertex, which make thin triangles and
  // ill-conditioned spring lengths. Another orientation is tried instead.
  if (signed.some((d) => Math.abs(d) < minimum * 0.035)) return
  const seam = new Map<number, Vector3>()
  for (const f of cell.faces) {
    let a = f[f.length - 1]
    const front: Vector3[] = [],
      back: Vector3[] = []
    for (const b of f) {
      const u = signed[a],
        v = signed[b]
      if (u > 0 !== v > 0) {
        const id = Math.min(a, b) * verts.length + Math.max(a, b)
        let p = seam.get(id)
        if (!p) {
          p = verts[a].clone().lerp(verts[b], u / (u - v))
          seam.set(id, p)
        }
        front.push(p)
        back.push(p)
      }
      if (v > 0) front.push(verts[b])
      else back.push(verts[b])
      a = b
    }
    if (front.length >= 3) positive.push(front)
    if (back.length >= 3) negative.push(back)
  }
  if (seam.size < 3) return
  const joint = cap([...seam.values()], n)
  negative.push(joint)
  positive.push([...joint].reverse())
  const a = solid(negative),
    b = solid(positive)
  const volume = Math.min(a.volume, b.volume)
  if (!(volume > minimum ** 3 && volume > 0.09 * cell.volume)) return
  const cross = new Vector3()
  let area = 0
  for (let i = 0; i < joint.length; i++)
    area += cross.crossVectors(joint[i], joint[(i + 1) % joint.length]).dot(n) * 0.5
  if (!(area > 0 && volume / area > minimum * 0.6)) return
  return { a, b, area }
}

// Weight the measured tensile tensor by a compact neighbourhood of a
// candidate crack. The leading opening direction sets its plane normal.
// A small deterministic material variation breaks ties between directions
// in a symmetric cube. It never chooses a count or imparts any velocity.
function candidate(cell: Cell, edge: number, load: ImpactLoad, depth: number, id: number) {
  const size = Math.cbrt(cell.volume)
  const { point, inward, radius, tension } = load
  const bias = cell.center.distanceTo(point)
  const scale = radius + 0.59 * size
  const atten = 1 / (1 + (bias / scale) ** 2)
  const focus = cell.center.clone().lerp(point, Math.min(0.78, (size * 0.35) / Math.max(bias, 1e-9)))
  const peak = new Vector3()
  let xx = 0,
    xy = 0,
    xz = 0,
    yy = 0,
    yz = 0,
    zz = 0,
    sum = 0
  for (const { at, axis, weight } of tension) {
    const w = weight / (1 + at.distanceToSquared(focus) / (0.68 * size) ** 2) ** 3
    sum += w
    peak.addScaledVector(at, w)
    xx += w * axis.x * axis.x
    xy += w * axis.x * axis.y
    xz += w * axis.x * axis.z
    yy += w * axis.y * axis.y
    yz += w * axis.y * axis.z
    zz += w * axis.z * axis.z
  }
  const concentration = sum / (sum + 0.33 * (size / edge) ** 3)
  if (sum > 0) focus.lerp(peak.divideScalar(sum), 0.54 * concentration)
  const score = (size / edge) ** 2.35 * (0.032 + atten ** 2 + 0.56 * concentration)
  const tensor = (p: Vector3) =>
    new Vector3(
      xx * p.x + xy * p.y + xz * p.z,
      xy * p.x + yy * p.y + yz * p.z,
      xz * p.x + yz * p.y + zz * p.z
    )
  let state = Math.imul(id, 0x85ebca6b) ^ 0xdecaf
  const grain = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 2147483648 - 1
  // Near the load the first crack opens across the contact patch. Later
  // branches favour elongated pieces and the local direction of tension.
  const split = () => {
    for (let trial = 0; trial < 8; trial++) {
      const normal = new Vector3(grain(), grain(), grain()).normalize()
      const span = new Vector3()
      if (depth === 0) {
        const radial = point.clone().sub(cell.center)
        radial.addScaledVector(inward, -radial.dot(inward))
        normal.addScaledVector(inward, -normal.dot(inward))
        if (normal.dot(radial) < 0) normal.negate()
        normal.addScaledVector(radial, 1.55 / radius).normalize()
      } else {
        // A second power iteration discourages improbable needles that
        // span the full height of the original cube.
        for (let it = 0; it < 2; it++) {
          span.set(0, 0, 0)
          for (const v of cell.vertices) {
            const delta = v.clone().sub(cell.center)
            span.addScaledVector(delta, delta.dot(normal))
          }
          normal.lerp(span.normalize(), 0.77).normalize()
        }
      }
      if (sum > 0) normal.lerp(tensor(normal).normalize(), (depth ? 0.34 : 0.58) * concentration).normalize()
      if (depth === 0) normal.addScaledVector(inward, 0.09 * grain() - normal.dot(inward)).normalize()
      const mid = normal.dot(cell.center)
      const offset = depth === 0 ? (normal.dot(point) - mid) * 0.9 : (normal.dot(focus) - mid) * 0.55
      const reach = size * (depth === 0 ? 0.33 : 0.18)
      const dist =
        mid + Math.max(-reach, Math.min(reach, offset)) / (1 + trial * 0.75) + grain() * size * 0.066
      const pair = cleave(cell, normal, dist, edge * 0.151)
      if (pair) return pair
    }
  }
  return { cell, split, score, depth }
}

export function fractureCells(edge: number, load: ImpactLoad) {
  const parent = cube(edge)
  if (!(load.ratio >= 1)) return [parent]
  // The initiation threshold pays for a first through-crack. Further
  // growth spends the remaining work on newly opened area and a small
  // process zone per branch. This is a reduced fracture model, not Gc
  // measured for a particular gel. Off-centre loading loses some work
  // through the free sides. The cap protects the realtime solver.
  const offset = load.point.clone().sub(parent.center)
  offset.addScaledVector(load.inward, -offset.dot(load.inward))
  const retained = 1 / (1 + (2.8 * offset.lengthSq()) / edge ** 2)
  let budget = 7.2 * Math.log(load.ratio) * retained * edge ** 2
  const cells: Cell[] = []
  let id = 1
  const queue = [candidate(parent, edge, load, 0, id)]
  while (queue.length && cells.length + queue.length < 42) {
    let best = 0
    for (let i = 1; i < queue.length; i++) if (queue[i].score > queue[best].score) best = i
    const branch = queue.splice(best, 1)[0]
    const zone = edge ** 2 * 0.046
    const cut = branch.depth === 0 || budget > zone ? branch.split() : undefined
    if (!cut || (branch.depth > 0 && cut.area + zone > budget)) {
      cells.push(branch.cell)
      continue
    }
    if (branch.depth > 0) budget -= cut.area + zone
    for (const child of [cut.a, cut.b]) {
      if (child.volume < 2.05 * (edge * 0.151) ** 3) cells.push(child)
      else queue.push(candidate(child, edge, load, branch.depth + 1, ++id))
    }
  }
  for (const branch of queue) cells.push(branch.cell)
  return cells
}
