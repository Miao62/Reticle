// Optional long-run audit of the numerical models, independent of WebGL.
// Node 24 loads the standalone TypeScript solvers directly.
import assert from 'node:assert/strict'
import { writeFileSync, mkdirSync } from 'node:fs'
import { Pool } from '../src/matter/water.ts'
import { Tank } from '../src/matter/tank.ts'
import { Wind, NX, NY, STRIDE } from '../src/matter/air.ts'
import { Gel } from '../src/matter/gel.ts'

const results = {}
const ensure = (...arrays) => {
  for (const a of arrays) assert(a.every(Number.isFinite))
}
const duration = 60
const wave = new Pool()
Object.assign(wave, { depth: 60, strength: 100, decay: 0.2, source: 'pair', frequency: 9 })
let high = 0
for (let i = 0; i < duration * 240; i++) {
  if (i % 1440 === 0) wave.configure(!wave.baffle)
  if (i % 2880 === 0) wave.source = wave.source === 'pair' ? 'rain' : 'pair'
  if (i % 240 === 48) wave.drop(0.48 + 0.46 * Math.sin(i), 0.5 + 0.44 * Math.cos(i))
  wave.step()
  if (i % 24 === 23) {
    ensure(wave.h, wave.v)
    high = Math.max(high, wave.peak())
    assert(wave.peak() <= 18.001)
  }
}
console.log('water', (results.water = { seconds: wave.time, peakMm: high }))

const wind = new Wind()
let rms = 0,
  peak = 0,
  flux = 0
for (let i = 0; i < duration * 60; i++) {
  if (i % 240 === 0) {
    const j = i / 240
    Object.assign(wind, {
      shape: ['circle', 'wing', 'none'][j % 3],
      diameter: 29,
      angle: j % 2 === 0 ? -22 : 22,
      cx: j % 2 === 0 ? 0.21 : 0.79,
      cz: j % 4 < 2 ? 0.245 : 0.755,
      speed: j % 5 === 0 ? 0.1 : 1.2
    })
    wind.configure()
  }
  if (i % 198 === 0) wind.gustNow()
  if (i % 74 === 0) wind.stir(0.63, 0.59, 2, -1)
  wind.step()
  if (i % 6 === 5) {
    ensure(wind.u, wind.v, wind.curl)
    rms = Math.max(rms, wind.divergence())
    peak = Math.max(peak, wind.peak())
    for (let x = 1; x <= NX + 1; x++) {
      let amount = 0
      for (let y = 1; y <= NY; y++) {
        const k = x + y * STRIDE
        amount += wind.u[k]
        if (x !== 1 && (!wind.open[k] || !wind.open[k - 1])) assert.equal(wind.u[k], 0)
        if (!wind.open[k] || !wind.open[k - STRIDE]) assert.equal(wind.v[k], 0)
      }
      flux = Math.max(flux, Math.abs(amount / NY - wind.u[1 + STRIDE]))
    }
  }
}
assert(flux < 1e-5)
console.log(
  'wind',
  (results.wind = { seconds: wind.time, peakMps: peak, maxRmsDivergence: rms, maxSectionMismatchMps: flux })
)

const gel = new Gel()
let strain = 0
for (let i = 0; i < duration * 240; i++) {
  if (i % 1440 === 0) {
    const j = i / 1440
    Object.assign(gel, {
      firmness: j % 2 === 0 ? 1 : 100,
      gravity: j % 3 === 0 ? 1 : 20,
      damping: j % 4 < 2 ? 0.5 : 24
    })
    gel.toss()
  }
  if (i % 1440 === 230) gel.press()
  if (i % 1440 === 590) gel.push()
  if (i % 1440 === 940) {
    gel.grab([gel.p[0], gel.p[1], gel.p[2]])
    gel.drag(0.09, 0.2, -0.09)
  }
  if (i % 1440 === 1070) gel.release()
  gel.step()
  if (i % 24 === 23) {
    ensure(gel.p, gel.v)
    strain = Math.max(strain, gel.strain())
    for (let k = 0; k < gel.p.length; k += 3) {
      assert(gel.p[k + 1] >= 0 && gel.p[k + 1] <= 0.331)
      assert(Math.hypot(gel.p[k], gel.p[k + 2]) < 0.155)
    }
  }
}
console.log('gel', (results.gel = { seconds: gel.time, maxRmsPercent: strain }))

const tank = new Tank()
Object.assign(tank, { fill: 60, viscosity: 0, gravity: 20, rocking: true })
tank.reset(true)
const count = tank.count
let speed = 0
for (let i = 0; i < duration * 240; i++) {
  if (i % 1200 === 0) tank.shake()
  if (i % 2400 === 0) tank.viscosity = 100 - tank.viscosity
  if (i % 720 === 0) tank.grab(6, 3)
  if (i % 720 < 254) tank.drag(42 + 38 * Math.sin(i * 0.05), 17 + 12 * Math.cos(i * 0.062))
  if (i % 720 === 254) tank.release()
  tank.step()
  if (i % 24 === 23) {
    ensure(tank.x, tank.y, tank.vx, tank.vy)
    assert.equal(tank.count, count)
    speed = Math.max(speed, tank.meanSpeed())
    for (let j = 0; j < tank.count; j++) {
      assert(tank.x[j] >= 0.45 && tank.x[j] <= 83.55)
      assert(tank.y[j] >= 0.45 && tank.y[j] <= 45.55)
    }
  }
}
console.log('tank', (results.tank = { seconds: tank.time, count, maxMeanMps: speed }))
mkdirSync('artifacts/matter', { recursive: true })
writeFileSync('artifacts/matter/stress.json', JSON.stringify(results, null, 2) + '\n')
