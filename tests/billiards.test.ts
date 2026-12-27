import { describe, expect, it } from 'vitest'
import { PoolGame, STEP } from '../src/billiards/game'
import { pockets, rails, poolSurface, R, MASS, X, Z, freeSpot } from '../src/billiards/table'
import { judge, type RecordOfShot } from '../src/billiards/rules'
import { RollingWorld, Sphere, totalEnergy, railPoint, railEntry } from '../src/matter/rolling'

function play(g: PoolGame) {
  expect(g.shoot()).toBe(true)
  expect(g.shoot()).toBe(false)
  for (let k = 0; k < 9600 && g.phase === 'moving'; k++) g.tick()
  expect(g.phase).not.toBe('moving')
  expect(g.physics.saturated).toBe(0)
  return g.stroke!
}
describe('Six-pocket billiard table', () => {
  it('racks a regulation-size set with different rear corners and a centred 8', () => {
    const g = new PoolGame()
    expect(g.balls.length).toBe(16)
    expect(g.balls[1].x).toBeCloseTo(X / 2)
    expect(g.balls[8].z).toBeCloseTo(0, 3)
    expect(g.balls[7].z).toBeGreaterThan(3.8 * R)
    expect(g.balls[11].z).toBeLessThan(-3.8 * R)
    for (const [i, b] of g.balls.entries()) {
      expect(b.mass).toBeCloseTo(0.1701)
      for (const q of g.balls.slice(i + 1)) expect(Math.hypot(b.x - q.x, b.z - q.z)).toBeGreaterThan(2 * R)
    }
    expect(g.line.target).toBe(1)
    expect(g.line.end.x).toBeCloseTo(X / 2 - 2 * R, 12)
    expect(g.line.direction?.x).toBeCloseTo(1, 12)
  })
  it('captures a high-speed centreline shot in every mouth without striking a phantom rail', () => {
    for (const [i, h] of pockets.entries()) {
      const world = new RollingWorld(rails, { ...poolSurface, slide: 0, roll: 0 }, pockets)
      const b = new Sphere(0, 0, R, MASS)
      b.vx = h.x * 50
      b.vz = h.z * 50
      let count = 0
      world.step(
        [b],
        0,
        0.03,
        () => {
          throw Error('blocked pocket')
        },
        (id, hole, t) => {
          expect(id).toBe(0)
          expect(hole).toBe(i)
          expect(t).toBeCloseTo((Math.hypot(h.x, h.z) - h.radius) / b.speed, 12)
          count++
        }
      )
      expect(b.out).toBe(true)
      expect(count).toBe(1)
      expect(world.saturated).toBe(0)
      expect(freeSpot(h, [])).toBe(false)
    }
  })
  it('sweeps the nose and circular ends of every jaw, also at grazing incidence', () => {
    expect(rails).toHaveLength(18)
    for (const r of rails) {
      for (const fraction of [-0.26, 0.2, 0.5, 1.26]) {
        const h = r.length * fraction,
          x = r.x + r.dx * h + r.dz * 0.09,
          z = r.z + r.dz * h - r.dx * 0.09
        const dt = railEntry({ x, z }, -r.dz, r.dx, R, r)
        expect(dt).toBeGreaterThan(0)
        const a = { x: x - r.dz * dt, z: z + r.dx * dt }
        const q = railPoint(a, r, { x: 0, z: 0 })
        const gap = Math.max(-h, h - r.length, 0)
        if (gap >= R) {
          expect(dt).toBe(Infinity)
          continue
        }
        expect(dt).toBeCloseTo(0.09 - Math.sqrt(R ** 2 - gap ** 2), 11)
        expect(Math.hypot(a.x - q.x, a.z - q.z)).toBeCloseTo(R, 11)
      }
    }
  })
  it('returns the same physical break at different presentation rates and conserves the rack', () => {
    const games = [30, 59, 144].map((fps) => {
      const g = new PoolGame()
      g.shoot()
      let e = totalEnergy(g.balls)
      for (let i = 0; i < 12 * fps && g.phase === 'moving'; i++) {
        g.advance(1 / fps)
        const current = totalEnergy(g.balls)
        if (current > e + 1e-10) throw Error('energy increased')
        e = current
      }
      expect(g.stroke!.first).toEqual([1])
      expect(g.stroke!.bank).toBe(true)
      expect(g.phase).toBe('aim')
      expect(g.physics.saturated).toBe(0)
      const alive = g.balls.filter((b) => !b.out)
      expect(alive.length + g.stroke!.potted.length).toBe(16)
      return alive.map((b) => [b.x, b.z, b.vx, b.vz])
    })
    expect(games[1]).toEqual(games[0])
    expect(games[2]).toEqual(games[0])
  })
  it('applies a bounded cue torque and produces draw, stun and follow on the same shot', () => {
    const results = [-0.44, 0, 0.44].map((y) => {
      const g = new PoolGame('drill')
      g.setTip(1, 1)
      expect(Math.hypot(g.tip.x, g.tip.y)).toBeCloseTo(0.46, 12)
      g.setTip(0, y)
      g.power = 60
      g.shoot()
      expect(g.cue.inertia * g.cue.wx).toBeCloseTo(-MASS * g.speed * R * y, 12)
      for (let i = 0; i < 0.5 / STEP; i++) g.tick()
      expect(g.stroke!.potted).toEqual([1])
      return g.cue.vz
    })
    expect(results[0]).toBeGreaterThan(0.4)
    expect(Math.abs(results[1])).toBeLessThan(0.2)
    expect(results[2]).toBeLessThan(-0.4)
  })
  it('plays an actual two-pot clearance, undoes the last stroke, and replays the finish', () => {
    const g = new PoolGame('drill')
    expect(g.canUndo).toBe(false)
    const one = play(g)
    expect(one.first).toEqual([1])
    expect(one.potted).toEqual([1])
    expect(g.goal).toBe('eight')
    expect(g.progress).toBe(1)
    const start = g.cue.orientation.clone()
    const two = play(g)
    expect(two.potted).toEqual([8])
    expect(g.result).toBe('won')
    expect(g.best).toBe(2)
    expect(g.undo()).toBe(true)
    expect(g.cue.orientation.equals(start)).toBe(true)
    expect(g.result).toBe('playing')
    expect(g.shots).toBe(1)
    expect(g.undo()).toBe(false)
    expect(play(g)).toEqual(two)
    expect(g.result).toBe('won')
  })
  it('turns a real scratch into ball-in-hand, rejects overlaps and allows repositioning', () => {
    const g = new PoolGame('duel')
    g.aim(pockets[0])
    g.power = 58
    expect(g.line.kind).toBe('pocket')
    expect(play(g).potted).toContain(0)
    expect(g.phase).toBe('place')
    expect(g.turn).toBe(1)
    expect(g.fouls).toBe(1)
    expect(g.canUndo).toBe(false)
    expect(g.place(g.balls[1])).toBe(false)
    expect(g.place({ x: 0, z: Z })).toBe(false)
    expect(g.place({ x: -0.7, z: 0 })).toBe(true)
    g.reposition()
    expect(g.place({ x: -0.5, z: 0 })).toBe(true)
    expect(g.cue.energy).toBe(0)
    expect(g.inHand).toBe(true)
    g.shoot()
    expect(g.inHand).toBe(false)
  })
  it('assigns either player after an actual pot and changes the target to the 8 once their suit is clear', () => {
    for (const player of [0, 1])
      for (const id of [1, 9]) {
        const g = new PoolGame('drill')
        g.mode = 'duel'
        g.turn = player
        g.balls[1].out = true
        Object.assign(g.balls[id], { x: 0, z: -0.26, out: false })
        expect(play(g).potted).toEqual([id])
        expect(g.turn).toBe(player)
        expect(g.group).toBe((player === 0) === (id === 1) ? 'solid' : 'stripe')
        expect(g.target).toBe('eight')
        play(g)
        expect(g.result).toBe('won')
        expect(g.turn).toBe(player)
      }
  })
})
describe('Local eight-ball rules', () => {
  const rule = (change: Partial<RecordOfShot>) =>
    judge('duel', { opening: false, goal: 'open', first: [1], bank: true, potted: [], ...change })
  it('distinguishes a miss, a bad first hit, no cushion, scratch, and a legal safety', () => {
    expect(rule({ first: [] }).foul).toMatch(/未击中/)
    expect(rule({ first: [9], goal: 'solid' }).foul).toMatch(/先碰/)
    expect(rule({ bank: false }).foul).toMatch(/碰库/)
    expect(rule({ potted: [0, 1] }).assign).toBeUndefined()
    expect(rule({}).foul).toBe('')
    expect(rule({}).keep).toBe(false)
    expect(rule({ first: [9, 1], goal: 'solid', potted: [1] }).keep).toBe(true)
  })
  it('respects the target at cue impact even when the last colour and 8 fall together', () => {
    expect(rule({ goal: 'solid', potted: [1, 8] }).result).toBe('lost')
    expect(rule({ first: [8], goal: 'eight', potted: [8, 0] }).result).toBe('lost')
    expect(rule({ first: [8], goal: 'eight', potted: [8] }).result).toBe('won')
    const opening = rule({ opening: true, potted: [8] })
    expect(opening.respot).toBe(true)
    expect(opening.result).toBe('playing')
    expect(rule({ goal: 'solid', potted: [9] }).keep).toBe(false)
  })
})
