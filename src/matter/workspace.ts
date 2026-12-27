import { Vector3 } from 'three'
import { desktop, sendNative } from '../desktop'
import { clamp } from '../state'
import type { Viewer } from '../render/renderer'
import { Laboratory, media } from './lab'
import type { Medium } from './lab'
import type { Feed } from './water'
import { monitor, NX, NY } from './air'
import type { AirView, Obstacle } from './air'
import { MatterStage } from './stage'
import { layout, settings, pic, titles } from './panel'
import { Meter } from './meter'
import { RADIUS } from './collisions'
import type { Pattern } from './collisions'
import { metalName } from './impact'
import type { Metal } from './impact'
import { BilliardsRoom } from '../billiards/room'
import './matter.css'

type Drag = {
  moved?: boolean
  id: number
  kind: 'orbit' | 'water' | 'tank' | 'gel' | 'solid' | 'air' | 'orb' | 'aim'
  x: number
  y: number
  dx: number
  dy: number
  p: Vector3
  u: number
  z: number
}
export class MatterWorkspace {
  readonly root = document.createElement('section')
  readonly sim = new Laboratory()
  readonly stage: MatterStage
  room?: BilliardsRoom
  private beforeRoom = 0
  private screen: HTMLElement
  private meter: Meter
  private hud = document.getElementById('hud')!
  private dialog: HTMLDialogElement
  private events = new AbortController()
  private bounds!: DOMRect
  private observer: ResizeObserver
  private drag?: Drag
  private fixed: HTMLElement
  private probe: HTMLElement
  private sensor = false
  private cursor?: { x: number; y: number }
  private probeTime = 0
  private measure = true
  private dirty = true
  private raf = 0
  private last = 0
  private notice = 0
  private immersive = false
  private waterMode: Medium = 'water'
  active = false

