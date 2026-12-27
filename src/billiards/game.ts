import { RollingWorld, Sphere, type Strike, type Sink, type Point } from '../matter/rolling.ts'
import { X, R, MASS, rails, pockets, poolSurface, freeSpot, projectAim } from './table.ts'
import {
  judge,
  other,
  legal,
  goalName,
  type Mode,
  type RecordOfShot,
  type Goal,
  type Group,
  type Result
} from './rules.ts'
export const STEP = 1 / 480,
  FALL = 0.21
const rack = [1, 9, 3, 2, 8, 12, 10, 6, 14, 4, 11, 5, 15, 13, 7]
type Drop = Point & { id: number; hole: number; time: number }
export type Phase = 'aim' | 'moving' | 'place' | 'end'
export type HitSound = 'cue' | 'click' | 'bank' | 'drop'
export type Sound = (kind: HitSound, energy: number, x: number) => void
export class PoolGame {
  readonly physics = new RollingWorld(rails, { ...poolSurface }, pockets)
  readonly balls = Array.from({ length: 16 }, () => new Sphere(0, 0, R, MASS))
  readonly drops: Drop[] = []
  mode: Mode = 'solo'
  phase: Phase = 'aim'
  result: Result = 'playing'
  clock = 0
  turn = 0
  group?: Group // group assigned to player one
  shots = 0
  fouls = 0
  run = 0
  best = 0
  angle = 0
  power = 94
  tip = { x: 0, y: 0 }
  info = ''
  sound?: Sound
  stroke?: RecordOfShot
  private remaining = 0
  private saved?: ReturnType<PoolGame['capture']>
  private cueFree = false
  private stopped = 0
  private onStrike: Strike = (rows, _t, before, after) => {
    const stroke = this.stroke!
    if (!stroke.first.length) {
      for (const row of rows) {
        if (row.j >= 0 && (row.i === 0 || row.j === 0)) stroke.first.push(row.i || row.j)
      }
    }
    const largest = rows.reduce((a, b) => (a.lambda > b.lambda ? a : b))
    if (stroke.first.length && rows.some((q) => q.j < 0)) stroke.bank = true
    if (largest.lambda > 0.001) {
      const kind = largest.j < 0 ? 'bank' : 'click'
      this.sound?.(
        kind,
        Math.min(1, 0.8 * largest.lambda + Math.sqrt(Math.max(0, before - after))),
        this.balls[largest.i].x / X
      )
    }
  }
  private onSink: Sink = (id, hole, time) => {
    const b = this.balls[id]
    this.drops.push({ id, hole, time, x: b.x, z: b.z })
    this.stroke!.potted.push(id)
    this.sound?.('drop', Math.min(1, 0.44 + b.speed * 0.2), b.x / X)
  }
  constructor(mode: Mode = 'solo') {
    this.reset(mode)
  }
  get cue() {
    return this.balls[0]
  }
  get goal(): Goal {
    const current: Goal = this.group ? (this.turn ? other(this.group) : this.group) : 'open'
    return this.balls.some((b, i) => !b.out && legal(current, i)) ? current : 'eight'
  }
  get target() {
    return this.phase === 'moving' ? this.stroke!.goal : this.goal
  }
  get inHand() {
    return this.cueFree
  }
  get canUndo() {
    return !!this.saved && this.mode !== 'duel' && this.phase !== 'moving'
  }
  get total() {
    return this.mode === 'drill' ? 2 : 15
  }
  get progress() {
    return this.total - this.balls.slice(1).filter((b) => !b.out).length
  }
  get speed() {
    return 0.09 + 7.15 * (this.power * 0.01) ** 1.55
  }
  get line() {
    return projectAim(this.balls, this.angle)
  }
  get spinning() {
    return this.balls.some((b) => !b.out && b.wy !== 0)
  }
  reset(mode: Mode = this.mode) {
    this.mode = mode
    this.shots =
      this.fouls =
      this.run =
      this.best =
      this.clock =
      this.turn =
      this.remaining =
      this.stopped =
        0
    this.group = this.saved = this.stroke = undefined
    this.phase = 'aim'
    this.result = 'playing'
    this.cueFree = false
    this.drops.length = 0
    this.physics.saturated = 0
    this.tip = { x: 0, y: 0 }
    for (const b of this.balls) {
      b.out = false
      b.stop()
      // Start with readable face numbers. Each ball then keeps its own spin.
      b.orientation.set(Math.sin(0.079), 0, 0, Math.cos(0.079))
      b.x = b.z = 0
    }
    if (mode === 'drill') {
      for (let i = 1; i <= 15; i++) this.balls[i].out = i !== 1 && i !== 8
      this.cue.z = 0.32
      this.balls[1].z = -0.26
      this.balls[8].x = 0.86
      this.balls[8].z = 0.288
      this.angle = -Math.PI / 2
      this.power = 32
      this.info = '先打 1 号，再收黑八'
      return
    }
    this.power = 94
    this.angle = 0
    this.cue.x = -X / 2
    let k = 0
    // A tight rack with submillimetre setting errors, repeatable on reset.
    // The 8 sits in the middle. Opposite rear corners are different suits.
    const gap = R * 2 + 0.00038
    for (let row = 0; row < 5; row++)
      for (let j = 0; j <= row; j++) {
        const b = this.balls[rack[k++]]
        b.x = X / 2 + row * Math.sqrt(0.75) * gap + (k === 1 ? 0 : 0.000085 * Math.sin(4 * k))
        b.z = (j - row / 2) * gap + (k === 1 ? 0 : 0.000085 * Math.cos(7 * k))
      }
    this.info = mode === 'duel' ? '一号玩家开球' : '清完彩球，最后击入黑八'
  }
  aim(point: Point) {
    if (this.phase !== 'aim' || Math.hypot(point.x - this.cue.x, point.z - this.cue.z) < R * 0.18) return
    this.angle = Math.atan2(point.z - this.cue.z, point.x - this.cue.x)
  }
  setTip(x: number, y: number) {
    const k = 0.46 / Math.max(0.46, Math.hypot(x, y))
    this.tip = { x: x * k, y: y * k }
  }
  private capture() {
    return {
      shots: this.shots,
      fouls: this.fouls,
      run: this.run,
      best: this.best,
      clock: this.clock,
      angle: this.angle,
      power: this.power,
      tip: { ...this.tip },
      cueFree: this.cueFree,
      balls: this.balls.map((b) => ({ x: b.x, z: b.z, out: b.out, wy: b.wy, q: b.orientation.clone() }))
    }
  }
  undo() {
    if (!this.canUndo || !this.saved) return false
    const { balls, ...meta } = this.saved
    Object.assign(this, meta)
    balls.forEach((q, i) => {
      const b = this.balls[i]
      b.stop()
      b.x = q.x
      b.z = q.z
      b.out = q.out
      b.wy = q.wy
      b.orientation.copy(q.q)
    })
    this.phase = 'aim'
    this.stroke = this.saved = undefined
    this.drops.length = this.stopped = this.remaining = 0
    this.result = 'playing'
    this.info = '已回到上一杆'
    return true
  }
  shoot() {
    if (this.phase !== 'aim' || this.cue.out) return false
    if (this.mode !== 'duel') this.saved = this.capture()
    this.stroke = {
      opening: this.shots === 0 && this.mode !== 'drill',
      goal: this.goal,
      first: [],
      bank: false,
      potted: []
    }
    this.drops.length = this.stopped = this.remaining = 0
    this.cueFree = false
    const b = this.cue
    const v = this.speed,
      x = Math.cos(this.angle),
      z = Math.sin(this.angle)
    // A horizontal cue impulse at an offset on the sphere: I Δω = r × J.
    // Positive vertical tip offset gives follow. Limit the tip to 0.46 R.
    b.vx = v * x
    b.vz = v * z
    b.wx = (2.5 * v * this.tip.y * z) / R
    b.wz = (-2.5 * v * this.tip.y * x) / R
    b.wy += (2.5 * v * this.tip.x) / R
    this.sound?.('cue', Math.min(1, 0.17 + v / 6), b.x / X)
    this.shots++
    this.phase = 'moving'
    this.info = ''
    return true
  }
  place(p: Point) {
    if (this.phase !== 'place' || !freeSpot(p, this.balls)) return false
    this.cue.out = false
    this.cue.stop()
    this.cue.x = p.x
    this.cue.z = p.z
    this.phase = 'aim'
    this.aimNearest()
    this.info = '白球已放置'
    return true
  }
  reposition() {
    if (!this.cueFree || this.phase !== 'aim') return
    this.cue.out = true
    this.phase = 'place'
    this.info = '重新放置白球'
  }
  private aimNearest() {
    let d = Infinity
    const goal = this.goal
    this.balls.forEach((b, i) => {
      if (!legal(goal, i) || b.out) return
      const dist = Math.hypot(b.x - this.cue.x, b.z - this.cue.z)
      if (dist < d) {
        this.aim(b)
        d = dist
      }
    })
  }
  private spotEight() {
    const b = this.balls[8]
    for (let k = 0; k <= 99; k++) {
      // Search the foot spot, then the longitudinal line towards the
      // foot rail, followed by the head rail if the first half is full.
      const x = X / 2 + (k <= 21 ? k : 21 - k) * R * 0.98
      const p = { x, z: 0 }
      if (!freeSpot(p, this.balls, 8)) continue
      b.out = false
      b.stop()
      b.x = p.x
      b.z = 0
      return
    }
  }
  private settle() {
    const shot = this.stroke!,
      decision = judge(this.mode, shot)
    if (decision.respot) this.spotEight()
    this.result = decision.result
    this.drops.length = 0
    const duel = this.mode === 'duel'
    if (decision.assign) this.group = this.turn ? other(decision.assign) : decision.assign
    if (decision.foul) this.fouls++
    const run = decision.objects.filter((id) => legal(shot.goal, id)).length
    if (decision.keep || this.result === 'won') {
      this.run += run + Number(this.result === 'won')
      this.best = Math.max(this.run, this.best)
    } else this.run = 0
    if (this.result !== 'playing') {
      this.phase = 'end'
      this.info = this.result === 'won' ? '黑八落袋' : shot.goal !== 'eight' ? '提前打入黑八' : decision.foul
      if (duel && this.result === 'lost') this.turn = 1 - this.turn
      return
    }
    if (duel && !decision.keep) this.turn = 1 - this.turn
    this.power = Math.min(46, this.power)
    this.setTip(0, 0)
    this.phase = decision.foul ? 'place' : 'aim'
    this.cueFree = !!decision.foul
    if (decision.foul) {
      this.cue.stop()
      this.cue.out = true
      this.info = decision.foul + ' · 自由球'
    } else {
      this.info = decision.respot
        ? '开球黑八重置'
        : decision.assign
          ? '分组 · ' + goalName[decision.assign]
          : decision.keep
            ? '进 ' + run + ' 球' + (duel ? ' · 继续击球' : '')
            : duel
              ? '换手'
              : ''
      this.aimNearest()
    }
  }
  tick() {
    if (this.phase !== 'moving') {
      if (this.phase !== 'end')
        for (const b of this.balls) {
          if (b.out || !b.wy) continue
          b.support(STEP / 2, this.physics.surface)
          b.advance(STEP)
          b.support(STEP / 2, this.physics.surface)
        }
      return
    }
    this.physics.step(this.balls, this.clock, STEP, this.onStrike, this.onSink)
    this.clock += STEP
    const moving = this.balls.some((b) => !b.out && (b.vx || b.vz || b.wx || b.wz))
    this.stopped = moving ? 0 : this.stopped + STEP
    if (this.stopped >= FALL) this.settle()
  }
  advance(seconds: number) {
    this.remaining += Math.min(0.125, Math.max(0, seconds))
    const elapsed = Math.floor((this.remaining + 1e-10) / STEP)
    this.remaining -= elapsed * STEP
    for (let i = 0; i < elapsed; i++) this.tick()
    return elapsed
  }
}
