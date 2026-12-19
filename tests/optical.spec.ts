import { test, expect } from '@playwright/test'
import { writeFileSync, mkdirSync } from 'node:fs'
import type {} from './bench'
const software = process.env.SOFTWARE === '1'
test('P0 / analytical boundaries, anisotropy and linear HDR', async ({ page }) => {
  const log: string[] = []
  page.on('pageerror', (e) => log.push(e.message))
  // Chromium's SwiftShader logs a GL *performance* message for the forced
  // readback even with a PBO and fence. Keep it in the report. Fail all
  // shader, WebGL, JS and other browser diagnostics on both backends.
  const readbackNotes: string[] = []
  page.on('console', (m) => {
    if (
      software &&
      m.type() === 'warning' &&
      /GL Driver Message \(OpenGL, Performance, [^)]+\): GPU stall due to ReadPixels/.test(m.text())
    ) {
      readbackNotes.push(m.text())
    } else if (['error', 'warning'].includes(m.type())) log.push(m.text())
  })
  await page.setViewportSize(software ? { width: 280, height: 209 } : { width: 461, height: 329 })
  await page.goto('/bench.html')
  await page.waitForFunction(() => window.lab || window.benchError)
  const result = await page.evaluate(async () => {
    const b = window.lab
    if (!b) throw Error(window.benchError)
    const { s, viewer } = b
    const sample = async (
      id: number,
      props = {},
      samples = 0,
      diag = 0,
      angle: number | null = null,
      white = 1
    ) => {
      b.select(id, props, samples, diag, angle, white)
      return b.center()
    }
    const sapphire = await sample(1, {}, 0, 4, 45)
    await sample(4, { compare: 'metals', metalA: 4, metalB: 5, normalized: true }, 0, 1, 89.99)
    const { width: w, height: h } = viewer.pipeline.linear
    const A = await b.pixels(Math.floor(w * 0.25), Math.floor(h * 0.5), 1, 1),
      B = await b.pixels(Math.floor(w * 0.75), Math.floor(h * 0.5), 1, 1)
    const ratio = A[3] / B[3]
    const furnace: number[] = []
    for (const angle of [89.99, 58, 26, 13]) {
      const v = await sample(4, {}, 8, 3, angle)
      furnace.push(v[0])
    }
    async function axis(tangent: boolean) {
      b.select(7, { tangent, steelProbe: true }, 4, 2, 89.99)
      const col = await b.pixels()
      let xx = 0,
        xy = 0,
        yy = 0,
        sx = 0,
        sy = 0,
        sw = 0,
        peak = 0
      // The second glint on the adjacent bend has a different normal.
      // Use a fixed 16 × 16 mm aperture inside the left 17.68 × 23.44 mm land.
      const footprint = viewer.info.mmPerPixel / viewer.info.ratio
      const radius = Math.floor(8 / footprint)
      const x0 = Math.ceil((w - 1) / 2 - radius),
        y0 = Math.ceil((h - 1) / 2 - radius)
      for (let k = 0; k < 2; k++) {
        for (let j = y0; j < h - y0; j++)
          for (let i = x0; i < w - x0; i++) {
            const intensity = col[4 * (i + j * w) + 1]
            if (k === 0) {
              peak = Math.max(peak, intensity)
              continue
            }
            const x = i + 0.5 - w / 2,
              y = j + 0.5 - h / 2
            const value = Math.max(0, intensity - peak * 0.045) ** 1.7
            sw += value
            sx += value * x
            sy += value * y
            xx += x * x * value
            yy += y * y * value
            xy += x * y * value
          }
      }
      xx -= (sx * sx) / sw
      yy -= (sy * sy) / sw
      xy -= (sx * sy) / sw
      const angle = (Math.atan2(2 * xy, xx - yy) * 90) / Math.PI
      const extent = Math.hypot(xx - yy, 2 * xy)
      return {
        angle,
        power: sw,
        peak,
        shape: Math.sqrt((xx + yy + extent) / (xx + yy - extent)),
        apertureMm: radius * 2 * footprint,
        centerMm: [(sx / sw) * footprint, (sy / sw) * footprint]
      }
    }
    const axes = [await axis(false), await axis(true)]
    const angleDelta = Math.abs(axes[1].angle - axes[0].angle)
    let through = 0,
      table = 0
    for (const tilt of [75, 90, 105]) {
      b.select(6, {}, 0, 5, tilt, 0)
      const dark = await b.pixels()
      b.select(6, {}, 0, 5, tilt, 1)
      const light = await b.pixels()
      for (let j = 0; j < dark.length; j += 4)
        if (light[j + 2] > 0.99) {
          table++
          if (light[j] - dark[j] > 0.5) through++
        }
    }
    b.select(3, {}, 0, 6)
    const point = viewer.pick(s, 0.5, 0.5)
    if (!point) throw Error('CSG pick failed')
    s.pivot.copy(point)
    s.macro = true
    s.stageMix = 0
    const obsidian = []
    for (const zoom of [2.6, 6, 16, 52, 98]) {
      s.zoom = zoom
      s.invalidateScene()
      b.render()
      const camera = viewer.specimen.worldToLocal(viewer.camera.position.clone())
      const inside =
        viewer.specimen.geometry.boundingBox?.containsPoint(camera) ??
        (Math.abs(camera.x) < 24.5 && Math.abs(camera.y) < 10 && Math.abs(camera.z) < 16.5)
      obsidian.push({ zoom, inside, path: await b.center() })
    }
    const centerEmission = [],
      aged = []
    for (const dark of [0, 0.5, 1]) centerEmission.push((await sample(8, { dark }, 0, 7))[1])
    for (const years of [0, 12.32, 24.64])
      aged.push((await sample(8, { years, dark: 1, bloom: false }, 0, 7))[1])
    return {
      gpu: viewer.info.renderer,
      sapphire,
      ratio,
      A: [...A],
      B: [...B],
      furnace,
      axes,
      angleDelta,
      window: { through, table, fraction: through / table },
      obsidian,
      centerEmission,
      aged,
      resources: viewer.resources()
    }
  })
  console.log(JSON.stringify(result, null, 2))
  mkdirSync('artifacts', { recursive: true })
  writeFileSync(
    'artifacts/linear' + (software ? '-software' : '') + '.json',
    JSON.stringify({ result, log, readbackNotes }, null, 2)
  )
  expect(log).toEqual([])
  expect(result.resources.glError).toBe(0)
  expect(result.sapphire[0]).toBeCloseTo(0.171384, 3)
  expect(result.sapphire[2]).toBeCloseTo(1, 2)
  expect(result.ratio).toBeCloseTo(1.5, 2) // LUT alpha is the 589 nm sample
  expect(result.furnace.every((x) => Math.abs(x - 1) < 0.02)).toBe(true)
  expect(Math.abs(result.angleDelta - 90)).toBeLessThan(6)
  expect(result.axes.every((x) => x.shape > 2 && Math.hypot(...x.centerMm) < 0.15 && x.apertureMm > 15)).toBe(
    true
  )
  expect(result.window.table).toBeGreaterThan(100)
  expect(result.window.fraction).toBeLessThan(0.001)
  expect(result.obsidian.some((x) => x.inside)).toBe(true)
  expect(result.obsidian.every((x) => x.path[0] > 0 && x.path[2] === 1)).toBe(true)
  expect(result.centerEmission[0]).toBeGreaterThan(0)
  expect(result.centerEmission[0]).toBe(result.centerEmission[2])
  expect(result.aged[1] / result.aged[0]).toBeCloseTo(0.5, 3)
  expect(result.aged[2] / result.aged[0]).toBeCloseTo(0.25, 3)
})