  private el<T extends HTMLElement = HTMLElement>(s: string) {
    return this.root.querySelector<T>(s)!
  }
  constructor(
    private viewer: Viewer,
    private navigate: (to?: 'bench') => void
  ) {
    const { root } = this
    root.id = 'matterLab'
    root.hidden = true
    root.setAttribute('aria-label', '物态仿真')
    root.innerHTML = layout()
    document.getElementById('museum')!.appendChild(root)
    this.stage = new MatterStage(viewer, this.sim)
    this.meter = new Meter(root)
    this.screen = this.el('.ml-stage')
    this.probe = this.el('.ml-probe')
    this.fixed = this.el('.ml-monitor')
    this.dialog = this.el('dialog')
    const options = { signal: this.events.signal }
    root.addEventListener('click', this.click, options)
    root.addEventListener('input', this.input, options)
    this.screen.addEventListener('contextmenu', (e) => e.preventDefault(), options)
    this.screen.addEventListener('wheel', this.wheel, { passive: false, ...options })
    this.screen.addEventListener('pointerdown', this.down, options)
    this.screen.addEventListener('pointermove', this.move, options)
    this.screen.addEventListener('pointerleave', this.hideProbe, options)
    this.screen.addEventListener('pointerup', this.finish, options)
    this.screen.addEventListener('pointercancel', this.finish, options)
    this.screen.addEventListener('lostpointercapture', this.finish, options)
    window.addEventListener('keydown', this.key, options)
    window.addEventListener('blur', this.finish, options)
    window.addEventListener('reticle-native', this.native, options)
    this.dialog.addEventListener(
      'close',
      () => {
        this.last = 0
        this.invalidate()
      },
      options
    )
    this.observer = new ResizeObserver(this.resize)
    this.observer.observe(this.screen)
    this.observer.observe(this.el('.ml-chart'))
  }
  open() {
    if (this.active) return
    this.active = true
    this.viewer.pipeline.releaseTargets()
    this.hud.hidden = this.hud.inert = this.viewer.r.domElement.inert = true
    this.root.hidden = false
    this.screen.focus({ preventScroll: true })
    this.sync()
    this.resize()
  }
  close(to?: 'bench') {
    this.finish()
    this.stop()
    this.active = false
    this.hud.hidden = this.hud.inert = this.viewer.r.domElement.inert = false
    this.root.hidden = true
    this.stage.suspend()
    this.navigate(to)
  }
  dispose() {
    this.stop()
    this.finish()
    this.events.abort()
    this.observer.disconnect()
    clearTimeout(this.notice)
    this.room?.dispose()
    this.stage.dispose()
    this.root.remove()
  }
  visibility() {
    if (this.room?.active) {
      if (document.hidden) this.room.pause()
      else this.room.resize()
      return
    }
    if (document.hidden) {
      this.finish()
      this.stop()
    } else this.resize()
  }
  private stop() {
    cancelAnimationFrame(this.raf)
    this.last = this.raf = 0
  }
  resize = () => {
    if (!this.active) return
    if (this.room?.active) return this.room.resize()
    this.measure = true
    this.hideProbe()
    this.invalidate()
  }
  private invalidate = () => {
    this.dirty = true
    this.schedule()
  }
  private schedule() {
    if (!this.raf && this.active && !this.room?.active && !document.hidden)
      this.raf = requestAnimationFrame(this.frame)
  }
  private frame = (now: number) => {
    this.raf = 0
    if (!this.active || document.hidden) return
    if (this.measure) {
      this.bounds = this.screen.getBoundingClientRect()
      this.measure = false
    }
    const elapsed = this.last ? (now - this.last) / 1000 : 0
    this.last = now
    const steps = this.dialog.open ? 0 : this.sim.advance(elapsed)
    if (steps || this.dirty) {
      this.stage.render(this.bounds)
      if (this.dirty) {
        this.fixed.hidden = !this.sensor || this.immersive || this.sim.mode !== 'air'
        if (!this.fixed.hidden) {
          const q = this.stage.project((monitor.x - 0.5) * NX, 0.05, (monitor.z - 0.5) * NY)
          this.fixed.style.transform = 'translate(' + q.x + 'px,' + q.y + 'px)'
          this.fixed.classList.toggle('blocked', this.sim.air.downstream() === null)
        }
      }
      if (this.sensor && this.cursor && (this.dirty || now - this.probeTime > 65)) {
        this.readProbe(this.cursor.x, this.cursor.y)
        this.probeTime = now
      }
      this.meter.draw(this.sim, this.dirty)
      this.dirty = false
    }
    if (!this.sim.paused && !this.dialog.open) this.schedule()
  }
  private hideProbe = () => {
    this.cursor = undefined
    this.probe.hidden = true
  }
  private readProbe(x: number, y: number, pick = this.stage.pick(x, y)) {
    const { probe, sim } = this
    if (!pick || this.drag || this.immersive) {
      probe.hidden = true
      return
    }
    const { kind, u, z, point } = pick
    let value = ''
    if (kind === 'water') {
      const h = sim.water.sample(u, z)
      value = h === null ? '挡板' : `水位 ${h >= 0 ? '+' : ''}${h.toFixed(2)} mm`
    } else if (kind === 'gel') value = `表面高度 ${point.y.toFixed(2)} cm`
    else if (kind === 'tank') value = `标高 ${z.toFixed(1)} cm`
    else if (kind === 'solid') value = '拖动障碍物'
    else if (kind === 'aim') value = '拖动调整落点'
    else if (kind === 'orb') {
      const b = sim.collision.balls[u]
      const phase =
        b.slip > 0.0001 ? '滑动' : b.speed > 0.0001 ? '滚动' : b.angularSpeed > 0.001 ? '自旋' : '静止'
      value =
        metalName[b.metal] +
        '球 · ' +
        phase +
        ' · ' +
        b.mass.toFixed(2) +
        ' kg · ' +
        b.speed.toFixed(2) +
        ' m/s · ' +
        b.angularSpeed.toFixed(1) +
        ' rad/s'
    } else {
      const [a, b] = sim.air.at(u, z)
      value = `流速 ${Math.hypot(a, b).toFixed(2)} m/s`
    }
    probe.textContent = value
    probe.hidden = false
    const w = kind === 'orb' ? probe.offsetWidth + 4 : 144
    probe.style.left = clamp(x + 14, 4, Math.max(4, this.bounds.width - w)) + 'px'
    probe.style.top = (y < 44 ? y + 15 : y - 38) + 'px'
  }
  private notify(message: string) {
    const tip = this.el('.ml-toast')
    tip.textContent = message
    tip.hidden = false
    clearTimeout(this.notice)
    this.notice = window.setTimeout(() => (tip.hidden = true), 1950)
  }
  private native = (e: Event) => {
    if (!this.active) return
    const s = (e as CustomEvent<string>).detail
    if (this.room?.active && (s === 'saved' || s === 'failed')) {
      this.room.notify(s === 'saved' ? '已保存 PNG 截图' : '未能保存截图')
      return
    }
    if (s === 'saved' || s === 'failed') this.notify(s === 'saved' ? '已保存 PNG 截图' : '未能保存截图')
    if (s === 'windowed' || s === 'fullscreen')
      this.el('[data-ml="full"]').setAttribute('aria-pressed', String(s === 'fullscreen'))
  }
  private transport() {
    const { paused, rate } = this.sim
    this.meter.clock(this.sim.time)
    const pause = this.el('[data-ml="pause"]')
    pause.innerHTML = pic(paused ? 'start' : 'pause')
    pause.title = paused ? '继续 (空格)' : '暂停 (空格)'
    pause.setAttribute('aria-label', pause.title)
    this.root.classList.toggle('ml-paused', paused)
    this.el('.ml-state').textContent = paused ? '已暂停' : '运行中'
    this.root.querySelector('[data-ml="slow"]')?.setAttribute('aria-pressed', String(rate === 0.25))
    for (const b of this.root.querySelectorAll<HTMLElement>('[data-rate]'))
      b.setAttribute('aria-pressed', String(Number(b.dataset.rate) === rate))
  }
  private controls() {
    this.el('.ml-params').innerHTML = settings(this.sim)
    this.ballControls()
    const { mode, air } = this.sim
    const key = this.el('.ml-key')
    key.hidden = mode !== 'air' || air.view === 'smoke'
    key.innerHTML = air.view === 'speed' ? '0 <i></i> ≥ 1.92 m/s' : '逆时针 <i class="curl"></i> 顺时针'
  }
  private ballControls() {
    const b = this.sim.ball
    const recall = this.root.querySelector<HTMLButtonElement>('[data-ml="recall"]')
    if (b && recall) recall.disabled = !b.visible
  }
  private sync() {
    const { sim } = this,
      t = titles[sim.mode]
    this.root.dataset.mode = sim.mode
    this.el('.ml-head b').textContent = '0' + (sim.mode === 'tank' ? 1 : media.indexOf(sim.mode) + 1)
    this.el('.ml-head h1').textContent = t[2]
    this.el('.ml-head p').textContent = t[3]
    this.el('.ml-note b').textContent = t[8]
    this.el('.ml-note p').textContent = t[9]
    for (const b of this.root.querySelectorAll<HTMLElement>('[data-medium]'))
      b.setAttribute('aria-pressed', String(b.dataset.medium === (sim.mode === 'tank' ? 'water' : sim.mode)))
    this.controls()
    this.transport()
    this.angles()
    this.meter.change(sim)
    this.invalidate()
  }
  private angles() {
    const tank = this.sim.mode === 'tank'
    const top = tank ? this.sim.view.pitch === 0 : this.sim.view.pitch > 89
    const overhead = this.el('[data-ml="overhead"]')
    overhead.title = tank ? '正视观察' : '俯视观察'
    overhead.setAttribute('aria-label', overhead.title)
    overhead.innerHTML = pic(tank ? 'front' : 'top')
    this.el('[data-ml="perspective"]').setAttribute('aria-pressed', String(!top))
    this.el('[data-ml="overhead"]').setAttribute('aria-pressed', String(top))
  }
  private switch(m: Medium) {
    if (m === this.sim.mode) return
    this.finish()
    this.last = 0
    this.stage.releasePasses()
    this.hideProbe()
    this.sim.select(m)
    if (m === 'water' || m === 'tank') this.waterMode = m
    this.el('.ml-toast').hidden = true
    this.el('.ml-side').scrollTop = 0
    this.sync()
  }
  private click = (e: MouseEvent) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button')
    if (!b) return
    // Pointer clicks should leave the global pause shortcut on the stage.
    // Keyboard navigation keeps native Space/Enter activation for buttons.
    if (e.detail > 0 && !this.dialog.open) this.screen.focus({ preventScroll: true })
    const { medium, ml, pick, rate, val } = b.dataset,
      { sim } = this,
      { air, water } = sim
    if (medium) return this.switch(medium === 'water' ? this.waterMode : (medium as Medium))
    if (rate) {
      sim.rate = Number(rate)
      this.transport()
      this.invalidate()
    } else if (pick && val) {
      if (pick === 'basin') return this.switch(val as Medium)
      if (pick === 'level') {
        this.finish()
        sim.prepare(Number(val))
        this.hideProbe()
      }
      if (pick === 'pattern' || pick === 'metal') {
        this.finish()
        if (pick === 'pattern') sim.collision.arrange(val as Pattern)
        else sim.collision.setMaterial(val as Metal)
        sim.trace.reset()
      }
      if (pick === 'tool') sim.collision.sling = val === 'sling'
      if (pick === 'source') water.source = val as Feed
      if (pick === 'shape') {
        air.shape = val as Obstacle
        air.configure()
      }
      if (pick === 'view') air.view = val as AirView
      this.controls()
      this.invalidate()
    } else if (ml) this.command(ml)
  }
  private command(id: string) {
    const { sim } = this,
      { water, air, gel } = sim
    switch (id) {
      case 'eight': {
        if (sim.mode !== 'collision' || !sim.collision.sling) return
        this.finish()
        this.stop()
        this.hideProbe()
        this.stage.suspend()
        this.el('.ml-toast').hidden = true
        this.beforeRoom = this.el('.ml-side').scrollTop
        this.room ??= new BilliardsRoom(this.viewer, () => {
          this.root.hidden = false
          this.last = 0
          this.el('.ml-side').scrollTop = this.beforeRoom
          this.el('[data-ml="eight"]').focus({ preventScroll: true })
          this.resize()
        })
        this.root.hidden = true
        this.room.open()
        return
      }
      case 'fire':
        if (sim.mode === 'air') return
        this.finish()
        this.hideProbe()
        sim.launch()
        // A drop joins the running simulation. Preserve the clock of any
        // moving gel or water. A table replay resets the entire scene.
        if (sim.mode === 'collision') this.last = 0
        this.ballControls()
        if (sim.paused) this.notify('已就绪，按空格继续或按句点单步')
        break
      case 'slow':
        sim.rate = sim.rate === 0.25 ? 1 : 0.25
        this.transport()
        break
      case 'recall':
        this.finish()
        sim.recall()
        this.ballControls()
        break
      case 'restore':
        this.finish()
        sim.restoreGel()
        this.controls()
        break
      case 'arrange':
        this.finish()
        sim.collision.restore()
        sim.trace.reset()
        break
      case 'arrows':
      case 'trails':
        sim.collision[id] = !sim.collision[id]
        this.controls()
        break
      case 'back':
        return this.close()
      case 'bench':
        return this.close('bench')
      case 'probe':
        this.sensor = !this.sensor
        this.hideProbe()
        this.el('[data-ml="probe"]').setAttribute('aria-pressed', String(this.sensor))
        this.invalidate()
        if (this.sensor) this.notify(sim.mode === 'air' ? '金色十字标出下游测点' : '移动指针读取局部数据')
        return
      case 'help':
        this.finish()
        this.dialog.showModal()
        this.stop()
        return
      case 'close':
        this.dialog.close()
        return
      case 'save':
      case 'full':
        return sendNative(id)
      case 'clean':
      case 'leave':
        this.immersive = !this.immersive
        this.root.classList.toggle('ml-clean', this.immersive)
        this.screen.focus({ preventScroll: true })
        this.resize()
        return
      case 'reset':
        this.finish()
        sim.reset()
        this.last = 0
        this.sync()
        return
      case 'step':
        sim.paused = true
        sim.step()
        this.transport()
        break
      case 'pause':
        sim.paused = !sim.paused
        this.last = 0
        this.transport()
        break
      case 'home':
      case 'perspective':
      case 'overhead':
        sim.resetView()
        if (id === 'overhead') Object.assign(sim.view, { yaw: 0, pitch: sim.mode === 'tank' ? 0 : 89.99 })
        this.angles()
        break
      case 'press':
      case 'push':
      case 'toss':
        gel[id]()
        this.ballControls()
        if (sim.paused) this.notify('已施力，单步或继续观察')
        break
      case 'shake':
        sim.tank.shake()
        if (sim.paused) this.notify('晃动就绪，单步或继续观察')
        break
      case 'dam':
      case 'settle':
        sim.tank.rocking = false
        sim.tank.reset(id === 'dam')
        sim.trace.reset()
        this.controls()
        break
      case 'particles':
        sim.tank.particles = !sim.tank.particles
        this.controls()
        break
      case 'rocking':
        sim.tank.rocking = !sim.tank.rocking
        this.controls()
        break
      case 'gust':
        air.gustNow()
        if (sim.paused) this.notify('阵风就绪，单步或继续观察')
        break
      case 'still':
        water.clear()
        water.source = 'manual'
        sim.trace.reset()
        this.controls()
        break
      case 'center':
        air.cx = 0.325
        air.cz = 0.5
        air.configure()
        break
      case 'baffle':
        water.configure(!water.baffle)
        this.controls()
        break
      case 'grid':
        sim.grid = !sim.grid
        this.controls()
        break
      case 'streams':
        air.streams = !air.streams
        this.controls()
        break
      case 'cage':
        gel.cage = !gel.cage
        this.controls()
        break
    }
    this.invalidate()
  }
  private input = (e: Event) => {
    const input = e.target as HTMLInputElement
    const { dial, decimals, factor } = input.dataset
    if (!dial) return
    const raw = input.valueAsNumber
    const body = this.sim.body as unknown as Record<string, number>
    body[dial] = raw / Number(factor)
    if (dial === 'fill') {
      this.sim.tank.reset()
      this.ballControls()
      this.sim.trace.reset()
      this.el('#ml-count').textContent = this.sim.tank.count + ' 粒子'
    }
    if (['angle', 'diameter'].includes(dial)) this.sim.air.configure()
    input.style.setProperty(
      '--pos',
      (100 * (raw - Number(input.min))) / (Number(input.max) - Number(input.min)) + '%'
    )
    input.previousElementSibling!.firstChild!.textContent = raw.toFixed(Number(decimals)) + ' '
    this.invalidate()
  }
  private wheel = (e: WheelEvent) => {
    e.preventDefault()
    const v = this.sim.view
    v.zoom = clamp(v.zoom * Math.exp(-e.deltaY * (e.deltaMode ? 0.028 : 0.0011)), 0.68, 2.6)
    this.invalidate()
  }
  private down = (e: PointerEvent) => {
    if (this.drag || !e.isPrimary || !this.bounds) return
    e.preventDefault()
    this.screen.focus({ preventScroll: true })
    const x = e.clientX - this.bounds.left,
      y = e.clientY - this.bounds.top
    const q = e.button === 0 && !e.shiftKey ? this.stage.pick(x, y) : null
    const { water, air, gel, ink } = this.sim
    const d: Drag = (this.drag = {
      id: e.pointerId,
      kind: q?.kind ?? 'orbit',
      x,
      y,
      p: q?.point ?? new Vector3(),
      dx: 0,
      dy: 0,
      u: q?.u ?? 0,
      z: q?.z ?? 0
    })
    this.hideProbe()
    this.screen.setPointerCapture(d.id)
    this.screen.dataset.drag = d.kind
    if (q?.kind === 'orb') {
      this.sim.collision.grab(q.u, q.point.x / 100, q.point.z / 100)
      this.sim.trace.reset()
    }
    if (q?.kind === 'aim') {
      const b = this.sim.ball!
      if (q.u) {
        d.dx = b.x - q.point.x * 0.01
        d.dy = b.z - q.point.z * 0.01
      } else this.sim.bed?.aim(q.point.x * 0.01, q.point.z * 0.01)
    }
    if (q?.kind === 'tank') this.sim.tank.grab(q.u, q.z)
    if (q?.kind === 'water') water.drop(q.u, q.z)
    if (q?.kind === 'air') {
      air.stir(q.u, q.z)
      ink.inject(q.u, q.z)
    }
    if (q?.kind === 'gel') gel.grab([q.point.x / 100, q.point.y / 100, q.point.z / 100])
    if (q?.kind === 'solid') {
      d.dx = air.cx - q.u
      d.dy = air.cz - q.z
    }
    this.invalidate()
  }
  private move = (e: PointerEvent) => {
    const d = this.drag
    if (!this.bounds) return
    const x = e.clientX - this.bounds.left,
      y = e.clientY - this.bounds.top
    if (!d) {
      const point = this.stage.pick(x, y),
        hit = point?.kind
      if (this.sensor) {
        this.cursor = { x, y }
        this.readProbe(x, y, point)
      }
      this.screen.style.cursor =
        hit === 'solid' || hit === 'aim'
          ? 'move'
          : hit === 'water' || hit === 'air' || hit === 'tank'
            ? 'crosshair'
            : 'grab'
      return
    }
    if (e.pointerId !== d.id) return
    const { view, air, water, gel, ink } = this.sim
    const dx = x - d.x,
      dy = y - d.y
    if (Math.hypot(dx, dy) > 3) d.moved = true
    if (d.kind === 'orbit') {
      view.yaw -= dx * 0.37
      if (this.sim.mode === 'tank') {
        view.yaw = clamp(view.yaw, -39, 39)
        view.pitch = clamp(view.pitch + dy * 0.3, 0, 33)
      } else view.pitch = clamp(view.pitch + dy * 0.3, 9, 89.99)
      this.angles()
    } else if (d.kind === 'aim') {
      const p = this.stage.plane(x, y, this.sim.ball!.targetY * 100)
      if (p) this.sim.bed?.aim(p.x * 0.01 + d.dx, p.z * 0.01 + d.dy)
    } else if (d.kind === 'orb') {
      const p = this.stage.plane(x, y, RADIUS * 100)
      if (p) this.sim.collision.dragTo(p.x * 0.01, p.z * 0.01)
    } else if (d.kind === 'tank') {
      const p = this.stage.plane(x, y)
      if (p) this.sim.tank.drag(p.x + 42, p.y + 23)
    } else if (d.kind === 'gel') {
      const p = this.stage.pull(d.p, dx, dy)
      gel.drag(p.x / 100, p.y / 100, p.z / 100)
    } else {
      const p = this.stage.plane(x, y)
      if (!p) return
      const u = clamp(p.x / (d.kind === 'water' ? 120 : 168) + 0.5),
        z = clamp(p.z / 80 + 0.5)
      const du = u - d.u,
        dz = z - d.z,
        dist = Math.hypot(du, dz * 0.6)
      if (d.kind === 'solid') {
        air.cx = u + d.dx
        air.cz = z + d.dy
        air.configure(24)
        air.stir(air.cx, air.cz, du * 53, dz * 33, 0)
      } else if (dist > 0.006) {
        const steps = Math.min(24, Math.ceil(dist / 0.018))
        for (let k = 1; k <= steps; k++) {
          const a = d.u + (du * k) / steps,
            b = d.z + (dz * k) / steps
          if (d.kind === 'water') water.drop(a, b, 0.34, 3.48)
          else {
            air.stir(a, b, clamp(du * 94, -2, 2), clamp(dz * 64, -2, 2), 0.14)
            ink.inject(a, b, 0.76)
          }
        }
      } else return
      d.u = u
      d.z = z
    }
    if (d.kind !== 'gel') {
      d.x = x
      d.y = y
    }
    this.invalidate()
  }
  private finish = (e?: Event) => {
    if (!this.drag || (e instanceof PointerEvent && e.pointerId !== this.drag.id)) return
    if (this.drag.kind === 'orb') {
      if (this.sim.collision.release(e?.type !== 'pointerup')) this.sim.trace.reset()
      this.last = 0
      this.invalidate()
    }
    if (this.drag.kind === 'solid') {
      this.sim.air.configure()
      this.invalidate()
    }
    if (this.drag.kind === 'gel' && !this.drag.moved && e?.type === 'pointerup') this.sim.gel.poke()
    const id = this.drag.id
    this.drag = undefined
    this.sim.gel.release()
    if (this.sim.mode === 'tank') {
      this.sim.tank.release()
      this.invalidate()
    }
    if (this.screen.hasPointerCapture(id)) this.screen.releasePointerCapture(id)
    delete this.screen.dataset.drag
  }
  private key = (e: KeyboardEvent) => {
    if (!this.active || e.defaultPrevented || e.isComposing) return
    if (this.dialog.open) return
    if (desktop && (e.key === 'F11' || (e.ctrlKey && e.code === 'KeyS'))) {
      e.preventDefault()
      sendNative(e.key === 'F11' ? 'full' : 'save')
      return
    }
    if (this.room?.active) return this.room.key(e)
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return
    if (e.key === 'Escape') {
      e.preventDefault()
      if (this.drag) this.finish()
      else if (this.immersive) this.command('leave')
      else this.close()
      return
    }
    if (e.code === 'Space' && (e.target as HTMLElement).matches('button:focus-visible')) return
    if (/^Digit[1234]$/.test(e.code)) {
      e.preventDefault()
      return this.switch(e.code === 'Digit1' ? this.waterMode : media[Number(e.code.slice(-1)) - 1])
    }
    const name: Record<string, string> = {
      KeyF: 'fire',
      KeyP: 'probe',
      KeyI: 'clean',
      KeyR: 'home',
      KeyB: 'bench',
      KeyM: 'back',
      Space: 'pause',
      Period: 'step'
    }
    const action = e.key === '?' ? 'help' : name[e.code]
    if (action) {
      e.preventDefault()
      this.command(action)
    }
  }
}
