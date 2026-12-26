// Compare all 17 specimens before and after visits to both workspaces
// against a separately built earlier version of Reticle. Read the linear HDR pass to
// exclude toolbar text, OS font rendering and temporal sampling.
import { chromium } from '@playwright/test'
import { browserOptions } from './browser.mjs'
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { createHash } from 'node:crypto'
import { strict as assert } from 'node:assert'

const baseline = process.env.RETICLE_BASELINE || process.argv[2]
if (!baseline) throw Error('Pass the path of a previous standalone Reticle.html')
const current = 'dist/Reticle.html'
const browser = await chromium.launch(browserOptions())
const issues = []
const result = { browser: browser.version(), width: 768, height: 480, issues }
const sha = (f) => createHash('sha256').update(readFileSync(f)).digest('hex')
async function sample(file, visit) {
  const page = await browser.newPage({
    viewport: { width: result.width, height: result.height },
    offline: true,
    reducedMotion: 'reduce'
  })
  page.on('pageerror', (e) => issues.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') issues.push(m.text().slice(0, 320))
  })
  await page.goto(pathToFileURL(file).href + '?qa')
  await page.waitForFunction(() => document.body.dataset.warm)
  const data = await page.evaluate(async (visit) => {
    const a = window.museumApp,
      { state: s, viewer: v } = a
    const frame = () => new Promise((r) => requestAnimationFrame(r))
    const click = (selector) => document.querySelector(selector).click()
    const out = []
    async function sampleFrame() {
      v.frame(s, false, false)
      const t = v.pipeline.source
      return v.pipeline.pixels(v.r, 0, 0, t.width, t.height)
    }
    async function digest(pixels) {
      const buf = await crypto.subtle.digest('SHA-256', pixels)
      return Array.from(new Uint8Array(buf), (n) => n.toString(16).padStart(2, '0')).join('')
    }
    const record = async () => digest(await sampleFrame())
    click('nav [data-go="select"][data-val="0"]')
    await frame()
    const first = await sampleFrame()
    await frame()
    const second = await sampleFrame()
    let changed = 0,
      maxAbs = 0
    for (let i = 0; i < first.length; i++) {
      const d = Math.abs(first[i] - second[i])
      if (d !== 0) changed++
      maxAbs = Math.max(maxAbs, d)
    }
    const startup = {
      first: await digest(first),
      second: await digest(second),
      changed,
      maxAbs,
      channels: first.length
    }
    for (let id = 0; id < 17; id++) {
      click('nav [data-go="select"][data-val="' + id + '"]')
      await frame()
      if (s.experiment || s.id !== id) throw Error('Could not select specimen ' + id)
      const exhibit = await record()
      click('.special')
      await frame()
      if (!s.experiment) throw Error('Missing experiment ' + id)
      const experiment = await record()
      const saved = JSON.stringify([s.id, s.q, s.zoom, s.pitch, s.experiment, s.mode])
      if (visit) {
        click('[data-go=bench]')
        await frame()
        click('[data-ob=menu]')
        click('[data-layout="' + ['single', 'relay', 'stop', 'empty'][id % 4] + '"]')
        await frame()
        click('[data-ob=matter]')
        await frame()
        const lab = a.matter
        if (!lab?.active) throw Error('Matter lab did not open')
        if (id % 4 === 0 || id % 4 === 1) {
          click('[data-medium=water]')
          click(id % 4 === 0 ? '[data-val=water]' : '[data-val=tank]')
        } else click(id % 4 === 2 ? '[data-medium=air]' : '[data-medium=gel]')
        await frame()
        await frame()
        if (id % 2 === 0) {
          click('[data-ml=bench]')
          await frame()
          click('[data-ob=back]')
        } else click('[data-ml=back]')
        await frame()
        if (JSON.stringify([s.id, s.q, s.zoom, s.pitch, s.experiment, s.mode]) !== saved)
          throw Error('Lost gallery state ' + id)
      }
      const restored = await record()
      out.push({ id, exhibit, experiment, restored })
      click('.special')
      await frame()
    }
    return { out, startup, gpu: v.info.renderer, glError: v.r.getContext().getError(), errors: v.errors }
  }, visit)
  await page.close()
  assert.equal(data.glError, 0)
  assert.deepEqual(data.errors, [])
  return { sha256: sha(file), ...data }
}
try {
  result.baseline = await sample(baseline, false)
  result.bench = await sample(current, true)
  result.differences = []
  for (const row of result.baseline.out) {
    const test = result.bench.out[row.id]
    for (const key of ['exhibit', 'experiment', 'restored']) {
      if (row[key] !== test[key]) result.differences.push({ id: row.id, key })
    }
    if (test.experiment !== test.restored) result.differences.push({ id: row.id, key: 'return' })
  }
  mkdirSync('test-results', { recursive: true })
  writeFileSync(
    process.env.GALLERY_RESULTS || 'test-results/bench-regression.json',
    JSON.stringify(result, null, 2) + '\n'
  )
  console.log(result.bench.gpu, '17 exhibits / 17 experiments / 17 re-entries', result.differences)
  assert.deepEqual(issues, [])
  assert.deepEqual(result.differences, [])
} finally {
  await browser.close()
}
