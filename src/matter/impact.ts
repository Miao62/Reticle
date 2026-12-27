// All collision state is SI. The drawings use centimetres at the view boundary.
// Densities are nominal parameters for the demonstration, not material fits.
export const density = { steel: 7800, brass: 8500, aluminium: 2700 }
export type Metal = keyof typeof density
export const metalName = { steel: '钢', brass: '黄铜', aluminium: '铝' }
export const sphereMass = (radius: number, metal: Metal = 'steel') =>
  (4 * Math.PI * radius ** 3 * density[metal]) / 3

export type Bed = 'water' | 'tank' | 'gel'
export type Flight = 'off' | 'aim' | 'fall' | 'contact'
export const strengths = ['轻落', '中击', '重击', '极限'] as const
const sizes = { water: [22, 28, 34, 40], tank: [22, 28, 34, 40], gel: [14, 18, 22, 27] }
const kicks = { water: [0, 0.72, 1.45, 2.3], tank: [0, 0.76, 1.54, 2.55], gel: [0, 0.64, 1.18, 2.62] }
export const limit = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x))

// A smooth 90 ms descent, 90 ms hold and 160 ms return. Limit tool travel
// to 6 cm so a press cannot teleport airborne pieces down to the tray.
export function pressHeight(remaining: number, start: number, minimum: number) {
  const progress = Math.min(1, (0.34 - remaining) / 0.09, remaining / 0.16)
  const stroke = limit(start - minimum, 0, 0.06)
  return start - stroke * progress * progress * (3 - 2 * progress)
}

// A fresh shot reuses the previous horizontal aim. The level is captured
// while the ball is in the cradle, never changed in the middle of a flight.
export class SteelBall {
  state: Flight = 'off'
  level = 1
  x = 0
  y = 0
  z = 0
  vx = 0
  vy = 0
  vz = 0
  age = 0
  sinceHit = 0
  baseFirst = false
  entry = 0
  hitX = 0
  hitY = 0
  hitZ = 0
  aimX = 0
  aimZ = 0
  targetY = 0
  private radius = 0
  private kg = 0
  private launch = 0
  readonly bed: Bed
  constructor(bed: Bed) {
    this.bed = bed
    this.configure(1)
  }
  private configure(level: number) {
    this.level = limit(Math.round(level), 0, 3)
    this.radius = sizes[this.bed][this.level] * 0.001
    this.kg = sphereMass(this.radius)
    this.launch = kicks[this.bed][this.level]
  }
  get visible() {
    return this.state !== 'off'
  }
  get aiming() {
    return this.state === 'aim'
  }
  get active() {
    return this.state === 'fall' || this.state === 'contact'
  }
  get hit() {
    return this.state === 'contact'
  }
  get r() {
    return this.radius
  }
  get mass() {
    return this.kg
  }
  get initialSpeed() {
    return this.launch
  }
  setLaunch(speed: number) {
    if (this.aiming && this.bed === 'gel') this.launch = limit(speed, 0, 3.4)
  }
  get energy() {
    return 0.5 * this.mass * this.entry ** 2
  }
  get speed() {
    return Math.hypot(this.vx, this.vy, this.vz)
  }
  clear(reset = false) {
    this.state = 'off'
    this.baseFirst = false
    this.age = this.sinceHit = this.entry = this.vx = this.vy = this.vz = 0
    if (reset) {
      this.configure(1)
      this.aimX = this.aimZ = 0
    }
  }
  prepare(level: number, targetY: number, height: number) {
    this.clear()
    this.configure(level)
    this.state = 'aim'
    this.x = this.aimX
    this.z = this.aimZ
    this.targetY = targetY
    this.y = height
  }
  aim(x: number, z: number) {
    if (!this.aiming) return
    this.x = this.aimX = x
    this.z = this.aimZ = z
  }
  fire() {
    if (!this.aiming) return
    this.vy = -this.launch
    this.state = 'fall'
  }
  // A falling ball can reach a dry part of the tank before the dam front,
  // or miss a moving gel. Record the actual first point of contact.
  land() {
    if (this.state !== 'fall') return
    this.baseFirst = true
    this.touch(0)
  }
  touch(y: number, relativeSpeed = this.speed) {
    if (this.state !== 'fall') return
    this.state = 'contact'
    this.entry = Math.max(0, relativeSpeed)
    this.hitX = this.x
    this.hitY = y
    this.hitZ = this.z
    this.sinceHit = 0
  }
  advance(dt: number, gravity: number) {
    this.age += dt
    if (this.hit) this.sinceHit += dt
    this.x += this.vx * dt
    this.z += this.vz * dt
    this.y += (this.vy - 0.5 * dt * gravity) * dt
    this.vy -= gravity * dt
  }
}
