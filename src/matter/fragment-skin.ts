import * as T from 'three'
import type { Fragments } from './fragments'

// Each piece is a small closed polyhedron. During the two subdivision
// passes keep a local row per vertex, one column per original corner.
// This avoids thousands of temporary Maps on the impact frame. Compress
// to a sparse linear map once, then update only the moving positions.
function bevel(input: Float64Array, stride: number, polys: number[][]) {
  const v = input.length / stride,
    f = polys.length
  const edges = new Uint16Array(v * v)
  const degree = new Uint16Array(v)
  // Euler's relation for these convex pieces: E=V+F-2.
  const rows = new Float64Array((2 * (v + f) - 2) * stride)
  const faces: number[][] = []
  let edge = v + f
  const key = (a: number, b: number) => Math.max(a, b) * v + Math.min(a, b)
  for (let i = 0; i < f; i++) {
    const face = polys[i],
      center = (v + i) * stride
    for (const a of face) {
      for (let j = 0; j < stride; j++) rows[center + j] += input[a * stride + j] / face.length
    }
    for (let k = 0; k < face.length; k++) {
      const a = face[k],
        b = face[(k + 1) % face.length],
        keyAB = key(a, b)
      degree[a]++
      let e = edges[keyAB]
      if (!e) {
        edges[keyAB] = e = edge++
        for (let j = 0; j < stride; j++)
          rows[e * stride + j] = 0.32 * (input[a * stride + j] + input[b * stride + j])
      }
      for (let j = 0; j < stride; j++) {
        rows[a * stride + j] += input[b * stride + j]
        rows[e * stride + j] += 0.18 * rows[center + j]
      }
    }
    for (let k = 0; k < face.length; k++) {
      const a = face[k],
        b = face[(k + 1) % face.length],
        c = face[(k + face.length - 1) % face.length]
      faces.push([a, edges[key(a, b)], v + i, edges[key(c, a)]])
    }
  }
  for (let i = 0; i < v; i++) {
    for (let j = i * stride; j < (i + 1) * stride; j++)
      rows[j] = 0.72 * input[j] + (0.28 * rows[j]) / degree[i]
  }
  return { rows, polys: faces }
}
export class FragmentSkin {
  readonly geometry = new T.BufferGeometry()
  private positions!: T.BufferAttribute
  private normals!: T.BufferAttribute
  private ids!: Uint16Array
  private factors!: Float32Array
  private offsets!: Uint32Array
  readonly pieces: Fragments
  constructor(f: Fragments) {
    this.pieces = f
    const indices: number[] = [],
      ids: number[] = [],
      factors: number[] = [],
      offsets: number[] = []
    for (const part of f.pieces) {
      const stride = part.cell.vertices.length
      const initial = new Float64Array(stride * stride)
      for (let i = 0; i < stride; i++) initial[i * stride + i] = 1
      const once = bevel(initial, stride, part.cell.faces)
      const { rows, polys } = bevel(once.rows, stride, once.polys)
      const base = offsets.length
      for (const [a, b, c, d] of polys)
        indices.push(base + a, base + b, base + c, base + a, base + c, base + d)
      for (let j = 0; j < rows.length; j += stride) {
        offsets.push(ids.length)
        for (let i = 0; i < stride; i++) {
          if (rows[j + i] === 0) continue
          ids.push(part.start + 3 + i * 3)
          factors.push(rows[j + i] * 100)
        }
      }
    }
    this.positions = new T.BufferAttribute(new Float32Array(offsets.length * 3), 3).setUsage(
      T.DynamicDrawUsage
    )
    this.geometry.setAttribute('position', this.positions)
    this.normals = new T.BufferAttribute(new Float32Array(offsets.length * 3), 3).setUsage(T.DynamicDrawUsage)
    this.geometry.setAttribute('normal', this.normals)
    this.geometry.setIndex(indices)
    this.ids = Uint16Array.from(ids)
    this.factors = Float32Array.from(factors)
    this.offsets = Uint32Array.from([...offsets, ids.length])
  }
  // This skin is always a packed, indexed triangle mesh. Accumulate the
  // same area-weighted normals as BufferGeometry directly into its dynamic
  // buffer. Avoid attribute accessors in the per-frame triangle loop.
  private updateNormals() {
    const p = this.positions.array
    const indices = this.geometry.index!.array
    const n = this.normals.array
    n.fill(0)
    for (let i = 0; i < indices.length; i += 3) {
      const a = indices[i] * 3,
        b = indices[i + 1] * 3,
        c = indices[i + 2] * 3
      const ux = p[c] - p[b],
        uy = p[c + 1] - p[b + 1],
        uz = p[c + 2] - p[b + 2]
      const vx = p[a] - p[b],
        vy = p[a + 1] - p[b + 1],
        vz = p[a + 2] - p[b + 2]
      const x = uy * vz - uz * vy,
        y = uz * vx - ux * vz,
        z = ux * vy - uy * vx
      for (let j = i; j < i + 3; j++) {
        const v = indices[j] * 3
        n[v] += x
        n[v + 1] += y
        n[v + 2] += z
      }
    }
    for (let i = 0; i < n.length; i += 3) {
      const x = n[i],
        y = n[i + 1],
        z = n[i + 2]
      const scale = 1 / (Math.sqrt(x * x + y * y + z * z) || 1)
      n[i] *= scale
      n[i + 1] *= scale
      n[i + 2] *= scale
    }
    this.normals.needsUpdate = true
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
    this.updateNormals()
    this.geometry.computeBoundingSphere()
  }
}
