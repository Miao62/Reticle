import { Euler, Quaternion, Vector3 } from 'three'
import { spec } from './optics/constants'
import { catalog } from './catalog'
export const rad = Math.PI / 180
export type LampMode = 0 | 1 | 2
export type Compare = 'none' | 'metals' | 'corundum' | 'optics' | 'plates'
export type Quality = 'auto' | 'eco' | 'fine'
export const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x))
export const smooth = (t: number) => clamp(t) ** 2 * (3 - 2 * clamp(t))
export function initialQ(id: number) {
  const row = catalog[id]
  return new Quaternion().setFromEuler(new Euler(row.tilt * rad, row.yaw * rad, 0, 'XYZ'))
}
export class State {
  id = 0
  mode: LampMode = 0
  dark = 0
  uv = 0
  violet = true
  quality: Quality = 'auto'
  agx = false
  ev = 0
  bloom = true
  q = initialQ(0)
  pivot = new Vector3()
  anchor: Vector3 | null = null
  zoom = 1
  lift = 0
  pitch = 0
  sweep = 0
  sweeping = false
  stage = true
  stageMix = 1
  macro = false
  siMode = 0
  oxide = 130
  ssp = false
  film = 0
  steps = false
  backlight = false
  tangent = false
  steelProbe = false
  years = 0
  color = 0
  equalY = false
  blueDepth = 1
  goldRough = 0.17
  intaglio = true
  density = 1
  pl = 0.88
  inspect = true
  gap = 6
  coated = false
  chart = 0
  axial = false
  flipped = false
  lensA = 13
  lensB = 15
  crystalA = 1
  crystalB = 6
  compare: Compare = 'none'
  metalA = 4
  metalB = 5
  normalized = false
  experiment = false
  active = false
  revision = 1
  get entry() {
    return catalog[this.id]
  }
  get comparison() {
    return this.compare !== 'none'
  }
  get objectPose() {
    return this.flipped ? this.q.clone().multiply(new Quaternion(1, 0, 0, 0)) : this.q
  }
  get standardPose() {
    if (this.compare === 'optics' || this.axial) return new Quaternion()
    const pose =
      this.compare === 'plates'
        ? 11
        : this.compare === 'metals'
          ? 0
          : this.compare === 'corundum'
            ? 6
            : this.id
    return initialQ(pose)
  }
  resetPose() {
    this.macro = false
    this.q.copy(this.standardPose)
    this.pivot.set(0, 0, 0)
    this.anchor = null
    this.pitch = 0
    this.lift = 0
    this.zoom = 1
    this.sweep = 0
    this.sweeping = false
  }
  setSteelProbe(on: boolean) {
    this.resetPose()
    this.steelProbe = on
    if (on) {
      this.q.identity()
      this.pivot.fromArray(spec.steel.probe)
      this.zoom = 2.85
    }
  }
  resetLab() {
    this.siMode = 0
    this.oxide = 130
    this.ssp = false
    this.film = 0
    this.steps = false
    this.backlight = false
    this.tangent = false
    this.steelProbe = false
    this.years = 0
    this.color = 0
    this.equalY = false
    this.blueDepth = 1
    this.goldRough = 0.17
    this.intaglio = true
    this.density = 1
    this.pl = 0.88
    this.inspect = true
    this.gap = 6
    this.coated = false
    this.chart = 0
    this.axial = false
    this.flipped = false
    this.experiment = false
  }
  /** Display-only exposure, tone mapping and drawer changes never touch this counter. */
  invalidateScene() {
    this.revision++
  }
}
export type Diagnostic = { id: number; debug: number; white: number; side?: number; angle?: number }
