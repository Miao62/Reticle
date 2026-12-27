import { describe, it, expect } from 'vitest'
import * as T from 'three'
import { Laboratory, stepTime } from '../src/matter/lab'
import { Pool, W, H, DX, WATER_DT, baffleColumn, slits } from '../src/matter/water'
import { Wind, NX, NY, STRIDE as S } from '../src/matter/air'
import { Ink } from '../src/matter/ink'
import { Tank, TW, TH, TANK_DT } from '../src/matter/tank'
import { Gel, GEL_DT, NODE_COUNT, EDGE } from '../src/matter/gel'
import { Skin, roundedSkin } from '../src/matter/skin'

const repeat = (steps: number, model: { step: () => void }) => {
  for (let i = 0; i < steps; i++) model.step()
}
const absmax = (a: Float32Array) => a.reduce((m, x) => Math.max(m, Math.abs(x)), 0)
const flat = (a: Float32Array) => a.reduce((n, x) => n + x, 0)

describe('Wave cell', () => {
  it.each([12, 32, 60])('matches the analytic cosine eigenmode at %i mm', (depth) => {
    const tank = new Pool()
    tank.source = 'manual'
    tank.decay = 0
    tank.depth = depth
    const k = (2 * Math.PI) / (DX * W)
    const initial = Float64Array.from({ length: W }, (_, i) => 0.002 * Math.cos(k * (i + 0.5) * DX))
    for (let j = 0; j < H; j++) tank.h.set(initial, j * W)
    const n = 116
    repeat(n, tank)
    const omega = k * Math.sqrt((9.81 * depth) / 1000)
    const amplitude = Math.cos(omega * n * WATER_DT)
    const err = tank.h.reduce((m, x, i) => Math.max(m, Math.abs(x - initial[i % W] * amplitude)), 0)
    expect(err).toBeLessThan(0.000019)
    expect(Math.abs(flat(tank.h))).toBeLessThan(1e-5)
  })
  it('does not inject volume across a reflecting wall or through the solid baffle', () => {
    const p = new Pool()
    p.source = 'manual'
    p.configure(true)
    p.drop(0.001, 0.001)
    p.drop((baffleColumn - 1) / W, 0.5)
    expect(Math.abs(flat(p.h))).toBeLessThan(1e-6)
    repeat(14, p)
    expect(p.sample((baffleColumn + 1.5) / W, 0.5)).toBeCloseTo(0, 7)
    expect(p.sample((baffleColumn + 0.5) / W, 0.5)).toBeNull()
    for (const [a, b] of slits)
      for (let j = a; j < b; j++) {
        expect(p.h[j * W + baffleColumn]).toBe(0)
        expect(p.v[j * W + baffleColumn]).toBe(0)
      }
    expect(Math.abs(flat(p.h))).toBeLessThan(1e-5)
  })
  it('impacts only after flight, then decays and transmits through both slits', () => {
    const p = new Pool()
    p.frequency = 8
    p.source = 'pair'
    p.configure(true)
    repeat(52, p)
    expect(p.falling).toHaveLength(2)
    expect(p.peak()).toBe(0)
    repeat(32, p)
    expect(p.peak()).toBeGreaterThan(0.4)
    p.source = 'manual'
    p.decay = 4
    repeat(146, p)
    expect(p.h.some((x, i) => i % W > baffleColumn + 6 && Math.abs(x) > 1e-6)).toBe(true)
    const amp = p.peak()
    repeat(380, p)
    expect(p.peak()).toBeLessThan(0.26 * amp)
  })
  it('is reproducible and bounded at maximum depth and drive', () => {
    const p = new Pool()
    p.depth = 60
    p.frequency = 9
    p.strength = 100
    p.decay = 0.2
    p.prime()
    repeat(400, p)
    const sample = Array.from(p.h.slice(1200, 1290))
    expect(absmax(p.h)).toBeLessThan(0.019)
    p.prime()
    repeat(400, p)
    expect(Array.from(p.h.slice(1200, 1290))).toEqual(sample)
  })
})

