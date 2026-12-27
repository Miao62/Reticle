import { test, expect } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { lenses, traceParallel, plateIndex, substrates } from '../src/optics/bench'
import { slabShift } from '../src/optics/reference'
import type {} from './bench'
import type {} from '../src/main'
import type { State } from '../src/state'
const software = process.env.SOFTWARE === '1'

test('Reticle / exact exit rays, lens image, attenuation, luminescence and spectral gold', async ({
  page
}) => {
  const errors: string[] = [],
    driver: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (
      software &&
      m.type() === 'warning' &&
      /GL Driver Message \(OpenGL, Performance, [^)]+\): GPU stall due to ReadPixels/.test(m.text())
    )
      driver.push(m.text())
    else if (['warning', 'error'].includes(m.type())) errors.push(m.text())
  })
  await page.setViewportSize(software ? { width: 300, height: 240 } : { width: 552, height: 444 })
  await page.goto('/bench.html')
  await page.waitForFunction(() => window.lab || window.benchError)
  const data = await page.evaluate(async (software) => {
    const b = window.lab
    const read = async (id: number, diag: number, h = 1, angle = 89.99, props: Partial<State> = {}) => {
      b.select(id, props, 0, diag, angle, h)
      return await b.center()
    }
    const rows = []
    for (const id of [13, 14, 15, 16]) {
      for (const h of [1, 3, 6, 9]) rows.push({ id, h, pixel: await read(id, 9, h) })
    }
    const plates = []
    for (const id of [11, 12]) plates.push({ id, pixel: await read(id, 4, 1, 45) })
    const gold = await read(10, 1)
    async function measure(id: number, opts: Partial<State>, angle: number | null = null) {
      b.select(id, opts, software ? 1 : 5, 0, angle)
      const { width: w, height: h } = b.viewer.pipeline.linear
      const buf = await b.pixels()
      let red = 0,
        green = 0,
        blue = 0,
        count = 0,
        markerX = 0,
        markerY = 0,
        orange = 0,
        signal = 0
      const candidates: [number, number, number][] = []
      let closest = Infinity
      for (let j = 0; j < h; j++)
        for (let i = 0; i < w; i++) {
          const dx = (i + 0.5 - w / 2) / h,
            dy = (j + 0.5 - h / 2) / h
          if (dx * dx + dy * dy > 0.29 ** 2) continue
          const k = 4 * (j * w + i),
            r = buf[k],
            g = buf[k + 1],
            a = buf[k + 2]
          red += r
          green += g
          blue += a
          count++
          if (r > g * 1.85 && g > a * 1.6 && r > 0.35) {
            const r = Math.hypot(dx, dy)
            candidates.push([dx, dy, r])
            closest = Math.min(closest, r)
          }
          signal += r * r + g * g + a * a
        }
      // The orange fiducial spans radii 2.17..3.46 mm. Orange segments of
      // the 7.65 mm ring can also enter the aperture of the diverging lens.
      // Measure the nearest orange feature, without assuming its orientation.
      for (const [dx, dy, r] of candidates)
        if (r <= closest * 1.9 + 1 / h) {
          markerX += dx
          markerY += dy
          orange++
        }
      return {
        rgb: [red / count, green / count, blue / count],
        energy: signal / count,
        orange,
        markerX: markerX / (orange || 1),
        markerY: markerY / (orange || 1)
      }
    }
    const images = []
    for (const id of [13, 14, 15, 16]) {
      const base = { experiment: true, axial: true, gap: 6 }
      images.push({
        id,
        near: await measure(id, base, 89.99),
        far: await measure(id, { ...base, gap: 96 }, 89.99),
        coat: await measure(id, { ...base, coated: true }, 89.99),
        star: await measure(id, { ...base, chart: 1 }, 89.99)
      })
    }
    const materials = {
      blue: await measure(9, { blueDepth: 1 }),
      white: await measure(9, { blueDepth: 0 }),
      gold: await measure(10, {}),
      matte: await measure(10, { intaglio: false, goldRough: 0.45 }),
      green: await measure(11, { experiment: true }),
      pale: await measure(11, { experiment: true, density: 0 }),
      yellow: await measure(12, { uv: 1, violet: false, pl: 1 }),
      dark: await measure(12, { uv: 1, violet: false, pl: 0 })
    }
    return { rows, plates, gold, images, materials, info: b.viewer.resources() }
  }, software)
  const err = data.rows.map(({ id, h, pixel }) => {
    const l = lenses[id - 13],
      ray = traceParallel(l, h)!
    return {
      id,
      h,
      mm: pixel[0],
      reference: ray.intercept - l.d,
      diff: Math.abs(pixel[0] - (ray.intercept - l.d))
    }
  })
  const output = { ...data, bench: err, errors, driver }
  mkdirSync('artifacts', { recursive: true })
  writeFileSync(
    'artifacts/extension' + (software ? '-software' : '') + '.json',
    JSON.stringify(output, null, 2) + '\n'
  )
  console.log('BFL ray intercept max abs error in mm', Math.max(...err.map((t) => t.diff)))
  expect(errors).toEqual([])
  expect(data.info.errors).toEqual([])
  expect(data.info.glError).toBe(0)
  for (const v of err) expect(v.diff).toBeLessThan(0.065)
  for (const { id, pixel } of data.plates) {
    expect(pixel[0]).toBeCloseTo(
      slabShift(Math.PI / 4, plateIndex(id, 589), substrates[id - 11].thickness),
      3
    )
    expect(pixel[2]).toBeCloseTo(1, 3)
  }
  expect(data.gold[3]).toBeCloseTo(0.92272649843, 3)
  const m = data.materials
  expect(m.blue.rgb[2]).toBeGreaterThan(m.blue.rgb[0] * 2.5)
  expect(m.white.rgb[0]).toBeGreaterThan(m.blue.rgb[0] * 2.5)
  expect(m.gold.rgb[0]).toBeGreaterThan(m.gold.rgb[2] * 2.2)
  expect(Math.abs(m.gold.energy - m.matte.energy)).toBeGreaterThan(0.025)
  expect(m.green.rgb[1]).toBeGreaterThan(1.35 * m.green.rgb[0])
  expect(m.pale.rgb[0]).toBeGreaterThan(m.green.rgb[0] * 1.5)
  expect(m.dark.energy).toBeLessThan(1e-6)
  expect(m.yellow.rgb[0]).toBeGreaterThan(0.35)
  expect(m.yellow.rgb[1]).toBeGreaterThan(m.yellow.rgb[2] * 5)
  for (const img of data.images) {
    expect(img.near.orange).toBeGreaterThan(3)
    expect(img.near.markerX).toBeGreaterThan(0)
    expect(img.near.markerY).toBeLessThan(0)
    expect(Math.abs(img.coat.energy - img.near.energy)).toBeGreaterThan(0.001)
    expect(Math.abs(img.star.energy - img.near.energy)).toBeGreaterThan(0.008)
  }
  expect(data.images[0].near.orange).toBeGreaterThan(2 * data.images[2].near.orange)
  expect(data.images[0].far.markerX).toBeLessThan(0)
  expect(data.images[0].far.markerY).toBeGreaterThan(0)
  expect(data.images[2].far.orange).toBeLessThan(data.images[2].near.orange)
})

