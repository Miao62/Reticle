import { foot, isLens, isPupil, rail, sortPositions } from './model'
import type { ElementSpec, TargetElement, ScreenElement, Pupil, LensElement, Setup } from './model'

/** Air on both sides. Column vector (transverse displacement in mm, slope).
 * Source is a uniform disk of emission slopes. The two transverse axes obey
 * the same equations; a round pupil constrains the norm, not each axis alone. */
export const emission = 0.22
export const detector = { width: 168, height: 118 }
export type ABCD = { a: number; b: number; c: number; d: number }
const zero = 1e-11
const identity = (): ABCD => ({ a: 1, b: 0, c: 0, d: 1 })
const drift = (m: ABCD, x: number) => {
  m.a += x * m.c
  m.b += x * m.d
}
const bend = (m: ABCD, power: number) => {
  m.c -= power * m.a
  m.d -= power * m.b
}
export type Plane = { element: Pupil; a: number; b: number }
export interface Train {
  object?: TargetElement
  screen?: ScreenElement
  pupils: Pupil[]
  lenses: LensElement[]
  planes: Plane[]
  invalidOrder: boolean
  end: number
}
export type ImageKind = 'none' | 'real' | 'virtual' | 'infinite' | 'coincident' | 'unstable'
export interface Reading extends Train {
  kind: ImageKind
  u: number | null
  q: number | null
  x: number | null
  m: number | null
  efl: number | null
  bfl: number | null
  delta: number | null
  blur: number | null
  flux: number
  cone: number
  limiting: number | null
  focused: boolean
  canFocus: boolean
  first?: LensElement
  last?: LensElement
  detectorMatrix: ABCD
  transmit: boolean
  intermediates: { x: number; m: number }[]
}
export const spotTolerance = 0.05
export function train(input: ElementSpec[]): Train {
  const elements = input.slice().sort(sortPositions)
  const object = elements.find((p): p is TargetElement => p.kind === 'object')
  const screen = elements.find((p): p is ScreenElement => p.kind === 'screen')
  const invalidOrder = !!(screen && object && screen.x <= object.x)
  const end = screen?.x ?? rail
  const pupils = elements
    .filter(isPupil)
    .filter((p) => (object ? p.x > object.x : true) && (screen ? p.x < end : true))
  return { object, screen, invalidOrder, pupils, end, planes: [], lenses: pupils.filter(isLens) }
}
export function compute(s: Pick<Setup, 'elements'>): Reading {
  const t = train(s.elements)
  const { object, screen, pupils, lenses, planes, invalidOrder, end } = t
  const first = lenses[0],
    last = lenses.at(-1)
  const mtx = identity()
  let x = object?.x ?? first?.x ?? 0
  let cone = emission,
    limiting: number | null = null
  let conjugate = identity()
  const intermediates: Reading['intermediates'] = []
  for (const p of pupils) {
    drift(mtx, p.x - x)
    x = p.x
    planes.push({ element: p, a: mtx.a, b: mtx.b })
    const allowed =
      p.diameter === 0 ? 0 : Math.abs(mtx.b) < zero ? Infinity : (p.diameter * 0.5) / Math.abs(mtx.b)
    if (allowed < cone) {
      cone = allowed
      limiting = p.id
    }
    if (isLens(p)) {
      bend(mtx, 1 / p.f)
      conjugate = { ...mtx }
      const next = lenses[lenses.indexOf(p) + 1]
      if (object && next && Math.abs(mtx.d) > zero) {
        const focus = x - mtx.b / mtx.d
        if (focus > x && focus < next.x) intermediates.push({ x: focus, m: 1 / mtx.d })
      }
    }
  }
  drift(mtx, end - x)
  const { b, c, d, a } = conjugate
  const meaningful = !!(object && !invalidOrder)
  const u = first && meaningful ? first.x - object!.x : null
  const efl = !first ? null : Math.abs(c) < zero ? Infinity : -1 / c
  const bfl = !first ? null : Math.abs(c) < zero ? Infinity : -a / c
  // Use 1/D, avoiding catastrophic cancellation of A + q*C near infinity.
  let kind: ImageKind = 'none',
    q: number | null = null,
    m: number | null = null,
    imageX: number | null = null
  const unstable = Math.max(...Object.values(mtx).map(Math.abs)) > 1e11
  if (last && meaningful) {
    if (unstable) kind = 'unstable'
    else if (Math.abs(d) < zero) kind = 'infinite'
    else {
      q = -b / d
      imageX = last.x + q
      m = 1 / d
      kind = Math.abs(q) < zero ? 'coincident' : q > 0 ? 'real' : 'virtual'
    }
  }
  if (!meaningful) cone = 0
  const flux = (cone / emission) ** 2
  const delta = screen && imageX !== null ? screen.x - imageX : null
  const blur = meaningful && screen && cone > 0 && !unstable ? 2 * cone * Math.abs(mtx.b) : null
  const transmit = !!screen && meaningful && cone > 0 && kind === 'real'
  const focused = transmit && blur !== null && blur <= spotTolerance && Math.abs(delta!) <= 0.1
  // Do not silently change the optical train by passing a pupil while refocusing.
  const next = s.elements
    .filter(isPupil)
    .filter((p) => p.x > end)
    .sort(sortPositions)[0]
  const canFocus =
    transmit &&
    imageX !== null &&
    imageX >= 0 &&
    imageX <= rail &&
    imageX >= (pupils.at(-1)?.x ?? 0) + foot - 1e-9 &&
    (!next || imageX <= next.x - foot + 1e-9)
  return {
    ...t,
    kind,
    u,
    q,
    x: imageX,
    m,
    efl,
    bfl,
    delta,
    blur,
    flux,
    cone,
    limiting,
    focused,
    canFocus,
    first,
    last,
    detectorMatrix: mtx,
    transmit,
    intermediates
  }
}
/** Manual travel uses 0.1 mm graduations. Automatic focus keeps the full
 * conjugate coordinate. The distance constraints above guarantee that the
 * receiver will not cross a stop, a lens or another mount on this move. */
