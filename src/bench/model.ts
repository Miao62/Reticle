/** Coordinates on the rail are millimetres. The mechanical footprint belongs
 * to the editor only. Optical planes themselves have zero thickness. */
export const rail = 1000
export const foot = 36
export const capacity = Math.floor(rail / foot) + 1
export const names = {
  object: '物体',
  convex: '凸透镜',
  concave: '凹透镜',
  iris: '光阑',
  screen: '成像屏'
} as const
export type Kind = keyof typeof names
export const kinds = Object.keys(names) as Kind[]
export const targets = ['letter', 'arrow', 'bars'] as const
export type Target = (typeof targets)[number]
export const layouts = ['single', 'relay', 'stop', 'empty'] as const
export type Layout = (typeof layouts)[number]
export const titles: Record<Layout, string> = {
  single: '凸透镜成像',
  relay: '双透镜组合',
  stop: '光阑对成像的影响',
  empty: '自由实验'
}
export const guidance: Record<Layout, string> = {
  single: '把物体拖到焦点以内，比较实像与虚像。',
  relay: '移动第二片透镜，观察中间像与最终放大率。',
  stop: '调小光阑，同时观察弥散斑与通光量。',
  empty: '从下方选择元件，或将它拖到导轨上。'
}
export type TargetElement = { id: number; kind: 'object'; x: number; height: number; target: Target }
export type LensElement = { id: number; kind: 'convex' | 'concave'; x: number; f: number; diameter: number }
export type StopElement = { id: number; kind: 'iris'; x: number; diameter: number }
export type ScreenElement = { id: number; kind: 'screen'; x: number }
export type ElementSpec = TargetElement | LensElement | StopElement | ScreenElement
export type Pupil = StopElement | LensElement
export type OpticsKey = 'x' | 'f' | 'diameter' | 'height' | 'distance'
export interface CameraView {
  yaw: number
  pitch: number
  zoom: number
  center: number
}
export interface Setup {
  layout: Layout
  elements: ElementSpec[]
  selected: number | null
  view: CameraView
  rays: boolean
  labels: boolean
}
export const limits = {
  x: [0, rail],
  height: [16, 88],
  convex: [40, 600],
  concave: [-600, -40],
  iris: [0, 144],
  lens: [24, 158],
  yaw: [-78, 78],
  pitch: [0, 89.5],
  zoom: [0.68, 3.4],
  center: [0, rail]
} as const
export const within = (v: number, pair: readonly [number, number]) => Math.max(pair[0], Math.min(pair[1], v))
export const tenth = (x: number) => Math.round(10 * x) / 10
export const sortPositions = (a: ElementSpec, b: ElementSpec) => a.x - b.x || a.id - b.id
export const isLens = (p: ElementSpec): p is LensElement => p.kind === 'convex' || p.kind === 'concave'
export const isPupil = (p: ElementSpec): p is Pupil => isLens(p) || p.kind === 'iris'
export const homeView = (): CameraView => ({ yaw: 29, pitch: 20, zoom: 1, center: 500 })
export const copy = (s: Setup): Setup => ({
  ...s,
  view: { ...s.view },
  elements: s.elements.map((p) => ({ ...p }))
})
export function makePiece(kind: Kind, id: number, x: number): ElementSpec {
  switch (kind) {
    case 'object':
      return { id, kind, x, height: 66, target: 'letter' }
    case 'convex':
      return { id, kind, x, f: 200, diameter: 116 }
    case 'concave':
      return { id, kind, x, f: -160, diameter: 108 }
    case 'iris':
      return { id, kind, x, diameter: 54 }
    case 'screen':
      return { id, kind, x }
  }
}
export function preset(layout: Layout): Setup {
  const elements: ElementSpec[] =
    layout === 'empty'
      ? []
      : [
          makePiece('object', 1, 100),
          ...(layout === 'relay'
            ? [
                { id: 2, kind: 'convex' as const, x: 300, f: 100, diameter: 84 },
                { id: 3, kind: 'convex' as const, x: 700, f: 100, diameter: 84 }
              ]
            : layout === 'stop'
              ? [
                  { id: 2, kind: 'convex' as const, x: 450, f: 175, diameter: 122 },
                  { id: 3, kind: 'iris' as const, x: 530, diameter: 58 }
                ]
              : [makePiece('convex', 2, 500)]),
          makePiece('screen', layout === 'single' ? 3 : 4, layout === 'stop' ? 872 : 900)
        ]
  if (layout === 'relay' && elements[0].kind === 'object') elements[0].height = 50
  return {
    layout,
    elements,
    selected: layout === 'empty' ? null : layout === 'single' ? 2 : 3,
    view: homeView(),
    rays: true,
    labels: true
  }
}
/** Search all free intervals, allowing a drag to cross a neighbour. The
 * resolver is stateless so each pass produces the same valid placement. */
