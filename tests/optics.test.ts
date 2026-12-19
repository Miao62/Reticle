import { test, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { DataUtils } from 'three'
import { spec, epsilon, tickStep, rulerLayout } from '../src/optics/constants'
import {
  fresnel,
  airy,
  slabShift,
  slabPower,
  brdfIntegral,
  compensated,
  ggxD,
  sellmeier,
  emission,
  tritiumPower,
  beer,
  grating,
  targetWidth
} from '../src/optics/reference'
import integrals from '../src/optics/integrals.json' with { type: 'json' }

test('spectral table is precisely 12 KiB, endpoints and 75° Pt minimum', () => {
  const data = readFileSync('src/optics/fresnel.bin')
  expect(data.length).toBe(12288)
  const read = (row: number, i: number, c: number) =>
    DataUtils.fromHalfFloat(data.readUInt16LE((row * 256 + i) * 8 + c * 2))
  for (const [row, material] of (['Ag', 'Pt', 'Steel', 'Ti', 'Si', 'Au'] as const).entries())
    for (let c = 0; c < 3; c++) {
      expect(read(row, 255, c)).toBeCloseTo(integrals.report[material].F0[c], 3)
      expect(read(row, 0, c)).toBeCloseTo(1, 3)
    }
  expect(read(1, 66, 0)).toBeCloseTo(0.62487, 3)
  expect(read(1, 66, 0)).toBeLessThan(read(1, 255, 0))
  expect(integrals.report.Ag.R589 / integrals.report.Pt.R589).toBeCloseTo(1.5, 2)
})
test('D65 and measured titanium stay in original order', () => {
  const { Ti, TiBB } = integrals.report
  expect(Ti.F0[0]).toBeGreaterThan(Ti.F0[2])
  expect(TiBB.F0[0]).toBeLessThan(TiBB.F0[2])
})
test('Airy stack on absorbing substrates collapses to bare Fresnel at zero thickness', () => {
  for (const { n, k } of Object.values(integrals.report))
    for (let i = 1; i <= 90; i++) {
      const c = i / 90
      expect(airy(n, k, c, 2.36, 0, 589)).toBeCloseTo(fresnel(n, k, c), 10)
      const r = airy(n, k, c, 2.36, 2 * i, 550)
      expect(r).toBeGreaterThanOrEqual(0)
      expect(r).toBeLessThanOrEqual(1)
    }
})
test('white furnace via independent NDF quadrature versus sampled BRDF table', () => {
  const buf = readFileSync('src/optics/brdf.bin')
  let max = 0
  for (const j of [4, 10, 20, 31, 42, 47])
    for (const i of [7, 16, 26, 35, 48, 63]) {
      const E = DataUtils.fromHalfFloat(buf.readUInt16LE((j * 64 + i) * 8))
      const [single] = brdfIntegral(i / 63, j / 47, 16384, 0.2734)
      max = Math.max(max, Math.abs(compensated(single, E, 1) - 1))
    }
  console.log('White furnace peak error', max)
  expect(max).toBeLessThan(0.02)
})
test('90° tangent rotation swaps GGX major and minor axes', () => {
  const [a, b] = spec.steel.rough.map((x) => x * x)
  const horizontal = ggxD(0.08, 0, 0.9968, a, b),
    vertical = ggxD(0, 0.08, 0.9968, a, b)
  expect(vertical).toBeGreaterThan(horizontal * 10)
  expect(ggxD(0.08, 0, 0.9968, b, a)).toBeCloseTo(vertical, 8)
})
test('ordinary and extraordinary indices, shift, slab energy, grating and target units', () => {
  expect(sellmeier(0.589)).toBeCloseTo(1.76809, 5)
  expect(sellmeier(0.589, 'e')).toBeCloseTo(1.76002, 5)
  expect(slabShift(Math.PI / 4, sellmeier(0.589))).toBeCloseTo(0.171384, 5)
  const { T, R } = slabPower(sellmeier(0.589))
  expect(T).toBeCloseTo(0.857018, 5)
  expect(T + R).toBeCloseTo(1, 10)
  expect((grating(550) * 180) / Math.PI).toBeCloseTo(27.27961, 4)
  expect(targetWidth(0, 1)).toBe(0.5)
  expect(targetWidth(1, 1)).toBe(0.25)
})
test('bounded emission, real power ratios and absorption distances', () => {
  expect(emission(0.1, 0.5, 1e5)).toBeCloseTo(0.2, 8)
  expect(tritiumPower(12.32)).toBe(0.5)
  expect(tritiumPower(24.64)).toBe(0.25)
  expect(beer(spec.glass.sigma[0], 5)).toBeCloseTo(0.00525219, 7)
  expect(beer(spec.ruby.sigma[1], 5)).toBeCloseTo(0.0571235, 6)
  expect(integrals.emissions[0].luminance).toBeGreaterThan(integrals.emissions[1].luminance)
  for (const [span, thickness] of [
    [12, 0.25],
    [50.8, 0.43],
    [300, 0.775]
  ])
    expect(epsilon(span, thickness)).toBeLessThanOrEqual(thickness * 0.001)
  for (let i = -500; i <= 300; i++) {
    const mm = 10 ** (i / 100),
      tick = tickStep(mm)
    const scale = rulerLayout(tick, mm)
    const leading = Number((tick / 10 ** Math.floor(Math.log10(tick))).toPrecision(3))
    expect([1, 2, 5, 10]).toContain(leading)
    expect(scale.width).toBeGreaterThanOrEqual(50 - 1e-7)
    expect(scale.width).toBeLessThanOrEqual(100 + 1e-7)
    expect((scale.width * mm) / scale.count).toBeCloseTo(tick, 9)
  }
})
