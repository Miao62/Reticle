import { Builder, TAU } from './primitives.ts'
import { sag } from '../optics/bench.ts'
import type { Lens } from '../optics/bench.ts'

/** Two spherical segments or planes joined by a ground cylindrical edge.
 * The normals are analytic, including the pole and apex of the concave face. */
export function optic(l: Lens) {
  const b = new Builder(),
    N = 320,
    rows = 56
  function ring(r: number, y: number, R: number, face: number) {
    const offset = b.zone.length
    for (let j = 0; j < N; j++) {
      const a = (TAU * j) / N,
        x = Math.cos(a),
        z = Math.sin(a)
      const nx = R ? r / R : 0
      b.vertex(
        [r * x, y, r * z],
        face === 0 ? [x, 0, z] : [x * nx * face, face * Math.sqrt(1 - nx * nx), z * nx * face],
        [-z, 0, x],
        face === 0 ? 1 : 0,
        [r * a, y]
      )
    }
    return offset
  }
  function link(a: number, b0: number) {
    for (let j = 0; j < N; j++) {
      const k = (j + 1) % N
      b.quad(a + j, b0 + j, b0 + k, a + k)
    }
  }
  for (const face of [-1, 1]) {
    const R = face === 1 ? l.r1 : l.r2
    const pole = b.vertex([0, (face * l.d) / 2, 0], [0, face, 0], [1, 0, 0])
    let prev = -1
    for (let i = 1; i <= rows; i++) {
      const r = (l.radius * i) / rows
      const curr = ring(r, (face * l.d) / 2 - sag(r, R), R, face)
      if (i === 1) {
        for (let j = 0; j < N; j++) {
          const k = (j + 1) % N
          b.faces.push(pole, curr + (face === 1 ? k : j), curr + (face === 1 ? j : k))
        }
      } else if (face === 1) link(curr, prev)
      else link(prev, curr)
      prev = curr
    }
  }
  link(
    ring(l.radius, -l.d / 2 - sag(l.radius, l.r2), 0, 0),
    ring(l.radius, l.d / 2 - sag(l.radius, l.r1), 0, 0)
  )
  return b.build()
}

/** A struck 999.9 gold medallion. Actual raised rim, fine reeded edge and
 * two concentric terraces, with a shallow rose-engine design in the shader. */
export function medal() {
  const b = new Builder(),
    N = 144 * 12
  const profile = [
    [0, -1.29, 0],
    [12.7, -1.29, 0],
    [13.18, -1.3, 2],
    [13.42, -1.42, 2],
    [13.68, -1.5, 2],
    [14.55, -1.5, 2],
    [14.84, -1.39, 2],
    [15, -1.18, 1],
    [15, 1.18, 1],
    [14.84, 1.39, 2],
    [14.55, 1.5, 2],
    [13.68, 1.5, 2],
    [13.42, 1.42, 2],
    [13.18, 1.3, 2],
    [12.7, 1.29, 0],
    [0, 1.29, 0]
  ]
  return b
    .turn(
      profile.map(([r, y, z]) => [r, y, z]),
      N,
      (a, r, y) => {
        const tooth = (0.5 + 0.5 * Math.cos(144 * a)) ** 1.6
        const radius = r === 15 ? r - 0.134 * tooth : r
        return [radius * Math.cos(a), radius * Math.sin(a)]
      }
    )
    .build()
}
