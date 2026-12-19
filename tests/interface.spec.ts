import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { writeFileSync, mkdirSync } from 'node:fs'
import type {} from '../src/main'
const offline = pathToFileURL('dist/Reticle.html').href + '?qa'
const events = (page: Page) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (['error', 'warning'].includes(m.type())) errors.push(m.text())
  })
  page.on('request', (r) => {
    if (/^https?:/.test(r.url())) errors.push('External request: ' + r.url())
  })
  return errors
}
const start = async (page: Page) => {
  await page.goto(offline)
  await page.waitForFunction(() => document.body.dataset.ready === 'true')
}
const go = (page: Page, name: string, val?: number) =>
  page
    .locator('[data-go="' + name + '"]' + (val === undefined ? '' : '[data-val="' + val + '"]'))
    .first()
    .click()
const inspect = (page: Page) =>
  page.evaluate(() => {
    const app = window.museumApp!,
      s = app.state
    return {
      id: s.id,
      revision: s.revision,
      compare: s.compare,
      normalized: s.normalized,
      metalA: s.metalA,
      metalB: s.metalB,
      mode: s.mode,
      dark: s.dark,
      uv: s.uv,
      rotation: s.q.toArray(),
      pitch: s.pitch,
      lift: s.lift,
      pivot: s.pivot.toArray(),
      sweep: s.sweep,
      stage: s.stage,
      stageMix: s.stageMix,
      zoom: s.zoom,
      macro: s.macro,
      samples: app.viewer.pipeline.samples,
      eco: app.viewer.info.eco,
      capacity: app.viewer.info.capacity,
      active: s.active,
      exp: s.experiment,
      si: s.siMode,
      ssp: s.ssp,
      steps: s.steps,
      film: s.film,
      back: s.backlight,
      tangent: s.tangent,
      years: s.years,
      equal: s.equalY,
      color: s.color,
      bloom: s.bloom,
      violet: s.violet,
      tone: s.agx,
      ev: s.ev,
      ratio: app.viewer.info.ratio,
      tick: app.viewer.info.tick,
      mm: app.viewer.info.mmPerPixel,
      resources: app.viewer.resources()
    }
  })
async function settled(page: Page) {
  await page.waitForFunction(
    () => window.museumApp!.viewer.pipeline.samples === window.museumApp!.viewer.info.capacity,
    undefined,
    { timeout: 22000 }
  )
}
async function drag(page: Page, x: number, y: number, toX: number, toY: number) {
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(toX, toY, { steps: 8 })
  await page.mouse.up()
}
test('offline / interruptible introduction, on-demand frames and direct manipulation', async ({ page }) => {
  const log = events(page)
  await page.setViewportSize({ width: 1230, height: 780 })
  await start(page)
  const first = await inspect(page)
  expect(first.id).toBe(0)
  await page.mouse.click(580, 330)
  const stopped = await inspect(page)
  await page.waitForTimeout(350)
  expect((await inspect(page)).sweep).toEqual(stopped.sweep)
  await page.keyboard.down('Shift')
  await drag(page, 500, 300, 760, 320)
  await page.keyboard.up('Shift')
  const swept = await inspect(page)
  expect(swept.rotation).toEqual(first.rotation)
  expect(swept.sweep).toBeGreaterThan(stopped.sweep + 0.2)
  await page.mouse.move(500, 300)
  await page.mouse.down()
  await page.mouse.move(620, 370, { steps: 9 })
  await page.waitForFunction(() => window.museumApp!.state.lift > 0.6)
  const held = await inspect(page)
  await page.mouse.up()
  expect(held.rotation).not.toEqual(swept.rotation)
  expect(Math.abs(held.pitch)).toBeLessThan((Math.PI * 80) / 180)
  await settled(page)
  const rest = await inspect(page)
  expect(rest.samples).toBe(rest.eco ? 16 : 32)
  expect(rest.lift).toBe(0)
  await page.waitForTimeout(220)
  expect((await inspect(page)).revision).toBe(rest.revision)
  await page.keyboard.press('r')
  await page.mouse.dblclick(600, 360)
  await page.waitForFunction(() => window.museumApp!.state.macro && window.museumApp!.state.stageMix === 0)
  const close = await inspect(page)
  expect(close.pivot[1]).toBeCloseTo(0.3875, 3)
  expect(close.zoom).toBeGreaterThan(1)
  await expect(page.locator('.ruler')).toBeVisible()
  await page.mouse.wheel(0, -200)
  await drag(page, 530, 300, 821, 512)
  expect((await inspect(page)).rotation).not.toEqual(close.rotation)
  await page.waitForFunction(
    () => window.museumApp!.viewer.pipeline.revision === window.museumApp!.state.revision
  )
  const pivotError = await page.evaluate(() => {
    const { state, viewer } = window.museumApp!
    return viewer.specimen.localToWorld(state.pivot.clone()).distanceTo(state.anchor!)
  })
  expect(pivotError).toBeLessThan(1e-6)
  await page.keyboard.press('Escape')
  await settled(page)
  const reset = await inspect(page)
  expect(reset.zoom).toBe(1)
  expect(reset.macro).toBe(false)
  expect(reset.stageMix).toBe(1)
  await go(page, 'archive')
  await expect(page.locator('.drawer')).toBeVisible()
  await go(page, 'tone', 1)
  await page.locator('[data-range=ev]').press('ArrowRight')
  const exposure = await inspect(page)
  expect(exposure.tone).toBeTruthy()
  expect(exposure.ev).toBe(0.1)
  expect(exposure.revision).toBe(reset.revision)
  expect(exposure.samples).toBe(rest.samples)
  await go(page, 'quality', 1)
  await page.keyboard.press('Escape')
  await settled(page)
  expect((await inspect(page)).samples).toBe(16)
  await go(page, 'stage')
  await page.waitForFunction(() => window.museumApp!.state.stageMix === 0)
  await go(page, 'lighting', 1)
  await page.waitForTimeout(660)
  expect((await inspect(page)).dark).toBeLessThan(0.6)
  await page.waitForFunction(() => window.museumApp!.state.dark === 1, undefined, { timeout: 4400 })
  await go(page, 'lighting', 2)
  await go(page, 'violet')
  await page.waitForFunction(() => window.museumApp!.state.uv === 1)
  expect((await inspect(page)).violet).toBe(false)
  expect(log).toEqual([])
  mkdirSync('artifacts', { recursive: true })
  writeFileSync(
    'artifacts/ui.json',
    JSON.stringify({ first, stopped, swept, held, rest, close, reset, exposure, offline: true, log }, null, 2)
  )
})

