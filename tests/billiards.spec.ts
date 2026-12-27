import { test, expect, type Page } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { PNG } from 'pngjs'
import type {} from '../src/main'

const software = process.env.SOFTWARE === '1'
test.use({
  viewport: software ? { width: 840, height: 600 } : { width: 1366, height: 820 },
  contextOptions: { offline: true, reducedMotion: 'reduce' }
})
const errors = new WeakMap<Page, string[]>()
const room = (p: Page) => p.locator('#eightRoom')
const ml = (p: Page, key: string) => p.locator('[data-ml="' + key + '"]')
const br = (p: Page, key: string) =>
  room(p)
    .locator('[data-br="' + key + '"]')
    .first()
const choice = (p: Page, value: string) => p.locator('#matterLab [data-pick][data-val="' + value + '"]')
const dial = (p: Page, key: string) => p.locator('[data-dial="' + key + '"]')
const stage = (p: Page) => p.locator('.br-field')
const press = (p: Page, key: string) => p.keyboard.press(key)
const wait = (p: Page) =>
  p.evaluate(() => new Promise<void>((ok) => requestAnimationFrame(() => requestAnimationFrame(() => ok()))))
const phase = async (p: Page, name: string) =>
  expect(room(p)).toHaveAttribute('data-phase', name, { timeout: software ? 155000 : 25000 })
async function point(p: Page, x: number, z: number) {
  return p.evaluate(
    ([x, z]) => {
      const a = window.museumApp!.matter!.room!
      const q = a.view.project({ x, z })
      const r = document.querySelector('.br-field')!.getBoundingClientRect()
      return { x: r.x + q.x, y: r.y + q.y }
    },
    [x, z]
  )
}
async function enter(p: Page) {
  await press(p, '4')
  await expect(ml(p, 'eight')).toHaveCount(0)
  await choice(p, 'sling').click()
  await ml(p, 'eight').click()
  await phase(p, 'aim')
  await wait(p)
}
async function cloth(p: Page) {
  const shot = PNG.sync.read(await stage(p).screenshot())
  let green = 0,
    blue = 0,
    ivory = 0
  for (let i = 0; i < shot.data.length; i += 4) {
    const r = shot.data[i],
      g = shot.data[i + 1],
      b = shot.data[i + 2]
    if (g > 65 && g > 1.8 * r && b > 1.4 * r && g > b) green++
    if (b > 125 && b > g * 1.15 && b > 1.4 * r) blue++
    if (r > 181 && g > 174 && b > 146) ivory++
  }
  // Distinguish an actual felt surface and rack from a blank WebGL host
  // (a renderer can report successful frames even under a covering panel).
  expect(green / (shot.height * shot.width)).toBeGreaterThan(0.175)
  expect(blue).toBeGreaterThan(2)
  expect(ivory).toBeGreaterThan(10)
}
test.beforeEach(async ({ page: p }) => {
  const list: string[] = []
  errors.set(p, list)
  p.setDefaultTimeout(software ? 65000 : 18000)
  p.on('pageerror', (e) => list.push(e.message))
  p.on('console', (msg) => {
    if (msg.type() === 'error') list.push(msg.text().slice(0, 180))
  })
  p.on('request', (r) => {
    if (/^https?:/.test(r.url())) list.push(r.url())
  })
  await p.goto(pathToFileURL('dist/Reticle.html').href + '?qa')
  await p.waitForFunction(() => document.body.dataset.ready === 'true', null, { timeout: 85000 })
  await p.locator('[data-go=matter]').click()
  await p.waitForFunction(() => window.museumApp!.matter?.stage.frames)
  await ml(p, 'pause').click()
})
test.afterEach(async ({ page: p }) => {
  const r = await p.evaluate(() => window.museumApp!.viewer.resources())
  expect(r.glError).toBe(0)
  expect(r.errors).toEqual([])
  expect(r.lost).toBe(false)
  expect(errors.get(p)).toEqual([])
})

