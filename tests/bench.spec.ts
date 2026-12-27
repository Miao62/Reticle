import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { readFile } from 'node:fs/promises'
import type {} from '../src/main'
import { homeView, type Layout, type OpticsKey } from '../src/bench/model'

test.use({ viewport: { width: 1280, height: 800 }, contextOptions: { reducedMotion: 'reduce' } })
const app = pathToFileURL('dist/Reticle.html').href + '?qa'
const errors = new WeakMap<Page, string[]>()
const ob = (p: Page, k: string) => p.locator(`[data-ob="${k}"]`)
const field = (p: Page, k: string) => p.locator(`[data-number="${k}"]`)
const state = (p: Page) => p.evaluate(() => window.museumApp!.bench!.setup)
const next = (p: Page) =>
  p.evaluate(() => new Promise<void>((ok) => requestAnimationFrame(() => requestAnimationFrame(() => ok()))))
async function choose(p: Page, k: Layout) {
  await ob(p, 'menu').click()
  await p.locator(`[data-layout="${k}"]`).click()
  await next(p)
}
async function set(p: Page, k: OpticsKey, v: number) {
  if ((await ob(p, 'adjust').getAttribute('aria-expanded')) === 'false') await ob(p, 'adjust').click()
  await field(p, k).fill(String(v))
  await field(p, k).press('Enter')
  await next(p)
}
async function plotPoint(p: Page, x: number) {
  return p.evaluate((x) => {
    const plot = window.museumApp!.bench!.plot
    const box = plot.canvas.getBoundingClientRect()
    return { x: box.left + plot.project(x), y: box.top + box.height * 0.47 }
  }, x)
}
async function stagePoint(p: Page, x: number) {
  return p.evaluate((x) => {
    const q = window.museumApp!.bench!.stage.project(x)
    const box = document.querySelector('.ob-stage')!.getBoundingClientRect()
    return { x: box.left + q.x, y: box.top + q.y }
  }, x)
}
async function detector(p: Page) {
  return p.evaluate(() => {
    const a = window.museumApp!,
      target = a.bench!.stage.sensor.target
    const { width, height } = target
    const bytes = new Uint8Array(width * height * 4)
    a.viewer.r.readRenderTargetPixels(target, 0, 0, width, height, bytes)
    let light = 0,
      dot = 0,
      cx = 0,
      cy = 0,
      partial = 0
    for (let i = 0; i < width * height; i++) {
      const red = bytes[4 * i],
        blue = bytes[4 * i + 2]
      light += red
      if (red > 35 && red < 180) partial++
      if (red > 100 && blue < red * 0.25) {
        dot++
        cx += (i % width) + 0.5
        cy += Math.floor(i / width) + 0.5
      }
    }
    return {
      light,
      dot,
      x: (cx / (dot || 1) / width - 0.5) * 168,
      y: (cy / (dot || 1) / height - 0.5) * 118,
      partial
    }
  })
}
async function ready(p: Page) {
  // A cold driver may need more than the 15 s pointer action limit to
  // compile all 17 gallery materials. Keep the full prewarm assertion.
  await p.waitForFunction(() => document.body.dataset.warm === 'true', null, { timeout: 80000 })
  await p.locator('[data-go=bench]').click()
  await expect(p.locator('#ob-status')).toHaveText('已合焦')
}
test.beforeEach(async ({ page }) => {
  const faults: string[] = []
  errors.set(page, faults)
  page.on('pageerror', (e) => faults.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') faults.push(m.text().slice(0, 350))
  })
  page.on('request', (r) => {
    if (/^https?:/.test(r.url())) faults.push('external request')
  })
  await page.context().setOffline(true)
  await page.goto(app)
  await ready(page)
})
test.afterEach(async ({ page }) => {
  expect(errors.get(page)).toEqual([])
  const check = await page.evaluate(() => {
    const v = window.museumApp!.viewer
    return [v.errors.length, v.r.getContext().getError()]
  })
  expect(check).toEqual([0, 0])
})
test('bench / direct 3D and 2D drags synchronize during pointer capture, undo is per gesture', async ({
  page: p
}) => {
  await ob(p, 'plot').click()
  await next(p)
  const initial = await detector(p)
  expect(initial.dot).toBeGreaterThan(500)
  expect(initial.x).toBeCloseTo(-0.28 * 66, 0)
  expect(initial.y).toBeCloseTo(0.36 * 66, 0)
  const a = await stagePoint(p, 500),
    b = await stagePoint(p, 610)
  const q = await plotPoint(p, 240)
  await p.mouse.move(q.x, q.y)
  await expect(p.locator('.ob-probe')).toContainText('mrad')
  await p.mouse.move(30, 28)
  await expect(p.locator('.ob-probe')).toBeHidden()
  const original = await p.locator('.ob-diagram').screenshot()
  await p.mouse.move(a.x, a.y)
  await p.mouse.down()
  await p.mouse.move(b.x, b.y, { steps: 9 })
  await next(p)
  expect(Math.abs((await state(p)).elements[1].x - 610)).toBeLessThan(2)
  await expect(p.locator('#ob-status')).toHaveText('离焦')
  expect(await p.locator('.ob-diagram').screenshot()).not.toEqual(original)
  expect((await detector(p)).partial).toBeGreaterThan(initial.partial)
  await p.mouse.up()
  await ob(p, 'undo').click()
  await expect(field(p, 'x')).toHaveValue('500.0')
  await ob(p, 'redo').click()
  expect((await state(p)).elements[1].x).toBeGreaterThan(607)
  await p.keyboard.press('Control+z')
  const c = await plotPoint(p, 100),
    d = await plotPoint(p, 400)
  await p.mouse.move(c.x, c.y)
  await p.mouse.down()
  await p.mouse.move(d.x, d.y, { steps: 16 })
  await next(p)
  await expect(p.locator('#ob-class')).toHaveText('虚像 · 正立 · 放大')
  await expect(ob(p, 'focus')).toBeDisabled()
  expect((await detector(p)).light).toBe(0)
  await p.mouse.up()
  await set(p, 'distance', 200)
  await expect(p.locator('#ob-status')).toHaveText('平行出射')
  expect((await detector(p)).light).toBe(0)
  await set(p, 'distance', 200.1)
  await expect(p.locator('#ob-status')).toHaveText('像超出导轨')
  await set(p, 'distance', 199.9)
  await expect(p.locator('#ob-status')).toHaveText('虚像')
  expect((await detector(p)).light).toBe(0)
})
// Independent irradiance reference for the aperture preset. Integrate a
// Cartesian grid on the *physical iris*, walking back through the single
// lens to the vector target. Compare red-channel linear detector bytes,
// before tone mapping, to the GPU's angular disk integration.
async function compareIrradiance(p: Page) {
  const readings = await p.evaluate(() => {
    const a = window.museumApp!,
      target = a.bench!.stage.sensor.target
    const { width, height } = target
    const pixels = new Uint8Array(width * height * 4)
    a.viewer.r.readRenderTargetPixels(target, 0, 0, width, height, pixels)
    const readings = []
    for (let i = -5; i <= 5; i++)
      for (let j = -5; j <= 5; j++) {
        const u = width / 2 + i * 19,
          v = height / 2 + j * 23
        readings.push([(u + 0.5 - width / 2) / 3, (v + 0.5 - height / 2) / 3, pixels[4 * (u + v * width)]])
      }
    return readings
  })
  const errors = []
  const N = 104
  let illuminated = 0
  for (const [x, y, pixel] of readings) {
    let accepted = 0,
      total = 0
    for (let a = -N; a <= N; a++)
      for (let b = -N; b <= N; b++) {
        if (a * a + b * b > N * N) continue
        total++
        const outgoingX = (x - (a * 29) / N) / 342,
          outgoingY = (y - (b * 29) / N) / 342
        const lx = x - 422 * outgoingX,
          ly = y - 422 * outgoingY
        if (lx * lx + ly * ly > 61 * 61) continue
        const sx = outgoingX + lx / 175,
          sy = outgoingY + ly / 175
        if (sx * sx + sy * sy > 0.22 ** 2) continue
        const tx = 0.5 + (lx - 350 * sx) / 66,
          ty = 0.5 - (ly - 350 * sy) / 66
        if (tx < 0 || ty < 0 || tx > 1 || ty > 1) continue
        const red =
          (tx - 0.78) ** 2 + (ty - 0.86) ** 2 <= 0.1 ** 2 ||
          (tx >= 0.18 &&
            (tx <= 0.36 || (tx <= 0.85 && ty <= 0.15) || (tx <= 0.73 && ty >= 0.43 && ty <= 0.58)))
        if (red) accepted++
      }
    const predicted = 255 * (1 - Math.exp((-150 * (29 / 342) ** 2 * accepted) / total))
    if (predicted > 15) illuminated++
    errors.push(Math.abs(pixel - predicted))
  }
  const max = Math.max(...errors),
    mean = errors.reduce((a, b) => a + b, 0) / errors.length
  console.log('121 detector probes, red byte MAE / max', mean, max)
  expect(illuminated).toBeGreaterThan(20)
  expect(mean).toBeLessThan(4)
  expect(max).toBeLessThan(16)
}
test('bench / relay reverses twice, iris closes, sliders, recorded detector and focusing agree', async ({
  page: p
}) => {
  await choose(p, 'relay')
  await expect(p.locator('#ob-class')).toHaveText('实像 · 正立 · 等大')
  const target = await detector(p)
  expect(target.x).toBeGreaterThan(12)
  expect(target.y).toBeLessThan(-15)
  await set(p, 'f', 110)
  await expect(p.locator('#ob-status')).toHaveText('离焦')
  await ob(p, 'focus').click()
  await expect(p.locator('#ob-status')).toHaveText('已合焦')
  await choose(p, 'stop')
  await expect(p.locator('[data-value=blur]')).toHaveText('15.47 mm')
  // Select the original asymmetric F plate for the independent analytic mask.
  await ob(p, 'prev').click()
  await ob(p, 'prev').click()
  await p.locator('[data-pattern=letter]').click()
  await ob(p, 'next').click()
  await ob(p, 'next').click()
  await next(p)
  await compareIrradiance(p)
  const wide = await detector(p)
  const slider = p.locator('[data-slider=diameter]')
  await slider.focus()
  await slider.press('Home')
  await expect(p.locator('#ob-status')).toHaveText('无通光')
  expect((await detector(p)).light).toBe(0)
  await set(p, 'diameter', 29)
  await expect(p.locator('[data-value=blur]')).toHaveText('7.73 mm')
  await expect(p.locator('[data-value=flux]')).toHaveText('6.0 %')
  const narrow = await detector(p)
  expect(narrow.light).toBeLessThan(wide.light)
  expect(narrow.light).toBeGreaterThan(0)
  await ob(p, 'focus').click()
  await expect(p.locator('#ob-status')).toHaveText('已合焦')
  expect((await state(p)).elements.at(-1)?.x).toEqual(800)
})
test('bench / assemble from blank, place all types, cross, collide and delete', async ({ page: p }) => {
  await choose(p, 'empty')
  expect((await state(p)).elements).toHaveLength(0)
  const add = (kind: string) => p.locator(`[data-add="${kind}"]`)
  await add('object').click()
  await ob(p, 'adjust').click()
  await p.locator('[data-pattern=arrow]').click()
  await set(p, 'height', 44)
  await add('screen').click()
  await add('concave').click()
  await next(p)
  await set(p, 'f', -200)
  await expect(p.locator('#ob-class')).toHaveText('虚像 · 正立 · 缩小')
  expect((await detector(p)).light).toBe(0)
  await ob(p, 'plot').click()
  await next(p)
  const target = await plotPoint(p, 300)
  const start = await add('convex').boundingBox()
  await p.mouse.move(start!.x + 24, start!.y + 18)
  await p.mouse.down()
  await p.mouse.move(target.x, target.y, { steps: 9 })
  await p.mouse.up()
  await next(p)
  let scene = await state(p)
  expect(scene.elements.map((x) => x.kind)).toEqual(['object', 'convex', 'concave', 'screen'])
  expect(Math.abs(scene.elements[1].x - 300)).toBeLessThan(2)
  await set(p, 'x', 500)
  scene = await state(p)
  expect(Math.abs(scene.elements[1].x - scene.elements[2].x)).toBeCloseTo(36)
  await set(p, 'x', 640)
  expect((await state(p)).elements.map((x) => x.kind)).toEqual(['object', 'concave', 'convex', 'screen'])
  await add('iris').click()
  await next(p)
  expect((await state(p)).elements).toHaveLength(5)
  await p.keyboard.press('Delete')
  expect((await state(p)).elements).toHaveLength(4)
  await ob(p, 'remove').click()
  expect((await state(p)).elements).toHaveLength(3)
  await add('screen').click()
  expect((await state(p)).elements.filter((x) => x.kind === 'screen')).toHaveLength(1)
  await add('object').click()
  await set(p, 'x', 990)
  await expect(p.locator('#ob-status')).toHaveText('光路中断')
  expect((await detector(p)).light).toBe(0)
})
test('bench / camera, snapshot, import validation, offline reload and undo restoration', async ({
  page: p
}) => {
  const box = (await p.locator('.ob-stage').boundingBox())!
  const x = box.x + box.width * 0.61,
    y = box.y + box.height * 0.16
  await p.mouse.move(x, y)
  await p.mouse.down()
  await p.mouse.move(x + 68, y + 15, { steps: 6 })
  await p.mouse.up()
  await p.mouse.wheel(0, -150)
  await next(p)
  const view = (await state(p)).view
  expect(view.yaw).not.toBe(homeView().yaw)
  expect(view.zoom).toBeGreaterThan(1)
  await ob(p, 'rays').click()
  await ob(p, 'labels').click()
  await set(p, 'f', 154.5)
  const saved = await state(p)
  await ob(p, 'snapshots').click()
  const name = '实验 01 <b>离焦</b>'
  await p.locator('.ob-actions input').fill(name)
  await ob(p, 'store').click()
  await expect(p.locator('.ob-entry b')).toHaveText(name)
  await expect(p.locator('.ob-entry b b')).toHaveCount(0)
  const download = p.waitForEvent('download')
  await ob(p, 'export').click()
  const raw = await readFile(await (await download).path(), 'utf8')
  const output = JSON.parse(raw)
  expect(output.setup).toEqual(saved)
  await p.reload()
  await ready(p)
  await ob(p, 'snapshots').click()
  await ob(p, 'restore').click()
  await next(p)
  expect(await state(p)).toEqual(saved)
  await choose(p, 'empty')
  await ob(p, 'snapshots').click()
  const upload = async (text: string) => {
    const select = p.waitForEvent('filechooser')
    await ob(p, 'import').click()
    await (
      await select
    ).setFiles({ name: 'sample.json', mimeType: 'application/json', buffer: Buffer.from(text) })
  }
  output.setup.elements[1].x = 100
  await upload(JSON.stringify(output))
  await expect(p.locator('.ob-feedback')).toContainText('重叠')
  expect((await state(p)).elements).toHaveLength(0)
  await upload(' '.repeat(65537))
  await expect(p.locator('.ob-feedback')).toContainText('64 KiB')
  await upload(raw)
  await expect(p.locator('dialog')).not.toBeVisible()
  expect(await state(p)).toEqual(saved)
  await ob(p, 'undo').click()
  expect((await state(p)).elements).toHaveLength(0)
  await p.keyboard.press('Control+y')
  expect(await state(p)).toEqual(saved)
  await ob(p, 'front').click()
  expect((await state(p)).view.pitch).toBe(0)
  await ob(p, 'top').click()
  expect((await state(p)).view.pitch).toBe(89.5)
  await p.keyboard.press('r')
  expect((await state(p)).view.yaw).toBe(homeView().yaw)
})
test('bench / keyboard returns to the same gallery experiment, repeated opening and compact desktop', async ({
  page: p
}) => {
  await choose(p, 'relay')
  const original = await state(p)
  await p.keyboard.press('b')
  const gallery = p.locator('#hud')
  await expect(gallery).toBeVisible()
  await p.locator('nav [data-go=select][data-val="9"]').click()
  await p.locator('.special').click()
  await expect(p.locator('.experiment')).toBeVisible()
  for (const [width, height] of [
    [1440, 900],
    [1280, 720],
    [980, 620],
    [800, 540]
  ]) {
    await p.setViewportSize({ width, height })
    await p.keyboard.press('b')
    await expect(gallery).toBeHidden()
    await next(p)
    expect(await state(p)).toEqual(original)
    const boxes = await p.evaluate(() => {
      const rect = (s: string) => document.querySelector(s)!.getBoundingClientRect()
      const side = document.querySelector('.ob-side')!
      return [
        rect('.ob-views').left - rect('.ob-preset').right,
        rect('.ob-tray').left,
        rect('.ob-side').left - rect('.ob-tray').right,
        side.clientWidth - side.scrollWidth,
        side.clientHeight - side.scrollHeight
      ]
    })
    for (const gap of boxes) expect(gap).toBeGreaterThanOrEqual(-1)
    await p.keyboard.press('b')
    await expect(gallery).toBeVisible()
    await expect(p.locator('.experiment')).toBeVisible()
    expect(await p.evaluate(() => window.museumApp!.state.id)).toBe(9)
  }
})
test('bench / crowded 28-position rail, rejection at capacity and calibrated focus between ticks', async ({
  page: p
}) => {
  await set(p, 'diameter', 158)
  await set(p, 'f', 40)
  await ob(p, 'focus').click()
  await expect(p.locator('#ob-status')).toHaveText('已合焦')
  expect((await state(p)).elements.at(-1)?.x).toBeCloseTo(544.444444, 5)
  await ob(p, 'snapshots').click()
  const setup = await state(p)
  const incoming = {
    format: 'reticle.optical-bench',
    version: 1,
    model: 'paraxial-thin-lens',
    created: new Date().toISOString(),
    name: '满轨',
    setup: {
      ...setup,
      layout: 'empty',
      selected: 14,
      elements: Array.from({ length: 28 }, (_, i) => {
        const base = { id: i + 1, x: i * 36 }
        if (i === 0) return { ...base, kind: 'object', height: 60, target: 'bars' }
        if (i === 13) return { ...base, kind: 'convex', f: 220, diameter: 120 }
        if (i === 27) return { ...base, kind: 'screen' }
        return { ...base, kind: 'iris', diameter: 142 }
      })
    }
  }
  await p.locator('#ob-file').setInputFiles({
    name: 'dense.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(incoming))
  })
  await expect(p.locator('dialog')).not.toBeVisible()
  await next(p)
  expect((await state(p)).elements).toHaveLength(28)
  expect((await detector(p)).light).toBeGreaterThan(0)
  await p.locator('[data-add=concave]').click()
  await expect(p.locator('#ob-toast')).toContainText('空间不足')
  expect((await state(p)).elements).toHaveLength(28)
  await ob(p, 'remove').click()
  await next(p)
  await expect(p.locator('#ob-status')).toHaveText('无镜组')
  await ob(p, 'undo').click()
  await next(p)
  expect((await detector(p)).light).toBeGreaterThan(0)
})

