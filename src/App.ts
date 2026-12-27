import { Vector3 } from 'three'
import { State, clamp, smooth } from './state'
import type { LampMode } from './state'
import { Viewer } from './render/renderer'
import { MatterWorkspace } from './matter/workspace'
import { Workspace } from './bench/workspace'
import { Controls } from './controls'
import { UI } from './ui'
import { metalIds, lensIds, crystalIds } from './catalog'
import { firstLens } from './optics/bench'
import type { Compare } from './state'
import { desktop, sendNative } from './desktop'
type Tween = { key: string; from: number; to: number; time: number; start: number }
export class App {
  readonly state = new State()
  readonly viewer: Viewer
  bench?: Workspace
  matter?: MatterWorkspace
  private get workspace() {
    return this.matter?.active ? this.matter : this.bench?.active ? this.bench : undefined
  }
  ui!: UI
  controls!: Controls
  private raf = 0
  private wake = 0
  private frameAt = 0
  private readonly softwareGL?: WebGL2RenderingContext
  private pendingSample: WebGLSync | null = null
  private changed = 0
  private draw = true
  private display = false
  private dead = false
  private tweens = new Map<string, Tween>()
  private reduced = matchMedia('(prefers-reduced-motion:reduce)')
  private intro = false
  private scan = false
  private before: LampMode | null = null
  private resizeObserver!: ResizeObserver
  private displayQuery?: MediaQueryList
  private density = 0
  private densityTimer = 0
  private pose: { q: State['q']; zoom: number; pitch: number; pivot: Vector3 } | null = null