export function focusScreen(s: Setup) {
  const r = compute(s)
  if (!r.canFocus || !r.screen || r.x === null) return false
  r.screen.x = r.x
  return true
}
export const marker = { right: 0.28, up: -0.36, radius: 0.1 }
export type RayPoint = { x: number; y: number; z?: number }
export type Ray = {
  points: RayPoint[]
  slope: number
  input: number
  height: number
  blocked: number | null
  band: 'warm' | 'cool' | 'axis'
  extension?: [RayPoint, RayPoint]
}
/** The single-ray path advances height and slope directly. Stop at the
 * first obstructing plane, before applying that plane's optical power. */
export function trace(r: Reading, y: number, slope: number, band: Ray['band'] = 'warm'): Ray {
  const x = r.object?.x ?? 0
  const ray: Ray = { height: y, input: slope, points: [{ x, y }], slope, blocked: null, band }
  if (!r.object || r.invalidOrder || Math.abs(slope) > emission + 1e-10) return ray
  let prev = x,
    last: RayPoint | undefined
  for (const p of r.pupils) {
    y += ray.slope * (p.x - prev)
    const point = { x: p.x, y }
    ray.points.push(point)
    if (p.diameter <= 0 || Math.abs(y) > p.diameter * 0.5 + 1e-8) {
      ray.blocked = p.id
      return ray
    }
    if (isLens(p)) {
      ray.slope -= y / p.f
      last = point
    }
    prev = p.x
  }
  ray.points.push({ x: r.end, y: y + (r.end - prev) * ray.slope })
  if (r.kind === 'virtual' && last && r.x !== null && r.m !== null) {
    ray.extension = [last, { x: r.x, y: r.m * ray.height }]
  }
  return ray
}
/** Feasible meridional angular interval of one object point. */
export function interval(r: Reading, y: number, ignoreIris = false) {
  let lo = -emission,
    hi = emission
  for (const { element: p, a, b } of r.planes) {
    if (ignoreIris && p.kind === 'iris') continue
    const radius = p.diameter * 0.5
    if (!radius) return null
    if (Math.abs(b) < zero) {
      if (Math.abs(a * y) > radius + zero) return null
    } else {
      const center = (-a * y) / b,
        half = radius / Math.abs(b)
      lo = Math.max(lo, center - half)
      hi = Math.min(hi, center + half)
    }
  }
  return hi < lo ? null : { lo, hi }
}
export function bundles(r: Reading): Ray[] {
  if (!r.object || r.invalidOrder || r.kind === 'unstable') return []
  const rays: Ray[] = []
  const h = r.object.height
  // Each bright feature has its own meridional plane through the axis.
  // Clip radially, then project into the shared x/y diagram. A positive
  // horizontal target coordinate points toward -Z on the optical table.
  for (const [right, up, band] of [
    [r.object.target === 'bars' ? -0.1 : 0, 0.43, 'warm'],
    [marker.right, marker.up, 'cool']
  ] as const) {
    const y = h * Math.hypot(up, right) * Math.sign(up)
    const cy = (up * h) / y,
      cz = (-right * h) / y
    const project = (p: RayPoint): RayPoint => ({ x: p.x, y: p.y * cy, z: p.y * cz })
    const draw = (slope: number) => {
      const ray = trace(r, y, slope, band)
      ray.points = ray.points.map(project)
      if (ray.extension) ray.extension = [project(ray.extension[0]), project(ray.extension[1])]
      ray.height *= cy
      ray.input *= cy
      ray.slope *= cy
      return ray
    }
    const pass = interval(r, y)
    if (pass) {
      for (const fraction of [0, 0.25, 0.5, 0.75, 1]) {
        const angle = pass.lo + (pass.hi - pass.lo) * (0.001 + 0.998 * fraction)
        rays.push(draw(angle))
      }
    }
    if (!pass || r.pupils.some((p) => p.kind === 'iris')) {
      const bounds = interval(r, y, true) ?? { lo: -emission, hi: emission }
      for (const a of [bounds.lo, bounds.hi]) {
        const ray = draw(a)
        if (ray.blocked !== null) rays.push(ray)
      }
    }
  }
  rays.push(trace(r, 0, 0, 'axis'))
  return rays
}
export type Constraint = { a: number; b: number; radius: number; id: number }
export interface ScreenBundle {
  center: number
  radius: number
  image: [number, number]
  tests: { a: number; b: number; id: number }[]
}
/** Parameterize directions arriving at any 2D detector coordinate q by a
 * unit disk v inside the narrowest angular bounding disk. Each previous
 * pupil then imposes a circular test |a*q+b*v| <= 1. Intersections retain
 * off-axis vignetting. No division by the defocus term at exact focus. */
