import { test, expect } from '@playwright/test'
import { writeFileSync, mkdirSync } from 'node:fs'
import type {} from './bench'
const software = process.env.SOFTWARE === '1'

test('P1–P3 / visual regions, invalid paths and ten full rotations of the catalog', async ({ page }) => {
  const log: string[] = []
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
  page.on('pageerror', (e) => log.push(e.message))
  await page.setViewportSize(software ? { width: 296, height: 216 } : { width: 600, height: 420 })
  await page.goto('/bench.html')
  await page.waitForFunction(() => window.lab || window.benchError)
  const result = await page.evaluate(
    async (cfg) => {
      const b = window.lab,
        { s, viewer } = b
      const w = innerWidth,
        h = innerHeight
      type ROI = [number, number, number, number]
      const whole: ROI = [0, 0, 1, 1],
        center: ROI = [0.37, 0.39, 0.63, 0.61]
      function stats(v: Uint8Array | Float32Array, [x0, y0, x1, y1]: ROI) {
        let count = 0,
          cc = 0,
          cc2 = 0,
          l = 0,
          l2 = 0,
          ed = 0,
          r = 0,
          g = 0,
          blue = 0,
          max = 0,
          invalid = 0,
          lit = 0
        for (let y = Math.floor(y0 * h); y < Math.floor(y1 * h); y++)
          for (let x = Math.floor(x0 * w); x < Math.floor(x1 * w); x++) {
            const i = 4 * (y * w + x)
            const R = v[i],
              G = v[i + 1],
              B = v[i + 2]
            const C = Math.max(R, G, B) - Math.min(R, G, B),
              Y = 0.2126 * R + 0.7152 * G + 0.0722 * B
            if (!Number.isFinite(Y) || Math.min(R, G, B) < -0.0001) invalid++
            r += R
            g += G
            blue += B
            cc += C
            cc2 += C * C
            l += Y
            l2 += Y * Y
            count++
            max = Math.max(max, R, G, B)
            if (Y > 18) lit++
            if (x > 0 && y > 0) ed += Math.abs(G - v[i - 3]) + Math.abs(G - v[i - 4 * w + 1])
          }
        return {
          n: count,
          invalid,
          r: r / count,
          g: g / count,
          b: blue / count,
          peak: max,
          chromaVariance: cc2 / count - (cc / count) ** 2,
          luminance: l / count,
          sigma: Math.sqrt(Math.max(0, l2 / count - (l / count) ** 2)),
          edges: ed / count,
          lit
        }
      }
      async function light(id: number, options = {}, roi: ROI = whole, diag = 0) {
        b.select(id, options, cfg, diag)
        const screen = await b.screen(),
          linear = await b.pixels()
        return { screen: stats(screen, roi), linear: stats(linear, roi) }
      }
      const bare = await light(0, { siMode: 1 }),
        pattern = await light(0, { siMode: 0 }),
        oxide = await light(0, { siMode: 2 })
      const target: ROI = [0.285, 0.41, 0.412, 0.625]
      const dsp = await light(1, { ssp: false }, target),
        ssp = await light(1, { ssp: true }, target)
      const native = await light(2, {}),
        film = await light(2, { film: 65 }),
        stair = await light(2, { steps: true })
      const unlit = await light(3, { backlight: false }, whole, 6),
        back = await light(3, { backlight: true }, whole, 6)
      const glass = await light(3, { backlight: true, sweep: -0.79 }, whole, 6)
      const metal = await light(4, {}),
        platinum = await light(5, {})
      const ruby = await light(6, {}, center),
        uv = await light(6, { uv: 1 }, center),
        noUV = await light(6, { dark: 1 }, center)
      const leak = await light(4, { uv: 1, violet: true }),
        black = await light(4, { uv: 1, violet: false })
      const steel = await light(7, {}),
        turned = await light(7, { tangent: true })
      const core = await light(8, { dark: 1, bloom: false }, center),
        tube = await light(8, { dark: 1, bloom: false })
      const cap = await light(8, { dark: 1, bloom: false }, [0.834, 0.53, 0.895, 0.67])
      const all: number[] = [],
        badPaths: number[] = [],
        finite: number[] = [],
        peaks: number[] = []
      for (let id = 0; id < 17; id++) {
        b.select(id, {}, cfg)
        const v = stats(await b.pixels(), whole)
        finite.push(v.invalid)
        peaks.push(v.peak)
        b.select(id, {}, 0, 8)
        let invalid = 0,
          pixels = 0
        const v8 = await b.pixels()
        for (let j = 0; j < v8.length; j += 4) {
          if (v8[j] > 0.1) invalid++
          if (v8[j + 1] > 0.1) pixels++
        }
        badPaths.push(invalid)
        all.push(pixels)
      }
      // Warm both extra views before capturing the baseline; the comparison mesh is persistent.
      b.select(4, { compare: 'metals' })
      b.select(6, { compare: 'corundum' })
      b.select(11, { compare: 'plates' })
      b.select(13, { compare: 'optics' })
      const measured = []
      for (let i = 0; i <= 10; i++) {
        for (let id = 0; id < 17; id++) b.select(id, { sweep: (i - 5) * 0.061 })
        viewer.r.getContext().finish()
        measured.push(viewer.resources())
      }
      return {
        device: viewer.info.renderer,
        viewport: [w, h],
        spp: cfg,
        bare,
        pattern,
        oxide,
        dsp,
        ssp,
        native,
        film,
        stair,
        unlit,
        back,
        glass,
        metal,
        platinum,
        ruby,
        uv,
        noUV,
        leak,
        black,
        steel,
        turned,
        core,
        tube,
        cap,
        finite,
        peaks,
        all,
        badPaths,
        measured
      }
    },
    software ? 1 : 6
  )
  const r = result
  const compact = {
    wafer: r.pattern.screen.chromaVariance / r.bare.screen.chromaVariance,
    contrast: r.dsp.screen.sigma / r.ssp.screen.sigma,
    edge: r.dsp.screen.edges / r.ssp.screen.edges,
    titanium: [r.native.screen.chromaVariance, r.film.screen.chromaVariance, r.stair.screen.chromaVariance],
    transmission: [r.unlit.linear.g, r.back.linear.g, r.glass.linear.g],
    emission: [r.ruby.linear.r, r.uv.linear.r, r.noUV.linear.r],
    violet: [r.leak.linear.b, r.black.linear.b],
    steel: [r.steel.screen.luminance, r.turned.screen.luminance],
    tube: r.core.screen.g,
    end: r.cap.screen.sigma,
    lit: r.tube.screen.lit,
    finite: r.finite,
    max: r.peaks,
    invalid: r.badPaths,
    counts: r.all,
    resources: [r.measured[0], r.measured.at(-1)]
  }
  console.log(JSON.stringify(compact, null, 2))
  mkdirSync('artifacts', { recursive: true })
  writeFileSync(
    'artifacts/visual' + (software ? '-software' : '') + '.json',
    JSON.stringify({ compact, result, log, readbackNotes }, null, 2)
  )
  expect(log).toEqual([])
  expect(compact.wafer).toBeGreaterThan(2)
  expect(compact.contrast).toBeGreaterThan(1.6)
  expect(compact.edge).toBeGreaterThan(1.5)
  expect(compact.titanium[2]).toBeGreaterThan(compact.titanium[0] * 2)
  expect(compact.transmission[1]).toBeGreaterThan(compact.transmission[0] * 1.4)
  expect(Math.abs(compact.transmission[1] - compact.transmission[2])).toBeGreaterThan(0.00001)
  expect(r.uv.linear.r).toBeGreaterThan(r.ruby.linear.r * 1.25)
  expect(r.noUV.linear.r).toBeLessThan(0.005)
  expect(r.leak.linear.b).toBeGreaterThan(r.black.linear.b + 0.001)
  expect(r.core.screen.g).toBeGreaterThan(90)
  expect(r.cap.screen.sigma).toBeGreaterThan(4)
  expect(r.tube.screen.lit).toBeGreaterThan(1000)
  expect(r.finite.every((x) => x === 0)).toBe(true)
  expect(r.badPaths.every((x) => x === 0)).toBe(true)
  expect(r.all.every((x) => x > 500)).toBe(true)
  expect(r.measured).toHaveLength(11)
  for (const item of r.measured) {
    expect(item.glError).toBe(0)
    expect(item.errors).toEqual([])
    expect(item.lost).toBe(false)
    expect(item).toEqual(r.measured[0])
  }
})
