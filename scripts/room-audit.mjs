// Seeded reproducibility and stability checks. Run with Node 24.
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { PoolGame } from '../src/billiards/game.ts'
import { X, Z, R, pockets } from '../src/billiards/table.ts'
import { Gel, NODE_COUNT, EDGE } from '../src/matter/gel.ts'
import { ImpactTable } from '../src/matter/collisions.ts'

// Step through full games, not isolated pairs. Check all moving steps for
// net work, finite coordinates, overlap, escape or exhaustion of sweeps.
let seed = 781
const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
const result = { seed, shots: 0, excess: 0, longest: 0, notSettled: 0, worstGap: 0, pockets: 0, saturated: 0 }
const g = new PoolGame()
for (let shot = 0; shot < 512; shot++) {
  if (shot % 6 === 0 || g.phase === 'end') g.reset()
  if (g.phase === 'place')
    for (let k = 0; k < 500; k++) if (g.place({ x: 2.4 * (rand() - 0.5), z: 1.18 * (rand() - 0.5) })) break
  if (g.shots === 0) g.angle = (rand() - 0.5) * 0.05
  else g.angle += (rand() - 0.5) * 0.9
  if (shot % 10 === 1) {
    const p = pockets[shot % 6]
    g.aim(p)
  }
  g.power = 10 + 90 * rand()
  g.setTip((rand() - 0.5) * 0.95, (rand() - 0.5) * 0.95)
  assert(g.shoot())
  const start = g.clock,
    satur = g.physics.saturated
  result.shots++
  const energy = () => g.balls.reduce((s, b) => s + (b.out ? 0 : b.energy), 0)
  for (let i = 0; i < 13000 && g.phase === 'moving'; i++) {
    const e = energy()
    g.tick()
    if (g.phase !== 'moving') break
    result.excess = Math.max(energy() - e, result.excess)
    for (let j = 0; j < 16; j++) {
      const b = g.balls[j]
      if (b.out) continue
      if (!Number.isFinite(b.x + b.z + b.energy) || Math.abs(b.x) > X + 0.046 || Math.abs(b.z) > Z + 0.046) {
        throw Error('invalid state after shot ' + shot + ', step ' + i)
      }
      for (let k = 0; k < j; k++) {
        const q = g.balls[k]
        if (!q.out)
          result.worstGap = Math.max(result.worstGap, 2 * R - Math.sqrt((q.x - b.x) ** 2 + (q.z - b.z) ** 2))
      }
    }
  }
  result.longest = Math.max(result.longest, g.clock - start)
  result.saturated += g.physics.saturated - satur
  result.pockets += g.stroke.potted.length
  if (g.phase === 'moving') {
    result.notSettled++
    g.reset()
  }
}

assert.equal(result.shots, 512)
assert.equal(result.notSettled + result.saturated, 0)
assert(result.excess < 1e-9 && result.worstGap < 1e-8 && result.pockets > 0)
console.log('Ball room', result)

const metal = { launches: 0, contacts: 0, excess: 0, coneViolation: 0, saturated: 0 }
const t = new ImpactTable()
for (const pattern of ['rack', 'glance', 'chain', 'head'])
  for (const material of ['steel', 'brass', 'aluminium'])
    for (const spin of [-45, -17, 0, 17, 45])
      for (const mu of [0, 0.04, 0.12, 0.36]) {
        t.setMaterial(material)
        t.arrange(pattern)
        Object.assign(t, { spin, drag: mu, bounce: 100, speed: 2.5 })
        t.launch()
        metal.launches++
        for (let k = 0; k < 1440; k++) {
          const e = t.energy
          t.step()
          metal.excess = Math.max(metal.excess, t.energy - e)
          for (const b of t.balls) {
            assert(Number.isFinite(b.energy + b.x + b.z))
            assert(Math.abs(b.x) <= 0.32400001 && Math.abs(b.z) <= 0.15900001)
            assert(Math.abs(b.orientation.length() - 1) < 1e-11)
          }
          for (const c of t.events)
            metal.coneViolation = Math.max(metal.coneViolation, c.tangent - (mu * c.impulse) / 2)
        }
        metal.contacts += t.collisions
        metal.saturated += t.saturated
      }
