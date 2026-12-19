import { Builder, circle, TAU, unit } from './primitives.ts'
import type { Station, V3 } from './primitives.ts'
import { spec } from '../optics/constants.ts'

export function flange() {
  // zone 0 bead-blasted, 1 finish-turned, 2 polished lands, 3 bore, 4 grooves.
  const b = new Builder(),
    n = 320
  const holes: [number, number, number][] = []
  for (let i = 0; i < spec.titanium.holes; i++) {
    const a = (i * TAU) / 6
    const x = 12.5 * Math.cos(a),
      z = 12.5 * Math.sin(a)
    holes.push([x, z, 2.56])
    b.turn(
      [
        [2.56, 2.25, 2],
        [2.37, 2.06, 3],
        [2.37, 1.63, 1],
        [1.42, 0.68, 3],
        [1.42, -5.78, 2],
        [1.64, -6]
      ],
      n,
      circle,
      [x, z]
    )
  }
  b.plate(2.25, 1, 15.95, [[0, 0, 9.06], ...holes], 0, n)
  b.plate(-6, -1, 17.56, [[0, 0, 5.98], ...holes.map(([x, z]) => [x, z, 1.64] as V3)], 1, n)
  b.turn(
    [
      [17.56, -6, 2],
      [18, -5.56, 0],
      [18, -3.78, 2],
      [17.82, -3.6, 4],
      [17.82, -3.32, 1],
      [18, -3.14, 0],
      [18, 1.95, 2],
      [17.58, 2.37, 1],
      [16.46, 2.37, 4],
      [16.34, 2.25, 4],
      [16.12, 2.25, 2],
      [16.04, 2.33, 1],
      [15.95, 2.25]
    ],
    n
  )
  b.turn(
    [
      [9.06, 2.25, 2],
      [8.71, 2.6, 0],
      [8.71, 5.57, 2],
      [8.28, 6, 1],
      [6.06, 6, 2],
      [5.6, 5.54, 3],
      [5.6, -5.62, 2],
      [5.98, -6]
    ],
    n
  )
  return b.build()
}
export function platinum() {
  const b = new Builder()
  const p: Station[] = []
  // Comfort-fit barrel, continuous round inside wall, crisp twin polished facets.
  for (let i = 0; i <= 44; i++) {
    const t = -1 + i / 22
    p.push([11 - 0.21 * t * t, 2.53 * t, 0])
  }
  b.turn(p, 384, circle, [0, 0], true)
  const rim: Station[] = [
    [10.79, 2.53, 2],
    [10.67, 2.61, 2],
    [10.75, 2.7, 2],
    [10.56, 3.04, 2],
    [10.3, 3.2, 1],
    [9.05, 3.2, 2],
    [8.83, 3.13, 2],
    [8.64, 2.92]
  ]
  b.turn(rim, 384)
  b.turn(rim.map(([r, y], i) => [r, -y, rim[Math.max(0, i - 1)][2] ?? 2] as Station).reverse(), 384)
  const inside: Station[] = []
  for (let i = 0; i <= 64; i++) {
    const t = 1 - i / 32
    inside.push([8.26 + 0.38 * t * t, 2.92 * t, 1])
  }
  return b.turn(inside, 384, circle, [0, 0], true).build()
}
export function ingot() {
  const b = new Builder(),
    n = 80
  // Quarter-ellipse shoulders with taper, concentric top crown with a 0.035 mm camber.
  const loops: [number, number, number, number][] = []
  for (let j = 0; j <= 20; j++) {
    const a = -Math.PI / 2 + ((j / 20) * Math.PI) / 2
    loops.push([
      20.15 + 0.85 * Math.cos(a),
      10.15 + 0.85 * Math.cos(a),
      -2.65 + 0.85 * Math.sin(a),
      2.5 + 0.85 * Math.cos(a)
    ])
  }
  for (let j = 0; j < 4; j++) {
    const t = (j + 1) / 4
    loops.push([21 - 0.72 * t, 11 - 0.72 * t, -2.65 + 4.46 * t, 3.35 - 0.3 * t])
  }
  for (let j = 1; j <= 32; j++) {
    const a = ((j / 32) * Math.PI) / 2
    loops.push([
      18.63 + 1.65 * Math.cos(a),
      8.63 + 1.65 * Math.cos(a),
      1.81 + 1.655 * Math.sin(a),
      1.4 + 1.65 * Math.cos(a)
    ])
  }
  for (let j = 1; j <= 24; j++) {
    const k = 1 - j / 25
    loops.push([18.63 * k, 8.63 * k, 3.465 + 0.035 * (1 - k * k), 1.4 * k])
  }
  const count = 4 * (n + 1)
  function point(i: number, j: number): V3 {
    const [w, h, y, r] = loops[i]
    const arc = Math.floor(j / (n + 1)),
      t = ((arc + (j % (n + 1)) / n) * Math.PI) / 2
    return [
      (arc === 0 || arc === 3 ? w - r : r - w) + r * Math.cos(t),
      y,
      (arc <= 1 ? h - r : r - h) + r * Math.sin(t)
    ]
  }
  for (let i = 0; i < loops.length; i++) {
    for (let j = 0; j < count; j++) {
      const p = point(i, j),
        a = point(i, (j + count - 1) % count),
        c = point(i, (j + 1) % count)
      const l = point(Math.max(0, i - 1), j),
        u = point(Math.min(loops.length - 1, i + 1), j)
      const t = unit([c[0] - a[0], 0, c[2] - a[2]])
      const normal = unit([
        (u[1] - l[1]) * t[2],
        (u[2] - l[2]) * t[0] - (u[0] - l[0]) * t[2],
        -(u[1] - l[1]) * t[0]
      ])
      b.vertex(p, normal, t, 0, [p[0], p[2]])
      if (i > 0) {
        const k = (j + 1) % count,
          base = i * count
        b.quad(base + j - count, base + j, base + k, base + k - count)
      }
    }
  }
  for (const s of [-1, 1]) {
    const center = b.vertex([0, s * 3.5, 0], [0, s, 0], [1, 0, 0]),
      offset = s > 0 ? (loops.length - 1) * count : 0
    for (let j = 0; j < count; j++) {
      const k = (j + 1) % count
      b.faces.push(center, offset + (s > 0 ? k : j), offset + (s > 0 ? j : k))
    }
  }
  return b.build()
}
export function steel() {
  const b = new Builder()
  // Bend the neutral axis by arc length. Line / R8 fillet / ramp / R8 / line.
  const { radius, theta, mid, flat } = spec.steel,
    L = radius * theta
  function station(s: number): V3 {
    let x = 0,
      y = 0,
      a = 0
    for (const [len, k] of [
      [flat, 0],
      [L, 1 / radius],
      [mid, 0],
      [L, -1 / radius],
      [flat, 0]
    ]) {
      const ds = Math.min(len, s),
        end = a + ds * k
      x += k ? (Math.sin(end) - Math.sin(a)) / k : ds * Math.cos(a)
      y += k ? (Math.cos(a) - Math.cos(end)) / k : ds * Math.sin(a)
      s -= ds
      a = end
      if (s < 1e-7) break
    }
    return [x, y, a]
  }
  const [dx, dy] = station(60)
  const steps = 720
  const profile = [
    [1, -11.72, 0],
    [1, 11.72, 2],
    [0.72, 12, 2],
    [-0.72, 12, 2],
    [-1, 11.72, 0],
    [-1, -11.72, 2],
    [-0.72, -12, 2],
    [0.72, -12, 2]
  ]
  for (let j = 0; j < profile.length; j++) {
    const P = profile[j],
      Q = profile[(j + 1) % profile.length],
      zone = P[2]
    const base = b.zone.length
    for (let i = 0; i <= steps; i++) {
      const s = (60 * i) / steps,
        [x, y, a] = station(s),
        c = Math.cos(a),
        d = Math.sin(a)
      for (const [h, z] of [P, Q]) {
        const pos: V3 = [x - d * h - dx * 0.5, y + c * h - dy * 0.5, z]
        const norm = unit([-d * (Q[1] - P[1]), c * (Q[1] - P[1]), P[0] - Q[0]])
        b.vertex(pos, norm, [c, d, 0], zone, [s, z])
      }
      const k = base + 2 * i
      if (i > 0) b.quad(k - 2, k - 1, k + 1, k)
    }
  }
  for (const side of [-1, 1]) {
    const x = (side * dx) / 2,
      y = (side * dy) / 2
    const center = b.vertex([x, y, 0], [side, 0, 0], [0, 0, 1], 2)
    for (const [h, z] of profile) b.vertex([x, y + h, z], [side, 0, 0], [0, 0, 1], 2)
    for (let i = 0; i < profile.length; i++) {
      const a = center + 1 + i,
        c = center + 1 + ((i + 1) % profile.length)
      b.faces.push(center, side > 0 ? a : c, side > 0 ? c : a)
    }
  }
  return b.build()
}
