// Repeatable numerical audit, running the same SI solvers without a renderer.
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { Pool, DX } from '../src/matter/water.ts'
import { Tank } from '../src/matter/tank.ts'
import { Gel } from '../src/matter/gel.ts'
import { ImpactTable } from '../src/matter/collisions.ts'

const data = { tiers: [], reference: {}, stress: {} }
const tick = (t, n) => {
  for (let i = 0; i < n; i++) t.step()
}
const maxAbs = (a) => Math.max(...a.map(Math.abs))
const mass = (r) => (7800 * 4 * Math.PI * r ** 3) / 3

for (let level = 0; level < 4; level++) {
  const pool = new Pool(),
    tank = new Tank(),
    gel = new Gel()
  pool.source = 'manual'
  gel.reset()
  tick(gel, 150)
  for (const s of [pool, tank, gel]) {
    s.prepare(level)
    s.ball.fire()
  }
  const b = pool.ball
  const ref = mass(b.r) * (9.81 * (b.y - b.r) + b.initialSpeed ** 2 / 2)
  let wave = 0,
    speed = 0,
    highest = 0,
    strain = 0,
    penetration = 0,
    breakAt = null
  for (let i = 1; i <= 360; i++) {
    pool.step()
    tank.step()
    gel.step()
    wave = Math.max(wave, pool.peak())
    speed = Math.max(speed, tank.meanSpeed())
    highest = Math.max(highest, tank.highest())
    strain = Math.max(strain, gel.strain())
    if (gel.broken && breakAt === null) breakAt = i / 240
    const ball = tank.ball
    for (let j = 0; j < tank.count; j++) {
      const dist = Math.hypot(tank.x[j] * 0.01 - 0.42 - ball.x, tank.y[j] * 0.01 - ball.y)
      penetration = Math.max(penetration, ball.r + 0.0046 - dist)
    }
  }
  assert(pool.ball.hit && tank.ball.hit && gel.ball.hit)
  assert.equal(gel.broken, level === 3)
  assert(Math.abs(ref - b.energy) < 1e-9)
  assert(penetration < 1e-7 && tank.count === 1512)
  const volume = pool.h.reduce((a, x) => a + x, 0) * DX * DX
  assert(Math.abs(volume) < 1e-9)
  data.tiers.push({
    level: level + 1,
    pool: { peakMm: wave, netVolumeM3: volume, entryJ: b.energy, referenceJ: ref },
    tank: {
      highestCm: highest,
      meanSpeedPeakMps: speed,
      entryJ: tank.ball.energy,
      penetrationM: penetration
    },
    gel: {
      entryJ: gel.ball.energy,
      peakStrainPercent: strain,
      thresholdJ: gel.threshold,
      breakTimeS: breakAt,
      pieces: gel.fragments?.pieces.length ?? 1,
      finalHeightCm: gel.height()
    }
  })
}
console.log('Tier measurements', data.tiers)

// Scalar theory for two smooth spheres. Calculate time, normal vector
// and outgoing velocities independently of the event search in the app.
const rho = { steel: 7800, brass: 8500, aluminium: 2700 }
let velocityError = 0,
  timeError = 0,
  momentumError = 0,
  energyError = 0,
  cases = 0
for (const pattern of ['head', 'glance'])
  for (const metal of Object.keys(rho))
    for (const v of [0.15, 0.85, 1.35, 2.5])
      for (const e of [0, 0.56, 0.92, 1]) {
        const t = new ImpactTable()
        t.arrange(pattern)
        t.setMaterial(metal)
        Object.assign(t, { bounce: e * 100, drag: 0, speed: v })
        t.launch()
        const nz = pattern === 'head' ? 0 : 0.044 / 0.072
        const nx = Math.sqrt(1 - nz * nz),
          dt = (0.339 - 0.072 * nx) / v
        const a = mass(0.036),
          b = (rho[metal] * a) / 7800
        const impulse = ((1 + e) * nx * v) / (1 / a + 1 / b)
        const loss = (0.5 * (1 - e * e) * (nx * v) ** 2) / (1 / a + 1 / b)
        tick(t, Math.ceil(dt * 240) + 1)
        assert.equal(t.collisions, 1)
        const [u, w] = t.balls
        timeError = Math.max(timeError, Math.abs(t.last.time - dt))
        velocityError = Math.max(
          velocityError,
          maxAbs([
            u.vx - (v - (impulse * nx) / a),
            u.vz + (impulse * nz) / a,
            w.vx - (impulse * nx) / b,
            w.vz - (impulse * nz) / b
          ])
        )
        momentumError = Math.max(momentumError, Math.hypot(t.totalMomentum.x - a * v, t.totalMomentum.z))
        energyError = Math.max(energyError, Math.abs(0.5 * a * v * v - loss - t.energy))
        cases++
      }
