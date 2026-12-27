import { describe, expect, it } from 'vitest'
import {
  compute,
  interval,
  screenBundle,
  trace,
  bundles,
  emission,
  probe,
  focusScreen
} from '../src/bench/optics'
import { preset, edit, insertPiece, movePiece, makePiece, copy, foot, capacity } from '../src/bench/model'
import type { Setup, ElementSpec } from '../src/bench/model'
import { History, snapshot, parse, decode } from '../src/bench/snapshots'

function randomStream(seed: number) {
  return () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
}
// References use only coordinates and signed thin-lens power, no production
// matrices, ray handlers, field intervals or train selection.
function gaussian(pieces: ElementSpec[]) {
  let image = pieces[0].x,
    mag = 1
  for (const p of pieces) {
    if (p.kind !== 'convex' && p.kind !== 'concave') continue
    const u = p.x - image,
      q = (p.f * u) / (u - p.f)
    mag *= -q / u
    image = p.x + q
  }
  return { image, mag }
}
function march(parts: ElementSpec[], h: number, k: number) {
  let prev = parts[0].x
  for (const p of parts.slice(1)) {
    h += k * (p.x - prev)
    prev = p.x
    if (p.kind === 'screen') break
    if (p.kind === 'object') continue
    if (!p.diameter || Math.abs(h) > p.diameter / 2) return p.id
    if (p.kind !== 'iris') k -= h / p.f
  }
  return null
}
function reverse(parts: ElementSpec[], x: number, y: number, a: number, b: number) {
  let prev = parts.at(-1)!.x,
    passes = true
  for (const p of parts.slice(0, -1).reverse()) {
    x -= a * (prev - p.x)
    y -= b * (prev - p.x)
    prev = p.x
    if (p.kind === 'object' || p.kind === 'screen') break
    if (Math.hypot(x, y) > p.diameter / 2) passes = false
    if (p.kind !== 'iris') {
      a += x / p.f
      b += y / p.f
    }
  }
  return { x, y, passes: passes && Math.hypot(a, b) <= 0.22 }
}
describe('bench conjugates and illumination', () => {
  it('separates image formation, receiver placement and transmitted light', () => {
    const s = preset('single')
    expect(compute(s)).toMatchObject({
      u: 400,
      q: 400,
      x: 900,
      m: -1,
      efl: 200,
      kind: 'real',
      blur: 0,
      focused: true
    })
    movePiece(s, 3, 800)
    const r = compute(s)
    expect(r.blur).toBeCloseTo(29)
    expect(r).toMatchObject({ x: 900, focused: false, canFocus: true, delta: -100 })
    expect(screenBundle(r)).not.toBeNull()
    insertPiece(s, 'iris', 850)
    expect(compute(s).canFocus).toBe(false)
    movePiece(s, 3, 985)
    const iris = s.elements.find((p) => p.kind === 'iris')!
    edit(s, iris, 'diameter', 0)
    const dark = compute(s)
    expect(dark).toMatchObject({ flux: 0, focused: false, transmit: false, x: 900 })
    expect(screenBundle(dark)).toBeNull()
    expect(bundles(dark).every((ray) => ray.blocked !== null)).toBe(true)
  })
  it('refocuses a short lens exactly and keeps clearance to the sub-tick screen after JSON restoration', () => {
    const s = preset('single')
    edit(s, s.elements[1], 'f', 40)
    edit(s, s.elements[1], 'diameter', 158)
    expect(compute(s).x).toBeCloseTo(544.4444444)
    movePiece(s, 3, 544.4)
    expect(compute(s).focused).toBe(false)
    expect(focusScreen(s)).toBe(true)
    const t = parse(JSON.stringify(snapshot(s, 'Short'))).setup
    expect(compute(t).focused).toBe(true)
    expect(compute(t).blur).toBeCloseTo(0, 10)
    const p = insertPiece(t, 'iris', 579)!
    expect(p.x - t.elements[2].x).toBeGreaterThanOrEqual(foot)
    expect(() => snapshot(t, 'Still valid')).not.toThrow()
  })
  it('handles a positive lens on both sides of its focal singularity', () => {
    const s = preset('single')
    const obj = s.elements[0]
    obj.x = 300
    expect(compute(s)).toMatchObject({ kind: 'infinite', m: null, q: null, transmit: false })
    for (const side of [-1, 1]) {
      obj.x = 300 + side * 1e-5
      const r = compute(s)
      expect(r.kind).toBe(side > 0 ? 'virtual' : 'real')
      expect(r.q! / ((200 * r.u!) / (r.u! - 200))).toBeCloseTo(1, 7)
      expect(Math.sign(r.m!)).toBe(side)
      expect(r.canFocus).toBe(false)
    }
    obj.x = 400
    const v = compute(s)
    expect(v).toMatchObject({ kind: 'virtual', q: -200, m: 2, x: 300, transmit: false })
    expect(screenBundle(v)).toBeNull()
    expect(trace(v, 6, 0.05).extension?.[1]).toEqual({ x: 300, y: 12 })
  })
  it('distinguishes negative focal length from real imaging with a negative final lens', () => {
    const s = preset('single')
    s.elements[1] = makePiece('concave', 2, 500)
    const r = compute(s)
    expect(r.kind).toBe('virtual')
    expect(r.m).toBeCloseTo(2 / 7)
    expect(r.q).toBeCloseTo(-800 / 7)
    expect(screenBundle(r)).toBeNull()
    s.elements[1] = makePiece('convex', 2, 500)
    const last = insertPiece(s, 'concave', 800)!
    edit(s, last, 'f', -300)
    const t = compute(s)
    expect(t.kind).toBe('real')
    expect(t.x).toBeCloseTo(950)
    expect(t.m).toBeCloseTo(-1.5)
  })
  it('two inversions, coincident plane, collimated interspace, afocal pair', () => {
    const s = preset('relay')
    expect(compute(s)).toMatchObject({ x: 900, m: 1, focused: true, intermediates: [{ x: 500, m: -1 }] })
    movePiece(s, 3, 500)
    expect(compute(s)).toMatchObject({ kind: 'coincident', efl: Infinity, transmit: false })
    movePiece(s, 1, 200)
    const r = compute(s)
    expect(r).toMatchObject({ kind: 'real', m: -1, x: 600, efl: Infinity })
  })
  it('stopping down reduces spot diameter linearly and axial flux quadratically', () => {
    const s = preset('stop'),
      a = compute(s)
    edit(s, s.elements[2], 'diameter', 29)
    const b = compute(s)
    expect(b.blur! / a.blur!).toBeCloseTo(0.5)
    expect(b.flux / a.flux).toBeCloseTo(0.25)
    expect(a.q).toBeCloseTo(b.q!)
    expect(a.m).toBeCloseTo(b.m!)
    expect(bundles(b).some((ray) => ray.blocked === 3)).toBe(true)
  })
  it('projects the off-axis fiducial through circular pupils in its own meridional plane', () => {
    for (const layout of ['single', 'relay'] as const) {
      const r = compute(preset(layout))
      const cool = bundles(r).filter((a) => a.band === 'cool' && a.blocked === null)
      expect(cool).toHaveLength(5)
      for (const ray of cool) {
        expect(ray.points[0].z).toBeCloseTo(-0.28 * r.object!.height)
        expect(ray.points[0].y).toBeCloseTo(-0.36 * r.object!.height)
        for (const [i, p] of r.pupils.entries()) {
          const at = ray.points[i + 1]
          expect(Math.hypot(at.z!, at.y)).toBeLessThanOrEqual(p.diameter / 2 + 1e-8)
        }
        const hit = ray.points.at(-1)!
        expect(hit.z).toBeCloseTo(-0.28 * r.object!.height * r.m!)
        expect(hit.y).toBeCloseTo(-0.36 * r.object!.height * r.m!)
      }
    }
  })
  it('samples outgoing slope and never probes past a blocked plane or a virtual extension', () => {
    const s = preset('single'),
      r = compute(s)
    const a = trace(r, 10, 0.04)
    expect(probe([a], 500, 26)?.slope).toBeCloseTo(0.04 - 26 / 200)
    expect(probe([a], 900, 0)?.y).toBeCloseTo(-10)
    const blocked = trace(r, 10, 0.21)
    expect(probe([blocked], 501, 0)).toBeNull()
    movePiece(s, 1, 400)
    const v = trace(compute(s), 10, 0.04)
    expect(probe([v], 320, 0)).toBeNull()
  })
  it('ignores planes before the source or after the receiver, never images an empty bench', () => {
    expect(compute(preset('empty')).kind).toBe('none')
    const s = preset('single')
    insertPiece(s, 'concave', 50)
    insertPiece(s, 'convex', 950)
    expect(compute(s).lenses.map((p) => p.id)).toEqual([2])
    movePiece(s, 3, 0)
    expect(compute(s)).toMatchObject({ invalidOrder: true, transmit: false, kind: 'none' })
    expect(bundles(compute(s))).toHaveLength(0)
    s.elements = s.elements.filter((p) => !['object', 'screen'].includes(p.kind))
    expect(compute(s).kind).toBe('none')
  })
  it('agrees with successive Gaussian conjugates in 512 mixed systems', () => {
    const rng = randomStream(329)
    for (let i = 0; i < 512; i++) {
      const s = preset('single')
      s.elements.splice(1, 1)
      for (let j = 0; j < (i % 5) + 1; j++) {
        const p = insertPiece(s, rng() < 0.32 ? 'concave' : 'convex', 190 + 137 * j + 55 * rng())!
        edit(s, p, 'f', (p.kind === 'concave' ? -1 : 1) * (60 + 350 * rng()))
      }
      const ref = gaussian(s.elements),
        r = compute(s)
      expect(r.x).not.toBeNull()
      expect((r.x! - ref.image) / Math.max(1, Math.abs(ref.image))).toBeCloseTo(0, 8)
      expect((r.m! - ref.mag) / Math.max(1, Math.abs(ref.mag))).toBeCloseTo(0, 8)
    }
  })
  it('checks first clipping plane and accepted intervals against 8192 marched rays', () => {
    const rng = randomStream(917)
    for (let i = 0; i < 64; i++) {
      const s = preset(i % 2 ? 'single' : 'relay')
      edit(s, insertPiece(s, 'iris', 170 + rng() * 620)!, 'diameter', rng() * 140)
      if (i % 3 === 0) insertPiece(s, 'concave', 650)
      const r = compute(s)
      for (let j = 0; j < 128; j++) {
        const y = rng() * 72 - 36,
          k = (2 * rng() - 1) * emission
        const block = march(s.elements, y, k)
        expect(trace(r, y, k).blocked).toBe(block)
        const span = interval(r, y)
        expect(!!span && span.lo <= k && span.hi >= k).toBe(block === null)
      }
    }
  })
  it('checks detector inverse and circular pupil tests in two dimensions', () => {
    const rng = randomStream(217)
    for (let i = 0; i < 48; i++) {
      const s = preset(i % 3 === 0 ? 'single' : i % 3 === 1 ? 'relay' : 'stop')
      if (i >= 3) {
        movePiece(s, s.elements.at(-1)!.id, 760 + rng() * 235)
        edit(s, insertPiece(s, 'iris', 240 + rng() * 415)!, 'diameter', 12 + 125 * rng())
      }
      const b = screenBundle(compute(s))!
      expect(b).toBeTruthy()
      for (let j = 0; j < 128; j++) {
        const x = 168 * (rng() - 0.5),
          y = 118 * (rng() - 0.5),
          t = rng() * 2 * Math.PI,
          rho = Math.sqrt(rng())
        const v = Math.cos(t) * rho,
          w = Math.sin(t) * rho
        const ref = reverse(s.elements, x, y, x * b.center + v * b.radius, y * b.center + w * b.radius)
        expect(b.image[0] * x + b.image[1] * v).toBeCloseTo(ref.x, 8)
        expect(b.image[0] * y + b.image[1] * w).toBeCloseTo(ref.y, 8)
        expect(b.tests.every((t) => Math.hypot(t.a * x + t.b * v, t.a * y + t.b * w) <= 1)).toBe(ref.passes)
      }
    }
  })
})
describe('mechanics and snapshots', () => {
  it('allows crossing, enforces finite travel, resolves overlap and stops at capacity', () => {
    const s = preset('single')
    expect(movePiece(s, 2, 100)).toBe(false)
    expect(Math.abs(s.elements[0].x - s.elements[1].x)).toBe(foot)
    movePiece(s, 2, 980)
    expect(s.elements.at(-1)?.id).toBe(2)
    insertPiece(s, 'object')
    expect(s.elements).toHaveLength(3)
    const dense = preset('empty')
    for (let i = 0; i < capacity; i++) expect(insertPiece(dense, 'iris', i * foot)).not.toBeNull()
    expect(insertPiece(dense, 'convex')).toBeNull()
  })
  it('round trips a complete state, isolates undo and invalidates redo on branch', () => {
    const h = new History(),
      a = preset('relay'),
      b = copy(a)
    b.view.yaw = -63.8
    b.rays = false
    b.labels = true
    insertPiece(b, 'concave', 200)
    h.record(a, b)
    const file = snapshot(b, '继像 · 镜组')
    expect(parse(JSON.stringify(file)).setup).toEqual(b)
    const restored = h.step(b)
    expect(restored).toEqual(a)
    const originalPitch = a.view.pitch
    a.view.pitch = 31
    expect(restored.view.pitch).toBe(originalPitch)
    expect(h.step(restored, true)).toEqual(b)
    h.step(b)
    h.record(restored, a)
    expect(h.redoable).toBe(false)
  })
  it('rejects invalid numeric, model, collision and oversized data before mutation', () => {
    const a = preset('single')
    for (const bad of [
      { x: 100 },
      { x: 101 },
      { id: 1 },
      { kind: 'screen' },
      { f: -5 },
      { diameter: Infinity },
      { x: NaN }
    ]) {
      const f = snapshot(a, '测试')
      Object.assign(f.setup.elements[1], bad)
      expect(() => decode(f)).toThrow()
    }
    expect(() => parse(' '.repeat(65537))).toThrow()
    expect(() => parse('{')).toThrow()
    expect(() => decode({ ...snapshot(a, 'test'), model: 'thick' })).toThrow()
    expect(a).toEqual(preset('single'))
  })
})