export function screenBundle(r: Reading): ScreenBundle | null {
  if (!r.transmit || !r.object || !r.screen) return null
  const reverse = identity()
  const constraints: Constraint[] = []
  let x = r.screen.x
  for (let k = r.pupils.length - 1; k >= 0; k--) {
    const p = r.pupils[k]
    drift(reverse, p.x - x)
    x = p.x
    constraints.push({ a: reverse.a, b: reverse.b, radius: p.diameter / 2, id: p.id })
    if (isLens(p)) bend(reverse, -1 / p.f)
  }
  drift(reverse, r.object.x - x)
  constraints.push({ a: reverse.c, b: reverse.d, radius: emission, id: -1 })
  // Tight support disk for the finite target, a sampling aid only.
  constraints.push({ a: reverse.a, b: reverse.b, radius: r.object.height * 0.8, id: -2 })
  let radius = Infinity,
    center = 0,
    base = -99
  for (const test of constraints) {
    if (Math.abs(test.b) < zero) continue
    const angular = test.radius / Math.abs(test.b)
    if (angular < radius) {
      center = -test.a / test.b
      radius = angular
      base = test.id
    }
  }
  if (!Number.isFinite(radius) || radius <= 0) return null
  const tests = constraints
    .filter((c) => c.id !== base && c.id !== -2)
    .map((c) => ({
      a: (c.a + c.b * center) / c.radius,
      b: (c.b * radius) / c.radius,
      id: c.id
    }))
    .filter(
      (t) => Math.abs(t.a) * Math.hypot(detector.width / 2, detector.height / 2) + Math.abs(t.b) > 1 + 1e-9
    )
  return { center, radius, image: [reverse.a + reverse.b * center, reverse.b * radius], tests }
}
/** Interpolate only a real, drawn segment. Virtual back-projections never
 * enter this query. At a lens the outgoing slope takes precedence. */
export function probe(rays: Ray[], x: number, y: number) {
  let nearest: { x: number; y: number; slope: number; band: Ray['band']; blocked: number | null } | null =
    null
  let best = Infinity
  for (const ray of rays) {
    if (ray.band === 'axis') continue
    for (let i = ray.points.length - 1; i > 0; i--) {
      const a = ray.points[i - 1],
        b = ray.points[i]
      if (x < a.x || x > b.x || a.x === b.x) continue
      const slope = (b.y - a.y) / (b.x - a.x),
        h = a.y + (x - a.x) * slope,
        d = Math.abs(h - y)
      if (d < best) {
        nearest = { x, y: h, slope, band: ray.band, blocked: ray.blocked }
        best = d
      }
      break
    }
  }
  return nearest
}
