import { capacity, copy, foot, kinds, layouts, limits, sortPositions, targets } from './model'
import type { CameraView, ElementSpec, Kind, Layout, Setup, Target } from './model'
export const format = 'reticle.optical-bench'
export const libraryKey = format + '.snapshots.1'
export const maxBytes = 65536
export interface Snapshot {
  format: typeof format
  version: 1
  model: 'paraxial-thin-lens'
  name: string
  created: string
  setup: Setup
}
function requireValid(condition: unknown, message: string): asserts condition {
  if (!condition) throw Error(message)
}
function dict(value: unknown) {
  requireValid(typeof value === 'object' && value !== null && !Array.isArray(value), '数据项格式错误')
  return value as Record<string, unknown>
}
function number(value: unknown, bound: readonly [number, number], name: string) {
  requireValid(
    typeof value === 'number' && Number.isFinite(value) && value >= bound[0] && value <= bound[1],
    name + ' 超出范围'
  )
  return value
}
function id(value: unknown) {
  const v = number(value, [1, 1000000000], '元件编号')
  requireValid(Number.isInteger(v), '元件编号须为整数')
  return v
}
function piece(value: unknown): ElementSpec {
  const p = dict(value),
    kind = p.kind as Kind
  requireValid(kinds.includes(kind), '未知元件类型')
  const q = { id: id(p.id), x: number(p.x, limits.x, '位置') }
  requireValid(kind === 'screen' || q.x === Math.round(q.x * 10) / 10, '位置精度为 0.1 mm')
  if (kind === 'object') {
    requireValid(targets.includes(p.target as Target), '未知物体图案')
    return { ...q, kind, height: number(p.height, limits.height, '物高'), target: p.target as Target }
  }
  if (kind === 'screen') return { ...q, kind }
  const diameter = number(p.diameter, kind === 'iris' ? limits.iris : limits.lens, '孔径')
  if (kind === 'iris') return { ...q, kind, diameter }
  return { ...q, kind, diameter, f: number(p.f, limits[kind], '焦距') }
}
/** Rebuild a plain state from explicitly allowed fields. Nothing is merged
 * into the live scene until every nested value and mechanical gap is valid. */
export function decode(value: unknown): Snapshot {
  const top = dict(value)
  requireValid(
    top.format === format && top.version === 1 && top.model === 'paraxial-thin-lens',
    '文件不是受支持的 Reticle 近轴实验快照'
  )
  requireValid(typeof top.name === 'string' && top.name.trim() && top.name.length <= 60, '快照名称无效')
  requireValid(
    typeof top.created === 'string' && top.created.length < 48 && Number.isFinite(Date.parse(top.created)),
    '保存时间无效'
  )
  const o = dict(top.setup)
  requireValid(layouts.includes(o.layout as Layout), '未知实验方案')
  requireValid(Array.isArray(o.elements) && o.elements.length <= capacity, '元件数量无效')
  const elements = o.elements.map(piece).sort(sortPositions)
  const ids = new Set(elements.map((p) => p.id))
  requireValid(ids.size === elements.length, '有重复的元件编号')
  for (const k of ['object', 'screen'])
    requireValid(elements.filter((p) => p.kind === k).length <= 1, '每台使用一个物体和一块成像屏')
  for (let i = 1; i < elements.length; i++) {
    requireValid(elements[i].x - elements[i - 1].x >= foot - 1e-7, '支架重叠，最小中心距为 ' + foot + ' mm')
  }
  const selected = o.selected === null ? null : id(o.selected)
  requireValid(selected === null ? elements.length === 0 : ids.has(selected), '选中的元件不存在')
  const v = dict(o.view),
    view = {} as CameraView
  for (const key of ['yaw', 'pitch', 'zoom', 'center'] as const)
    view[key] = number(v[key], limits[key], '相机参数')
  requireValid(typeof o.rays === 'boolean' && typeof o.labels === 'boolean', '显示选项无效')
  return {
    format,
    version: 1,
    model: 'paraxial-thin-lens',
    name: top.name.trim(),
    created: top.created,
    setup: { elements, selected, view, layout: o.layout as Layout, rays: o.rays, labels: o.labels }
  }
}
export function parse(text: string) {
  requireValid(
    text.length <= maxBytes && new TextEncoder().encode(text).length <= maxBytes,
    '快照文件需小于 64 KiB'
  )
  let value: unknown
  try {
    value = JSON.parse(text.replace(/^\uFEFF/, ''))
  } catch {
    throw Error('无法读取 JSON 文件')
  }
  return decode(value)
}
export function snapshot(s: Setup, name: string): Snapshot {
  return decode({
    format,
    version: 1,
    model: 'paraxial-thin-lens',
    name,
    created: new Date().toISOString(),
    setup: s
  })
}
export function readLibrary(): Snapshot[] {
  const raw = localStorage.getItem(libraryKey)
  if (!raw) return []
  const items = JSON.parse(raw)
  requireValid(Array.isArray(items), '快照库读取失败，可导出当前实验')
  return items.map(decode)
}
export function writeLibrary(snapshots: Snapshot[]) {
  localStorage.setItem(libraryKey, JSON.stringify(snapshots.map(decode)))
}
export class History {
  private before: Setup[] = []
  private after: Setup[] = []
  get undoable() {
    return this.before.length > 0
  }
  get redoable() {
    return this.after.length > 0
  }
  record(previous: Setup, current: Setup) {
    if (JSON.stringify(previous) === JSON.stringify(current)) return false
    this.before.push(copy(previous))
    if (this.before.length > 80) this.before.shift()
    this.after = []
    return true
  }
  step(current: Setup, forward = false) {
    const target = forward ? this.after : this.before
    if (!target.length) return current
    ;(forward ? this.before : this.after).push(copy(current))
    return target.pop()!
  }
}
