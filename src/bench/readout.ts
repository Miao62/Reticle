import { isLens, isPupil, layouts, titles, english, targets, homeView, names, bounds, tenth } from './model'
import type { Setup, ElementSpec, OpticsKey } from './model'
import type { Reading } from './optics'
import type { Stage } from './stage'
import { glyph } from './panel'

function fmt(n: number | null, places = 1, showSign = false) {
  if (n === null || Number.isNaN(n)) return '—'
  if (!Number.isFinite(n)) return '∞'
  const v = Math.abs(n) < 1e-10 ? 0 : n
  const a = Math.abs(v)
  return (
    (v < 0 ? '−' : v > 0 && showSign ? '+' : '') +
    (a >= 10000 || (a > 0 && a < 0.5 * 10 ** -places) ? a.toExponential(1) : a.toFixed(places))
  )
}
function classification(r: Reading) {
  if (r.kind === 'infinite') return '像在无穷远'
  if (r.kind === 'coincident') return '像在末片处'
  if (r.kind === 'unstable') return '超出计算范围'
  if (r.m === null) return '未成像'
  const k = Math.abs(r.m)
  return [
    r.kind === 'virtual' ? '虚像' : '实像',
    r.m < 0 ? '倒立' : '正立',
    Math.abs(k - 1) < 1e-6 ? '等大' : k > 1 ? '放大' : '缩小'
  ].join(' · ')
}
function status(r: Reading) {
  if (!r.object) return ['未照明', '无光源', 'idle']
  if (!r.screen) return ['未接入', '未放置成像屏', 'idle']
  if (r.invalidOrder) return ['光路中断', '屏面位于物面之前', 'idle']
  if (!r.cone) return ['无通光', '光阑已闭合', 'idle']
  if (!r.last) return ['无镜组', '光路中无透镜', 'idle']
  if (r.kind === 'virtual') return ['虚像', '无可承接的实像', 'virtual']
  if (r.kind === 'infinite') return ['平行出射', '像在无穷远', 'virtual']
  if (r.kind === 'coincident') return ['共面', '像与末片透镜重合', 'idle']
  if (!r.transmit) return ['超出范围', '请减少镜片或调整间距', 'idle']
  if (r.focused) return ['已合焦', '', 'ready']
  return [r.x !== null && r.x > 1000 ? '像超出导轨' : '离焦', '', 'blur']
}
export function focusNote(r: Reading) {
  if (r.focused) return '屏已在像面附近'
  if (r.canFocus) return '将屏移至 x = ' + fmt(r.x, 4) + ' mm'
  if (!r.transmit) return '需要有光线通过并形成实像'
  if (r.x !== null && r.x > 1000) return '像面在导轨之外'
  return '像面附近有支架，或移动会改变有效光路'
}
function info(p: ElementSpec | undefined, r: Reading) {
  if (!p) return '未选中元件'
  if (isPupil(p) && !r.pupils.includes(p)) return '位于物面与成像屏之间的光路之外。'
  if (p.kind === 'iris') return '孔径为光阑的通光直径。'
  if (p.kind === 'object') return '物距从物面量至第一片透镜。'
  if (p.kind === 'screen') return '屏面 168 × 118 mm。' + focusNote(r) + '。'
  if (r.lenses.length > 1) return '焦距读数为镜组等效焦距，像距从最后一片透镜量起。'
  return ''
}
export class Readout {
  private labels = new Map<number, HTMLButtonElement>()
  private current = ''
  private els = new Map<string, HTMLElement>()
  constructor(private root: HTMLElement) {}
  private el<T extends HTMLElement = HTMLElement>(key: string): T {
    if (!this.els.has(key)) this.els.set(key, this.root.querySelector<HTMLElement>(key)!)
    return this.els.get(key)! as T
  }
  private text(key: string, value: string) {
    const el = this.el(key)
    if (el.textContent !== value) el.textContent = value
  }
  private pressed(key: string, pressed: boolean) {
    const e = this.el(key)
    if (e.getAttribute('aria-pressed') !== String(pressed)) e.setAttribute('aria-pressed', String(pressed))
  }
  private part(p: ElementSpec | undefined, s: Setup, r: Reading) {
    const name = p ? p.kind + p.id : ''
    const active = new Map<OpticsKey, { p: ElementSpec; value: number }>()
    if (p) {
      active.set('x', { p, value: p.x })
      if (isLens(p)) active.set('f', { p, value: p.f })
      if (isPupil(p)) active.set('diameter', { p, value: p.diameter })
      if (p.kind === 'object') active.set('height', { p, value: p.height })
      if (r.first && r.u !== null && (p === r.first || p.kind === 'object'))
        active.set('distance', { p: r.first, value: r.u })
    }
    if (name !== this.current || !name) {
      this.el('#ob-part').innerHTML = p ? glyph(p.kind, 19) + names[p.kind] : '元件参数'
      this.text('#ob-adjust', p ? '调节' + names[p.kind] : '元件调节')
      this.current = name
    }
    this.el<HTMLButtonElement>('[data-ob="remove"]').disabled = !p
    for (const id of ['prev', 'next'])
      this.el<HTMLButtonElement>(`[data-ob="${id}"]`).disabled = s.elements.length < 2
    for (const k of ['x', 'height', 'distance', 'diameter', 'f'] as const) {
      const pair = active.get(k)
      this.el(`[data-field="${k}"]`).hidden = !pair
      if (!pair) continue
      const [lo, hi] = bounds(pair.p, k)
      const slider = this.el<HTMLInputElement>(`[data-slider="${k}"]`)
      const input = this.el<HTMLInputElement>(`[data-number="${k}"]`)
      const value = tenth(pair.value)
      input.title = k === 'x' && p?.kind === 'screen' ? '屏面坐标 ' + fmt(pair.value, 5) + ' mm' : ''
      for (const ctrl of [slider, input]) {
        if (ctrl.min !== String(lo)) ctrl.min = String(lo)
        if (ctrl.max !== String(hi)) ctrl.max = String(hi)
      }
      if (document.activeElement !== input && input.value !== value.toFixed(1)) input.value = value.toFixed(1)
      if (slider.valueAsNumber !== value) slider.value = String(value)
      slider.style.setProperty('--fill', (((value - lo) * 100) / (hi - lo || 1)).toFixed(3) + '%')
    }
    this.el('.ob-pattern').hidden = p?.kind !== 'object'
    if (p?.kind === 'object') for (const k of targets) this.pressed(`[data-pattern="${k}"]`, k === p.target)
    this.text('#ob-hint', info(p, r))
  }
  view(s: Setup) {
    this.pressed('[data-ob="rays"]', s.rays)
    this.pressed('[data-ob="labels"]', s.labels)
    for (const [key, yaw, pitch] of [
      ['home', homeView().yaw, homeView().pitch],
      ['front', 0, 0],
      ['top', 0, 89.5]
    ] as const)
      this.pressed(`[data-ob="${key}"]`, yaw === s.view.yaw && pitch === s.view.pitch)
  }
  render(s: Setup, r: Reading) {
    this.text('#ob-name', titles[s.layout])
    this.text('#ob-guide', english[s.layout])
    this.text(
      '#ob-caption',
      r.last ? 'f  ' + fmt(r.efl) + ' mm  ·  ' + fmt(r.m, 2, true) + '×' : '近轴薄透镜'
    )
    this.text('#ob-code', s.layout === 'empty' ? '00' : '0' + (layouts.indexOf(s.layout) + 1))
    for (const l of layouts) this.pressed(`[data-layout="${l}"]`, l === s.layout)
    this.el('#ob-extension').hidden = r.kind !== 'virtual'
    this.el('#ob-empty').hidden = !!s.elements.length
    this.text('#ob-class', classification(r))
    this.text(
      '#ob-image-x',
      r.x !== null ? '像面 x′  ' + fmt(r.x, 2) + ' mm' : r.kind === 'infinite' ? '像面 x′  ∞' : ''
    )
    this.el('#ob-image-x').dataset.kind = r.kind
    this.text('.ob-info .ob-row>b', r.cone === 0 && r.kind !== 'none' ? '理论读数' : '成像读数')
    const [label, reason, state] = status(r)
    this.text('#ob-status', label)
    this.el('#ob-status').dataset.state = state
    this.text('#ob-dark', reason)
    this.el('#ob-dark').hidden = !reason
    const focus = this.el<HTMLButtonElement>('[data-ob="focus"]')
    focus.disabled = !r.canFocus || r.focused
    focus.title = focusNote(r)
    const val = (name: string, v: string) => this.text(`[data-value="${name}"]`, v)
    val('efl', fmt(r.efl))
    val('u', fmt(r.u))
    val('q', r.kind === 'infinite' ? '∞' : fmt(r.q))
    val('m', fmt(r.m, 2, true))
    for (const k of ['m', 'q', 'efl']) {
      const metric = this.el('[data-value="' + k + '"]')
      metric.classList.toggle('ob-long', (metric.textContent?.length ?? 0) > 6)
    }
    val('delta', r.transmit ? fmt(r.delta, 1, true) + ' mm' : '—')
    val('flux', r.object && !r.invalidOrder ? fmt(r.flux * 100, 1) + ' %' : '—')
    val('blur', r.blur === null ? '—' : fmt(r.blur, 2) + ' mm')
    this.el('[data-value="q"]').title = r.x !== null ? '理论像面  x = ' + fmt(r.x, 2) + ' mm' : ''
    const p = s.elements.find((p) => p.id === s.selected)
    this.part(p, s, r)
  }
  annotate(s: Setup, stage: Stage, box: DOMRect, tray: number) {
    const layer = this.el('.ob-labels')
    layer.hidden = !s.labels
    if (!s.labels) return
    for (const [id, b] of this.labels)
      if (!s.elements.some((p) => p.id === id)) {
        b.remove()
        this.labels.delete(id)
      }
    const items = s.elements.slice().sort((a, b) => Number(b.id === s.selected) - Number(a.id === s.selected))
    const used: { x: number; y: number }[] = []
    for (const p of items) {
      let b = this.labels.get(p.id)
      if (!b) {
        b = document.createElement('button')
        b.dataset.piece = String(p.id)
        b.append(document.createElement('span'), document.createElement('small'))
        layer.appendChild(b)
        this.labels.set(p.id, b)
      }
      const a = stage.project(p.x, -19, 47)
      const w = box.width > 630 ? 113 : 63
      const x = Math.round(a.x),
        y = Math.min(tray - 33, Math.round(a.y + 18))
      b.hidden =
        x < 12 ||
        x > box.width - 12 ||
        a.depth < 0 ||
        a.y < 12 ||
        a.y > tray - 8 ||
        used.some((pt) => Math.abs(pt.x - x) < w && Math.abs(pt.y - y) < 30)
      if (b.hidden) continue
      used.push({ x, y })
      b.style.transform = `translate(${x}px,${y}px) translateX(-50%)`
      b.style.setProperty('--leader', Math.max(0, y - a.y - 2) + 'px')
      if (b.firstElementChild!.textContent !== names[p.kind]) b.firstElementChild!.textContent = names[p.kind]
      const value = fmt(p.x)
      if (b.lastElementChild!.textContent !== value) b.lastElementChild!.textContent = value
      b.setAttribute('aria-pressed', String(s.selected === p.id))
      b.title = names[p.kind] + ' · ' + value + ' mm'
    }
  }
}