test('bench / observation, selection and immersion leave the optical state intact', async ({ page: p }) => {
  await next(p)
  await expect(p.locator('.ob-title .english')).toHaveText('Single Lens')
  await expect(p.locator('.ob-plot')).toBeHidden()
  await expect(p.locator('#ob-controls')).toBeHidden()
  await expect(p.locator('.ob-labels')).toBeHidden()
  const prior = await state(p)
  expect(prior.elements[0]).toMatchObject({ target: 'reticle' })
  const a = await stagePoint(p, 500)
  await p.mouse.click(a.x, a.y)
  await expect(field(p, 'f')).toBeVisible()
  await p.keyboard.press('p')
  await expect(p.locator('.ob-diagram')).toBeVisible()
  const focus = await detector(p)
  await p.keyboard.press('i')
  await expect(p.locator('.ob-top')).toBeHidden()
  await expect(p.locator('.ob-side')).toBeHidden()
  await expect(p.locator('.ob-instruments')).toBeHidden()
  await expect(p.locator('.ob-plot')).toBeHidden()
  await expect(ob(p, 'leave')).toBeVisible()
  await p.keyboard.press('Escape')
  await expect(field(p, 'distance')).toBeVisible()
  await expect(p.locator('.ob-diagram')).toBeVisible()
  await expect(p.locator('.ob-monitor')).toBeVisible()
  await next(p)
  expect(await detector(p)).toEqual(focus)
  expect(await state(p)).toEqual(prior)
  await p.keyboard.press('l')
  expect((await state(p)).rays).toBe(false)
  expect(await detector(p)).toEqual(focus)
  await p.keyboard.press('Control+z')
  expect(await state(p)).toEqual(prior)
  await p.keyboard.press('Escape')
  await expect(p.locator('#ob-controls')).toBeHidden()
  await p.keyboard.press('Escape')
  await expect(p.locator('.ob-plot')).toBeHidden()
  await expect(p.locator('#opticalBench')).toBeVisible()
  // Collapsing the diagram updates the DOM immediately. The stage refits
  // the camera on the next draw, so both ends must use the restored view.
  await next(p)
  expect(await stagePoint(p, 500)).toEqual(a)
  const b = await stagePoint(p, 570)
  await p.mouse.move(a.x, a.y)
  await p.mouse.down()
  await p.mouse.move(b.x, b.y, { steps: 8 })
  await p.mouse.up()
  await next(p)
  await expect(p.locator('#ob-controls')).toBeHidden()
  const x = (await state(p)).elements[1].x
  expect(x).toBeCloseTo(570, -1)
  expect(await stagePoint(p, 500)).toEqual(a)
})
test('bench / instrument controls remain reachable in compact and portrait windows', async ({ page: p }) => {
  for (const [width, height] of [
    [1440, 900],
    [1280, 720],
    [1024, 640],
    [800, 540],
    [430, 860],
    [320, 568]
  ]) {
    await p.setViewportSize({ width, height })
    await next(p)
    await ob(p, 'adjust').click()
    await next(p)
    await expect(field(p, 'x')).toBeVisible()
    await ob(p, 'plot').click()
    await next(p)
    const bad = await p.evaluate(() => {
      const q = (s: string) => document.querySelector<HTMLElement>(s)!
      const controls = [
        '[data-ob=menu]',
        '[data-ob=clean]',
        '[data-ob=back]',
        '[data-ob=snapshots]',
        '[data-ob=plot]',
        '[data-ob=adjust]',
        '[data-ob=top]',
        '[data-ob=labels]',
        '[data-add=object]',
        '[data-add=convex]',
        '[data-add=concave]',
        '[data-add=iris]',
        '[data-add=screen]',
        '.ob-diagram',
        '[data-ob=dismiss]'
      ]
      const blocked = controls.filter((s) => {
        const el = q(s),
          r = el.getBoundingClientRect()
        const p = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
        return !el.contains(p)
      })
      if (q('.ob-side').scrollWidth > q('.ob-side').clientWidth + 1) blocked.push('side width')
      if (q('.ob-diagram').clientHeight < 52) blocked.push('diagram')
      if (
        innerWidth >= 1260 &&
        innerHeight >= 790 &&
        q('.ob-side').scrollHeight > q('.ob-side').clientHeight + 1
      )
        blocked.push('clipped readouts')
      return blocked
    })
    expect(bad, width + '×' + height).toEqual([])
    await ob(p, 'dismiss').click()
    await ob(p, 'collapse').click()
    await next(p)
  }
})

test('bench / a partially scrolled live screen does not paint over the header', async ({ page: p }) => {
  await p.setViewportSize({ width: 800, height: 392 })
  await ob(p, 'adjust').click()
  await p.mouse.move(12, 222)
  await next(p)
  const clip = await p.evaluate(() => {
    const w = document.querySelector('.ob-monitor')!.getBoundingClientRect()
    const s = document.querySelector('.ob-side')!.getBoundingClientRect()
    return { x: Math.ceil(w.left) + 4, y: Math.floor(s.top) - 13, width: Math.floor(w.width) - 8, height: 12 }
  })
  const before = await p.screenshot({ clip })
  await p.locator('.ob-side').evaluate((el) => {
    const w = el.querySelector('.ob-monitor')!.getBoundingClientRect()
    el.scrollTop = w.top - el.getBoundingClientRect().top + w.height / 2
  })
  await next(p)
  const rect = (await p.locator('.ob-monitor').boundingBox())!
  expect(rect.y).toBeLessThan(clip.y)
  expect(rect.y + rect.height).toBeGreaterThan(clip.y + clip.height)
  const after = await p.screenshot({ clip })
  expect(Buffer.compare(before, after)).toBe(0)
})