  constructor(canvas: HTMLCanvasElement) {
    this.viewer = new Viewer(canvas)
    if (/SwiftShader|llvmpipe|softpipe/i.test(this.viewer.info.renderer))
      this.softwareGL = this.viewer.r.getContext() as WebGL2RenderingContext
  }
  async init() {
    await this.viewer.prepare()
    const s = this.state
    this.ui = new UI(s, this.action, this.stop)
    this.controls = new Controls(s, this.viewer, {
      stop: this.stop,
      action: this.action,
      invalidate: this.invalidate,
      focus: this.focus,
      blocked: () => this.ui.drawer || this.ui.gallery || !!this.workspace,
      inWorkspace: () => !!this.workspace
    })
    this.resize()
    this.resizeObserver = new ResizeObserver(() => {
      const v = this.viewer.info
      if (devicePixelRatio !== this.density) this.dprChanged()
      else if (innerWidth !== v.w || innerHeight !== v.h) this.resize()
    })
    // A display move can change the number of physical pixels even with
    // an unchanged CSS viewport. Keep a media-query fallback for WebKit.
    try {
      this.resizeObserver.observe(this.viewer.r.domElement, { box: 'device-pixel-content-box' })
    } catch {
      this.resizeObserver.observe(this.viewer.r.domElement)
    }
    this.watchDPR()
    document.addEventListener('visibilitychange', this.visibility)
    this.viewer.r.domElement.addEventListener('webglcontextlost', this.lost)
    if (!this.reduced.matches) {
      s.sweep = -0.195
      this.intro = true
    }
    this.paintGallery()
    if (this.viewer.errors.length) throw new Error('显卡无法编译着色器。' + this.viewer.errors[0])
    document.getElementById('boot')!.hidden = true
    document.body.dataset.ready = 'true'
    if (this.intro) this.tween('sweep', 0, 2200)
    this.invalidate()
    this.viewer
      .prewarm()
      .then(() => {
        document.body.dataset.warm = 'true'
      })
      .catch(console.warn)
  }
  private watchDPR = () => {
    this.displayQuery?.removeEventListener('change', this.dprChanged)
    this.density = devicePixelRatio
    this.watchQuietViewport()
    this.displayQuery = matchMedia('(resolution: ' + this.density + 'dppx)')
    if (this.displayQuery.matches)
      this.displayQuery.addEventListener('change', this.dprChanged, { once: true })
  }
  // Some engines change devicePixelRatio without emitting a resize or
  // resolution event when the CSS viewport stays constant. No frame is drawn
  // by this check. Suspend it entirely on hidden pages.
  private watchQuietViewport() {
    clearInterval(this.densityTimer)
    if (!document.hidden)
      this.densityTimer = window.setInterval(() => {
        if (this.density !== devicePixelRatio) this.dprChanged()
      }, 1200)
  }
  private dprChanged = () => {
    this.watchDPR()
    this.resize()
  }
  private resize = () => {
    this.viewer.portraitBand = this.ui.portraitBand()
    this.viewer.resize(this.state, innerWidth, innerHeight)
    if (this.workspace) return this.workspace.resize()
    this.invalidate()
  }
  private visibility = () => {
    this.watchQuietViewport()
    if (this.workspace) return this.workspace.visibility()
    if (document.hidden) {
      cancelAnimationFrame(this.raf)
      clearTimeout(this.wake)
      this.raf = this.wake = 0
    } else {
      this.frameAt = 0
      this.schedule()
    }
  }
  private lost = (e: Event) => {
    e.preventDefault()
    this.ui.message('显卡上下文中断，正在恢复…', 10000)
    this.viewer.r.domElement.addEventListener('webglcontextrestored', () => location.reload(), {
      once: true
    })
  }
  private tween(key: string, to: number, time: number) {
    const s = this.state as unknown as Record<string, number>
    this.tweens.delete(key)
    if (this.reduced.matches || Math.abs(s[key] - to) < 0.00001) {
      s[key] = to
      return
    }
    this.tweens.set(key, { key, from: s[key], to, time, start: performance.now() })
  }
  private lighting(mode: LampMode) {
    const s = this.state
    s.mode = mode
    this.tween('dark', mode === 1 ? 1 : 0, mode === 1 ? 2500 : 330)
    this.tween('uv', mode === 2 ? 1 : 0, 380)
  }
  private stop = () => {
    if (this.intro || this.scan) {
      this.tweens.delete('sweep')
      this.scan = this.intro = false
      this.schedule()
    }
  }
  private invalidate = () => {
    this.state.invalidateScene()
    this.draw = true
    this.changed = performance.now()
    this.schedule()
  }
  private schedule = () => {
    clearTimeout(this.wake)
    this.wake = 0
    if (!this.dead && !this.workspace && !this.raf && !document.hidden)
      this.raf = requestAnimationFrame(this.tick)
  }
  private releaseFence() {
    if (this.pendingSample) this.softwareGL?.deleteSync(this.pendingSample)
    this.pendingSample = null
  }
  // On a CPU renderer, queueing multiple old refinements can hold a new
  // specimen behind seconds of work. Only defer idle samples. Interaction
  // always submits immediately, and an untouched view reaches full quality.
  private paintGallery(refining = false) {
    const gl = this.softwareGL
    if (gl && this.pendingSample) {
      if (refining && gl.clientWaitSync(this.pendingSample, 0, 0) === gl.TIMEOUT_EXPIRED) return
      this.releaseFence()
    }
    this.viewer.frame(this.state, refining)
    if (gl && this.viewer.pipeline.samples < this.viewer.info.capacity)
      this.pendingSample = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
  }
  private tick = (now: number) => {
    this.raf = 0
    if (document.hidden || this.dead || this.workspace) return
    const s = this.state
    const dt = this.frameAt ? clamp((now - this.frameAt) / 1000, 0, 0.07) : 1 / 60
    this.frameAt = now
    let animated = false
    for (const [key, t] of this.tweens) {
      const f = clamp((now - t.start) / t.time)
      const x = t.from + (t.to - t.from) * smooth(f)
      ;(s as unknown as Record<string, number>)[key] = x
      if (key === 'sweep' && s.experiment) this.ui.updateRange('sweep', s.sweep)
      if (f === 1) {
        this.tweens.delete(key)
        if (key === 'sweep') this.scan = this.intro = false
      }
      animated = true
    }
    const lift = this.controls.holding ? 1 : 0
    if (s.lift !== lift) {
      s.lift += (lift - s.lift) * (this.reduced.matches ? 1 : 1 - Math.exp(-dt * 21))
      if (Math.abs(lift - s.lift) < 0.004) s.lift = lift
      animated = true
    }
    if (animated) {
      this.draw = true
      s.invalidateScene()
      this.changed = now
    }
    if (this.draw) {
      this.paintGallery()
      this.draw = false
      this.display = false
      this.ui.refresh(this.viewer.info, this.modified())
    } else if (this.display) {
      this.viewer.show(s)
      this.display = false
    } else if (
      !s.active &&
      now - this.changed >= 250 &&
      this.viewer.pipeline.samples < this.viewer.info.capacity
    ) {
      this.paintGallery(true)
    }
    if (this.tweens.size || Math.abs(lift - s.lift) > 0) this.schedule()
    else if (!s.active && this.viewer.pipeline.samples < this.viewer.info.capacity) {
      const pause = this.changed + 252 - now
      if (pause > 1) this.wake = window.setTimeout(this.schedule, pause)
      else this.schedule()
    }
  }
  private modified() {
    const s = this.state
    return !!(
      s.macro ||
      s.zoom !== 1 ||
      s.pitch !== 0 ||
      (Math.abs(s.sweep) > 0.001 && !this.intro) ||
      s.q.angleTo(s.standardPose) > 0.0002
    )
  }
  private focus = (point: Vector3 | null) => {
    const s = this.state
    this.stop()
    this.tweens.delete('zoom')
    if (!s.macro) {
      this.pose = { q: s.q.clone(), zoom: s.zoom, pitch: s.pitch, pivot: s.pivot.clone() }
      s.macro = true
      s.sweeping = false
      s.lift = 0
      if (point) s.pivot.copy(point)
      else if (s.steelProbe) s.pivot.copy(this.pose.pivot)
      else if (s.compare === 'metals') s.pivot.set(1, 3, 0)
      else if (s.compare === 'corundum') s.pivot.set(0.8, 1, 1.3)
      else if (s.comparison) s.pivot.set(0, 0, 0)
      else s.pivot.fromArray(s.entry.focus)
      s.anchor = s.pivot.clone().applyQuaternion(s.objectPose)
      this.tween('zoom', Math.max(s.zoom, s.steelProbe ? 4.6 : s.comparison ? 2.05 : s.entry.zoom), 370)
    } else {
      s.macro = false
      s.anchor = null
      if (this.pose) {
        s.q.copy(this.pose.q)
        s.pitch = this.pose.pitch
        s.pivot.copy(this.pose.pivot)
        this.tween('zoom', this.pose.zoom, 290)
      } else s.resetPose()
      this.pose = null
    }
    this.sync()
  }
  private sync(refresh = true) {
    const s = this.state
    this.tweenStage()
    this.viewer.r.domElement.classList.toggle('sweeping', s.sweeping)
    this.ui.build()
    this.ui.refresh(this.viewer.info, this.modified())
    this.viewer.portraitBand = this.ui.portraitBand()
    if (refresh) this.invalidate()
  }
  private tweenStage() {
    const s = this.state,
      goal = s.stage && !s.macro ? 1 : 0
    if (this.tweens.get('stageMix')?.to !== goal) this.tween('stageMix', goal, 240)
  }
  private endLab() {
    const s = this.state
    if (!s.experiment) return
    if (this.before !== null) {
      this.lighting(this.before)
      this.before = null
    }
    if (s.steelProbe) {
      this.tweens.delete('zoom')
      s.setSteelProbe(false)
    }
    if (s.id === 1 && s.zoom > 1 && !s.macro) {
      this.tweens.delete('zoom')
      s.resetPose()
    }
    const recenter = s.axial || s.flipped
    s.resetLab()
    if (recenter) {
      this.tweens.delete('zoom')
      this.pose = null
      s.resetPose()
    }
  }
  private setExperiment() {
    const s = this.state
    if (s.comparison) {
      this.leaveComparison()
      return
    }
    if (s.experiment) {
      this.endLab()
      return
    }
    s.experiment = true
    if (s.id === 1) {
      this.tweens.delete('zoom')
      s.resetPose()
      s.stage = true
    } else if (s.id === 2) {
      s.film = 65
    } else if (s.id === 3) s.backlight = true
    else if ([4, 5].includes(s.id)) this.runScan()
    else if (s.id === 6 || s.id === 8) {
      this.before = s.mode
      this.lighting(s.id === 6 ? 2 : 1)
    } else if (s.id === 7) s.tangent = true
    else if (s.id === 11 || s.id === 12 || s.id >= firstLens) {
      this.tweens.delete('zoom')
      this.pose = null
      s.axial = s.id >= firstLens
      s.resetPose()
      s.stage = true
      if (s.id === 12) {
        this.before = s.mode
        this.lighting(2)
      }
    }
  }
  private runScan() {
    const s = this.state
    if (this.reduced.matches) {
      s.sweep = s.sweep < 0 ? 0.35 : -0.35
      return
    }
    s.sweep = -0.64
    this.scan = true
    this.tween('sweep', 0.59, 2400)
  }
  private leaveComparison() {
    this.tweens.delete('zoom')
    this.state.compare = 'none'
    this.state.resetLab()
    this.state.resetPose()
  }
  private compare(theme: Exclude<Compare, 'none'>) {
    const s = this.state
    const gap = s.gap,
      chart = s.chart,
      coated = s.coated
    const keepUV =
      ((theme === 'corundum' && s.id === 6) || (theme === 'plates' && s.id === 12)) &&
      s.experiment &&
      s.mode === 2
    this.endLab()
    this.tweens.delete('zoom')
    if (keepUV) this.lighting(2)
    s.compare = theme
    if (theme === 'plates' || theme === 'optics') s.stage = true
    if (theme === 'optics') {
      s.gap = gap
      s.chart = chart
      s.coated = coated
      if (lensIds.includes(s.id)) {
        s.lensA = s.id
        s.lensB = s.id === 15 ? 13 : 15
      }
    }
    if (theme === 'corundum' && crystalIds.includes(s.id)) {
      s.crystalA = s.id === 9 ? 9 : 1
      s.crystalB = 6
    }
    if (theme === 'metals' && metalIds.includes(s.id)) {
      s.metalA = s.id
      if (s.metalA === s.metalB) s.metalB = s.metalA === 4 ? 5 : 4
    }
    s.resetPose()
    this.pose = null
  }
  private action = (name: string, v = 0) => {
    const s = this.state
    this.stop()
    if (name === 'bench' || name === 'matter') {
      if (this.ui.gallery || this.ui.drawer) return
      const enter = (dest?: 'bench' | 'matter') => {
        if (dest) return this.action(dest)
        this.frameAt = 0
        this.resize()
        this.viewer.r.domElement.focus({ preventScroll: true })
      }
      cancelAnimationFrame(this.raf)
      clearTimeout(this.wake)
      this.raf = this.wake = 0
      this.releaseFence()
      if (name === 'bench') {
        this.bench ??= new Workspace(this.viewer, enter)
        this.bench.open()
      } else {
        this.matter ??= new MatterWorkspace(this.viewer, enter)
        this.matter.open()
      }
      return
    }
    if (name === 'escape') {
      if (this.ui.gallery) name = 'gallery'
      else if (this.ui.drawer) name = 'archive'
      else if (s.macro) name = 'macro'
      else if (s.experiment) name = 'experiment'
      else if (s.sweeping) name = 'sweep'
      else if (s.comparison) name = 'compare'
      else name = 'reset'
    }
    if (name === 'gallery' || name === 'filter') {
      if (name === 'gallery') this.ui.gallery = !this.ui.gallery
      else this.ui.filter = v
      this.sync(false)
      return
    }
    if (name === 'save' || name === 'full') {
      if (desktop) sendNative(name)
      return
    }
    if (name === 'archive') {
      this.ui.drawer = !this.ui.drawer
      this.sync(false)
      return
    }
    if (name === 'macro') {
      this.focus(null)
      return
    }
    if (
      [
        'sweepValue',
        'film',
        'oxide',
        'years',
        'ev',
        'blueDepth',
        'density',
        'pl',
        'goldRough',
        'gap'
      ].includes(name)
    ) {
      const k = name === 'sweepValue' ? 'sweep' : name
      ;(s as unknown as Record<string, number>)[k] = v
      this.ui.updateRange(k, v)
      if (k === 'ev') {
        this.display = true
        this.schedule()
      } else this.invalidate()
      return
    }
    switch (name) {
      case 'select':
      case 'reset': {
        this.endLab()
        this.tweens.clear()
        this.before = null
        this.pose = null
        this.ui.gallery = false
        if (name === 'select') s.id = v
        s.compare = 'none'
        s.resetLab()
        s.resetPose()
        if (name === 'reset') {
          s.stage = true
          s.dark = s.uv = 0
          s.mode = 0
          s.violet = true
          s.ev = 0
        } else {
          s.dark = s.mode === 1 ? 1 : 0
          s.uv = s.mode === 2 ? 1 : 0
        }
        break
      }
      case 'lighting':
        this.lighting(v as LampMode)
        break
      case 'stage':
        s.stage = !s.stage
        break
      case 'sweep':
        s.sweeping = !s.sweeping
        if (s.sweeping) this.runScan()
        break
      case 'scan':
        this.runScan()
        break
      case 'experiment':
        this.setExperiment()
        break
      case 'silicon':
        s.siMode = v
        break
      case 'finish':
        s.ssp = !!v
        break
      case 'target': {
        const close = s.zoom > 1.4
        s.resetPose()
        this.tweens.delete('zoom')
        s.stage = true
        if (!close) {
          s.pivot.set(-4, 0.215, 0)
          this.tween('zoom', 2.5, 320)
        }
        break
      }
      case 'steps':
        s.steps = !!v
        break
      case 'oxideStep':
        s.steps = false
        s.film = v
        break
      case 'bluePreset':
        s.blueDepth = v / 100
        break
      case 'intaglio':
        s.intaglio = !s.intaglio
        break
      case 'inspect':
        s.inspect = !s.inspect
        if (s.inspect) s.stage = true
        break
      case 'chart':
        s.chart = v
        s.inspect = s.stage = true
        break
      case 'axial':
        s.axial = !!v
        this.tweens.delete('zoom')
        this.pose = null
        s.resetPose()
        break
      case 'flip':
        s.flipped = !s.flipped
        break
      case 'coat':
        s.coated = !s.coated
        break
      case 'back':
        s.backlight = !s.backlight
        break
      case 'steelProbe':
        this.tweens.delete('zoom')
        this.pose = null
        s.setSteelProbe(!s.steelProbe)
        break
      case 'tangent':
        s.tangent = !!v
        break
      case 'violet':
        s.violet = !s.violet
        break
      case 'age':
        s.years = v
        break
      case 'color':
        s.color = v
        break
      case 'equal':
        s.equalY = !s.equalY
        break
      case 'tone':
      case 'bloom': {
        if (name === 'tone') s.agx = !!v
        else s.bloom = !s.bloom
        this.sync(false)
        this.display = true
        this.schedule()
        return
      }
      case 'quality':
        s.quality = (['auto', 'eco', 'fine'] as const)[v]
        this.resize()
        break
      case 'compare':
        s.comparison
          ? this.leaveComparison()
          : this.compare(
              crystalIds.includes(s.id)
                ? 'corundum'
                : s.id >= firstLens
                  ? 'optics'
                  : s.id === 11 || s.id === 12
                    ? 'plates'
                    : 'metals'
            )
        break
      case 'corundum':
        this.compare('corundum')
        break
      case 'theme':
        this.compare((['metals', 'corundum', 'plates', 'optics'] as const)[v])
        break
      case 'layer':
        s.normalized = !!v
        break
      case 'crystalA':
      case 'crystalB':
      case 'lensA':
      case 'lensB': {
        const other = (
          { crystalA: 'crystalB', crystalB: 'crystalA', lensA: 'lensB', lensB: 'lensA' } as const
        )[name]
        if (s[other] === v) s[other] = s[name]
        s[name] = v
        break
      }
      case 'metalA':
        if (v === s.metalB) s.metalB = s.metalA
        s.metalA = v
        break
      case 'metalB':
        if (v === s.metalA) s.metalA = s.metalB
        s.metalB = v
        break
    }
    this.sync()
    if (name === 'sweep' && s.sweeping) this.ui.message('左右拖动，移动条形灯箱')
  }
  dispose() {
    if (this.dead) return
    this.dead = true
    clearInterval(this.densityTimer)
    cancelAnimationFrame(this.raf)
    clearTimeout(this.wake)
    this.resizeObserver.disconnect()
    this.displayQuery?.removeEventListener('change', this.dprChanged)
    document.removeEventListener('visibilitychange', this.visibility)
    this.viewer.r.domElement.removeEventListener('webglcontextlost', this.lost)
    this.matter?.dispose()
    this.bench?.dispose()
    this.controls.dispose()
    this.ui.dispose()
    this.releaseFence()
    this.viewer.dispose()
  }
}
