import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { PNG } from 'pngjs'
import type {} from '../src/main'

const software = process.env.SOFTWARE === '1'
const app = pathToFileURL('dist/Reticle.html').href + '?qa'
const errors = new WeakMap<Page, string[]>()
const cmd = (p: Page, k: string) => p.locator(`[data-ml="${k}"]`)
const mode = (p: Page, k: string) => p.locator(`[data-medium="${k}"]`)
const pick = (p: Page, k: string) => p.locator(`[data-val="${k}"]`)
const dial = (p: Page, k: string) => p.locator(`[data-dial="${k}"]`)
const elapsed = (p: Page) => p.evaluate(() => window.museumApp!.matter!.sim.time)
async function next(p: Page) {
  await p.evaluate(
    () => new Promise<void>((ok) => requestAnimationFrame(() => requestAnimationFrame(() => ok())))
  )
}
async function world(p: Page, x: number, y: number, z: number) {
  return p.evaluate(
    ([x, y, z]) => {
      const q = window.museumApp!.matter!.stage.project(x, y, z)
      const r = document.querySelector('.ml-stage')!.getBoundingClientRect()
      return { x: r.left + q.x, y: r.top + q.y }
    },
    [x, y, z]
  )
}
const screen = (p: Page) =>
  p
    .locator('.ml-stage')
    .screenshot()
    .then((s) => PNG.sync.read(s))