test('Reticle / gallery, all eight additions, selector swaps and local credits', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => {
    if (r.url().startsWith('http')) errors.push('external request')
  })
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.context().setOffline(true)
  await page.goto(pathToFileURL('dist/Reticle.html').href + '?qa')
  await page.waitForFunction(() => document.body.dataset.ready === 'true')
  const go = (name: string, n?: number) =>
    page
      .locator('[data-go="' + name + '"]' + (n === undefined ? '' : '[data-val="' + n + '"]'))
      .first()
      .click()
  await page.keyboard.press('g')
  await expect(page.getByRole('dialog', { name: '标本图鉴' })).toBeVisible()
  const thumbs = await page.locator('.tiles img').evaluateAll(async (list) =>
    Promise.all(
      list.map(async (item) => {
        const img = item as HTMLImageElement
        await img.decode()
        const c = document.createElement('canvas')
        c.width = 24
        c.height = 16
        const ctx = c.getContext('2d')!
        ctx.drawImage(img, 0, 0, 24, 16)
        const data = ctx.getImageData(0, 0, 24, 16).data
        return {
          size: img.naturalWidth,
          bright: Math.max(...data.filter((_, i) => i % 4 !== 3)),
          clip: img.closest('button')!.scrollHeight - img.closest('button')!.clientHeight
        }
      })
    )
  )
  expect(thumbs).toHaveLength(17)
  expect(thumbs.every((t) => t.size > 300 && t.bright > 70 && t.clip <= 1)).toBe(true)
  await go('filter', 4)
  await expect(page.locator('.tiles button')).toHaveCount(4)
  await page.locator('.tiles [data-val="13"]').click()
  await page.keyboard.press('Space')
  await expect(page.locator('.diagram')).toContainText('27.62')
  await go('chart', 1)
  await go('coat')
  await go('axial', 0)
  await page.locator('[data-range=gap]').press('End')
  await expect(page.locator('[data-for=gap]')).toHaveText('100.0 mm')
  await go('compare')
  await expect(page.locator('.actions [data-for=gap]')).toHaveText('100.0 mm')
  await page.locator('.actions [data-range=gap]').press('Home')
  await expect(page.locator('.actions [data-for=gap]')).toHaveText('0.0 mm')
  await page.locator('[data-select=lensA]').selectOption('15')
  await expect(page.locator('[data-select=lensB]')).toHaveValue('13')
  await go('theme', 2)
  await expect(page.locator('.metalB')).toContainText('氮化镓衬底')
  await go('theme', 1)
  await page.locator('[data-select=crystalA]').selectOption('9')
  await go('theme', 0)
  await page.locator('[data-select=metalA]').selectOption('10')
  await go('layer', 1)
  await page.keyboard.press('Escape')
  for (let i = 9; i < 17; i++) {
    await page.keyboard.press('Shift+Digit' + (i - 8))
    await expect(page.locator('nav [aria-current]')).toHaveAttribute('data-val', String(i))
    await go('experiment')
    await expect(page.locator('.experiment')).toBeVisible()
    if (i === 9) await go('bluePreset', 0)
    if (i === 10) await go('intaglio')
    if (i === 11) await go('inspect')
    if (i === 12) await page.locator('[data-range=pl]').press('End')
    if (i === 14 || i === 16) await go('flip')
    await page.keyboard.press('Escape')
  }
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('h1')).toHaveText('硅晶圆')
  await page.keyboard.press('ArrowLeft')
  await expect(page.locator('h1')).toHaveText('正弯月透镜')
  await go('archive')
  await expect(page.locator('.notices')).toContainText('Microsoft Corporation')
  await expect(page.locator('.notices')).toContainText('CC BY-SA 4.0')
  expect(errors).toEqual([])
})

