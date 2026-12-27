import { PoolGame } from './game'
import { goalName, legal, type Mode } from './rules'
import { help, modes, nameOf, newRack, roomLayout, sheet, soundIcon } from './interface'
import { ContactSound } from './sounds'
import { PoolView, type Display } from './view'
import { R, freeSpot, X, Z } from './table'
import type { Point } from '../matter/rolling'
import type { Viewer } from '../render/renderer'
import { glyph } from '../bench/panel'
import './room.css'

const clamp = (a: number, min: number, max: number) => Math.max(min, Math.min(max, a))
type Drag = {
  pointer: number
  kind: 'aim' | 'pull' | 'place' | 'tip'
  start: Point
  length: number
  angle: number
  power: number
  tip: { x: number; y: number }
}
export class BilliardsRoom {
  readonly game = new PoolGame()
  readonly view: PoolView
  readonly display: Display = { tilted: false, guide: true, pull: 0.048 }
  private readonly sound = new ContactSound()
  private readonly root = document.createElement('section')
  private readonly field: HTMLElement
  private readonly power: HTMLInputElement
  private readonly dialog: HTMLDialogElement
  private readonly tip: HTMLElement
  private readonly observe: ResizeObserver
  private readonly controller = new AbortController()
  private readonly beads: HTMLButtonElement[]
  private bounds!: DOMRect
  private last = 0
  private raf = 0
  private alertTimer = 0
  private drag?: Drag
  private charging?: { time: number; pull: number; manual: boolean }
  private stamp = ''
  private dirty = true
  private get activeShot() {
    return !!this.charging || this.game.phase === 'moving'
  }
  get active() {
    return !this.root.hidden
  }
  private el<T extends HTMLElement = HTMLElement>(q: string) {
    return this.root.querySelector<T>(q)!
  }
  private button(key: string) {
    return this.el<HTMLButtonElement>('[data-br="' + key + '"]')
  }
  constructor(
    viewer: Viewer,
    private leave: () => void
  ) {
    this.view = new PoolView(viewer)
    const { root } = this
    root.id = 'eightRoom'
    root.setAttribute('aria-label', '八号球房')
    root.hidden = true
    root.innerHTML = roomLayout()
    document.getElementById('museum')!.appendChild(root)
    this.field = this.el('.br-field')
    this.power = this.el('#br-power')
    this.tip = this.el('.br-tip')
    this.dialog = this.el('dialog')
    this.beads = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-number]'))
    const options = { signal: this.controller.signal }
    root.addEventListener('click', this.click, options)
    this.power.addEventListener(
      'input',
      () => {
        if (!this.activeShot) this.setPower(this.power.valueAsNumber)
      },
      options
    )
    for (const el of [this.field, this.tip]) {
      el.addEventListener('pointerdown', this.down, options)
      el.addEventListener('pointermove', this.move, options)
      el.addEventListener('pointerup', this.up, options)
      el.addEventListener('pointercancel', this.cancel, options)
      el.addEventListener('lostpointercapture', this.cancel, options)
      el.addEventListener('contextmenu', (e) => e.preventDefault(), options)
    }
    this.field.addEventListener('pointerleave', () => (this.el('.br-tag').hidden = true), options)
    this.field.addEventListener(
      'wheel',
      (e) => {
        if (this.game.phase !== 'aim' || this.charging || this.drag) return
        e.preventDefault()
        this.game.angle += Math.sign(e.deltaY) * (e.shiftKey ? 0.00031 : 0.00175)
        this.invalidate()
      },
      { passive: false, ...options }
    )
    this.dialog.addEventListener(
      'close',
      () => {
        this.last = 0
        if (this.active) {
          this.field.focus({ preventScroll: true })
          this.invalidate()
        }
      },
      options
    )
    window.addEventListener('blur', this.cancel, options)
    this.observe = new ResizeObserver(() => this.resize())
    this.observe.observe(this.field)
    this.game.sound = this.sound.play
  }
  open() {
    this.root.hidden = false
    this.field.focus({ preventScroll: true })
    this.sound.unlock()
    this.last = 0
    this.stamp = ''
    this.resize()
    if (this.game.phase === 'end') this.finish()
  }
  close() {
    this.root.hidden = true
    this.el('.br-tag').hidden = true
    this.el('.br-alert').hidden = true
    this.pause()
    if (this.dialog.open) this.dialog.close()
    this.view.suspend()
    this.leave()
  }
  pause() {
    this.cancel()
    this.charging = undefined
    this.display.pull = 0.048
    this.last = 0
    this.stamp = ''
    cancelAnimationFrame(this.raf)
    this.raf = 0
  }
  dispose() {
    this.pause()
    this.observe.disconnect()
    this.controller.abort()
    clearTimeout(this.alertTimer)
    this.sound.dispose()
    this.view.dispose()
    this.root.remove()
  }
  resize() {
    if (!this.active) return
    this.bounds = this.field.getBoundingClientRect()
    if (this.bounds.width && this.bounds.height)
      this.view.pose(this.bounds.width, this.bounds.height, this.display.tilted)
    this.invalidate()
  }
  private schedule() {
    if (!this.raf && this.active && !document.hidden && !this.dialog.open)
      this.raf = requestAnimationFrame(this.frame)
  }
  private invalidate() {
    this.dirty = true
    this.schedule()
  }
  private frame = (now: number) => {
    this.raf = 0
    if (!this.active || document.hidden || this.dialog.open) return
    const g = this.game
    const dt = this.last ? Math.min(0.125, (now - this.last) / 1000) : 0
    this.last = now
    if (this.charging) {
      const c = this.charging
      c.time += dt
      const u = Math.min(1, c.time / (c.manual ? 0.082 : 0.228))
      this.display.pull = c.manual
        ? c.pull * (1 - u * u)
        : u < 0.64
          ? 0.048 + (0.00148 * g.power * (1 - Math.cos((u / 0.64) * Math.PI))) / 2
          : (0.048 + 0.00148 * g.power) * (1 - ((u - 0.64) / 0.36) ** 2)
      this.dirty = true
      if (u >= 1) {
        this.charging = undefined
        this.display.pull = 0.048
        g.shoot()
      }
    } else if (g.phase === 'moving' || (g.phase !== 'end' && g.spinning)) {
      g.advance(dt)
      this.dirty = true
      if ((g.phase as string) === 'end') this.finish()
    }
    if (this.dirty) {
      this.refresh()
      this.view.render(this.bounds, g, this.display)
      this.dirty = false
    }
    if (this.activeShot || (g.spinning && g.phase !== 'end')) this.schedule()
    else this.last = 0
  }
  notify(value: string) {
    const tip = this.el('.br-alert')
    tip.textContent = value
    tip.hidden = false
    clearTimeout(this.alertTimer)
    this.alertTimer = window.setTimeout(() => {
      tip.hidden = true
    }, 1950)
  }
  private modal(content: string) {
    this.cancel()
    this.last = 0
    this.el('.br-sheet').innerHTML = sheet(content)
    this.dialog.showModal()
    this.dialog.scrollTop = 0
  }
  private finish() {
    const g = this.game
    const title = g.mode === 'duel' ? nameOf(g.turn) + ' 获胜' : g.result === 'won' ? '清台完成' : '本局结束'
    this.modal(
      '<h2>' +
        title +
        '</h2><p>' +
        g.info +
        '　·　' +
        g.shots +
        ' 杆　·　' +
        g.fouls +
        ' 次犯规' +
        (g.best > 1 ? '　·　最长连进 ' + g.best + ' 球' : '') +
        '</p><button class="br-wide" data-br="again">再来一局</button>' +
        (g.canUndo ? '<button class="br-more" data-br="retry">重试末杆</button>' : '') +
        '<button class="br-more" data-br="leave">返回碰撞台</button>'
    )
  }
  private refresh() {
    const g = this.game
    const id = [
      g.phase,
      g.shots,
      g.progress,
      g.turn,
      g.fouls,
      g.info,
      g.mode,
      g.target,
      g.power,
      g.angle,
      g.inHand,
      g.tip.x,
      g.tip.y,
      this.display.guide,
      this.display.tilted,
      this.sound.enabled,
      this.drag?.kind,
      this.activeShot
    ].join('/')
    if (id === this.stamp) return
    this.stamp = id
    const duel = g.mode === 'duel',
      place = g.phase === 'place',
      moving = g.phase === 'moving',
      end = g.phase === 'end'
    const aim = !this.activeShot && !end && !place
    this.root.dataset.phase = this.charging ? 'cue' : g.phase
    this.el('#br-mode').textContent = modes[g.mode]
    this.el('#br-count').textContent =
      g.progress + ' / ' + g.total + '　·　' + g.shots + ' 杆' + (duel ? '' : '　·　' + g.fouls + ' 次犯规')
    const line = aim ? g.line : undefined
    for (const [idx, b] of this.beads.entries()) {
      const i = idx + 1
      b.hidden = g.mode === 'drill' && i !== 1 && i !== 8
      b.classList.toggle('br-away', g.balls[i].out)
      b.classList.toggle('br-inactive', !legal(g.target, i) && !g.balls[i].out)
      b.classList.toggle('br-next', !!line && line.target === i && this.display.guide)
      b.disabled = !aim || g.balls[i].out
    }
    this.button('camera').innerHTML = glyph(this.display.tilted ? 'top' : 'cube', 19)
    this.button('audio').innerHTML = soundIcon(this.sound.enabled)
    this.button('audio').setAttribute('aria-pressed', String(this.sound.enabled))
    this.button('guide').setAttribute('aria-pressed', String(this.display.guide))
    this.button('camera').setAttribute('aria-pressed', String(this.display.tilted))
    this.button('undo').hidden = duel
    this.button('undo').disabled = !g.canUndo || !!this.charging
    this.button('center').disabled = !aim
    this.button('reposition').hidden = !aim || !g.inHand
    this.power.disabled = !aim
    this.power.value = String(g.power)
    this.power.style.setProperty('--pct', g.power + '%')
    this.el('#br-value').textContent = g.power + '%'
    const fire = this.button('shoot')
    fire.disabled = !aim && !end
    fire.querySelector('span')!.textContent = end
      ? '再来一局'
      : place
        ? '摆球'
        : this.activeShot
          ? '出杆中'
          : !g.shots && g.mode !== 'drill'
            ? '开球'
            : '击球'
    const dot = this.tip.querySelector<HTMLElement>('i')!
    dot.style.left = 50 + g.tip.x * 92 + '%'
    dot.style.top = 50 - g.tip.y * 92 + '%'
    this.tip.setAttribute('aria-disabled', String(!aim))
    const x = Math.abs(g.tip.x) < 0.038 ? '' : g.tip.x > 0 ? '右' : '左'
    const y = Math.abs(g.tip.y) < 0.038 ? '' : g.tip.y > 0 ? '高杆' : '低杆'
    this.el('#br-offset').textContent = x ? x + (y || '塞') : y || '中杆'
    const state = this.el('#br-state'),
      hint = this.el('#br-hint')
    const player = duel ? nameOf(g.turn) + ' · ' : ''
    const goal = g.target === 'open' && !duel ? '任意彩球' : goalName[g.target]
    state.textContent = end
      ? duel
        ? nameOf(g.turn) + ' 获胜'
        : g.result === 'won'
          ? '清台完成'
          : '本局结束'
      : place
        ? player + '自由球'
        : moving
          ? player + '第 ' + g.shots + ' 杆'
          : player + goal
    hint.textContent = end
      ? g.info
      : place
        ? g.info.split(' · ')[0] + '，点台面摆放白球'
        : moving
          ? g.stroke!.potted.length
            ? '已落袋　' + g.stroke!.potted.map((n) => n || '白球').join(' · ')
            : '等待球停稳'
          : this.drag?.kind === 'pull'
            ? '松手击球　·　按 Esc 取消'
            : this.display.guide && line?.target && line.target > 0 && !legal(g.target, line.target)
              ? '先碰 ' + line.target + ' 号球会犯规'
              : !g.shots && g.mode !== 'drill'
                ? '点台面瞄准，或向后拖动白球拉杆'
                : g.info || '方向键微调　·　空格击球'
    if (moving || end || place) this.el('.br-tag').hidden = true
  }
  private setPower(v: number) {
    this.game.power = clamp(Math.round(v), 1, 100)
    this.invalidate()
  }
  private shoot(manual = false) {
    if (this.activeShot || this.game.phase !== 'aim' || this.drag) return
    this.sound.unlock()
    this.charging = { time: 0, pull: this.display.pull, manual }
    this.last = 0
    this.invalidate()
  }
  private start(m: Mode) {
    if (this.activeShot) return
    this.cancel()
    this.game.reset(m)
    this.display.pose = undefined
    this.last = 0
    if (this.dialog.open) this.dialog.close()
    this.field.focus({ preventScroll: true })
    this.el('.br-alert').hidden = true
    this.invalidate()
  }
  private click = (e: MouseEvent) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button')
    if (!b || b.disabled) return
    this.sound.unlock()
    if (!this.dialog.open && e.detail > 0) this.field.focus({ preventScroll: true })
    if (b.dataset.number && !this.activeShot) {
      this.game.aim(this.game.balls[Number(b.dataset.number)])
      this.invalidate()
      return
    }
    this.command(b.dataset.br!)
  }
  private command(key: string) {
    const g = this.game
    switch (key) {
      case 'close':
        this.dialog.close()
        return
      case 'leave':
        this.close()
        return
      case 'modes':
      case 'new':
        if (this.activeShot) {
          this.notify('等这一杆结束后再开新局')
          return
        }
        this.modal(newRack)
        return
      case 'solo':
      case 'duel':
      case 'drill':
        this.start(key)
        return
      case 'again':
        this.start(g.mode)
        return
      case 'help':
        this.modal(help)
        return
      case 'camera':
        this.cancel()
        this.display.tilted = !this.display.tilted
        this.resize()
        return
      case 'audio':
        this.sound.enabled = !this.sound.enabled
        this.sound.unlock()
        break
      case 'guide':
        this.display.guide = !this.display.guide
        break
      case 'reposition':
        g.reposition()
        this.display.pose = { x: g.cue.x, z: g.cue.z }
        break
      case 'center':
        if (!this.activeShot && g.phase === 'aim') g.setTip(0, 0)
        break
      case 'retry':
      case 'undo':
        if (this.activeShot || !g.canUndo) return
        this.cancel()
        if (this.dialog.open) this.dialog.close()
        g.undo()
        break
      case 'shoot':
        if (g.phase === 'end') this.start(g.mode)
        else this.shoot()
        return
    }
    this.invalidate()
  }
  private pointer(e: PointerEvent) {
    return this.view.pick(e.clientX - this.bounds.left, e.clientY - this.bounds.top)
  }
  private down = (e: PointerEvent) => {
    if (!e.isPrimary || e.button !== 0 || this.drag || this.activeShot || this.game.phase === 'end') return
    this.sound.unlock()
    const q = this.pointer(e),
      g = this.game
    const hit = Math.hypot(q.x - g.cue.x, q.z - g.cue.z)
    const tip = e.currentTarget === this.tip
    if (tip && g.phase !== 'aim') return
    this.drag = {
      kind: tip
        ? 'tip'
        : g.phase === 'place'
          ? 'place'
          : hit <= Math.max(1.42 * R, 14 * this.view.unit)
            ? 'pull'
            : 'aim',
      pointer: e.pointerId,
      start: q,
      angle: g.angle,
      power: g.power,
      length: 0,
      tip: { ...g.tip }
    }
    const surface = e.currentTarget as HTMLElement
    surface.focus({ preventScroll: true })
    surface.setPointerCapture(e.pointerId)
    this.field.dataset.drag = this.drag.kind
    this.el('.br-tag').hidden = true
    this.move(e)
  }
  private move = (e: PointerEvent) => {
    const d = this.drag
    if (!e.isPrimary || this.activeShot || (d && e.pointerId !== d.pointer)) return
    const g = this.game
    if (d?.kind === 'tip') {
      const r = this.tip.getBoundingClientRect()
      const x = (e.clientX - r.x) / r.width - 0.5,
        y = 0.5 - (e.clientY - r.y) / r.height
      if (Math.hypot(x, y) < 0.037) g.setTip(0, 0)
      else g.setTip(x / 0.92, y / 0.92)
      this.invalidate()
      return
    }
    if (e.currentTarget !== this.field) return
    const q = this.pointer(e)
    if (g.phase === 'place') {
      this.display.pose = q
      this.invalidate()
    } else if (d?.kind === 'pull') {
      const x = d.start.x - q.x,
        z = d.start.z - q.z
      d.length = Math.hypot(x, z)
      if (d.length > Math.max(0.008, this.view.unit * 3)) {
        g.angle = Math.atan2(z, x)
        this.setPower((100 * d.length) / 0.39)
        this.display.pull = 0.035 + 0.00167 * g.power
      } else {
        this.setPower(d.power)
        g.angle = d.angle
        this.display.pull = 0.048
      }
    } else if (d?.kind === 'aim') {
      g.aim(q)
      this.invalidate()
    } else {
      const tag = this.el('.br-tag')
      const id = g.balls.findIndex(
        (b) => !b.out && Math.hypot(q.x - b.x, q.z - b.z) < Math.max(R, 6 * this.view.unit)
      )
      tag.hidden = id < 0
      if (id >= 0) {
        tag.textContent = id === 0 ? '白球 · 向后拉杆' : id + ' 号球'
        tag.style.left = clamp(e.clientX - this.bounds.x, 64, this.bounds.width - 64) + 'px'
        tag.style.top = Math.max(35, e.clientY - this.bounds.y - 22) + 'px'
      }
    }
  }
  private up = (e: PointerEvent) => {
    const d = this.drag
    if (!d || e.pointerId !== d.pointer) return
    this.move(e)
    this.release()
    if (d.kind === 'pull' && d.length > Math.max(0.012, this.view.unit * 4)) this.shoot(true)
    else if (d.kind === 'pull') {
      this.game.angle = d.angle
      this.game.power = d.power
      this.display.pull = 0.048
    } else if (d.kind === 'place' && this.display.pose) {
      const q = this.display.pose
      const outside =
        e.clientX < this.bounds.x ||
        e.clientX > this.bounds.right ||
        e.clientY < this.bounds.y ||
        e.clientY > this.bounds.bottom
      if (outside || !freeSpot(q, this.game.balls) || !this.game.place(q)) this.notify('请在台面空处放置白球')
    }
    this.invalidate()
  }
  private release() {
    const d = this.drag
    if (!d) return
    this.drag = undefined
    delete this.field.dataset.drag
    const el = d.kind === 'tip' ? this.tip : this.field
    if (el.hasPointerCapture(d.pointer)) el.releasePointerCapture(d.pointer)
  }
  private cancel = () => {
    if (!this.drag) return
    const { angle, power, tip } = this.drag
    Object.assign(this.game, { angle, power, tip })
    this.display.pull = 0.048
    this.release()
    this.invalidate()
  }
  key(e: KeyboardEvent) {
    if (this.dialog.open || e.ctrlKey || e.metaKey || e.altKey) return
    const g = this.game
    if (e.key === 'Escape') {
      e.preventDefault()
      if (this.drag) this.cancel()
      else if (this.charging) {
        this.charging = undefined
        this.display.pull = 0.048
        this.invalidate()
      } else this.close()
      return
    }
    if (this.drag) return
    if (e.code === 'Space' && (e.target as HTMLElement).matches('button:focus-visible')) return
    const keys: Record<string, string> = {
      Space: 'shoot',
      KeyF: 'shoot',
      KeyZ: 'undo',
      KeyC: 'center',
      KeyG: 'guide',
      KeyV: 'camera',
      KeyN: 'new'
    }
    const command = e.key === '?' ? 'help' : keys[e.code]
    if (command) {
      e.preventDefault()
      if (!e.repeat) this.command(command)
      return
    }
    if (this.activeShot || g.phase === 'end') return
    const direction: Record<string, number[]> = {
      ArrowUp: [0, 1],
      ArrowDown: [0, -1],
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0]
    }
    const d = direction[e.code]
    if (g.phase === 'place') {
      if (d) {
        e.preventDefault()
        const q = this.display.pose ?? { x: 0, z: 0 }
        const current = this.view.project(q),
          px = e.shiftKey ? 1 : 7
        const target = this.view.pick(current.x + d[0] * px, current.y - d[1] * px)
        this.display.pose = { x: clamp(target.x, -X + R, X - R), z: clamp(target.z, -Z + R, Z - R) }
        this.invalidate()
      } else if (e.code === 'Enter' && !(e.target as HTMLElement).matches('button')) {
        e.preventDefault()
        if (!g.place(this.display.pose ?? { x: -X / 2, z: 0 })) this.notify('请选择台面空处')
        this.invalidate()
      }
      return
    }
    if (d) {
      if (e.target === this.power) return
      e.preventDefault()
      if (d[0]) g.angle += d[0] * (e.shiftKey ? 0.00035 : 0.0025)
      else this.setPower(g.power + d[1] * (e.shiftKey ? 1 : 3))
      this.invalidate()
    }
    const offsets: Record<string, number[]> = { KeyA: [-1, 0], KeyD: [1, 0], KeyW: [0, 1], KeyS: [0, -1] }
    const o = offsets[e.code]
    if (o) {
      e.preventDefault()
      g.setTip(g.tip.x + o[0] * 0.046, g.tip.y + o[1] * 0.046)
      this.invalidate()
    }
  }
}
