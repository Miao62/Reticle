import { Pool } from './water'
import { Wind } from './air'
import { Ink } from './ink'
import { Tank } from './tank'
import { Gel } from './gel'
import { ImpactTable } from './collisions'

export type Medium = 'water' | 'tank' | 'air' | 'gel' | 'collision'
export const media: Medium[] = ['water', 'air', 'gel', 'collision']
export const stepTime = 1 / 60
export const home = (m: Medium) =>
  m === 'water'
    ? { yaw: -14, pitch: 43, zoom: 1 }
    : m === 'tank'
      ? { yaw: -10, pitch: 8, zoom: 1 }
      : m === 'air'
        ? { yaw: 0, pitch: 68, zoom: 1 }
        : m === 'collision'
          ? { yaw: -12, pitch: 42, zoom: 1 }
          : { yaw: 30, pitch: 22, zoom: 1 }
export type Pose = ReturnType<typeof home>
export type Sample = { value: number; second: number | null }

class Recordings {
  readonly values = new Float32Array(4 / stepTime)
  index = 0
  add(x: number) {
    this.values[this.index % this.values.length] = x
    this.index++
  }
  reset() {
    this.index = 0
    this.values.fill(0)
  }
}
export class Laboratory {
  readonly water = new Pool()
  private basin?: Tank
  get tank() {
    return (this.basin ??= new Tank())
  }
  readonly air = new Wind()
  readonly ink = new Ink(this.air)
  readonly gel = new Gel()
  readonly collision = new ImpactTable()
  readonly views = {
    water: home('water'),
    tank: home('tank'),
    air: home('air'),
    gel: home('gel'),
    collision: home('collision')
  }
  private traces = {
    water: new Recordings(),
    tank: new Recordings(),
    air: new Recordings(),
    gel: new Recordings(),
    collision: new Recordings()
  }
  mode: Medium = 'water'
  paused = false
  rate = 1
  grid = true
  slow = true
  private remainder = 0
  constructor() {
    this.water.prime()
    this.prepareAir()
  }
  private prepareAir() {
    this.air.stir(0.45, 0.49, 0, 0, 0.46)
    for (let k = 0; k < 8; k++) {
      this.air.step()
      this.ink.step()
    }
    this.air.time = 0
  }
  get body() {
    return this[this.mode]
  }
  get bed() {
    return this.mode === 'air' || this.mode === 'collision' ? undefined : this[this.mode]
  }
  get ball() {
    return this.bed?.ball
  }
  get playback() {
    if (!this.slow || this.rate <= 0.25) return this.rate
    if (this.mode === 'collision') return this.collision.fired && this.time < 0.52 ? 0.25 : this.rate
    const b = this.ball
    return b?.active && b.age < 1.25 && (!b.hit || b.sinceHit < 0.29) ? 0.25 : this.rate
  }
  prepare(level: number) {
    if (this.mode === 'gel' && this.gel.broken) this.trace.reset()
    this.bed?.prepare(level)
  }
  launch() {
    this.remainder = 0
    if (this.mode === 'collision') {
      this.collision.launch()
      this.trace.reset()
      return
    }
    const b = this.ball
    if (!b) return
    if (!b.aiming) this.prepare(b.level)
    b.fire()
  }
  recall() {
    this.ball?.clear()
  }
  restoreGel() {
    this.gel.reset()
    this.trace.reset()
    this.remainder = 0
  }
  get view() {
    return this.views[this.mode]
  }
  get trace() {
    return this.traces[this.mode]
  }
  get time() {
    return this.body.time
  }
  resetView() {
    Object.assign(this.view, home(this.mode))
  }
  select(mode: Medium) {
    this.collision.release(true)
    this.gel.release()
    this.basin?.release()
    this.remainder = 0
    this.mode = mode
  }
  // Reset the current material only. A manual still-water action preserves
  // the controls and the camera for side-by-side experiments.
  reset() {
    this.remainder = 0
    this.ball?.clear(true)
    this.trace.reset()
    this.resetView()
    if (this.mode === 'water') {
      Object.assign(this.water, { depth: 32, decay: 1.55, strength: 65, frequency: 3.6, source: 'rain' })
      this.grid = true
      this.water.configure(false)
      this.water.prime()
    } else if (this.mode === 'tank') {
      Object.assign(this.tank, { fill: 40, viscosity: 24, gravity: 9.81, particles: false, rocking: false })
      this.tank.reset()
    } else if (this.mode === 'air') {
      Object.assign(this.air, {
        speed: 0.68,
        diameter: 21,
        angle: 13,
        cx: 0.325,
        cz: 0.5,
        shape: 'circle',
        view: 'smoke',
        streams: true
      })
      this.air.reset()
      this.ink.reset()
      this.prepareAir()
    } else if (this.mode === 'collision') this.collision.reset()
    else {
      Object.assign(this.gel, { firmness: 46, damping: 5.5, gravity: 9.81, cage: false })
      this.gel.reset(0.022)
    }
  }
  read(): Sample {
    if (this.mode === 'water') return { value: this.water.peak(), second: this.water.speed }
    if (this.mode === 'tank') return { value: this.tank.highest(), second: this.tank.meanSpeed() }
    if (this.mode === 'air') return { value: this.air.peak(), second: this.air.downstream() }
    if (this.mode === 'collision') return { value: this.collision.energy, second: this.collision.collisions }
    return { value: this.gel.strain(), second: this.gel.height() }
  }
  step() {
    if (this.mode === 'air') {
      this.air.step()
      this.ink.step()
    } else {
      const body = this[this.mode]
      for (let j = 0; j < 4; j++) body.step()
    }
    this.trace.add(this.read().value)
  }
  advance(elapsed: number) {
    if (this.paused) return 0
    // Limit catch-up after stalls. Never change a solver time step.
    this.remainder += Math.min(Math.max(0, elapsed), stepTime * 3) * this.playback
    let n = 0
    // Render the original solver microsteps during slow-motion impact.
    // Keep the oscilloscope and the manual advance at 60 samples/s.
    if ((this.mode === 'collision' || this.ball?.active) && this.playback < 1) {
      const body = this.body
      const ticks = this.playback <= 0.25 ? 1 : 2
      const interval = (ticks * stepTime) / 4
      while (this.remainder + 1e-10 >= interval) {
        for (let k = 0; k < ticks; k++) {
          const before = body.time
          body.step()
          if (body.time > before && Math.round(body.time * 240) % 4 === 0) this.trace.add(this.read().value)
        }
        this.remainder -= interval
        n++
      }
      return n
    }
    while (this.remainder + 1e-10 >= stepTime) {
      this.step()
      this.remainder -= stepTime
      n++
    }
    return n
  }
}
