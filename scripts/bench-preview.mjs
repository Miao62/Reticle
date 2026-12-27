// Record the actual offline window, including the instrument readout. The two
// conjugates exchange u and v without moving either target or screen.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { spawn, execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright'
import { browserOptions } from './browser.mjs'

const output = 'artifacts/bench'
const video = output + '/Reticle-Optics.mp4'
const ffmpeg = process.env.FFMPEG || 'ffmpeg'
const fps = 30
mkdirSync(output, { recursive: true })
const browser = await chromium.launch(browserOptions())
const faults = []
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    offline: true,
    reducedMotion: 'reduce'
  })
  page.on('pageerror', (e) => faults.push(e.message))
  page.on('request', (r) => {
    if (/^https?:/.test(r.url())) faults.push('unexpected network request')
  })
  await page.goto(pathToFileURL('dist/Reticle.html').href + '?qa')
  await page.waitForFunction(() => document.body.dataset.warm === 'true', null, { timeout: 80000 })
  await page.locator('[data-go=bench]').click()
  const next = () =>
    page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => ok()))))
  await page.locator('[data-ob=snapshots]').click()
  await page.locator('#ob-file').setInputFiles('docs/bench/conjugates.json')
  await page.locator('dialog').waitFor({ state: 'hidden' })
  await page.locator('#ob-toast').waitFor({ state: 'hidden' })
  await page.mouse.move(4, 4)
  await next()
  const inspect = async (x, focused) => {
    const state = await page.evaluate(() => {
      const a = window.museumApp
      return [
        a.bench.setup.elements.map((p) => p.x),
        a.bench.setup.elements[1].f,
        document.querySelector('#ob-status').textContent,
        a.viewer.r.getContext().getError(),
        ...a.viewer.errors
      ]
    })
    console.log(state)
    assert.deepEqual(state, [[100, x, 900], 187.5, focused ? '已合焦' : '离焦', 0])
  }
  await inspect(400, true)
  const encoder = spawn(
    ffmpeg,
    [
      '-loglevel',
      'error',
      '-nostdin',
      '-y',
      '-f',
      'image2pipe',
      '-framerate',
      String(fps),
      '-vcodec',
      'mjpeg',
      '-i',
      'pipe:0',
      '-an',
      '-c:v',
      'libx264',
      '-threads',
      '4',
      '-crf',
      '15',
      '-pix_fmt',
      'yuv420p',
      '-vf',
      'scale=in_range=pc:out_range=tv:out_color_matrix=bt709',
      '-colorspace',
      'bt709',
      '-color_primaries',
      'bt709',
      '-color_trc',
      'bt709',
      '-movflags',
      '+faststart',
      '-metadata',
      'title=Reticle · Two conjugate positions',
      video
    ],
    { stdio: ['pipe', 'ignore', 'inherit'], windowsHide: true }
  )
  const done = new Promise((resolve) => encoder.on('close', resolve))
  encoder.on('error', (e) => faults.push(e.message))
  encoder.stdin.on('error', (e) => faults.push(e.message))
  const capture = async (count = 1) => {
    await next()
    const jpeg = await page.screenshot({ type: 'jpeg', quality: 97 })
    for (let i = 0; i < count; i++) {
      assert.deepEqual(faults, [])
      if (!encoder.stdin.write(jpeg)) await once(encoder.stdin, 'drain')
    }
  }

  try {
    await capture(fps / 2)
    const at = async (x) =>
      page.evaluate((x) => {
        const p = window.museumApp.bench.stage.project(x)
        const rect = document.querySelector('.ob-stage').getBoundingClientRect()
        return [p.x + rect.left, p.y + rect.top]
      }, x)
    for (const [a, b] of [
      [400, 600],
      [600, 400]
    ]) {
      await page.mouse.move(...(await at(a)))
      await page.mouse.down()
      for (let i = 1; i <= fps * 3; i++) {
        const x = a + (b - a) * (0.5 - 0.5 * Math.cos((Math.PI * i) / (fps * 3)))
        await page.mouse.move(...(await at(x)))
        if (i === fps * 1.5) await inspect(500, false)
        if (i === fps * 3) {
          await page.mouse.up()
          await page.mouse.move(4, 4)
        }
        await capture()
      }
      await inspect(b, true)
      await capture(b === 600 ? fps : fps / 2)
    }
  } finally {
    encoder.stdin.end()
    assert.equal(await done, 0)
  }
  assert.deepEqual(faults, [])
} finally {
  await browser.close()
}

execFileSync(
  ffmpeg,
  [
    '-loglevel',
    'error',
    '-nostdin',
    '-y',
    '-threads',
    '3',
    '-i',
    video,
    '-vf',
    'fps=20,scale=1088:680:flags=lanczos,setsar=1',
    '-an',
    '-c:v',
    'libwebp_anim',
    '-compression_level',
    '4',
    '-quality',
    '84',
    '-loop',
    '0',
    output + '/focus.webp'
  ],
  { windowsHide: true, stdio: 'inherit' }
)
