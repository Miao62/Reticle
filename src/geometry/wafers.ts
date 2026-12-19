import { Builder, TAU, unit } from './primitives.ts'
import { sapphire } from '../optics/constants.ts'

/** Round the entire perimeter, including the flat and notch. The two cap fans
 * use the same perimeter as the last bevel stations, with a hard finish ID. */
export function wafer(
  isSapphire = false,
  dimensions: { radius: number; thickness: number; flat: number; lip?: number } = sapphire
) {
  const b = new Builder()
  const radius = isSapphire ? dimensions.radius : 150,
    h = (isSapphire ? dimensions.thickness : 0.775) * 0.5
  const lip = isSapphire ? (dimensions.lip ?? 0.051) : 0.27,
    flatDepth = Math.sqrt(radius ** 2 - (dimensions.flat / 2) ** 2)
  const start = isSapphire ? Math.acos(flatDepth / radius) : 0,
    steps = isSapphire ? 640 : 1536
  const outline: [number, number][] = []
  for (let i = 0; i <= steps; i++) {
    const a = start + ((TAU - 2 * start) * i) / steps
    if (!isSapphire && (i === steps || Math.min(a, TAU - a) < 0.009)) continue
    outline.push([-radius * Math.sin(a), radius * Math.cos(a)])
  }
  if (!isSapphire) {
    for (let i = 0; i < 80; i++) {
      const x = 1.35 - (2.7 * i) / 79
      const d = 1.04 * (0.5 + 0.5 * Math.cos((x * Math.PI) / 1.35))
      outline.push([x, Math.sqrt(radius ** 2 - x ** 2) - d])
    }
  }
  const total = outline.length
  const ring = (r: number, y: number, angle: number, zone: number) => {
    const base = b.zone.length
    for (let j = 0; j < total; j++) {
      const [x, z] = outline[j],
        [x0, z0] = outline[(j + total - 1) % total],
        [x1, z1] = outline[(j + 1) % total]
      const t = unit([x1 - x0, 0, z1 - z0])
      const n = Math.cos(angle),
        m = Math.sin(angle)
      b.vertex([x - r * t[2], y, z + r * t[0]], [n * t[2], m, -n * t[0]], t, zone, [x, z])
    }
    return base
  }
  let prev = -1
  for (const s of [-1, 1]) {
    for (let i = 0; i <= 8; i++) {
      const a = ((i / 8 + (s < 0 ? -1 : 0)) * Math.PI) / 2
      const f = ring(lip * (1 - Math.cos(a)), s * (h - lip) + lip * Math.sin(a), a, 1)
      if (prev >= 0)
        for (let j = 0; j < total; j++) {
          const k = (j + 1) % total
          b.quad(prev + j, f + j, f + k, prev + k)
        }
      prev = f
    }
    const cap = ring(lip, s * h, (s * Math.PI) / 2, s > 0 ? 0 : 2)
    const center = b.vertex([0, s * h, 0], [0, s, 0], [1, 0, 0], s > 0 ? 0 : 2)
    for (let j = 0; j < total; j++) {
      const k = (j + 1) % total
      b.faces.push(center, cap + (s > 0 ? k : j), cap + (s > 0 ? j : k))
    }
  }
  return b.build()
}
