import { describe, expect, it } from 'vitest'
import { Gel } from '../src/matter/gel'
import { FragmentSkin } from '../src/matter/fragment-skin'
import { contactShadow, mapSize } from '../src/matter/contact-shadow'

// Deliberately independent reference. Visit all 35² candidate texels in the
// original square and saturate each 8-bit channel after every contribution.
function squareShadows(p: Float32Array) {
  const d = new Uint8Array(mapSize * mapSize * 4)
  d.fill(0)
  for (let i = 0; i < p.length; i += 3) {
    const y = p[i + 1] * 100,
      contact = Math.exp(-y * 1.17)
    const x = ((p[i] * 100) / 32 + 0.5) * mapSize,
      z = ((p[i + 2] * 100) / 32 + 0.5) * mapSize
    const f = Math.exp(-y * 0.175)
    for (let j = Math.max(0, Math.floor(z) - 17); j <= Math.min(mapSize - 1, z + 17); j++) {
      for (let k = Math.max(0, Math.floor(x) - 17); k <= Math.min(mapSize - 1, x + 17); k++) {
        const q = 4 * (k + j * mapSize),
          r2 = (j - z) ** 2 + (k - x) ** 2
        const a = Math.max(0, 1 - r2 * 0.00345) ** 2
        d[q] = Math.min(255, d[q] + Math.max(0, 1 - r2 * 0.0057) ** 2 * contact * 109)
        d[q + 1] = Math.min(255, d[q + 1] + a * f * 15)
        d[q + 2] = Math.min(255, d[q + 2] + Math.max(0, 1 - r2 * 0.011) ** 2 * f * 42)
      }
    }
  }

  return d
}

describe('Gel render parity', () => {
  it('matches every shadow byte at the tray edge, in flight, during contact and after fracture', () => {
    const data = new Uint8Array(mapSize * mapSize * 4)
    const sum = new Uint16Array(data.length)
    const check = (p: Float32Array) => {
      expect((p.length / 3) * 109).toBeLessThan(65536)
      contactShadow(data, p, sum)
      expect(Buffer.compare(data, squareShadows(p))).toBe(0)
    }
    check(Float32Array.from([-0.153, 0, 0, 0.1498, 0.018, -0.12, 0, 0.25, 0.153, 0, 0.056, 0]))
    const g = new Gel()
    g.reset(0.021)
    check(g.p)
    for (let i = 0; i < 65; i++) g.step()
    g.prepare(3)
    g.aim(0.016, -0.015)
    g.ball.fire()
    for (let i = 0; i < 320; i++) {
      g.step()
      if ([5, 8, 12, 17, 30, 59, 119, 319].includes(i)) check(g.fragments?.p ?? g.p)
    }
    expect(g.broken).toBe(true)
  })
  it('keeps the same topology and packed normals as the general Three.js implementation', () => {
    const g = new Gel()
    g.reset()
    for (let i = 0; i < 150; i++) g.step()
    g.prepare(3)
    g.ball.fire()
    for (let i = 0; i < 16; i++) g.step()
    const skin = new FragmentSkin(g.fragments!)
    const geo = skin.geometry
    const indices = geo.index
    try {
      for (let i = 16; i < 259; i++) {
        g.step()
        if (![16, 28, 65, 148, 258].includes(i)) continue
        skin.update(g.fragments!.p)
        expect(geo.index).toBe(indices)
        const normals = geo.getAttribute('normal').array
        const before = Buffer.from(new Uint8Array(normals.buffer))
        geo.computeVertexNormals()
        expect(Buffer.compare(before, new Uint8Array(geo.getAttribute('normal').array.buffer))).toBe(0)
      }
    } finally {
      geo.dispose()
    }
  })
})