describe('Wind tunnel', () => {
  it('projects a disturbance, conserves flux and keeps obstacle faces impermeable', () => {
    for (const shape of ['circle', 'wing', 'none'] as const) {
      const a = new Wind()
      Object.assign(a, { shape, speed: 0.8, diameter: 29, angle: -21, cx: 0.77, cz: 0.25 })
      a.reset()
      a.stir(0.5, 0.55, 3, 1)
      const before = a.divergence()
      a.project(28)
      expect(a.divergence()).toBeLessThan(before * 0.3)
      repeat(12, a)
      let bad = 0,
        drift = 0
      for (let x = 1; x <= NX + 1; x++) {
        let amount = 0
        for (let y = 1; y <= NY; y++) {
          const i = y * S + x
          amount += a.u[i]
          if (x !== 1 && (!a.open[i] || !a.open[i - 1])) bad = Math.max(bad, Math.abs(a.u[i]))
          if (!a.open[i] || !a.open[i - S]) bad = Math.max(bad, Math.abs(a.v[i]))
        }
        drift = Math.max(drift, Math.abs(amount / NY - a.speed))
      }
      expect(bad).toBe(0)
      expect(drift).toBeLessThan(1e-6)
    }
  })
  it('preserves plug flow without an obstacle and follows a transient inlet gust', () => {
    const a = new Wind()
    a.shape = 'none'
    a.reset()
    repeat(40, a)
    const [vx, vy] = a.at(0.55, 0.5)
    expect(vx).toBeCloseTo(a.speed, 2)
    expect(vy).toBeCloseTo(0, 2)
    a.gustNow()
    repeat(22, a)
    expect(a.u[20 * S + 1]).toBeGreaterThan(a.speed * 1.7)
    repeat(25, a)
    expect(a.u[20 * S + 1]).toBeCloseTo(a.speed, 5)
  })
  it('develops alternating velocities in the wake and remains finite', () => {
    const a = new Wind()
    let high = -1,
      low = 1
    for (let k = 0; k < 510; k++) {
      a.step()
      if (k >= 125) {
        const vy = a.at(0.64, 0.5)[1]
        high = Math.max(high, vy)
        low = Math.min(low, vy)
      }
    }
    expect(high).toBeGreaterThan(0.18)
    expect(low).toBeLessThan(-0.18)
    expect(a.peak()).toBeLessThan(2.6)
    expect(a.divergence()).toBeLessThan(0.15)
  }, 15000)
  it('keeps smoke a passive scalar and particle coordinates finite across reconfiguration', () => {
    const a = new Wind(),
      ink = new Ink(a)
    const initial = a.u.slice()
    ink.inject(0, 0)
    ink.inject(0.7, 0.5)
    repeat(15, ink)
    expect(ink.smoke.some((x) => x > 0)).toBe(true)
    expect(a.u.every((x, i) => x === initial[i])).toBe(true)
    expect(ink.tails.every(Number.isFinite)).toBe(true)
    ink.reset()
    expect(ink.pending).toBe(false)
  })
})

describe('Side tank', () => {
  it('integrates an isolated falling particle against an analytic trajectory', () => {
    const t = new Tank()
    t.count = 1
    t.x[0] = 38
    t.y[0] = 36
    const n = 36
    repeat(n, t)
    const fall = (100 * 9.81 * (n * TANK_DT) ** 2) / 2
    expect(Math.abs(t.y[0] - (36 - fall))).toBeLessThan(0.36)
  })
  it('moves the initial water column without losing particles, then settles', () => {
    const t = new Tank()
    t.reset(true)
    const n = t.count
    const center = () => flat(t.x) / n
    const start = center()
    repeat(116, t)
    expect(center() - start).toBeGreaterThan(13)
    const vx = t.meanSpeed()
    repeat(596, t)
    expect(t.meanSpeed()).toBeLessThan(vx * 0.65)
    expect(t.count).toBe(n)
    expect(t.highest()).toBeLessThan(31)
  }, 15000)
  it('respects the enclosure under shaking, dragging and high gravity', () => {
    const t = new Tank()
    t.fill = 60
    t.gravity = 20
    t.viscosity = 0
    t.reset(true)
    t.shake()
    t.grab(4, 7)
    t.drag(81, 28)
    const n = t.count
    repeat(135, t)
    t.release()
    repeat(100, t)
    expect(t.count).toBe(n)
    expect(t.x.subarray(0, n).every((x) => x >= 0.45 && x <= TW - 0.45)).toBe(true)
    expect(t.y.subarray(0, n).every((y) => y >= 0.45 && y <= TH - 0.45)).toBe(true)
    expect(t.meanSpeed()).toBeLessThan(3)
  }, 15000)
})