test('Room / hidden entrance, rendered rack, manual aim, reversible pull, audio and exact return', async ({
  page: p
}) => {
  await enter(p)
  await expect(p.locator('#matterLab')).toBeHidden()
  await cloth(p)
  const time = await p.evaluate(() => window.museumApp!.matter!.sim.time)
  await br(p, 'camera').click()
  await wait(p)
  await cloth(p)
  await br(p, 'guide').click()
  await expect(br(p, 'guide')).toHaveAttribute('aria-pressed', 'false')
  await br(p, 'audio').click()
  await expect(br(p, 'audio')).toHaveAttribute('aria-pressed', 'false')
  const u = await point(p, 0.42, 0.3)
  await p.mouse.click(u.x, u.y)
  expect(await p.evaluate(() => window.museumApp!.matter!.room!.game.angle)).toBeCloseTo(
    Math.atan2(0.3, 0.42 + 0.635),
    2
  )
  const x = await point(p, -0.635, 0)
  await p.mouse.move(x.x, x.y)
  await expect(p.locator('.br-tag')).toContainText('白球')
  await p.mouse.down()
  await p.mouse.move(x.x - 42, x.y - 26, { steps: 4 })
  await expect(stage(p)).toHaveAttribute('data-drag', 'pull')
  await press(p, 'Escape')
  await p.mouse.up()
  await expect(stage(p)).not.toHaveAttribute('data-drag', 'pull')
  await expect(p.locator('#br-value')).toHaveText('94%')
  await phase(p, 'aim')
  await room(p).locator('[data-number="1"]').click()
  expect(await p.evaluate(() => window.museumApp!.matter!.room!.game.angle)).toBeCloseTo(0, 9)
  const tip = await room(p).locator('.br-tip').boundingBox()
  await p.mouse.click(tip!.x + 0.73 * tip!.width, tip!.y + 0.25 * tip!.height)
  await expect(p.locator('#br-offset')).toHaveText('右高杆')
  await press(p, 'c')
  await press(p, 'a')
  await expect(p.locator('#br-offset')).toHaveText('左塞')
  await press(p, 'Shift+ArrowRight')
  expect(await p.evaluate(() => window.museumApp!.matter!.room!.game.angle)).toBeCloseTo(0.00035, 9)
  await press(p, 'Escape')
  await expect(room(p)).toBeHidden()
  await expect(ml(p, 'eight')).toBeVisible()
  expect(await p.evaluate(() => window.museumApp!.matter!.sim.time)).toEqual(time)
  await ml(p, 'eight').click()
  await expect(p.locator('#br-offset')).toHaveText('左塞')
  await br(p, 'leave').click()
  await choice(p, 'place').click()
  await expect(ml(p, 'eight')).toHaveCount(0)
})

test('Room / physical drill played by mouse and keys, undo and completion', async ({ page: p }) => {
  await enter(p)
  await br(p, 'new').click()
  await br(p, 'drill').click()
  await expect(p.locator('#br-mode')).toHaveText('残局练习')
  await expect(p.locator('#br-count')).toContainText('0 / 2')
  const q = await point(p, 0, 0.32),
    a = await point(p, 0, 0.445)
  await p.mouse.move(q.x, q.y)
  await p.mouse.down()
  await p.mouse.move(a.x, a.y, { steps: 4 })
  await p.mouse.up()
  await phase(p, 'moving')
  await phase(p, 'aim')
  await expect(p.locator('#br-state')).toContainText('黑八')
  await expect(p.locator('#br-count')).toContainText('1 / 2')
  await br(p, 'undo').click()
  await expect(p.locator('#br-count')).toContainText('0 / 2')
  await press(p, 'Space')
  await phase(p, 'moving')
  await phase(p, 'aim')
  await br(p, 'shoot').click()
  await phase(p, 'end')
  await expect(room(p).locator('dialog')).toContainText('清台完成')
  await expect(p.locator('#br-count')).toContainText('2 / 2')
  await br(p, 'retry').click()
  await phase(p, 'aim')
  await expect(p.locator('#br-count')).toContainText('1 / 2')
  await press(p, 'f')
  await phase(p, 'end')
  await br(p, 'again').click()
  await phase(p, 'aim')
  await expect(p.locator('#br-count')).toContainText('0 / 2')
})

