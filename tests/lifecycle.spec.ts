import { test, expect } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { mkdirSync, writeFileSync } from 'node:fs'
import type {} from '../src/main'

test('offline / intro length, display density and disposal', async ({ page }) => {
  const log: string[] = []
  page.on('pageerror', (e) => log.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'warning' || m.type() === 'error') log.push(m.text())
  })
  await page.setViewportSize({ width: 900, height: 640 })
  await page.goto(pathToFileURL('dist/Reticle.html').href + '?qa')
  await page.waitForFunction(() => document.body.dataset.ready === 'true')
  const intro = await page.evaluate(async () => {
    const { state: s, viewer } = window.museumApp!
    const history: { elapsed: number; light: number; revision: number }[] = []
    const camera = viewer.camera.position.clone()
    const since = performance.now()
    const start = s.sweep
    do {
      await new Promise(requestAnimationFrame)
      history.push({ elapsed: performance.now() - since, light: s.sweep, revision: s.revision })
    } while (s.sweep < -0.00001 && performance.now() - since < 4200)
    return {
      start,
      last: s.sweep,
      elapsed: history.at(-1)!.elapsed,
      samples: history.length,
      ordered: history.every((a, i) => !i || a.light >= history[i - 1].light),
      cameraShift: camera.distanceTo(viewer.camera.position)
    }
  })
  expect(intro.start).toBeLessThan(-0.1)
  expect(intro.last).toBeCloseTo(0, 4)
  expect(intro.ordered).toBe(true)
  expect(intro.cameraShift).toBeLessThan(0.0001)
  expect(intro.elapsed).toBeGreaterThan(1500)
  expect(intro.elapsed).toBeLessThan(2900)
  const cdp = await page.context().newCDPSession(page)
  await page.waitForFunction(() => document.body.dataset.warm === 'true')
  // For real tab changes see scripts/visibility.mjs. Playwright keeps focus
  // emulation active on every automated page.
  const before = await page.evaluate(() => ({
    ...window.museumApp!.viewer.info,
    revision: window.museumApp!.state.revision
  }))
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 900,
    height: 640,
    deviceScaleFactor: 1.5,
    mobile: false
  })
  // This CDP operation can change DPR without notifying ResizeObserver.
  await page.waitForFunction(() => window.museumApp!.viewer.info.ratio > 1.4, null, { timeout: 7000 })
  const after = await page.evaluate(() => ({
    ...window.museumApp!.viewer.info,
    revision: window.museumApp!.state.revision
  }))
  expect(after.revision).toBeGreaterThan(before.revision)
  expect(after.w).toBe(before.w)
  expect(after.h).toBe(before.h)
  await page.keyboard.press('1')
  const moving = await page.evaluate(async () => {
    const app = window.museumApp!,
      s = app.state,
      v = app.viewer
    while (v.pipeline.samples < 2) await new Promise(requestAnimationFrame)
    const first = {
      sample: v.pipeline.samples,
      jitter: v.collection.uniforms.uJitter.value.toArray(),
      projection: v.camera.projectionMatrix.elements.slice(8, 10)
    }
    await new Promise(requestAnimationFrame)
    const next = {
      sample: v.pipeline.samples,
      jitter: v.collection.uniforms.uJitter.value.toArray(),
      projection: v.camera.projectionMatrix.elements.slice(8, 10)
    }
    const before = v.resources()
    app.dispose()
    app.dispose()
    const after = v.resources()
    return { first, next, before, after, id: s.id }
  })
  expect(moving.next.projection).not.toEqual(moving.first.projection)
  expect(moving.next.jitter).not.toEqual(moving.first.jitter)
  expect(moving.next.sample).toBeGreaterThan(moving.first.sample)
  expect(moving.after.geometries).toBe(0)
  expect(moving.after.textures).toBe(0)
  expect(moving.after.glError).toBe(0)
  expect(moving.after.programs).toBe(0)
  await page.keyboard.press('5')
  expect(await page.evaluate(() => window.museumApp!.state.id)).toEqual(moving.id)
  expect(log).toEqual([])
  mkdirSync('artifacts', { recursive: true })
  writeFileSync(
    'artifacts/lifecycle.json',
    JSON.stringify({ intro, before, after, moving, log }, null, 2) + '\n'
  )
})