export function nearestFree(elements: ElementSpec[], desired: number, except?: number) {
  if (!Number.isFinite(desired)) return null
  let lower = 0,
    best: number | null = null,
    dist = Infinity
  const x = tenth(desired)
  function check(upper: number) {
    // A focused screen can sit between graduations. Round away from each
    // neighbour, or moving the adjacent piece could breach the clearance.
    const first = Math.ceil(lower * 10 - 1e-7) / 10,
      last = Math.floor(upper * 10 + 1e-7) / 10
    if (last < first) return
    const v = within(x, [first, last])
    if (Math.abs(v - x) < dist) {
      dist = Math.abs(v - x)
      best = v
    }
  }
  for (const p of elements.filter((p) => p.id !== except).sort(sortPositions)) {
    check(p.x - foot)
    lower = p.x + foot
  }
  check(rail)
  return best as number | null
}
export function movePiece(s: Setup, id: number, to: number) {
  const p = s.elements.find((p) => p.id === id)
  const value = nearestFree(s.elements, to, id)
  if (!p || value === null) return false
  p.x = value
  s.elements.sort(sortPositions)
  return Math.abs(to - value) < 0.051
}
export function insertPiece(s: Setup, kind: Kind, at?: number) {
  const same = s.elements.find((p) => p.kind === kind)
  if (same && (kind === 'object' || kind === 'screen')) {
    s.selected = same.id
    if (at !== undefined) movePiece(s, same.id, at)
    return same
  }
  let id = 1
  while (s.elements.some((p) => p.id === id)) id++
  let desired = at
  if (desired === undefined) {
    if (kind === 'object') desired = 100
    else if (kind === 'screen') desired = 900
    else {
      const lo = s.elements.find((p) => p.kind === 'object')?.x ?? 0
      const hi = s.elements.find((p) => p.kind === 'screen')?.x ?? rail
      const active = [lo, ...s.elements.filter((p) => p.x > lo && p.x < hi).map((p) => p.x), hi]
      let length = 0
      desired = 500
      // Prefer the outgoing side when two slots are equally wide.
      for (let i = 1; i < active.length; i++) {
        const gap = active[i] - active[i - 1]
        if (gap >= length) {
          length = gap
          desired = (active[i] + active[i - 1]) / 2
        }
      }
    }
  }
  const x = nearestFree(s.elements, desired)
  if (x === null) return null
  const item = makePiece(kind, id, x)
  s.selected = id
  s.elements.push(item)
  s.elements.sort(sortPositions)
  return item
}
export function bounds(p: ElementSpec, key: OpticsKey): readonly [number, number] {
  if (key === 'f' && isLens(p)) return limits[p.kind]
  if (key === 'diameter') return p.kind === 'iris' ? limits.iris : limits.lens
  if (key === 'height') return limits.height
  if (key === 'distance') return [foot, p.x]
  return limits.x
}
export function edit(s: Setup, p: ElementSpec, key: OpticsKey, raw: number) {
  if (!Number.isFinite(raw)) return false
  const v = tenth(within(raw, bounds(p, key)))
  if (key === 'x') return movePiece(s, p.id, raw)
  if (key === 'distance') {
    const obj = s.elements.find((p) => p.kind === 'object')
    return !!obj && movePiece(s, obj.id, p.x - v) && v === tenth(raw)
  }
  if (key === 'f' && isLens(p)) p.f = v
  else if (key === 'height' && p.kind === 'object') p.height = v
  else if (key === 'diameter' && isPupil(p)) p.diameter = v
  else return false
  return v === tenth(raw)
}