test('Room / real scratch, turn transfer, placement validation, live help pauses a stroke', async ({
  page: p
}) => {
  await enter(p)
  await press(p, 'n')
  await br(p, 'duel').click()
  await expect(br(p, 'undo')).toBeHidden()
  const h = await point(p, 0, -0.664)
  await p.mouse.click(h.x, h.y)
  await p.locator('#br-power').press('Home')
  await p.locator('#br-power').press('PageUp')
  for (let n = 1; n < 6; n++) await press(p, 'PageUp')
  await expect(p.locator('#br-value')).toHaveText('61%')
  await br(p, 'shoot').click()
  await phase(p, 'moving')
  await phase(p, 'place')
  await expect(p.locator('#br-hint')).toContainText('白球落袋')
  expect(await p.evaluate(() => window.museumApp!.matter!.room!.game.turn)).toBe(1)
  for (const q of [await point(p, 0.635, 0), await point(p, 0, -0.664)]) {
    await p.mouse.click(q.x, q.y)
    await phase(p, 'place')
    await expect(p.locator('.br-alert')).toContainText('台面空处')
  }
  const white = await point(p, -0.64, 0.01)
  await p.mouse.click(white.x, white.y)
  await phase(p, 'aim')
  await br(p, 'reposition').click()
  await phase(p, 'place')
  await press(p, 'ArrowLeft')
  await press(p, 'Enter')
  await phase(p, 'aim')
  await p.locator('#br-power').press('End')
  await br(p, 'shoot').click()
  await phase(p, 'moving')
  await br(p, 'help').click()
  await expect(room(p).locator('dialog')).toBeVisible()
  const clock = () => p.evaluate(() => window.museumApp!.matter!.room!.game.clock)
  const frozen = await clock()
  await wait(p)
  expect(await clock()).toEqual(frozen)
  await press(p, 'Escape')
  await expect(room(p).locator('dialog')).toBeHidden()
  await expect.poll(clock).toBeGreaterThan(frozen)
  await br(p, 'leave').click()
  const paused = await clock()
  await wait(p)
  expect(await clock()).toEqual(paused)
  await ml(p, 'eight').click()
  await expect.poll(clock).toBeGreaterThan(paused)
  await phase(p, 'aim')
})

test.describe('Touch controls', () => {
  test.use({ hasTouch: true })
  test('Room / tap in portrait and rotate to a shallow landscape', async ({ page: p }) => {
    await enter(p)
    for (const [width, height] of [
      [390, 844],
      [840, 600],
      [812, 375]
    ]) {
      await p.setViewportSize({ width, height })
      await wait(p)
      await cloth(p)
      const size = await p.evaluate(() =>
        [...document.querySelectorAll('#eightRoom,.br-top,.br-bottom')].map(
          (q) => q.scrollWidth - q.clientWidth
        )
      )
      expect(Math.max(...size)).toBeLessThanOrEqual(1)
      const spot = await point(p, 0.15, -0.23)
      await p.touchscreen.tap(spot.x, spot.y)
      expect(await p.evaluate(() => window.museumApp!.matter!.room!.game.angle)).toBeCloseTo(
        Math.atan2(-0.23, 0.15 + 0.635),
        1
      )
      await br(p, 'camera').tap()
      await expect(br(p, 'shoot')).toBeInViewport()
      await expect(br(p, 'leave')).toBeInViewport()
      await expect(br(p, 'new')).toBeInViewport()
      await br(p, 'new').tap()
      await expect(br(p, 'drill')).toBeVisible()
      await br(p, 'close').tap()
    }
  })
})