test('Reticle / idle rendering after a switch reaches the complete reference image', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.setViewportSize({ width: 352, height: 264 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.context().setOffline(true)
  await page.goto(pathToFileURL('dist/Reticle.html').href + '?qa')
  await page.waitForFunction(() => document.body.dataset.warm === 'true', null, { timeout: 80000 })
  await page.keyboard.press('Shift+Digit5')
  await page.keyboard.press('Shift+Digit3')
  await page.waitForFunction(
    () => {
      const { state, viewer } = window.museumApp!
      return (
        state.id === 11 &&
        viewer.pipeline.revision === state.revision &&
        viewer.pipeline.samples === viewer.info.capacity
      )
    },
    null,
    { timeout: 90000 }
  )
  const result = await page.evaluate(async () => {
    const { state, viewer: v } = window.museumApp!
    const { width, height } = v.pipeline.linear
    const read = () => v.pipeline.pixels(v.r, 0, 0, width, height)
    const scheduled = await read()
    const reread = await read()
    const samples = v.pipeline.samples
    // Render the same state directly, bypassing the interactive scheduler.
    v.frame(state)
    for (let i = 0; i < v.info.capacity; i++) v.frame(state, true)
    const reference = await read()
    // The source is RGBA16F. Independent draws on a GPU can differ in
    // rounding, even on the previous release. Measure the error in units
    // of the source's local spacing, including half-float subnormals.
    let worst = 0,
      total = 0,
      absolute = 0
    for (let i = 0; i < reference.length; i++) {
      const a = reference[i],
        b = scheduled[i]
      const step = 2 ** Math.max(-24, Math.floor(Math.log2(Math.max(Math.abs(a), Math.abs(b)))) - 10)
      const error = Math.abs(a - b)
      worst = Math.max(worst, error / step)
      total += error / step
      absolute = Math.max(absolute, error)
    }
    return {
      samples,
      eco: v.info.eco,
      worst,
      average: total / reference.length,
      absolute,
      valid: reference.every(Number.isFinite) && reference.some((x, i) => i % 4 !== 3 && x > 0.02),
      stable: scheduled.every((x, i) => x === reread[i]),
      gl: v.r.getContext().getError()
    }
  })
  console.log('Idle refinements vs direct rendering', result)
  expect(errors).toEqual([])
  if (software) expect(result.eco).toBe(true)
  expect(result).toMatchObject({ samples: result.eco ? 16 : 32, valid: true, stable: true, gl: 0 })
  expect(result.worst).toBeLessThanOrEqual(software ? 0 : 1)
  expect(result.average).toBeLessThan(1 / 1024)
})
