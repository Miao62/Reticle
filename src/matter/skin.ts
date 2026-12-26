import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { Gel, N, EDGE, SPACING, node } from './gel'

export function roundedSkin() {
  const src = new RoundedBoxGeometry(EDGE, EDGE, EDGE, 11, 0.018)
  // Slightly convex moulded faces. This rest skin is embedded once;
  // subsequent deformation comes entirely from the simulated lattice.
  const position = src.getAttribute('position')
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i),
      y = position.getY(i),
      z = position.getZ(i)
    const r = Math.sqrt(x * x + y * y + z * z)
    const scale = 0.91 + (0.09 * EDGE) / (2 * r)
    position.setXYZ(i, x * scale, y * scale, z * scale)
  }
  src.translate(0, EDGE * 0.5, 0)
  src.deleteAttribute('normal')
  src.deleteAttribute('uv')
  const g = mergeVertices(src, 1e-6)
  src.dispose()
  return g
}
// Cubic B-spline interpolation with a linear ghost cell at each end. An
// affine deformation of the lattice reproduces that same map on the skin.
function weights(x: number) {
  const bin = Math.min(N - 2, Math.max(0, Math.floor(x))),
    t = x - bin
  const a = (1 - t) ** 3 / 6,
    b = (3 * t ** 3 - 6 * t * t + 4) / 6,
    c = (-3 * t ** 3 + 3 * t * t + 3 * t + 1) / 6,
    d = t ** 3 / 6
  const w = new Float64Array(N)
  w[bin] = b
  w[bin + 1] = c
  if (bin === 0) {
    w[0] += 2 * a
    w[1] -= a
  } else w[bin - 1] += a
  if (bin === N - 2) {
    w[N - 1] += 2 * d
    w[N - 2] -= d
  } else w[bin + 2] += d
  return w
}
export class Skin {
  private indices: Uint16Array
  private ratios: Float32Array
  private offsets: Uint32Array
  private attr: T.BufferAttribute
  constructor(
    readonly geometry: T.BufferGeometry,
    private surface = true
  ) {
    const a = (this.attr = geometry.getAttribute('position') as T.BufferAttribute)
    a.setUsage(T.DynamicDrawUsage)
    const ids: number[] = [],
      ratios: number[] = []
    this.offsets = new Uint32Array(a.count + 1)
    for (let i = 0; i < a.count; i++) {
      const wx = weights((a.getX(i) + EDGE / 2) / SPACING)
      const wy = weights(a.getY(i) / SPACING)
      const wz = weights((a.getZ(i) + EDGE / 2) / SPACING)
      this.offsets[i] = ids.length
      for (let z = 0; z < N; z++)
        for (let y = 0; y < N; y++)
          for (let x = 0; x < N; x++) {
            const w = wx[x] * wy[y] * wz[z]
            if (Math.abs(w) > 1e-9) {
              ids.push(node(x, y, z))
              ratios.push(w * 100)
            }
          }
    }
    this.offsets[a.count] = ids.length
    this.indices = Uint16Array.from(ids)
    this.ratios = Float32Array.from(ratios)
  }
  update(gel: Gel) {
    const { indices, ratios, attr: a, offsets } = this,
      p = gel.p
    for (let i = 0; i < a.count; i++) {
      let x = 0,
        y = 0,
        z = 0
      for (let k = offsets[i]; k < offsets[i + 1]; k++) {
        const j = indices[k],
          w = ratios[k]
        x += w * p[j]
        y += w * p[j + 1]
        z += w * p[j + 2]
      }
      a.setXYZ(i, x, Math.max(0.016, y), z)
    }
    a.needsUpdate = true
    if (this.surface) {
      this.geometry.computeVertexNormals()
      this.geometry.computeBoundingSphere()
    }
  }
}
