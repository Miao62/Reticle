const { sqrt, sin, cos, asin, PI, abs, exp } = Math
const rad = PI / 180
function check(label, got, expected, eps) {
  if (!Number.isFinite(got) || abs(got - expected) > eps)
    throw new Error(`${label}: got ${got}, expected ${expected}`)
  console.log(`PASS ${label}: ${got.toFixed(7)}`)
}
function reflectance(n, k, deg) {
  const c = cos(deg * rad),
    s2 = 1 - c * c
  const u = n * n - k * k - s2,
    v = sqrt(u * u + 4 * n * n * k * k)
  const a = sqrt(Math.max(0, (v + u) / 2)),
    b = 2 * a * c
  const rs = (v + c * c - b) / (v + c * c + b)
  const p = v * c * c + s2 * s2
  const rp = (rs * (p - b * s2)) / (p + b * s2)
  return (rs + rp) / 2
}
for (const [name, n, k, expR] of [
  ['Au', 0.1855858209, 2.8637537313, 0.9227264984],
  ['Ag', 0.049787, 3.906299, 0.987828],
  ['Pt', 2.19196, 3.9363, 0.658614],
  ['Steel316L-proxy', 2.19026, 3.896535, 0.654543],
  ['Si', 3.9655, 0.021225, 0.356684]
])
  check(`${name} R0 @589nm`, reflectance(n, k, 0), expR, 2e-6)

const nSap = 1.76809,
  rSap = reflectance(nSap, 0, 0)
check('Sapphire single-interface R', rSap, 0.076995, 2e-6)
check('Sapphire slab incoherent T', (1 - rSap) / (1 + rSap), 0.857018, 2e-6)
check('Sapphire critical angle deg', asin(1 / nSap) / rad, 34.44272, 1e-4)
const i45 = 45 * rad,
  r45 = asin(sin(i45) / nSap)
check('Sapphire 0.430mm 45° beam shift mm', (0.43 * sin(i45 - r45)) / cos(r45), 0.171384, 2e-6)
check('Si grating d=1200nm 550nm m=1 deg', asin(550 / 1200) / rad, 27.27961, 1e-4)
const sigmaRuby = (300 * 1.178e17 * 1.62e-19) / 10
check('Ruby 300ppma 560nm sigmaA mm^-1', sigmaRuby, 0.572508, 2e-6)
check('Ruby 5mm internal T @560nm', exp(-sigmaRuby * 5), 0.0571235, 2e-6)
check('Obsidian proxy red T @5mm', 0.35 ** 5, 0.00525219, 1e-7)
check('Tritium 12.32y half-life', Math.pow(2, -12.32 / 12.32), 0.5, 1e-7)
check('Tritium 24.64y quarter-life', Math.pow(2, -24.64 / 12.32), 0.25, 1e-7)
import { report, cie, meter } from './spectrometer.mjs'
check('CIE samples', cie.length, 85, 0)
for (const [id, reference] of Object.entries({
  Ag: [0.99075, 0.98498, 0.97389],
  Pt: [0.67887, 0.63955, 0.58371],
  Steel: [0.66932, 0.6389, 0.5985],
  Si: [0.34464, 0.36825, 0.42666],
  Ti: [0.618564, 0.57936, 0.542622],
  TiBB: [0.569794, 0.568059, 0.623708]
})) {
  reference.forEach((v, i) => check(id + ' D65 F0 ' + i, report[id].F0[i], v, 6e-6))
}
check('Ti Johnson-Christy 1974 R0 @589nm', report.Ti.R589, 0.599059, 2e-6)
check(
  'Ti comparison R > B and BB B > R',
  Number(report.Ti.F0[0] > report.Ti.F0[2] && report.TiBB.F0[2] > report.TiBB.F0[0]),
  1,
  0
)
for (const id of ['Ti', 'Si'])
  for (const c of [0.05, 0.25, 0.64, 1]) {
    meter
      .reflect(id, c, 0)
      .forEach((v, i) => check(id + ' zero-film c=' + c + ' channel ' + i, v, meter.reflect(id, c)[i], 1e-9))
  }
