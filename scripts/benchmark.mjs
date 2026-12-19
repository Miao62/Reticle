// Capture real application frames with the production HTML. One pointermove per rAF.
// No --disable-frame-rate-limit, finish() per frame or readback in the timed loop.
import { chromium } from '@playwright/test'
import { writeFileSync, mkdirSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { browserOptions } from './browser.mjs'
const browser = await chromium.launch(browserOptions())
const issues = []
const output = {
  browser: browser.version(),
  node: process.version,
  started: new Date().toISOString(),
  issues,
  runs: []
}
const cases = [
  { name: 'desktop', viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1, frames: 120 },
  {
    name: 'emulated portrait (desktop GPU)',
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    frames: 90
  }
]
try {
  for (const run of cases) {
    const { viewport, deviceScaleFactor, frames, name } = run
    const phone = deviceScaleFactor > 1
    const page = await browser.newPage({
      viewport,
      deviceScaleFactor,
      hasTouch: phone,
      isMobile: phone,
      reducedMotion: 'reduce'
    })
    page.on('pageerror', (e) => issues.push(e.message))
    page.on('console', (m) => {
      if (['warning', 'error'].includes(m.type())) issues.push(m.text())
    })
    await page.goto(pathToFileURL('dist/Reticle.html').href + '?qa')
    await page.waitForFunction(() => document.body.dataset.warm === 'true')
    const start = await page.evaluate(() => {
      const app = window.museumApp,
        viewer = app.viewer
      const gl = viewer.r.getContext()
      const isIdle = () => viewer.pipeline.samples === viewer.info.capacity
      const canvas = viewer.r.domElement
      const timing = gl.getExtension('EXT_disjoint_timer_query_webgl2')
      const record = { pointerId: 1, canvas, isIdle, gl, app, viewer, timing }
      canvas.addEventListener('pointerdown', (e) => (record.pointerId = e.pointerId))
      window.record = record
      return {
        gpu: viewer.info.renderer,
        dpr: viewer.info.ratio,
        width: gl.drawingBufferWidth,
        height: gl.drawingBufferHeight,
        quality: app.state.quality,
        restSamples: viewer.info.capacity,
        timer: !!timing
      }
    })
    console.log(name, JSON.stringify(start))
    const results = []
    output.runs.push({ ...run, ...start, results })
    for (let id = 0; id < 17; id++) {
      await page.keyboard.press(id < 9 ? String(id + 1) : 'ArrowRight')
      await page.waitForFunction((id) => window.record.app.state.id === id && window.record.isIdle(), id, {
        timeout: 60000
      })
      await page.mouse.move(viewport.width * 0.5, viewport.height * 0.46)
      await page.mouse.down()
      const result = await page.evaluate(
        async ({ id, frames }) => {
          const { canvas, pointerId, app, gl, viewer, timing } = window.record
          const count = 24 + frames,
            dates = [],
            times = [],
            submitted = [],
            queries = []
          const tick = () => new Promise((resolve) => requestAnimationFrame(resolve))
          let grabbed = 0
          const frame = viewer.frame.bind(viewer)
          let record = false
          viewer.frame = (s, refining, ...args) => {
            let q = null
            if (record) {
              if (refining) throw Error('Unexpected refinement')
              if (timing) {
                q = gl.createQuery()
                gl.beginQuery(timing.TIME_ELAPSED_EXT, q)
              }
              if (s.active) grabbed++
            }
            const t = performance.now()
            frame(s, refining, ...args)
            if (record) submitted.push(performance.now() - t)
            if (q) {
              gl.endQuery(timing.TIME_ELAPSED_EXT)
              queries.push(q)
            }
          }
          const initial = app.state.q.clone()
          for (let i = 0; i < count; i++) {
            const t = await tick()
            record = i >= 24
            if (record) {
              dates.push(t)
              times.push(performance.now())
            }
            const p = i * 0.062
            canvas.dispatchEvent(
              new PointerEvent('pointermove', {
                bubbles: true,
                pointerType: 'mouse',
                buttons: 1,
                pointerId,
                clientX: innerWidth * 0.5 + Math.min(innerHeight * 0.139, innerWidth * 0.23) * Math.sin(p),
                clientY:
                  innerHeight * 0.46 + Math.min(innerHeight * 0.085, innerWidth * 0.09) * Math.sin(2.2 * p)
              })
            )
          }
          dates.push(await tick())
          times.push(performance.now())
          record = false
          viewer.frame = frame
          const turned = initial.angleTo(app.state.q)
          if (grabbed !== frames || turned < 0.01)
            throw Error('Invalid interaction sample ' + JSON.stringify({ id, grabbed, turned, frames }))
          const rt = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
          gl.flush()
          let drainFrames = 0
          while (gl.clientWaitSync(rt, 0, 0) === gl.TIMEOUT_EXPIRED && drainFrames < 60) {
            await tick()
            drainFrames++
          }
          gl.deleteSync(rt)
          const disjoint = timing ? gl.getParameter(timing.GPU_DISJOINT_EXT) : null
          const gpu = []
          for (const q of queries) {
            if (!disjoint && gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE))
              gpu.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6)
            gl.deleteQuery(q)
          }
          const ms = dates.slice(1).map((t, i) => t - dates[i])
          const round = (n) => Math.round(n * 1000) / 1000
          const summarize = (values) => {
            const sorted = [...values].sort((a, b) => a - b)
            const p = (n) => round(sorted[Math.ceil(sorted.length * n) - 1])
            return {
              count: values.length,
              mean: round(sorted.reduce((a, b) => a + b, 0) / sorted.length),
              p50: p(0.5),
              p95: p(0.95),
              max: p(1)
            }
          }
          const stats = viewer.resources()
          if (stats.glError || stats.lost || stats.errors.length)
            throw Error('Bad GL ' + JSON.stringify(stats))
          return {
            id,
            name: app.state.entry.name,
            frames: grabbed,
            angle: round(turned),
            rafFPS: round((1000 * frames) / (dates.at(-1) - dates[0])),
            observedFPS: round((1000 * frames) / (times.at(-1) - times[0])),
            deltaMs: summarize(ms),
            cpuSubmitMs: summarize(submitted),
            drainFrames,
            gpuMs: gpu.length ? summarize(gpu) : null,
            disjoint,
            frameIntervalsMs: ms.map(round)
          }
        },
        { id, frames }
      )
      await page.mouse.up()
      console.log(
        ' ',
        result.name,
        result.rafFPS,
        'fps | p95',
        result.deltaMs.p95,
        'ms | GPU',
        result.gpuMs?.mean ?? 'n/a'
      )
      results.push(result)
    }
    await page.close()
  }
  mkdirSync('artifacts', { recursive: true })
  writeFileSync('artifacts/performance.json', JSON.stringify(output, null, 2) + '\n')
  if (issues.length) throw Error(issues.join('\n'))
} finally {
  await browser.close()
}
