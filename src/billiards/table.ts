import {
  entry,
  railEntry,
  railPoint,
  segment,
  type Hole,
  type Point,
  type Sphere,
  type Surface
} from '../matter/rolling.ts'

// Dimensions in metres, measured at the cushion noses. Positive z points
// towards the player in the overhead view. The renderer consumes these
// exact polygons, so jaw contacts line up with the six pocket openings.
export const X = 1.27,
  Z = 0.635,
  R = 0.028575,
  MASS = 0.1701
export const poolSurface: Surface = {
  slide: 0.2,
  roll: 0.0125,
  spinLoss: 13,
  ballFriction: 0.055,
  railFriction: 0.13,
  restitution: 0.955,
  railRestitution: 0.79
}
export const pockets: Hole[] = []
export const cushions: Point[][] = []
for (const sz of [-1, 1]) {
  pockets.push({ x: 0, z: sz * (Z + 0.029), radius: 0.055 })
  for (const sx of [-1, 1]) {
    pockets.push({ x: sx * (X + 0.012), z: sz * (Z + 0.012), radius: 0.059 })
    cushions.push([
      { x: sx * 0.055, z: sz * (Z + 0.048) },
      { x: sx * 0.07, z: sz * Z },
      { x: sx * (X - 0.087), z: sz * Z },
      { x: sx * (X - 0.039), z: sz * (Z + 0.048) }
    ])
  }
}
for (const sx of [-1, 1]) {
  cushions.push([
    { x: sx * (X + 0.048), z: -(Z - 0.039) },
    { x: sx * X, z: -(Z - 0.087) },
    { x: sx * X, z: Z - 0.087 },
    { x: sx * (X + 0.048), z: Z - 0.039 }
  ])
}
export const rails = cushions.flatMap((face) => face.slice(1).map((b, i) => segment(face[i], b)))
export function freeSpot(q: Point, balls: Sphere[], id = 0) {
  return (
    Math.abs(q.x) <= X - R &&
    Math.abs(q.z) <= Z - R &&
    !pockets.some((h) => Math.hypot(q.x - h.x, q.z - h.z) < h.radius + 0.006) &&
    !balls.some((b, j) => j !== id && !b.out && Math.hypot(b.x - q.x, b.z - q.z) < 2 * R + 0.0001)
  )
}
export type Aim = { end: Point; target: number; direction?: Point; kind: 'object' | 'cushion' | 'pocket' }
export function projectAim(balls: Sphere[], angle: number): Aim {
  const cue = balls[0],
    u = Math.cos(angle),
    v = Math.sin(angle)
  let reach = Infinity,
    target = -1,
    bank = -1
  for (let i = 1; i < balls.length; i++) {
    const b = balls[i]
    if (b.out) continue
    const d = entry(cue.x - b.x, cue.z - b.z, u, v, 2 * R)
    if (d < reach) {
      reach = d
      target = i
    }
  }
  for (let i = 0; i < rails.length; i++) {
    const d = railEntry(cue, u, v, R, rails[i])
    if (d < reach) {
      reach = d
      target = -1
      bank = i
    }
  }
  for (const h of pockets) {
    const d = entry(cue.x - h.x, cue.z - h.z, u, v, h.radius)
    if (d < reach) {
      reach = d
      target = bank = -1
    }
  }
  if (!Number.isFinite(reach)) reach = 3
  const end = { x: cue.x + u * reach, z: cue.z + v * reach }
  if (target > 0) {
    const b = balls[target]
    return {
      end,
      target,
      kind: 'object',
      direction: { x: (b.x - end.x) / (2 * R), z: (b.z - end.z) / (2 * R) }
    }
  }
  if (bank >= 0) {
    const hit = railPoint(end, rails[bank], { x: 0, z: 0 })
    const nx = (hit.x - end.x) / R,
      nz = (hit.z - end.z) / R
    const proj = 2 * (u * nx + v * nz)
    return { end, target, kind: 'cushion', direction: { x: u - proj * nx, z: v - proj * nz } }
  }
  return { end, target, kind: 'pocket' }
}