assert(Math.max(velocityError, timeError, momentumError, energyError) < 1e-8)
data.reference = { cases, velocityError, timeError, momentumError, energyError }
console.log('Two-body references', data.reference)

let maxGain = 0,
  drift = 0,
  maxOverlap = 0,
  mirrorError = 0,
  saturated = 0,
  wall = 0,
  n = 0
for (const pattern of ['head', 'glance', 'chain', 'rack'])
  for (const metal of Object.keys(rho))
    for (const e of [0, 20, 60, 92, 100]) {
      const t = new ImpactTable()
      t.arrange(pattern)
      t.setMaterial(metal)
      Object.assign(t, { speed: 2.5, drag: 0, bounce: e })
      t.launch()
      for (let j = 0; j < 2400; j++) {
        const old = t.energy
        t.step()
        maxGain = Math.max(maxGain, t.energy - old)
        if (j < 240 && pattern === 'rack') {
          for (const [i, k] of [
            [0, 0],
            [1, 1],
            [2, 3],
            [4, 6],
            [5, 5]
          ]) {
            const a = t.balls[i],
              b = t.balls[k]
            mirrorError = Math.max(mirrorError, Math.hypot(a.x - b.x, a.z + b.z))
          }
        }
        if (e === 100) drift = Math.max(drift, Math.abs(t.energy - t.initial))
        for (let i = 0; i < t.balls.length; i++) {
          const b = t.balls[i]
          for (let k = 0; k < i; k++) {
            const a = t.balls[k]
            maxOverlap = Math.max(maxOverlap, 0.072 - Math.hypot(a.x - b.x, a.z - b.z))
          }
          wall = Math.max(wall, Math.abs(b.x) + 0.036 - 0.36, Math.abs(b.z) + 0.036 - 0.195)
        }
      }
      saturated += t.saturated
      n++
    }
assert(saturated === 0 && mirrorError < 1e-6)
assert(maxGain < 1e-9 && drift < 1e-9 && maxOverlap < 1e-6 && wall < 1e-8)
data.stress.table = {
  cases: n,
  saturated,
  mirrorErrorFirstSecondM: mirrorError,
  secondsPerCase: 10,
  maxGainJ: maxGain,
  maxDriftJ: drift,
  maxOverlapM: maxOverlap,
  wallOverlapM: wall
}

// Touching balls include both closing and already separating contacts.
// Audit only the first 1/240 s so drift cannot mask an instantaneous gain.
const packed = {
  triples: 0,
  chains: 0,
  reversedChains: 0,
  maxGainJ: 0,
  elasticDriftJ: 0,
  maxOverlapM: 0,
  maxMomentumError: 0,
  maxOrderErrorMps: 0,
  saturated: 0
}
function cluster(velocities, metal, bounce, wall, reverse = false) {
  const t = new ImpactTable()
  t.setMaterial(metal)
  t.bounce = bounce
  t.drag = 0
  t.launch()
  t.balls.length = velocities.length
  const line = t.balls.slice()
  for (const [i, b] of line.entries()) {
    b.z = b.vz = 0
    b.x = (wall ? 0.324 : 0.131) - (line.length - 1 - i) * 0.072
    b.vx = velocities[i]
  }
  if (reverse) t.balls.reverse()
  const energy = t.energy,
    momentum = t.totalMomentum.x
  t.step()
  packed.maxGainJ = Math.max(packed.maxGainJ, t.energy - energy)
  if (bounce === 100) packed.elasticDriftJ = Math.max(packed.elasticDriftJ, Math.abs(t.energy - energy))
  if (!wall)
    packed.maxMomentumError = Math.max(packed.maxMomentumError, Math.abs(t.totalMomentum.x - momentum))
  packed.saturated += t.saturated
  for (const [i, b] of line.entries()) {
    packed.maxOverlapM = Math.max(
      packed.maxOverlapM,
      Math.abs(b.x) - 0.324,
      i ? line[i - 1].x + 0.072 - b.x : 0
    )
  }
  return line.map((b) => b.vx)
}
const velocities = [1, 0, 0.1, -1, -0.1, 1.3, 2.5, -2.5]
for (const a of velocities)
  for (const b of velocities)
    for (const c of velocities)
      for (const metal of ['steel', 'aluminium'])
        for (const e of [0, 20, 60, 92, 100])
          for (const wall of [true, false]) {
            cluster([a, b, c], metal, e, wall)
            packed.triples++
          }

