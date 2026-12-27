import type { Viewer } from '../render/renderer'
import { desktop, sendNative } from '../desktop'
import {
  copy,
  edit,
  homeView,
  insertPiece,
  limits,
  movePiece,
  names,
  nearestFree,
  preset,
  within
} from './model'
import type { Kind, Layout, OpticsKey, Setup, Target } from './model'
import { bundles, compute, focusScreen } from './optics'
import { History } from './snapshots'
import { Stage } from './stage'
import { Diagram } from './diagram'
import { Library } from './library'
import { Readout } from './readout'
import { panel } from './panel'
import './bench.css'

type Gesture = {
  pointer: number
  mode: 'move' | 'rotate' | 'pan' | 'add'
  start: Setup
  x: number
  y: number
  origin: number
  id: number
  diagram: boolean
  label: boolean
  kind?: Kind
  travel: boolean
  lastValid?: number
}
export class Workspace {
  readonly root = document.createElement('section')
  readonly stage: Stage
  readonly plot: Diagram
  readonly ui: Readout
  readonly library: Library
  setup = preset('single')
  reading = compute(this.setup)
  active = false
  private history = new History()
  private hud = document.getElementById('hud')!
  private surface: HTMLElement
  private side: HTMLElement
  private monitor: HTMLElement
  private instruments: HTMLElement
  private chart: HTMLElement
  private sight: HTMLElement
  private aperture!: DOMRect
  private immersive = false
  private adjusting = false
  private plotting = false
  private menu: HTMLElement
  private tip: HTMLElement
  private ghost: HTMLElement
  private probe: HTMLElement
  private marker: HTMLElement
  private gesture?: Gesture
  private sliderStart?: Setup
  private suppressClick = false
  private raf = 0
  private idle = 0
  private notice = 0
  private fast = false
  private alive = new AbortController()
  private observer: ResizeObserver
  private box!: DOMRect
  private sensorBox!: DOMRect
  private sensorClip!: DOMRect
  private trayTop = 0
  private measure = true
  private plotKey = ''
  private el<T extends HTMLElement = HTMLElement>(selector: string) {
    return this.root.querySelector<T>(selector)!
  }
  constructor(
    private viewer: Viewer,
    private navigate: (destination?: 'matter') => void
  ) {
    this.root.id = 'opticalBench'
    this.root.hidden = true
    this.root.setAttribute('aria-label', '光学实验台')
    this.root.innerHTML = panel()
    document.getElementById('museum')!.appendChild(this.root)
    this.stage = new Stage(viewer)
    this.plot = new Diagram(this.el<HTMLCanvasElement>('.ob-diagram'))
    this.ui = new Readout(this.root)
    this.library = new Library(
      this.root,
      () => this.setup,
      (s) => this.replace(s),
      this.message
    )
    this.surface = this.el('.ob-stage')
    this.side = this.el('.ob-side')
    this.monitor = this.el('.ob-monitor')
    this.instruments = this.el('.ob-instruments')
    this.sight = this.el('.ob-sight')
    this.chart = this.el('.ob-plot')
    this.menu = this.el('#ob-menu')
    this.tip = this.el('#ob-tip')
    this.ghost = this.el('#ob-ghost')
    this.probe = this.el('.ob-probe')
    this.marker = this.el('.ob-probe-point')
    const options = { signal: this.alive.signal }
    this.root.addEventListener('click', this.click, options)
    this.root.addEventListener('pointerdown', this.down, options)
    this.root.addEventListener('pointermove', this.move, options)
    this.plot.canvas.addEventListener('pointerleave', this.hideProbe, options)
    this.root.addEventListener('pointerup', this.up, options)
    this.root.addEventListener('pointercancel', this.cancel, options)
    this.root.addEventListener('lostpointercapture', this.lost, options)
    this.root.addEventListener('input', this.input, options)
    this.root.addEventListener('change', this.change, options)
    this.surface.addEventListener('contextmenu', (e) => e.preventDefault(), options)
    this.surface.addEventListener('wheel', this.wheel, { passive: false, ...options })
    this.side.addEventListener('scroll', this.resize, { passive: true, ...options })
    window.addEventListener('keydown', this.key, options)
    window.addEventListener('blur', this.finish, options)
    window.addEventListener('reticle-native', this.native, options)
    this.observer = new ResizeObserver(this.resize)
    for (const el of [this.instruments, this.sight, this.surface, this.monitor, this.plot.canvas])
      this.observer.observe(el)
  }
  open() {
    if (this.active) return
    this.active = true
    this.viewer.pipeline.releaseTargets()
    this.hud.hidden = true
    this.hud.inert = true
    this.viewer.r.domElement.inert = true
    this.root.hidden = false
    this.surface.focus({ preventScroll: true })
    this.resize()
  }
  close(destination?: 'matter') {
    this.finish()
    this.active = false
    this.hud.hidden = false
    this.hud.inert = false
    this.viewer.r.domElement.inert = false
    this.hideMenu()
    this.library.close()
    this.root.hidden = true
    this.stop()
    this.stage.suspend()
    this.navigate(destination)
  }
  dispose() {
    this.stop()
    clearTimeout(this.notice)
    this.alive.abort()
    this.observer.disconnect()
    this.root.remove()
    this.stage.dispose()
  }
  private stop() {
    cancelAnimationFrame(this.raf)
    clearTimeout(this.idle)
    this.raf = this.idle = 0
    this.fast = false
  }
  visibility() {
    if (document.hidden) {
      this.finish()
      this.stop()
    } else this.resize()
  }
  resize = () => {
    if (!this.active) return
    this.measure = true
    this.plotKey = ''
    this.invalidate()
  }
  private message = (msg: string) => {
    const b = this.el('#ob-toast')
    b.textContent = msg
    b.hidden = false
    clearTimeout(this.notice)
    this.notice = window.setTimeout(() => (b.hidden = true), 2300)
  }
  private native = (e: Event) => {
    if (!this.active) return
    const result = (e as CustomEvent<string>).detail
    if (result === 'fullscreen' || result === 'windowed')
      this.el('[data-ob="full"]').setAttribute('aria-pressed', String(result === 'fullscreen'))
    else if (result === 'bench-saved') this.library.notice('已导出实验快照。')
    else if (result === 'bench-failed') this.library.notice('未能写入文件，请检查目标文件夹。')
    else if (result === 'saved') this.message('已保存 PNG 截图')
    else if (result === 'failed') this.message('未能保存 PNG 截图')
  }
  private invalidate(quick = false) {
    if (!this.active || document.hidden) return
    if (quick) {
      this.fast = true
      clearTimeout(this.idle)
      this.idle = window.setTimeout(() => this.refine(), 140)
    }
    if (!this.raf) this.raf = requestAnimationFrame(this.frame)
  }
  private refine() {
    clearTimeout(this.idle)
    this.idle = 0
    this.fast = false
    this.invalidate()
  }
  private frame = () => {
    this.raf = 0
    if (!this.active || document.hidden) return
    if (this.measure) {
      this.box = this.surface.getBoundingClientRect()
      this.sensorBox = this.monitor.getBoundingClientRect()
      this.sensorClip = this.side.getBoundingClientRect()
      this.aperture = this.sight.getBoundingClientRect()
      this.trayTop = this.immersive
        ? this.box.height
        : (this.plotting ? this.chart : this.instruments).getBoundingClientRect().top - this.box.top
      this.measure = false
    }
    const s = this.setup,
      r = (this.reading = compute(s)),
      rays = bundles(r)
    this.stage.render(s, r, rays, this.fast, this.box, this.sensorBox, this.aperture, this.sensorClip)
    const plotKey = JSON.stringify([s.elements, s.selected, s.layout])
    if (plotKey !== this.plotKey) {
      this.plotKey = plotKey
      this.hideProbe()
      this.plot.draw(s, r, rays)
      this.ui.render(s, r)
    }
    this.ui.view(s)
    this.ui.annotate(s, this.stage, this.box, this.trayTop)
    this.el<HTMLButtonElement>('[data-ob="undo"]').disabled = !this.history.undoable
    this.el<HTMLButtonElement>('[data-ob="redo"]').disabled = !this.history.redoable
  }
  private commit(start: Setup) {
    this.history.record(start, this.setup)
    this.refine()
  }
  private restore(forward: boolean) {
    this.finish()
    this.setup = this.history.step(this.setup, forward)
    this.refine()
  }
  private replace(s: Setup) {
    const prev = this.setup
    this.setup = s
    this.commit(prev)
  }
  private get selected() {
    return this.setup.elements.find((p) => p.id === this.setup.selected)
  }
  private add(kind: Kind, x?: number) {
    const start = copy(this.setup)
    const same = start.elements.some((p) => p.kind === kind) && (kind === 'object' || kind === 'screen')
    const p = insertPiece(this.setup, kind, x)
    if (!p) return this.message('导轨空间不足，支架最小中心距为 36 mm。')
    if (!same) this.setup.layout = 'empty'
    if (same && x === undefined) this.message('已选中现有' + names[kind] + '，可以直接拖动。')
    this.commit(start)
  }
  private remove() {
    const s = this.setup,
      i = s.elements.findIndex((p) => p.id === s.selected)
    if (i < 0) return
    const start = copy(s)
    s.elements.splice(i, 1)
    s.layout = 'empty'
    s.selected = s.elements[Math.min(i, s.elements.length - 1)]?.id ?? null
    this.commit(start)
  }
  private selectNext(delta: number) {
    const s = this.setup,
      n = s.elements.length
    if (!n) return
    const i = s.elements.findIndex((p) => p.id === s.selected)
    s.selected = s.elements[(i + delta + n) % n].id
    this.invalidate()
  }
  private presentation() {
    const { immersive, adjusting, plotting } = this
    this.hideMenu()
    this.hideProbe()
    this.root.classList.toggle('ob-clean', immersive)
    this.root.classList.toggle('ob-adjusting', adjusting && !immersive)
    this.root.classList.toggle('ob-plotting', plotting && !immersive)
    this.el('[data-ob="adjust"]').setAttribute('aria-expanded', String(adjusting))
    this.el('[data-ob="plot"]').setAttribute('aria-expanded', String(plotting))
    this.el('#ob-controls').hidden = !adjusting
    this.side.hidden = immersive
    this.instruments.hidden = immersive
    this.chart.hidden = !plotting || immersive
    this.side.scrollTop = 0
    this.surface.focus({ preventScroll: true })
    this.resize()
  }
  private toggle(mode: string) {
    this.finish()
    if (mode === 'clean' || mode === 'leave') this.immersive = !this.immersive
    else if (mode === 'plot' || mode === 'collapse') this.plotting = !this.plotting
    else if (mode === 'adjust' || mode === 'dismiss') this.adjusting = !this.adjusting
    this.presentation()
  }
  private hideMenu() {
    this.menu.hidden = true
    this.el('[data-ob="menu"]').setAttribute('aria-expanded', 'false')
  }
  private click = (e: MouseEvent) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button')
    if (!b || b.closest('dialog') || this.gesture) return
    if (this.suppressClick && e.detail > 0) {
      this.suppressClick = false
      return
    }
    const { ob, layout, pattern, add, piece } = b.dataset
    if (ob === 'menu') {
      this.menu.hidden = !this.menu.hidden
      b.setAttribute('aria-expanded', String(!this.menu.hidden))
      return
    }
    this.hideMenu()
    if (ob && ['clean', 'leave', 'adjust', 'plot', 'collapse', 'dismiss'].includes(ob)) return this.toggle(ob)
    if (ob === 'back') return this.close()
    if (ob === 'matter') return this.close('matter')
    if (ob === 'snapshots' || ob === 'help') return this.library.show(ob === 'help')
    if (ob === 'full' || ob === 'save') return sendNative(ob)
    if (ob === 'remove') return this.remove()
    if (ob === 'undo' || ob === 'redo') return this.restore(ob === 'redo')
    if (ob === 'prev' || ob === 'next') return this.selectNext(ob === 'next' ? 1 : -1)
    if (add) return this.add(add as Kind)
    if (piece) {
      this.setup.selected = Number(piece)
      this.adjusting = true
      this.presentation()
      this.invalidate()
      return
    }
    if (layout) {
      this.side.scrollTop = 0
      return this.replace(preset(layout as Layout))
    }
    const s = this.setup,
      start = copy(s)
    if (ob === 'focus') {
      focusScreen(s)
    } else if (ob === 'rays' || ob === 'labels') s[ob] = !s[ob]
    else if (ob === 'home' || ob === 'front' || ob === 'top') {
      s.view = homeView()
      if (ob !== 'home') {
        s.view.yaw = 0
        s.view.pitch = ob === 'top' ? 89.5 : 0
      }
    } else if (pattern && this.selected?.kind === 'object') this.selected.target = pattern as Target
    this.commit(start)
  }
  private apply(k: OpticsKey, value: number) {
    const p = k === 'distance' ? compute(this.setup).first : this.selected
    if (!p) return false
    return edit(this.setup, p, k, value)
  }
  private input = (e: Event) => {
    const t = e.target as HTMLInputElement
    if (t.dataset.slider) {
      this.sliderStart ??= copy(this.setup)
      this.apply(t.dataset.slider as OpticsKey, t.valueAsNumber)
      this.invalidate(true)
    }
  }
  private change = (e: Event) => {
    const t = e.target as HTMLInputElement
    if (t.dataset.slider) this.endSlider()
    if (t.dataset.number) {
      const prev = copy(this.setup)
      const ok = this.apply(t.dataset.number as OpticsKey, t.valueAsNumber)
      if (!ok) this.message('已按参数范围和 36 mm 支架间距调整。')
      const k = t.dataset.number
      const p = this.selected
      if (p)
        t.value =
          (k === 'distance' ? compute(this.setup).u : (p as unknown as Record<string, number>)[k])?.toFixed(
            1
          ) ?? ''
      this.commit(prev)
    }
  }
  private endSlider() {
    if (!this.sliderStart) return
    this.commit(this.sliderStart)
    this.sliderStart = undefined
  }
  private wheel = (e: WheelEvent) => {
    if (
      this.gesture ||
      !this.menu.hidden ||
      this.library.visible ||
      (e.target as HTMLElement).closest('button')
    )
      return
    e.preventDefault()
    const v = this.setup.view
    v.zoom = within(v.zoom * Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.022 : 0.0012)), limits.zoom)
    this.invalidate()
  }
  private down = (e: PointerEvent) => {
    if (!this.active || this.gesture || !e.isPrimary || this.library.visible) return
    this.suppressClick = false
    this.hideProbe()
    const target = e.target as HTMLElement
    if (!target.closest('[data-ob="menu"],.ob-pop') && !this.menu.hidden) {
      this.hideMenu()
      if (!target.closest('button')) return
    }
    const b = target.closest<HTMLButtonElement>('button')
    const isPlot = target === this.plot.canvas,
      kind = b?.dataset.add as Kind | undefined
    if (b && !kind && !b.dataset.piece) return
    if (!b && target.closest('.ob-instruments,.ob-pop')) return
    if ((!isPlot && !this.surface.contains(target)) || !this.box) return
    if (e.button !== 0 && e.button !== 2) return
    if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur()
    e.preventDefault()
    const label = !!b?.dataset.piece,
      x = e.clientX - this.box.left,
      y = e.clientY - this.box.top
    const pan = (e.shiftKey || e.button === 2) && !isPlot
    const id =
      kind || pan
        ? 0
        : label
          ? Number(b!.dataset.piece)
          : isPlot
            ? this.plot.pick(this.setup, e.clientX - this.plot.canvas.getBoundingClientRect().left)
            : this.stage.pick(x, y)
    if (isPlot && !id) return
    const s = this.setup
    if (id) s.selected = id
    const start = copy(s)
    this.gesture = {
      pointer: e.pointerId,
      mode: kind ? 'add' : id ? 'move' : pan ? 'pan' : 'rotate',
      start,
      x: e.clientX,
      y: e.clientY,
      id,
      origin: this.selected?.x ?? 0,
      diagram: isPlot,
      label,
      kind,
      travel: false
    }
    ;(isPlot ? this.plot.canvas : this.surface).focus({ preventScroll: true })
    ;(b ?? (isPlot ? this.plot.canvas : this.surface)).setPointerCapture(e.pointerId)
    this.invalidate()
  }
  private onRail(e: PointerEvent) {
    const r = this.plot.canvas.getBoundingClientRect()
    if (
      !this.chart.hidden &&
      e.clientX >= r.left &&
      e.clientX <= r.right &&
      e.clientY >= r.top &&
      e.clientY <= r.bottom
    )
      return this.plot.position(e.clientX - r.left)
    const x = e.clientX - this.box.left,
      y = e.clientY - this.box.top
    if (x < 0 || x > this.box.width || y < 0 || y > this.trayTop) return undefined
    return this.stage.position(x, y, 0)
  }
  private hideProbe = () => {
    this.probe.hidden = this.marker.hidden = true
  }
  private inspect(e: PointerEvent) {
    const canvas = this.plot.canvas,
      box = canvas.getBoundingClientRect()
    const x = e.clientX - box.left,
      y = e.clientY - box.top
    const id = this.plot.pick(this.setup, x)
    canvas.style.cursor = id ? 'ew-resize' : 'crosshair'
    const hit = this.plot.inspect(x, y)
    if (!hit || box.width < 440) return this.hideProbe()
    this.probe.hidden = this.marker.hidden = false
    this.marker.style.left = canvas.offsetLeft + x + 'px'
    this.marker.style.top = canvas.offsetTop + hit.screenY + 'px'
    this.marker.style.color = this.probe.style.color = hit.color
    const flag = hit.blocked !== null ? '  ·  截止' : ''
    this.probe.textContent = `x ${hit.x.toFixed(1)} mm   y ${hit.y.toFixed(2)} mm   θ ${(1000 * hit.slope).toFixed(1)} mrad${flag}`
  }
  private move = (e: PointerEvent) => {
    const g = this.gesture
    if (!g) {
      if (e.target === this.plot.canvas && e.pointerType !== 'touch') this.inspect(e)
      return
    }
    if (g.pointer !== e.pointerId) return
    const dx = e.clientX - g.x,
      dy = e.clientY - g.y
    if (!g.travel && Math.hypot(dx, dy) < 3) return
    g.travel = true
    const s = this.setup
    if (g.mode === 'add' && g.kind) {
      const value = this.onRail(e)
      const same = s.elements.find((p) => p.kind === g.kind && (g.kind === 'object' || g.kind === 'screen'))
      g.lastValid = value === undefined ? undefined : (nearestFree(s.elements, value, same?.id) ?? undefined)
      this.ghost.hidden = false
      this.ghost.textContent =
        names[g.kind] + (g.lastValid === undefined ? ' · 拖至导轨' : ' · ' + g.lastValid.toFixed(1) + ' mm')
      this.ghost.style.left = Math.min(innerWidth - 161, e.clientX + 10) + 'px'
      this.ghost.style.top = Math.max(0, e.clientY - 39) + 'px'
      return
    }
    if (g.mode === 'move') {
      const a = this.stage.project(g.origin, g.label ? -19 : undefined, g.label ? 47 : 0)
      const value = g.diagram
        ? g.origin + this.plot.position(dx) - this.plot.position(0)
        : this.stage.position(a.x + dx, a.y + dy, g.label ? -19 : undefined, g.label ? 47 : 0)
      const free = movePiece(s, g.id, value)
      const x = this.selected!.x
      const point = this.stage.project(x)
      this.tip.textContent =
        names[this.selected!.kind] + '   ' + x.toFixed(1) + ' mm' + (free ? '' : '  ·  限位')
      this.tip.hidden = false
      this.tip.style.left = within(point.x, [85, this.box.width - 85]) + 'px'
      this.tip.style.top = within(point.y - 78, [46, this.trayTop - 26]) + 'px'
      this.invalidate(true)
      return
    }
    const v = g.start.view
    if (g.mode === 'rotate') {
      s.view.yaw = within(v.yaw - dx * 0.29, limits.yaw)
      s.view.pitch = within(v.pitch + dy * 0.25, limits.pitch)
    } else {
      const mid = this.stage.project(v.center)
      s.view.center = within(
        v.center - (this.stage.position(mid.x + dx, mid.y + dy) - this.stage.position(mid.x, mid.y)),
        limits.center
      )
    }
    this.invalidate()
  }
  private clearGesture() {
    this.gesture = undefined
    this.ghost.hidden = this.tip.hidden = true
  }
  private up = (e: PointerEvent) => {
    const g = this.gesture
    if (!g || g.pointer !== e.pointerId) return
    this.move(e)
    this.clearGesture()
    this.suppressClick = true
    if (g.mode === 'add' && g.kind) {
      if (!g.travel || g.lastValid !== undefined) this.add(g.kind, g.lastValid)
      else this.message('拖动到三维导轨或光路图上即可添加元件。')
    } else if (g.mode === 'move') {
      this.commit(g.start)
      // A drag never moves the viewport. A deliberate click opens the fine controls.
      if (!g.travel && !this.immersive && !this.adjusting) {
        this.adjusting = true
        this.presentation()
      }
    } else this.refine()
  }
  private finish = () => {
    this.endSlider()
    const g = this.gesture
    if (!g) return
    this.clearGesture()
    this.commit(g.start)
  }
  private lost = (e: PointerEvent) => {
    if (this.gesture?.pointer === e.pointerId) this.finish()
  }
  private cancel = () => {
    if (this.gesture) {
      this.setup = this.gesture.start
      this.clearGesture()
      this.refine()
    }
    this.endSlider()
  }
  private key = (e: KeyboardEvent) => {
    if (!this.active || e.isComposing || e.defaultPrevented) return
    if (desktop && (e.key === 'F11' || (e.ctrlKey && e.code === 'KeyS'))) {
      e.preventDefault()
      if (!e.repeat) sendNative(e.key === 'F11' ? 'full' : 'save')
      return
    }
    if (this.library.visible) return
    const t = e.target as HTMLElement
    if (t.matches('input[type=number]')) {
      if (e.key === 'Enter') {
        e.preventDefault()
        t.blur()
      }
      if (e.key === 'Escape') {
        e.preventDefault()
        const input = t as HTMLInputElement
        input.value = this.el<HTMLInputElement>('[data-slider="' + input.dataset.number + '"]').value
        t.blur()
        this.invalidate()
      }
      return
    }
    if (e.key === 'Escape') {
      e.preventDefault()
      if (this.gesture) this.cancel()
      else if (!this.menu.hidden) this.hideMenu()
      else if (!e.repeat) {
        if (this.immersive) this.toggle('leave')
        else if (this.adjusting) this.toggle('dismiss')
        else if (this.plotting) this.toggle('collapse')
        else this.close()
      }
      return
    }
    if (this.gesture || e.altKey) return
    if (e.ctrlKey || e.metaKey) {
      if (['KeyZ', 'KeyY'].includes(e.code)) {
        e.preventDefault()
        this.restore(e.code === 'KeyY' || e.shiftKey)
      }
      return
    }
    if (t.matches('input') && e.key.startsWith('Arrow')) return
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      if (!this.selected) return
      e.preventDefault()
      const start = copy(this.setup)
      this.apply('x', this.selected.x + (e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 0.1 : 1))
      this.commit(start)
      return
    }
    if (e.repeat) return
    if (e.code === 'KeyI') this.toggle('clean')
    else if (e.code === 'KeyP' && !this.immersive) this.toggle('plot')
    else if (e.code === 'KeyE' && !this.immersive) this.toggle('adjust')
    else if (e.code === 'KeyL') this.el<HTMLButtonElement>('[data-ob="rays"]').click()
    else if (e.key === 'Delete') this.remove()
    else if (e.code === 'KeyR') {
      this.setup.view = homeView()
      this.invalidate()
    } else if (e.code === 'KeyB') this.close()
    else if (e.code === 'KeyM') {
      e.preventDefault()
      this.close('matter')
    } else if (e.key === '?') this.library.show(true)
  }
}