describe('Gel volume', () => {
  it('has the correct shape in zero gravity and independent free fall before contact', () => {
    const g = new Gel()
    g.gravity = 0
    g.reset()
    repeat(20, g)
    expect(g.strain()).toBeLessThan(0.001)
    g.reset(0.14)
    g.gravity = 9.81
    const n = 25
    repeat(n, g)
    expect(Math.abs(g.height() / 100 - (0.24 - 0.5 * g.gravity * (n * GEL_DT) ** 2))).toBeLessThan(0.0025)
    expect(g.strain()).toBeLessThan(0.004)
  })
  it('keeps all 216 nodes on the plate, with greater compliance at lower firmness', () => {
    const offsets = []
    for (const firmness of [8, 88]) {
      const g = new Gel()
      g.firmness = firmness
      g.toss()
      repeat(320, g)
      expect(g.p.length).toBe(3 * 216)
      expect(g.p.every((x, i) => Number.isFinite(x) && (i % 3 !== 1 || x >= 0))).toBe(true)
      offsets.push(g.height())
    }
    expect(offsets[1] - offsets[0]).toBeGreaterThan(0.48)
  })
  it('presses, releases, lifts locally and recovers', () => {
    const g = new Gel()
    repeat(220, g)
    const base = g.strain()
    g.press()
    repeat(47, g)
    expect(g.strain()).toBeGreaterThan(base + 5)
    repeat(300, g)
    expect(g.strain()).toBeLessThan(base + 2)
    g.reset()
    g.grab([0, 0.1, 0])
    expect(g.held).toBe(true)
    g.drag(0.04, 0.18, 0)
    repeat(76, g)
    expect(g.height()).toBeGreaterThan(13)
    g.release()
    expect(g.held).toBe(false)
    repeat(350, g)
    expect(g.height()).toBeLessThan(13)
  })
  it.each([1, 46, 100])(
    'preserves bulk volume under load without inverted cells at firmness %i',
    (firmness) => {
      // Integrate the cage directly from the determinants of the 750
      // tetrahedra. The solver's global constraint only sees outer triangles.
      const gel = new Gel()
      gel.firmness = firmness
      repeat(240, gel)
      gel.press()
      const p = gel.p
      const indices: number[][] = []
      for (let x = 0; x < 5; x++)
        for (let y = 0; y < 5; y++)
          for (let z = 0; z < 5; z++) {
            const a = 3 * (x + 6 * y + 36 * z),
              b = a + 129
            for (const [i, j] of [
              [3, 21],
              [21, 18],
              [18, 126],
              [126, 108],
              [108, 111],
              [111, 3]
            ])
              indices.push([a, a + i, a + j, b])
          }
      let smallest = Infinity,
        maxError = 0
      for (let n = 0; n < 480; n++) {
        gel.step()
        let total = 0
        for (const [a, b, c, d] of indices) {
          const ux = p[b] - p[a],
            uy = p[b + 1] - p[a + 1],
            uz = p[b + 2] - p[a + 2]
          const vx = p[c] - p[a],
            vy = p[c + 1] - p[a + 1],
            vz = p[c + 2] - p[a + 2]
          const wx = p[d] - p[a],
            wy = p[d + 1] - p[a + 1],
            wz = p[d + 2] - p[a + 2]
          const six = ux * (vy * wz - vz * wy) + uy * (vz * wx - vx * wz) + uz * (vx * wy - vy * wx)
          smallest = Math.min(smallest, six)
          total += six / 6
        }
        maxError = Math.max(maxError, Math.abs(total / 0.001 - 1))
      }
      expect(smallest).toBeGreaterThan(0)
      expect(maxError).toBeLessThan(0.012)
    }
  )
  it('maps an affine transformation of the cage onto the entire skin', () => {
    const g = new Gel()
    g.reset(0.02)
    const geo = roundedSkin()
    const reference = geo.getAttribute('position').clone()
    const skin = new Skin(geo)
    for (let i = 0; i < NODE_COUNT; i++) {
      g.p[i * 3] += 0.31 * g.p[i * 3 + 1] - 0.01
      g.p[i * 3 + 2] *= 1.23
    }
    skin.update(g)
    const p = geo.getAttribute('position')
    let err = 0
    for (let i = 0; i < p.count; i++) {
      const v = new T.Vector3().fromBufferAttribute(reference, i)
      v.y += 0.02
      v.x += 0.31 * v.y - 0.01
      v.z *= 1.23
      err = Math.max(err, v.multiplyScalar(100).distanceTo(new T.Vector3().fromBufferAttribute(p, i)))
    }
    expect(err).toBeLessThan(EDGE * 0.0001)
    geo.dispose()
  })
})

describe('Fixed simulation clock', () => {
  it('preserves the paused state, caps catch-up, handles fractional rates and isolates experiments', () => {
    const lab = new Laboratory()
    lab.paused = true
    expect(lab.advance(20)).toBe(0)
    lab.step()
    expect(lab.time).toBeCloseTo(stepTime, 8)
    lab.paused = false
    lab.rate = 0.25
    expect(lab.advance(2 * stepTime)).toBe(2)
    expect(lab.advance(2 * stepTime)).toBe(2)
    lab.water.depth = 43
    lab.select('air')
    lab.rate = 1
    expect(lab.advance(900)).toBe(7)
    lab.select('water')
    expect(lab.time).toBeCloseTo(2 * stepTime, 8)
    expect(lab.water.depth).toBe(43)
    expect(lab.trace.index).toBe(2)
    lab.reset()
    expect(lab.water.depth).toBe(32)
    expect(lab.time).toBe(0)
  })
})
