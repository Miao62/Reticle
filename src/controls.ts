import { Quaternion, Vector2, Vector3 } from 'three'
import { catalog } from './catalog'
import { desktop } from './desktop'
import { clamp, rad } from './state'
import type { State } from './state'
import type { Viewer } from './render/renderer'
import type { Action } from './ui'
interface ControlsAPI {
  stop: () => void
  invalidate: () => void
  focus: (p: Vector3 | null) => void
  action: Action
  blocked: () => boolean
  inWorkspace: () => boolean
}
const X = new Vector3(1, 0, 0),
  Y = new Vector3(0, 1, 0)
export class Controls {
  private pointers = new Map<number, Vector2>()
  private start = new Vector2()
  private downAt = 0
  private lastTap = 0
  private lastPos = new Vector2()
  private lightDrag = false
  private pinch = false
  private prevDistance = 1
  private travel = 0
  private canvas: HTMLCanvasElement
  private s: State
  private viewer: Viewer
  private api: ControlsAPI
  private events = new AbortController()
  constructor(s: State, viewer: Viewer, api: ControlsAPI) {
    this.viewer = viewer
    this.s = s
    this.canvas = viewer.r.domElement
    this.api = api
    const c = this.canvas,
      opt = { signal: this.events.signal }
    c.addEventListener('pointerdown', this.down, opt)
    c.addEventListener('pointermove', this.move, opt)
    c.addEventListener('pointerup', this.up, opt)
    c.addEventListener('pointercancel', this.up, opt)
    c.addEventListener('lostpointercapture', this.up, opt)
    c.addEventListener('wheel', this.wheel, { ...opt, passive: false })
    c.addEventListener('dblclick', this.double, opt)
    window.addEventListener('keydown', this.key, opt)
    window.addEventListener('blur', this.release, opt)
    window.addEventListener('pointerdown', api.stop, { capture: true, ...opt })
  }
  get holding() {
    return this.pointers.size > 0 && !this.lightDrag && !this.pinch && this.travel > 2 && !this.s.macro
  }
  private distance() {
    const a = [...this.pointers.values()]
    return Math.max(1, a[0].distanceTo(a[1]))
  }
  private release = () => {
    if (!this.pointers.size && !this.s.active) return
    this.canvas.classList.toggle('sweeping', this.s.sweeping)
    this.pointers.clear()
    this.s.active = false
    this.pinch = false
    this.canvas.classList.remove('drag')
    this.api.invalidate()
  }
  private down = (e: PointerEvent) => {
    if (e.button !== 0 || this.api.blocked()) return
    this.canvas.focus({ preventScroll: true })
    this.canvas.setPointerCapture(e.pointerId)
    const p = new Vector2(e.clientX, e.clientY)
    this.pointers.set(e.pointerId, p)
    if (this.pointers.size === 1) {
      this.start.copy(p)
      this.travel = 0
      this.downAt = performance.now()
      this.lightDrag = e.shiftKey || this.s.sweeping
      this.s.active = true
      this.canvas.classList.add('drag')
      if (this.lightDrag) this.canvas.classList.add('sweeping')
    } else if (this.pointers.size === 2) {
      this.pinch = true
      this.prevDistance = this.distance()
    }
    this.api.invalidate()
  }
  private sphere(x: number, y: number) {
    const w = this.canvas.clientWidth,
      h = this.canvas.clientHeight,
      k = 2 / Math.min(w, h)
    const u = (x - w / 2) * k,
      v = (h / 2 - y) * k
    const r2 = u * u + v * v
    return new Vector3(u, v, r2 <= 0.5 ? Math.sqrt(1 - r2) : 0.5 / Math.sqrt(r2))
      .normalize()
      .applyQuaternion(this.viewer.camera.quaternion)
  }
  private move = (e: PointerEvent) => {
    const prev = this.pointers.get(e.pointerId)
    if (!prev) return
    const { s } = this,
      dx = e.clientX - prev.x,
      dy = e.clientY - prev.y
    const old = prev.clone()
    prev.set(e.clientX, e.clientY)
    this.travel = Math.max(this.travel, this.start.distanceTo(prev))
    if (this.pointers.size > 1) {
      const d = this.distance()
      this.zoom(d / this.prevDistance)
      this.prevDistance = d
      return
    }
    if (this.pinch || this.travel < 2) return
    if (this.lightDrag || e.shiftKey) {
      this.lightDrag = true
      this.canvas.classList.add('sweeping')
      this.api.action('sweepValue', clamp(s.sweep + (dx * 2.6) / this.canvas.clientWidth, -1, 1))
      return
    }
    if (s.macro) {
      const a = this.sphere(old.x, old.y),
        b = this.sphere(e.clientX, e.clientY)
      s.q.premultiply(new Quaternion().setFromUnitVectors(a, b)).normalize()
    } else {
      const scale = 3.35 / Math.min(this.canvas.clientWidth, this.canvas.clientHeight)
      const pitch = clamp(s.pitch + dy * scale, -80 * rad, 80 * rad)
      const right = X.clone().applyQuaternion(this.viewer.camera.quaternion)
      const vertical = Y.clone().applyQuaternion(this.viewer.camera.quaternion)
      s.q.premultiply(new Quaternion().setFromAxisAngle(vertical, dx * scale))
      s.q.premultiply(new Quaternion().setFromAxisAngle(right, pitch - s.pitch)).normalize()
      s.pitch = pitch
    }
    this.api.invalidate()
  }
  private up = (e: PointerEvent) => {
    if (!this.pointers.delete(e.pointerId)) return
    if (this.pointers.size) return
    if (
      e.type === 'pointerup' &&
      e.pointerType === 'touch' &&
      !this.pinch &&
      this.travel < 7 &&
      performance.now() - this.downAt < 340
    ) {
      const time = performance.now(),
        p = new Vector2(e.clientX, e.clientY)
      if (time - this.lastTap < 345 && this.lastPos.distanceTo(p) < 31) {
        this.hit(e.clientX, e.clientY)
        this.lastTap = 0
      } else {
        this.lastTap = time
        this.lastPos.copy(p)
      }
    }
    this.canvas.classList.toggle('sweeping', this.s.sweeping)
    this.release()
  }
  private zoom(factor: number) {
    this.s.zoom = clamp(this.s.zoom * factor, this.s.macro ? 1 : 0.65, this.s.macro ? 18 : 3.3)
    this.api.invalidate()
  }
  private wheel = (e: WheelEvent) => {
    if (this.api.blocked()) return
    e.preventDefault()
    this.api.stop()
    this.zoom(Math.exp(-clamp(e.deltaY * (e.deltaMode === 1 ? 0.018 : 0.0014), -0.55, 0.55)))
  }
  private hit(x: number, y: number) {
    const p = this.viewer.pick(this.s, x / this.canvas.clientWidth, y / this.canvas.clientHeight)
    if (p || this.s.macro) this.api.focus(p)
  }
  private double = (e: MouseEvent) => {
    if (
      !this.api.blocked() &&
      !(e as MouseEvent & { sourceCapabilities?: { firesTouchEvents: boolean } }).sourceCapabilities
        ?.firesTouchEvents
    )
      this.hit(e.clientX, e.clientY)
  }
  private key = (e: KeyboardEvent) => {
    if (this.api.inWorkspace()) return
    if (desktop && ((e.ctrlKey && e.code === 'KeyS') || e.key === 'F11')) {
      e.preventDefault()
      if (!e.repeat) this.api.action(e.key === 'F11' ? 'full' : 'save')
      return
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return
    if (e.repeat && e.key !== '+' && e.key !== '-') return
    this.api.stop()
    const target = e.target as HTMLElement
    if (e.key === 'Escape') {
      e.preventDefault()
      this.api.action('escape')
      return
    }
    if (this.api.blocked() || target.matches('input,select,textarea,summary')) return
    if (e.key.toLowerCase() === 'b') {
      e.preventDefault()
      this.api.action('bench')
    } else if (e.code === 'KeyM') {
      e.preventDefault()
      this.api.action('matter')
    } else if (e.key.toLowerCase() === 'g') this.api.action('gallery')
    else if (e.key.toLowerCase() === 'r') this.api.action('reset')
    else if (e.code === 'Space') {
      if (target.closest('button') && target.matches(':focus-visible')) return
      e.preventDefault()
      this.api.action('experiment')
    } else if (e.shiftKey && /^Digit[1-8]$/.test(e.code))
      this.api.action('select', Number(e.code.slice(-1)) + 8)
    else if (/^[1-9]$/.test(e.key)) this.api.action('select', Number(e.key) - 1)
    else if (e.key === '0') this.api.action('select', 9)
    else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft')
      this.api.action(
        'select',
        (this.s.id + (e.key === 'ArrowRight' ? 1 : catalog.length - 1)) % catalog.length
      )
    else if (e.key === '+' || e.key === '=') this.zoom(1.15)
    else if (e.key === '-') this.zoom(1 / 1.15)
  }
  dispose() {
    this.events.abort()
  }
}