assert.equal(metal.saturated, 0)
assert(metal.coneViolation < 1e-12 && metal.excess < 1e-9)
console.log('Metal', metal)

// Kinetic + gravitational energy relative to release. Elastic strain
// energy is deliberately excluded. This checks for overshoot of this
// observable, not energy conservation of the projection-based soft body.
function energy(g) {
  const b = g.ball,
    { gravity } = g
  let e = b.mass * (b.speed ** 2 / 2 + gravity * b.y)
  const { p, v } = g.fragments ?? g
  const term = (i) => gravity * p[i + 1] + (v[i] ** 2 + v[i + 1] ** 2 + v[i + 2] ** 2) / 2
  if (!g.broken) for (let i = 0; i < p.length; i += 3) e += term(i) / NODE_COUNT
  else for (const q of g.fragments.pieces) for (let i = q.start; i < q.end; i += 3) e += q.nodalMass * term(i)
  return e
}
function release(gravity, x, z, firmness, speed) {
  const gel = new Gel()
  Object.assign(gel, { gravity, firmness })
  gel.reset()
  for (let k = 0; k < 120; k++) gel.step()
  gel.prepare(speed === 1.18 ? 2 : 3)
  gel.aim(x, z)
  gel.launchSpeed = speed
  gel.ball.fire()
  return gel
}
const gel = {
  shots: 0,
  broken: 0,
  overReleaseJ: 0,
  massError: 0,
  maxVolumeErrorM3: 0,
  histogram: {},
  samples: []
}
for (const gravity of [20, 9.81, 1])
  for (const x of [0, 0.017, -0.034, 0.034])
    for (const z of [0, 0.033])
      for (const firmness of [1, 46, 100])
        for (const speed of [1.18, 1.6, 2.1, 2.62, 3.4]) {
          const q = release(gravity, x, z, firmness, speed),
            initial = energy(q)
          gel.shots++
          for (let i = 0; i < 55 && !q.broken; i++) q.step()
          if (!q.broken) continue
          gel.broken++
          const p = q.fragments.pieces
          assert(p.length > 1 && p.length <= 42)
          gel.histogram[p.length] = (gel.histogram[p.length] ?? 0) + 1
          gel.massError = Math.max(gel.massError, Math.abs(1 - p.reduce((a, b) => a + b.mass, 0)))
          gel.maxVolumeErrorM3 = Math.max(
            gel.maxVolumeErrorM3,
            Math.abs(EDGE ** 3 - p.reduce((a, b) => a + b.cell.volume, 0))
          )
          for (let i = 0; i <= 150; i++) {
            gel.overReleaseJ = Math.max(gel.overReleaseJ, energy(q) - initial)
            q.step()
          }
        }
for (const [x, z, speed] of [
  [0, 0, 1.35],
  [0, 0, 1.52],
  [0, 0, 1.9],
  [0, 0, 2.2],
  [0, 0, 2.62],
  [0.034, 0.033, 2.62],
  [0, 0, 3.4]
]) {
  const g = release(9.81, x, z, 46, speed)
  for (let k = 0; k < 70 && !g.broken; k++) g.step()
  const p = g.fragments?.pieces
  gel.samples.push({
    x,
    z,
    speed,
    hitJ: g.ball.energy,
    fragments: p?.length ?? 0,
    biggest: p ? Math.max(...p.map((q) => q.mass)) : 1
  })
}
assert(gel.shots === 360 && Object.keys(gel.histogram).length >= 12)
assert(gel.maxVolumeErrorM3 < 1e-12 && gel.massError < 1e-11 && gel.overReleaseJ < 1e-5)
console.log('Gel', gel)
mkdirSync('artifacts/matter', { recursive: true })
writeFileSync('artifacts/matter/room.json', JSON.stringify({ room: result, metal, gel }, null, 2) + '\n')
