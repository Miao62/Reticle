// All geometry and absorption distances are millimetres. Spectral tables use nm.
export type Triple = [number, number, number]
export const conductors = ['Ag', 'Pt', 'Steel', 'Ti', 'Si', 'Au'] as const
export type Substance = (typeof conductors)[number] | 'TiBB'
export const sapphire = {
  // Malitson & Dodge, synthetic sapphire, 20 °C, λ in micrometres.
  o: [1.4313493, 0.0726631, 0.65054713, 0.1193242, 5.3414021, 18.028251],
  e: [1.5039759, 0.0740288, 0.55069141, 0.1216529, 6.5927379, 20.072248],
  radius: 25.4,
  thickness: 0.43,
  flat: 16,
  polish: 0.015,
  ground: 0.32
}
const steelForm = { radius: 8, theta: 1.04, mid: 8, span: 60 }
const { radius, theta, mid, span } = steelForm
const flat = (span - 2 * radius * theta - mid) * 0.5
// Midpoint of the upper surface of the flat, left-hand arm.
const probe: Triple = [
  -0.5 * (flat + 2 * radius * Math.sin(theta) + mid * Math.cos(theta)),
  1 - radius * (1 - Math.cos(theta)) - mid * 0.5 * Math.sin(theta),
  0
]
export const spec = {
  si: { diameter: 300, thickness: 0.775, pitch: 1200, die: [12, 14] },
  sapphire,
  titanium: {
    diameter: 36,
    height: 12,
    bore: 5.6,
    pcd: 25,
    holes: 6,
    steps: [25, 45, 65, 85, 105, 125, 150]
  },
  glass: { n: 1.49, T1: [0.35, 0.21, 0.13], sigma: [0.35, 0.21, 0.13].map((x) => -Math.log(x)) },
  silver: { size: [42, 22, 7], rough: 0.11 },
  platinum: { diameter: 22, width: 6.4, rough: 0.23 },
  ruby: {
    width: 7,
    length: 9,
    angles: [46, 45.8, 45.6],
    depth:
      ((Math.tan((46 * Math.PI) / 180) +
        Math.tan((45.8 * Math.PI) / 180) +
        Math.tan((45.6 * Math.PI) / 180)) *
        7) /
      6,
    table: 0.585,
    girdle: 0.28,
    sigma: [-Math.log(0.8) / 5, 0.572508, -Math.log(0.14) / 5],
    emission: 694
  },
  steel: { size: [60, 24, 2], rough: [0.16, 0.42], ...steelForm, flat, probe },
  tube: { length: 12, radius: 1, inner: 0.75, n: 1.47, halfLife: 12.32, peaks: [530, 470, 590] },
  film: { width: 96, height: 161, tiMax: 160, siMax: 480 },
  roughFloor: 0.001
} as const
export function rulerLayout(tick: number, mmPerPixel: number) {
  const one = tick / mmPerPixel
  const count = one < 50 - 1e-8 ? 2 : 1
  return { count, width: count * one }
}
export const epsilon = (span: number, wall: number) =>
  Math.min(0.001 * wall, Math.max(2e-6, 8 * 2 ** -24 * span))
export function tickStep(mmPerPixel: number) {
  // Largest 1/2/5 step at or below 100 px. Only the 2 → 5 gap can make
  // it shorter than 50 px. In that case display two steps side by side.
  const max = 100 * mmPerPixel
  const base = 10 ** Math.floor(Math.log10(max))
  return base * (5 * base <= max ? 5 : 2 * base <= max ? 2 : 1)
}