function changed(a: PNG, b: PNG) {
  let n = 0
  expect(a.width).toBe(b.width)
  for (let i = 0; i < a.data.length; i += 4) {
    const diff =
      Math.abs(a.data[i] - b.data[i]) +
      Math.abs(a.data[i + 1] - b.data[i + 1]) +
      Math.abs(a.data[i + 2] - b.data[i + 2])
    if (diff > 12) n++
  }
  return n / (a.width * a.height)
}
test.use({
  viewport: software ? { width: 800, height: 570 } : { width: 1280, height: 800 },
  contextOptions: { reducedMotion: 'reduce', offline: true }
})
test.beforeEach(async ({ page: p }) => {
  p.setDefaultTimeout(software ? 65000 : 18000)
  const list: string[] = []
  errors.set(p, list)
  p.on('pageerror', (e) => list.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error') list.push(m.text().slice(0, 250))
  })
  p.on('request', (r) => {
    if (/^https?:/.test(r.url())) list.push(r.url())
  })
  await p.goto(app)
  await p.waitForFunction(() => document.body.dataset.ready === 'true', null, { timeout: 80000 })
  await p.locator('[data-go=matter]').click()
  await p.waitForFunction(() => window.museumApp!.matter?.stage.frames)
})
test.afterEach(async ({ page: p }) => {
  const resources = await p.evaluate(() => window.museumApp!.viewer.resources())
  expect(resources.glError).toBe(0)
  expect(resources.errors).toEqual([])
  expect(resources.lost).toBe(false)
  expect(errors.get(p)).toEqual([])
})
test('Matter / pause, click, drag, local gauge and real wave pixels', async ({ page: p }) => {
  await cmd(p, 'pause').click()
  await cmd(p, 'still').click()
  await next(p)
  expect(await elapsed(p)).toBe(0)
  const f = await p.evaluate(() => window.museumApp!.matter!.stage.frames)
  await p.waitForTimeout(150)
  expect(await p.evaluate(() => window.museumApp!.matter!.stage.frames)).toBe(f)
  await dial(p, 'depth').press('End')
  await expect(p.locator('.ml-output b').last()).toHaveText('0.77')
  const q = await world(p, -14, 0, -6),
    other = await world(p, 22, 0, 6)
  const before = await screen(p)
  await p.mouse.click(q.x, q.y)
  expect(await p.evaluate(() => window.museumApp!.matter!.sim.water.peak())).toBeGreaterThan(4)
  await p.mouse.move(q.x, q.y)
  await p.mouse.down()
  await p.mouse.move(other.x, other.y, { steps: 7 })
  await p.mouse.up()
  await cmd(p, 'step').click()
  await next(p)
  expect(await elapsed(p)).toBeCloseTo(1 / 60, 8)
  expect(changed(before, await screen(p))).toBeGreaterThan(0.005)
  await cmd(p, 'probe').click()
  await p.mouse.move(q.x + 3, q.y)
  await expect(p.locator('.ml-probe')).toContainText('水位')
  await cmd(p, 'baffle').click()
  await pick(p, 'pair').click()
  await expect(cmd(p, 'baffle')).toHaveAttribute('aria-pressed', 'true')
  await p.locator('[data-rate="0.25"]').click()
  await cmd(p, 'overhead').click()
  await next(p)
  await p.mouse.move(q.x, q.y)
  await p.mouse.wheel(0, -190)
  await p.waitForFunction(() => window.museumApp!.matter!.sim.view.zoom > 1)
  await p.mouse.down({ button: 'right' })
  await p.mouse.move(q.x + 55, q.y - 48, { steps: 4 })
  await p.mouse.up({ button: 'right' })
  const state = await p.evaluate(() => {
    const s = window.museumApp!.matter!.sim
    return [s.rate, s.view.yaw, s.water.source, s.view.pitch]
  })
  expect(state[0]).toBe(0.25)
  expect(state[1]).not.toBe(0)
  expect(state[2]).toBe('pair')
  await cmd(p, 'home').click()
  await cmd(p, 'reset').click()
  await expect(dial(p, 'depth')).toHaveValue('32')
  expect(await elapsed(p)).toBe(0)
})
test('Matter / released column, paddle, wake, scalar texture and moving wing', async ({ page: p }) => {
  await pick(p, 'tank').click()
  await cmd(p, 'pause').click()
  await cmd(p, 'dam').click()
  await next(p)
  const a = await screen(p)
  await expect(p.locator('#ml-count')).toContainText('1512')
  await cmd(p, 'pause').click()
  await p.waitForFunction(() => window.museumApp!.matter!.sim.tank.time > 0.39)
  await cmd(p, 'pause').click()
  expect(changed(a, await screen(p))).toBeGreaterThan(0.06)
  await cmd(p, 'particles').click()
  await expect(cmd(p, 'particles')).toHaveAttribute('aria-pressed', 'true')
  await dial(p, 'fill').press('Home')
  await expect(p.locator('#ml-count')).toContainText('588')
  await cmd(p, 'pause').click()
  const q = await world(p, -16, -17, 4),
    b = await world(p, 12, -14, 4)
  await p.mouse.move(q.x, q.y)
  await p.mouse.down()
  await p.mouse.move(b.x, b.y, { steps: 6 })
  expect(await p.evaluate(() => window.museumApp!.matter!.sim.tank.paddle.on)).toBe(true)
  await p.mouse.up()
  await cmd(p, 'rocking').click()
  await cmd(p, 'shake').click()
  await mode(p, 'air').click()
  await p.waitForFunction(() => window.museumApp!.matter!.sim.time > 0.17)
  await cmd(p, 'overhead').click()
  await next(p)
  const c = await world(p, -29.4, 5, 0),
    d = await world(p, -3, 5, 9)
  await p.mouse.move(c.x, c.y)
  await p.mouse.down()
  await p.mouse.move(d.x, d.y, { steps: 6 })
  await p.mouse.up()
  expect(await p.evaluate(() => window.museumApp!.matter!.sim.air.cx)).toBeGreaterThan(0.42)
  await cmd(p, 'probe').click()
  await expect(p.locator('.ml-monitor')).toBeVisible()
  const probe = await world(p, 47, 5, 0)
  await p.mouse.move(d.x, d.y)
  await p.mouse.down()
  await p.mouse.move(probe.x, probe.y, { steps: 6 })
  await p.mouse.up()
  await expect(p.locator('.ml-output b').last()).toHaveText('遮挡')
  await cmd(p, 'center').click()
  await expect(p.locator('.ml-output b').last()).not.toHaveText('遮挡')
  await cmd(p, 'probe').click()
  const u = await world(p, 27, 0, 0)
  await p.mouse.click(u.x, u.y)
  await next(p)
  await cmd(p, 'pause').click()
  const smoke = await screen(p)
  await pick(p, 'curl').click()
  expect(changed(smoke, await screen(p))).toBeGreaterThan(0.03)
  await pick(p, 'wing').click()
  await dial(p, 'angle').press('Home')
  await expect(dial(p, 'angle')).toHaveValue('-22')
  await pick(p, 'speed').click()
  await cmd(p, 'streams').click()
  await cmd(p, 'gust').click()
  await cmd(p, 'step').click()
  expect(await p.evaluate(() => window.museumApp!.matter!.sim.air.streams)).toBe(false)
  await pick(p, 'none').click()
  await expect(dial(p, 'diameter')).toHaveCount(0)
  await mode(p, 'water').click()
  await expect(p.locator('#matterLab')).toHaveAttribute('data-mode', 'tank')
  await expect(dial(p, 'fill')).toHaveValue('15')
})
test('Matter / soft-body grip, release, keyboard navigation and gallery isolation', async ({ page: p }) => {
  await mode(p, 'air').click()
  await p.keyboard.press('Space')
  await expect(p.locator('.ml-state')).toHaveText('已暂停')
  await p.keyboard.press('3')
  await p.keyboard.press('Space')
  await p.waitForFunction(() => window.museumApp!.matter!.sim.gel.time > 0.68)
  const q = await world(p, 0, 5, 0),
    end = await world(p, 1, 11, 0)
  await cmd(p, 'pause').click()
  const velocity = () =>
    p.evaluate(() => Math.min(...window.museumApp!.matter!.sim.gel.v.filter((_, i) => i % 3 === 1)))
  const minV = await velocity()
  await p.mouse.click(q.x, q.y)
  expect(await velocity()).toBeLessThan(minV - 1)
  await p.keyboard.press('Space')
  await p.waitForFunction(() => window.museumApp!.matter!.sim.gel.time > 1.4)
  await p.mouse.move(q.x, q.y)
  await p.mouse.down()
  await p.mouse.move(end.x, end.y, { steps: 6 })
  await next(p)
  expect(await p.evaluate(() => window.museumApp!.matter!.sim.gel.held)).toBe(true)
  const v = await p.evaluate(() => window.museumApp!.matter!.sim.gel.height())
  expect(v).toBeGreaterThan(11)
  await p.mouse.up()
  expect(await p.evaluate(() => window.museumApp!.matter!.sim.gel.held)).toBe(false)
  await cmd(p, 'press').click()
  await cmd(p, 'toss').click()
  await cmd(p, 'push').click()
  await cmd(p, 'cage').click()
  await expect(cmd(p, 'cage')).toHaveAttribute('aria-pressed', 'true')
  await cmd(p, 'pause').click()
  const t = await elapsed(p)
  await cmd(p, 'help').click()
  await expect(p.locator('#matterLab dialog')).toBeVisible()
  await p.keyboard.press('Escape')
  await expect(p.locator('#matterLab dialog')).toBeHidden()
  await p.keyboard.press('i')
  await expect(p.locator('.ml-side')).toBeHidden()
  await p.keyboard.press('Escape')
  await expect(p.locator('.ml-side')).toBeVisible()
  await p.keyboard.press('b')
  await expect(p.locator('#opticalBench')).toBeVisible()
  await p.locator('[data-ob=menu]').click()
  await p.locator('[data-layout=relay]').click()
  await p.locator('[data-ob=matter]').click()
  expect(await elapsed(p)).toBe(t)
  await p.keyboard.press('b')
  await expect(p.locator('#ob-name')).toContainText('双透镜')
  await p.keyboard.press('m')
  await expect(p.locator('#matterLab')).toBeVisible()
  await p.keyboard.press('m')
  await expect(p.locator('#hud')).toBeVisible()
  await p.locator('[data-go=gallery]').click()
  await expect(p.locator('.tiles img')).toHaveCount(17)
  await p.keyboard.press('Escape')
  await p.keyboard.press('m')
  await expect(p.locator('#matterLab')).toBeVisible()
  expect(await elapsed(p)).toBe(t)
  await p.locator('.ml-stage').focus()
  await p.keyboard.press('Period')
  expect(await elapsed(p)).toBeCloseTo(t + 1 / 60, 7)
})
test('Matter / bounded resources through repeated changes and narrow layouts', async ({ page: p }) => {
  await cmd(p, 'pause').click()
  const samples = []
  for (let k = 0; k < 3; k++) {
    await pick(p, 'tank').click()
    await next(p)
    await mode(p, 'air').click()
    await next(p)
    await mode(p, 'gel').click()
    await next(p)
    await mode(p, 'water').click()
    await pick(p, 'water').click()
    await cmd(p, 'back').click()
    await next(p)
    await p.locator('[data-go=matter]').click()
    await next(p)
    samples.push(await p.evaluate(() => window.museumApp!.viewer.resources()))
  }
  expect(samples[2].textures).toBe(samples[1].textures)
  expect(samples[2].geometries).toBe(samples[1].geometries)
  expect(samples[2].programs).toBe(samples[1].programs)
  for (const [width, height] of [
    [1427, 897],
    [1366, 768],
    [1280, 720],
    [1024, 640],
    [784, 536],
    [375, 808],
    [320, 568]
  ]) {
    await p.setViewportSize({ width, height })
    await next(p)
    const bad = await p.evaluate(() => {
      const r = document.querySelector('#matterLab')!
      const side = r.querySelector('.ml-side')!
      const controls = r.querySelector('.ml-controls')!.getBoundingClientRect()
      const view = r.querySelector('.ml-stage')!.getBoundingClientRect()
      const obscured = Array.from(
        r.querySelectorAll('.ob-top button, .ml-controls button,.ml-tabs button')
      ).some((b) => {
        const q = b.getBoundingClientRect()
        return !b.contains(document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2))
      })
      return (
        obscured ||
        side.scrollWidth > side.clientWidth + 1 ||
        (innerWidth >= 1280 && innerHeight >= 720 && side.scrollHeight > side.clientHeight + 1) ||
        controls.left < view.left ||
        controls.right > view.right + 1 ||
        r.scrollWidth > innerWidth
      )
    })
    expect(bad, width + 'x' + height).toBe(false)
  }
})
test.describe('Matter / touch', () => {
  test.use({ hasTouch: true, viewport: { width: 430, height: 860 } })
  test('taps the pool and drags an obstacle with one finger in portrait', async ({ page: p }) => {
    await cmd(p, 'pause').tap()
    await cmd(p, 'still').tap()
    await next(p)
    const wave = await world(p, -20, 0, 3)
    await p.touchscreen.tap(wave.x, wave.y)
    expect(await p.evaluate(() => window.museumApp!.matter!.sim.water.peak())).toBeGreaterThan(4)
    await mode(p, 'air').tap()
    await cmd(p, 'overhead').tap()
    await next(p)
    const start = await world(p, -29.4, 5, 0)
    const end = await world(p, 5, 5, -7)
    const client = await p.context().newCDPSession(p)
    try {
      await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [start] })
      await expect(p.locator('.ml-stage')).toHaveAttribute('data-drag', 'solid')
      for (let i = 1; i <= 12; i++) {
        const x = start.x + ((end.x - start.x) * i) / 12
        const y = start.y + ((end.y - start.y) * i) / 12
        await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] })
        await p.waitForTimeout(14)
      }
      await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      await p.waitForFunction(() => window.museumApp!.matter!.sim.air.cx > 0.45)
      await expect(p.locator('.ml-stage')).not.toHaveAttribute('data-drag', 'solid')
      await expect(p.locator('.ml-state')).toHaveText('已暂停')
      // Give the finger time to travel to the panel. Chromium may swallow
      // an immediate synthetic tap at the end of a high-velocity swipe.
      await p.waitForTimeout(160)
      await mode(p, 'gel').tap()
      await expect(p.locator('#matterLab')).toHaveAttribute('data-mode', 'gel')
      await cmd(p, 'toss').tap()
      await cmd(p, 'step').tap()
      expect(await elapsed(p)).toBeCloseTo(1 / 60, 8)
      await cmd(p, 'back').tap()
      await expect(p.locator('#hud')).toBeVisible()
    } finally {
      await client.detach()
    }
  })
})
