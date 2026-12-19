import { test, expect } from 'vitest'
import { Ray, Vector3 } from 'three'
import {
  lenses,
  bk7,
  flipped,
  paraxial,
  edge,
  traceParallel,
  plateIndex,
  substrates,
  sag
} from '../src/optics/bench'
import { slabShift, slabPower } from '../src/optics/reference'
import { catalog, groups } from '../src/catalog'
import { sapphireFacets, blueSapphire, crystalExit } from '../src/geometry/crystals'
import integrals from '../src/optics/integrals.json' with { type: 'json' }

test('the collection index includes each material exactly once', () => {
  expect(catalog).toHaveLength(17)
  expect(new Set(catalog.map((o) => o.name)).size).toBe(17)
  expect(
    groups
      .slice(1)
      .flatMap((g) => g.ids)
      .sort((a, b) => a - b)
  ).toEqual(groups[0].ids)
})
test('Au is spectrally selective; Schott d line, C line, F line and Abbe number agree', () => {
  const { Au } = integrals.report
  expect(Au.R589).toBeCloseTo(0.92272649843, 9)
  expect(Au.F0[0]).toBeGreaterThan(Au.F0[1])
  expect(Au.F0[1]).toBeGreaterThan(Au.F0[2] * 2)
  const n = bk7(587.5618)
  expect(n).toBeCloseTo(1.5168, 5)
  expect(bk7(656.2725)).toBeCloseTo(1.51432, 5)
  expect(bk7(486.1327)).toBeCloseTo(1.52238, 5)
  expect((n - 1) / (bk7(486.1327) - bk7(656.2725))).toBeCloseTo(64.17, 2)
})
test('ordinary-ray indices and supported wavelength ranges', () => {
  expect(plateIndex(11, 589)).toBeCloseTo(2.64606628, 7)
  expect(plateIndex(12, 589)).toBeCloseTo(2.39856622, 7)
  expect(() => plateIndex(11, 365)).toThrow()
  expect(() => plateIndex(12, 300)).toThrow()
  for (const [i, s] of substrates.entries()) {
    const n = plateIndex(11 + i, 589)
    expect(plateIndex(11 + i, 450)).toBeGreaterThan(plateIndex(11 + i, 650))
    expect(slabPower(n).T).toBeCloseTo((2 * n) / (n * n + 1), 11)
    expect(slabShift(Math.PI / 4, n, s.thickness)).toBeCloseTo(
      (s.thickness / Math.sqrt(2)) * (1 - 1 / Math.sqrt(2 * n * n - 1)),
      11
    )
  }
})
test('all 73 sapphire planes reach the mesh, no direct central pavilion escape at normal incidence', () => {
  const g = blueSapphire(),
    normals = g.getAttribute('normal')
  const set = new Set(
    Array.from({ length: normals.count }, (_, i) =>
      [normals.getX(i), normals.getY(i), normals.getZ(i)].join(',')
    )
  )
  expect(sapphireFacets).toHaveLength(73)
  expect(set.size).toBe(sapphireFacets.length)
  let seen = 0
  for (let x = -12; x <= 12; x++)
    for (let z = -12; z <= 12; z++) {
      const p = new Vector3(x * 0.19, sapphireFacets[0].w - 0.0001, z * 0.19)
      if (sapphireFacets.some((n) => n.x * p.x + n.y * p.y + n.z * p.z > n.w)) continue
      const hit = crystalExit(new Ray(p, new Vector3(0, -1, 0)), sapphireFacets)
      expect(hit.index).toBeGreaterThan(0)
      expect(Math.sqrt(1 - hit.normal.y ** 2) * 1.76809).toBeGreaterThan(1)
      seen++
    }
  expect(seen).toBeGreaterThan(450)
  g.dispose()
})
for (const [i, l] of lenses.entries()) {
  test(l.en + ' / thick-lens power, exact ray and inversion', () => {
    const { efl, bfl, ffl } = paraxial(l)
    expect(efl).toBeCloseTo([27.621075, 39.66718, -22.799044, 56.021107][i], 5)
    expect(paraxial(flipped(l)).efl).toBeCloseTo(efl, 10)
    expect(paraxial(flipped(l)).bfl).toBeCloseTo(ffl, 10)
    expect(edge(l)).toBeGreaterThan(2)
    for (const nm of [486, 587.56, 656]) {
      const near = traceParallel(l, 0.0001, nm)!
      expect(near.intercept - l.d).toBeCloseTo(paraxial(l, nm).bfl, 7)
      for (const h of [1, 3, 7, 9]) {
        const hit = traceParallel(l, h, nm)!
        expect(hit.x2).toBeCloseTo(l.d + sag(hit.h2, l.r2), 7)
        expect(hit.intercept).toBeCloseTo(traceParallel(l, -h, nm)!.intercept, 9)
        expect(Math.sign(hit.slope)).toBe(-Math.sign(bfl))
      }
    }
  })
}
test('plano-convex orientation changes longitudinal spherical aberration', () => {
  const aberration = (l: (typeof lenses)[number]) =>
    Math.abs(traceParallel(l, 10)!.intercept - l.d - paraxial(l).bfl)
  expect(aberration(flipped(lenses[1]))).toBeGreaterThan(3 * aberration(lenses[1]))
})
