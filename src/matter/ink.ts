import { Wind, NX, NY, STRIDE as S, AIR_DT, CELL } from './air'
const count = 4200
const clamp = (v: number, max: number) => (v < 0 ? 0 : v > max ? max : v)
const stride = NX * NY

// A three-step ring bridges the fixed stepper and the renderer. It holds
// velocities, not pixels. The dye never feeds forces back into the air.
export class Ink {
  readonly fields = Array.from({ length: 3 }, () => new Float32Array(stride * 4))
  readonly smoke = new Uint8Array(stride)
  readonly tails = new Float32Array(count * 6)
  pending = false
  revision = 0
  number = 0
  private life = new Float32Array(count)
  private seed = 36
  private rand() {
    this.seed = (Math.imul(1664525, this.seed) + 1013904223) >>> 0
    return this.seed / 4294967296
  }
  constructor(readonly air: Wind) {
    this.reset()
  }
  reset() {
    this.seed = 36
    this.smoke.fill(0)
    this.pending = false
    this.life.fill(0)
    this.number = 0
    this.revision++
    this.step()
  }
  inject(u: number, z: number, power = 1) {
    const x = u * NX,
      y = z * NY
    for (let j = Math.max(0, Math.floor(y - 9)); j <= Math.min(NY - 1, y + 9); j++)
      for (let k = Math.max(0, Math.floor(x - 9)); k <= Math.min(NX - 1, x + 9); k++) {
        const i = k + NX * j
        this.smoke[i] = Math.min(
          255,
          this.smoke[i] + 255 * power * Math.exp(-((k - x) ** 2 + (j - y) ** 2) / 11)
        )
      }
    this.pending = true
  }
  capture() {
    const { u, v, curl, open } = this.air
    const data = this.fields[this.number % 3]
    for (let y = 0; y < NY; y++)
      for (let x = 0; x < NX; x++) {
        const j = (y + 1) * S + x + 1,
          i = 4 * (x + NX * y)
        data[i] = 0.5 * (u[j] + u[j + 1])
        data[i + 1] = 0.5 * (v[j] + v[j + S])
        data[i + 2] = curl[j]
        data[i + 3] = open[j]
      }
  }
  step() {
    this.number++
    this.capture()
    const {
      life,
      tails,
      air: { u, v, open }
    } = this
    for (let i = 0; i < count; i++) {
      const l = 6 * i
      let x = tails[l + 3] + NX / 2,
        z = tails[l + 5] + NY / 2
      life[i] -= AIR_DT
      let g = 1 + (x | 0) + S * (1 + (z | 0))
      if (life[i] <= 0 || x <= 0 || x >= NX || z <= 0 || z >= NY || !open[g]) {
        x = NX * (this.rand() < 0.14 ? 0.025 * this.rand() : this.rand())
        z = NY * this.rand()
        life[i] = 0.26 + this.rand() * 1.05
        g = 1 + (x | 0) + S * (1 + (z | 0))
      }
      const vx = ((u[g] + u[g + 1]) * 0.5 * AIR_DT) / CELL,
        vz = ((v[g] + v[g + S]) * 0.5 * AIR_DT) / CELL
      tails[l] = clamp(x - vx * 0.63, NX) - NX / 2
      tails[l + 1] = 0.075
      tails[l + 2] = clamp(z - vz * 0.63, NY) - NY / 2
      tails[l + 3] = x - NX / 2 + vx
      tails[l + 4] = 0.075
      tails[l + 5] = z - NY / 2 + vz
    }
  }
}