let seed = 152130
function random() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
  return seed / 4294967296
}
for (let i = 0; i < 8000; i++) {
  const speeds = Array.from({ length: 3 + (i % 5) }, () => (random() < 0.19 ? 0 : random() * 5 - 2.5))
  const metal = ['steel', 'brass', 'aluminium'][i % 3]
  const e = [0, 5, 10, 15, 25, 40, 60, 75, 95, 100][Math.floor(i / 5) % 10]
  const wall = random() > 0.3
  const direct = cluster(speeds, metal, e, wall)
  const reversed = cluster(speeds, metal, e, wall, true)
  packed.chains++
  packed.reversedChains++
  packed.maxOrderErrorMps = Math.max(
    packed.maxOrderErrorMps,
    ...direct.map((v, k) => Math.abs(v - reversed[k]))
  )
}
assert(packed.saturated === 0 && packed.maxOrderErrorMps < 1e-9)
assert(packed.maxMomentumError < 1e-9 && packed.maxOverlapM < 1e-8)
assert(packed.maxGainJ < 1e-9 && packed.elasticDriftJ < 1e-9)
data.stress.packed = packed

let shatters = 0,
  partial = 0,
  volumeError = 0,
  shots = 0
const breaksByLevel = [0, 0, 0, 0]
const flight = { samples: 0, maxHeightErrorM: 0, maxSpeedErrorMps: 0 }
for (const gravity of [1, 9.81, 20])
  for (const firmness of [1, 46, 100])
    for (const z of [0, 0.033])
      for (const x of [0, -0.034, 0.034])
        for (const level of [0, 1, 2, 3]) {
          const g = new Gel()
          Object.assign(g, { gravity, firmness })
          g.reset()
          tick(g, 120)
          g.prepare(level)
          g.aim(x, z)
          g.ball.fire()
          const initialHeight = g.ball.y
          const downward = [0, 0.64, 1.18, 2.62][level]
          for (let i = 0; i < 230; i++) {
            g.step()
            if (!g.ball.hit) {
              // Evaluate the exact solution from the original release state.
              // Use the sample number, not the ball's own elapsed time.
              const t = (i + 1) / 240
              const y = initialHeight - downward * t - 0.5 * gravity * t * t
              flight.samples++
              flight.maxHeightErrorM = Math.max(flight.maxHeightErrorM, Math.abs(g.ball.y - y))
              flight.maxSpeedErrorMps = Math.max(
                flight.maxSpeedErrorMps,
                Math.abs(g.ball.vy + downward + gravity * t)
              )
            }
            const obj = g.fragments ?? g
            if (i % 12 === 0) {
              assert(obj.p.every(Number.isFinite) && obj.v.every(Number.isFinite))
              assert(Number.isFinite(g.height() + g.strain() + g.ball.speed))
            }
          }
          assert(g.ball.hit)
          if (g.broken) {
            breaksByLevel[level]++
            const vol = g.fragments.pieces.reduce((s, p) => s + p.cell.volume, 0)
            volumeError = Math.max(volumeError, Math.abs(vol - 0.001))
            if (level === 3) shatters++
            else partial++
          }
          if (level === 3) assert(g.broken)
          if (level === 0) assert(!g.broken)
          shots++
        }
assert(volumeError < 1e-12)
assert(shots === 216 && flight.samples > 1000)
assert(flight.maxHeightErrorM < 1e-10 && flight.maxSpeedErrorMps < 1e-10)
data.stress.gel = {
  shots,
  topLevelBreaks: shatters,
  otherBreaks: partial,
  breaksByLevel,
  flight,
  partitionErrorM3: volumeError
}

const tank = new Tank()
tank.fill = 60
tank.gravity = 20
tank.viscosity = 0
tank.rocking = true
tank.reset(true)
let worst = 0
for (let i = 0; i < 2400; i++) {
  if (i % 240 === 0) {
    tank.prepare(i % 480 === 0 ? 3 : 0)
    tank.aim(0.55 * Math.cos((i / 240) * Math.PI))
    tank.ball.fire()
    if (i % 480 === 0) tank.shake()
  }
  tank.step()
  const b = tank.ball
  assert(tank.count === 2352 && b.y >= b.r - 1e-7 && Math.abs(b.x) + b.r < 0.420001)
  for (let j = 0; j < tank.count; j++) {
    const gap = Math.hypot(tank.x[j] * 0.01 - 0.42 - b.x, tank.y[j] * 0.01 - b.y)
    worst = Math.max(worst, b.r + 0.0046 - gap)
    assert(tank.x[j] > 0.45 && tank.x[j] < 83.55 && tank.y[j] > 0.45 && tank.y[j] < 45.55)
  }
}
assert(worst < 1e-7)
data.stress.tank = { drops: 10, seconds: tank.time, particles: tank.count, maxOverlapM: worst }
console.log('Stress', data.stress)
mkdirSync('artifacts/matter', { recursive: true })
writeFileSync('artifacts/matter/impact.json', JSON.stringify(data, null, 2) + '\n')