test('offline / nine experiments, keyboard and synchronized comparison selectors', async ({ page }) => {
  const log = events(page)
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await start(page)
  await settled(page)
  expect((await inspect(page)).sweep).toBe(0)
  await page.keyboard.press('Space')
  await go(page, 'silicon', 2)
  expect((await inspect(page)).si).toBe(2)
  await page.locator('[data-range=oxide]').press('ArrowRight')
  await page.keyboard.press('Escape')
  for (let id = 1; id <= 8; id++) {
    await page.keyboard.press(String(id + 1))
    expect((await inspect(page)).id).toBe(id)
    await page.keyboard.press('Space')
    await expect(page.locator('.experiment')).toBeVisible()
    if (id === 1) {
      await go(page, 'finish', 1)
      await go(page, 'target')
      const q = await inspect(page)
      expect(q.ssp).toBe(true)
      expect(q.stage).toBe(true)
      expect(q.zoom).toBe(2.5)
    }
    if (id === 2) {
      await go(page, 'steps', 1)
      await go(page, 'oxideStep', 105)
      expect((await inspect(page)).film).toBe(105)
    }
    if (id === 3) {
      expect((await inspect(page)).back).toBe(true)
      await go(page, 'back')
      expect((await inspect(page)).back).toBe(false)
    }
    if (id === 4 || id === 5) {
      const prev = await inspect(page)
      await go(page, 'scan')
      expect((await inspect(page)).sweep).not.toBe(prev.sweep)
      await page.locator('[data-range=sweep]').press('Home')
      expect((await inspect(page)).sweep).toBe(-1)
    }
    if (id === 6) {
      expect((await inspect(page)).mode).toBe(2)
      await go(page, 'violet')
      expect((await inspect(page)).violet).toBe(false)
    }
    if (id === 7) {
      expect((await inspect(page)).tangent).toBe(true)
      await go(page, 'steelProbe')
      const probe = await inspect(page)
      expect(probe.zoom).toBeCloseTo(2.85)
      await go(page, 'tangent', 0)
      const turned = await inspect(page)
      expect(turned.tangent).toBe(false)
      expect(turned.rotation).toEqual(probe.rotation)
      expect(turned.pivot).toEqual(probe.pivot)
      await go(page, 'steelProbe')
      expect((await inspect(page)).zoom).toEqual(1)
    }
    if (id === 8) {
      expect((await inspect(page)).dark).toBe(1)
      await go(page, 'age', 12.32)
      await go(page, 'color', 1)
      await go(page, 'equal')
      await go(page, 'bloom')
      expect(await inspect(page)).toMatchObject({ years: 12.32, color: 1, equal: true, bloom: false })
      await expect(page.locator('#power')).toContainText('50.0%')
    }
    await page.keyboard.press('Escape')
    expect((await inspect(page)).exp).toBeFalsy()
  }
  await go(page, 'select', 4)
  await go(page, 'compare')
  await go(page, 'layer', 1)
  await page.locator('[data-select=metalA]').selectOption('7')
  await page.locator('[data-select=metalB]').selectOption('2')
  expect(await inspect(page)).toMatchObject({ normalized: true, compare: 'metals', metalA: 7, metalB: 2 })
  await go(page, 'theme', 1)
  expect((await inspect(page)).compare).toBe('corundum')
  await drag(page, 355, 370, 408, 423)
  await page.keyboard.press('Escape')
  expect((await inspect(page)).compare).toBe('none')
  await page.keyboard.press('7')
  await page.keyboard.press('Space')
  await go(page, 'corundum')
  expect(await inspect(page)).toMatchObject({ compare: 'corundum', mode: 2, uv: 1 })
  await page.keyboard.press('r')
  await page.keyboard.press('4')
  await page.mouse.dblclick(650, 350)
  expect((await inspect(page)).macro).toBe(true)
  await page.keyboard.press('r')
  await go(page, 'sweep')
  const q = await inspect(page)
  await drag(page, 610, 300, 680, 310)
  const after = await inspect(page)
  expect(after.rotation).toEqual(q.rotation)
  expect(after.sweep).not.toBe(q.sweep)
  expect(log).toEqual([])
})

