import { Pool } from './water'
import { Wind } from './air'
import { Ink } from './ink'
import { Tank } from './tank'
import { Gel } from './gel'

export type Medium = 'water' | 'tank' | 'air' | 'gel'
export const media: Medium[] = ['water', 'air', 'gel']
export const stepTime = 1 / 60
export const home = (m: Medium) =>
  m === 'water'
    ? { yaw: -14, pitch: 43, zoom: 1 }
    : m === 'tank'
      ? { yaw: -10, pitch: 8, zoom: 1 }
      : m === 'air'
        ? { yaw: 0, pitch: 68, zoom: 1 }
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
  readonly views = { water: home('water'), tank: home('tank'), air: home('air'), gel: home('gel') }
  private traces = {
    water: new Recordings(),
    tank: new Recordings(),
    air: new Recordings(),
    gel: new Recordings()
  }
  mode: Medium = 'water'
  paused = false
  rate = 1
  grid = true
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
    this.gel.release()
    this.basin?.release()
    this.remainder = 0
    this.mode = mode
  }
  // Reset the current material only. A manual still-water action preserves
  // the controls and the camera for side-by-side experiments.
  reset() {
    this.remainder = 0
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
    } else {
      Object.assign(this.gel, { firmness: 46, damping: 5.5, gravity: 9.81, cage: false })
      this.gel.reset(0.022)
    }
  }
  read(): Sample {
    if (this.mode === 'water') return { value: this.water.peak(), second: this.water.speed }
    if (this.mode === 'tank') return { value: this.tank.highest(), second: this.tank.meanSpeed() }
    if (this.mode === 'air') return { value: this.air.peak(), second: this.air.downstream() }
    return { value: this.gel.strain(), second: this.gel.height() }
  }
  step() {
    if (this.mode === 'air') {
      this.air.step()
      this.ink.step()
    } else if (this.mode === 'tank') {
      for (let j = 0; j < 4; j++) this.tank.step()
    } else if (this.mode === 'water') {
      for (let j = 0; j < 4; j++) this.water.step()
    } else {
      for (let j = 0; j < 4; j++) this.gel.step()
    }
    this.trace.add(this.read().value)
  }
  advance(elapsed: number) {
    if (this.paused) return 0
    // Limit catch-up after stalls. Never change a solver time step.
    this.remainder += Math.min(Math.max(0, elapsed), stepTime * 3) * this.rate
    let n = 0
    while (this.remainder + 1e-10 >= stepTime) {
      this.step()
      this.remainder -= stepTime
      n++
    }
    return n
  }
}
