import * as T from 'three'
import type { Fragments } from './fragments'

// Bake two rounds of bevel subdivision into a sparse linear map. The
// original fracture faces stay closed and keep separate normals across cuts.
type Weights = Map<number, number>
const mix = (a: Weights, b: Weights, f: number): Weights => {
  const w: Weights = new Map()
  for (const [i, k] of a) w.set(i, (1 - f) * k)
  for (const [i, k] of b) w.set(i, (w.get(i) ?? 0) + f * k)
  return w
}
function mean(rows: Weights[], indices: number[]) {
  const w: Weights = new Map()
  for (const id of indices) for (const [i, k] of rows[id]) w.set(i, (w.get(i) ?? 0) + k / indices.length)
  return w
}
function bevel(rows: Weights[], polys: number[][]) {
  const centers = polys.map((f) => mean(rows, f))
  const fan = rows.map(() => [] as number[])
  const edges = new Map<number, { index: number; faces: number[] }>()
  const next = rows.slice().concat(centers)
  const key = (i: number, j: number) => Math.max(i, j) * rows.length + Math.min(i, j)
  for (let i = 0; i < polys.length; i++) {
    const f = polys[i]
    for (let k = 0; k < f.length; k++) {
      const a = f[k],
        b = f[(k + 1) % f.length]
      fan[a].push(b)
      const id = key(a, b)
      let pair = edges.get(id)
      if (!pair) {
        pair = { index: next.length, faces: [] }
        edges.set(id, pair)
        next.push(mix(rows[a], rows[b], 0.5))
      }
      pair.faces.push(i)
    }
  }
  const faces: number[][] = []
  for (let i = 0; i < rows.length; i++) next[i] = mix(rows[i], mean(rows, fan[i]), 0.28)
  for (const edge of edges.values()) next[edge.index] = mix(next[edge.index], mean(centers, edge.faces), 0.36)
  for (let i = 0; i < polys.length; i++) {
    const f = polys[i]
    for (let k = 0; k < f.length; k++) {
      const a = f[k],
        b = f[(k + 1) % f.length],
        c = f[(k + f.length - 1) % f.length]
      faces.push([a, edges.get(key(a, b))!.index, i + rows.length, edges.get(key(c, a))!.index])
    }
  }
  return { rows: next, polys: faces }
}
export class FragmentSkin {
  readonly geometry = new T.BufferGeometry()
  private positions!: T.BufferAttribute
  private ids!: Uint16Array
  private factors!: Float32Array
  private offsets!: Uint32Array
  private builder?: Generator<void, void>
  constructor(f?: Fragments) {
    if (f) this.prepare(f)
  }
  // Warm the static stencils one piece at a time during idle periods.
  // If a cut happens immediately, finish these exact same stencils inline.
  prepare(f: Fragments, until = Infinity) {
    if (this.positions) return true
    this.builder ??= this.build(f)
    do {
      if (this.builder.next().done) {
        this.builder = undefined
        return true
      }
    } while (performance.now() < until)
    return false
  }
  private *build(f: Fragments): Generator<void, void> {
    const indices: number[] = [],
      ids: number[] = [],
      factors: number[] = [],
      offsets: number[] = []
    for (const part of f.pieces) {
      const initial = part.cell.vertices.map((_, i) => new Map([[part.start + 3 + i * 3, 1]]))
      const once = bevel(initial, part.cell.faces)
      const { rows, polys } = bevel(once.rows, once.polys)
      const base = offsets.length
      for (const [a, b, c, d] of polys)
        indices.push(base + a, base + b, base + c, base + a, base + c, base + d)
      for (const row of rows) {
        offsets.push(ids.length)
        for (const [i, w] of row) {
          ids.push(i)
          factors.push(w * 100)
        }
      }
      yield
    }
    this.positions = new T.BufferAttribute(new Float32Array(offsets.length * 3), 3).setUsage(
      T.DynamicDrawUsage
    )
    this.geometry.setAttribute('position', this.positions)
    this.geometry.setIndex(indices)
    this.ids = Uint16Array.from(ids)
    this.factors = Float32Array.from(factors)
    this.offsets = Uint32Array.from([...offsets, ids.length])
  }
  update(p: Float32Array) {
    const { offsets, ids, factors, positions } = this
    for (let i = 0; i < positions.count; i++) {
      let x = 0,
        y = 0,
        z = 0
      for (let k = offsets[i]; k < offsets[i + 1]; k++) {
        const a = ids[k],
          w = factors[k]
        x += p[a] * w
        y += p[a + 1] * w
        z += p[a + 2] * w
      }
      positions.setXYZ(i, x, Math.max(0.008, y), z)
    }
    positions.needsUpdate = true
    this.geometry.computeVertexNormals()
    this.geometry.computeBoundingSphere()
  }
}