test('offline / touch, narrow layout, reduced motion and portrait comparison', async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 3,
    reducedMotion: 'reduce'
  })
  try {
    const page = await context.newPage(),
      log = events(page)
    page.setDefaultTimeout(12000)
    await start(page)
    await settled(page)
    const first = await inspect(page)
    expect(first.ratio).toBeLessThanOrEqual(1.5)
    expect(first.samples).toBe(16)
    await page.touchscreen.tap(196, 423)
    await page.touchscreen.tap(196, 423)
    await expect(page.locator('.ruler')).toBeVisible()
    await page.locator('[data-go=macro]').tap()
    // Genuine two-finger contacts through Chromium's touchscreen emulator.
    const input = await context.newCDPSession(page)
    const fingers = (delta: number) => [
      { x: 195 - delta, y: 400, id: 1 },
      { x: 195 + delta, y: 400, id: 2 }
    ]
    await input.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: fingers(38) })
    await input.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: fingers(77) })
    await input.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    const pinched = await inspect(page)
    expect(pinched.zoom).toBeCloseTo(77 / 38, 1)
    expect(pinched.active).toBe(false)
    expect(pinched.rotation).toEqual(first.rotation)
    await input.detach()
    await page.locator('nav button[data-val="8"]').tap()
    await page.locator('[data-go=experiment]').tap()
    expect(await inspect(page)).toMatchObject({ id: 8, mode: 1 })
    const boundaries = await page.evaluate(() => ({
      panel: document.querySelector('.experiment')!.getBoundingClientRect().bottom,
      controls: document.querySelector('.actions')!.getBoundingClientRect().top,
      width: document.documentElement.scrollWidth
    }))
    expect(boundaries.panel).toBeLessThan(boundaries.controls)
    expect(boundaries.width).toBe(390)
    await page.locator('[data-go=compare]').tap()
    expect(await page.evaluate(() => window.museumApp!.viewer.splitVertical)).toBe(true)
    await page.setViewportSize({ width: 844, height: 390 })
    await page.waitForFunction(() => !window.museumApp!.viewer.splitVertical)
    await page.locator('.compare-controls .close').tap()
    await expect(page.locator('.compare-controls')).toHaveCount(0)
    await page.locator('.archive').tap()
    await expect(page.locator('.drawer')).toBeVisible()
    await page.locator('.drawer .close').tap()
    expect(log).toEqual([])
  } finally {
    await context.close()
  }
})
