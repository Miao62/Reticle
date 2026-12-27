// Runs against the offline distribution with a fresh Playwright profile.
// Code instrumentation is installed only in this test process, never packaged.
import { chromium } from '@playwright/test'
import { browserOptions } from './browser.mjs'
import { pathToFileURL } from 'node:url'
import { writeFileSync, mkdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { strict as assert } from 'node:assert'

const browser = await chromium.launch(browserOptions())
const width = Number(process.env.WIDTH || 1440),
  height = Number(process.env.HEIGHT || 900)
const dpr = Number(process.env.SCALE || 1)
const N = Number(process.env.FRAMES || 150)
const result = {
  started: new Date().toISOString(),
  browser: browser.version(),
  width,
  height,
  dpr,
  framesPerTrial: N,
  memory: {},
  trials: {},
  issues: []
}
const quantile = (values, p) => {
  if (!values.length) return null
  const a = values.slice().sort((a, b) => a - b)
  return +a[Math.min(a.length - 1, Math.floor(p * a.length))].toFixed(3)
}
const summary = (a) => ({ n: a.length, p50: quantile(a, 0.5), p95: quantile(a, 0.95), max: quantile(a, 1) })
const winMemory = async (cdp) => {
  if (process.platform !== 'win32') return {}
  const { processInfo } = await cdp.send('SystemInfo.getProcessInfo')
  const ids = processInfo.map((p) => p.id).filter((n) => Number.isInteger(n) && n > 0)
  const gpu = processInfo.find((p) => p.type === 'GPU')?.id
  if (!ids.includes(gpu)) return {}
  try {
    const command = `$p=Get-Process -Id ${ids.join(',')} -ErrorAction SilentlyContinue
      $g=Get-CimInstance -ClassName Win32_PerfFormattedData_GPUPerformanceCounters_GPUProcessMemory -Filter "Name LIKE 'pid_${gpu}_%'" -ErrorAction SilentlyContinue
      [ordered]@{workingMiB=[math]::Round(($p|Measure-Object -Property WorkingSet64 -Sum).Sum/1MB,2)
        privateMiB=[math]::Round(($p|Measure-Object -Property PrivateMemorySize64 -Sum).Sum/1MB,2)
        gpuDedicatedMiB=$(if($g){[math]::Round(($g|Measure-Object -Property DedicatedUsage -Sum).Sum/1MB,2)})
        gpuSharedMiB=$(if($g){[math]::Round(($g|Measure-Object -Property SharedUsage -Sum).Sum/1MB,2)})
      }|ConvertTo-Json -Compress`
    return JSON.parse(
      execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command], {
        encoding: 'utf8',
        timeout: 12000,
        windowsHide: true
      })
    )
  } catch {
    return {}
  }
}
try {
  const page = await browser.newPage({
    viewport: { width, height },
    deviceScaleFactor: dpr,
    reducedMotion: 'reduce',
    offline: true
  })
  page.on('pageerror', (e) => result.issues.push(e.message.slice(0, 360)))
  page.on('console', (m) => {
    if (m.type() === 'error') result.issues.push(m.text().slice(0, 360))
  })
  const cdp = await page.context().newCDPSession(page)
  const host = await browser.newBrowserCDPSession()
  await cdp.send('Performance.enable')
  await page.goto(pathToFileURL('dist/Reticle.html').href + '?qa')
  await page.waitForFunction(() => document.body.dataset.warm)
  await page.waitForTimeout(950)
  const memory = async (key) => {
    await cdp.send('HeapProfiler.collectGarbage')
    const { metrics } = await cdp.send('Performance.getMetrics')
    const heapMiB = +(metrics.find((x) => x.name === 'JSHeapUsedSize').value / 1048576).toFixed(2)
    const app = await page.evaluate(() => {
      const a = window.museumApp,
        r = a.viewer.r
      return {
        textures: r.info.memory.textures,
        geometries: r.info.memory.geometries,
        programs: r.info.programs.length,
        dom: document.getElementsByTagName('*').length,
        glError: r.getContext().getError()
      }
    })
    result.memory[key] = { ...app, heapMiB, ...(await winMemory(host)) }
  }
  result.gpu = await page.evaluate(() => window.museumApp.viewer.info.renderer)
  await memory('gallery')
  const opened = Date.now()
  await page.locator('[data-go="bench"]').click()
  await page.waitForFunction(() => window.museumApp.bench?.stage.frames > 0)
  result.firstOpenMs = Date.now() - opened
  await page.waitForTimeout(600)
  const ob = (k) => page.locator('[data-ob="' + k + '"]')
  const preset = async (name) => {
    await ob('menu').click()
    await page.locator('[data-layout="' + name + '"]').click()
    await page.waitForTimeout(240)
  }
  await ob('adjust').click()
  await ob('plot').click()
  await page.waitForTimeout(340)
  await memory('bench')
  await page.evaluate(() => {
    const b = window.museumApp.bench
    // Each delivered pointer input is timestamped before any workspace code.
    const events = {
      time: 0,
      real: [],
      gpu: [],
      times: [],
      frame: [],
      cpu: [],
      render: [],
      plot: [],
      ui: [],
      intervals: [],
      last: 0,
      queries: [],
      record: false
    }
    window.obMeasure = events
    const gl = window.museumApp.viewer.r.getContext()
    const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2')
    events.hasTimer = !!ext
    events.collect = () => {
      if (!ext) return
      const disjoint = gl.getParameter(ext.GPU_DISJOINT_EXT)
      if (disjoint) events.gpu.length = 0
      while (
        events.queries.length &&
        (disjoint || gl.getQueryParameter(events.queries[0], gl.QUERY_RESULT_AVAILABLE))
      ) {
        const query = events.queries.shift()
        if (!disjoint) events.gpu.push(gl.getQueryParameter(query, gl.QUERY_RESULT) * 1e-6)
        gl.deleteQuery(query)
      }
    }
    window.addEventListener(
      'pointermove',
      (e) => {
        if (!events.record || !e.buttons) return
        events.time = performance.now()
        events.trusted = e.isTrusted
      },
      true
    )
    for (const [obj, method, key] of [
      [b.stage, 'render', 'render'],
      [b.plot, 'draw', 'plot'],
      [b.ui, 'render', 'ui']
    ]) {
      const original = obj[method].bind(obj)
      obj[method] = (...args) => {
        const t = performance.now()
        const out = original(...args)
        if (events.record) events[key].push(performance.now() - t)
        return out
      }
    }
    const draw = b.frame
    b.frame = (timestamp) => {
      if (!events.record) return draw(timestamp)
      events.collect()
      const q = ext && gl.createQuery()
      if (q) gl.beginQuery(ext.TIME_ELAPSED_EXT, q)
      const t = performance.now(),
        input = events.time
      draw(timestamp)
      const end = performance.now()
      if (q) {
        gl.endQuery(ext.TIME_ELAPSED_EXT)
        events.queries.push(q)
      }
      if (events.last) events.intervals.push(timestamp - events.last)
      events.last = timestamp
      events.cpu.push(end - t)
      if (input) {
        events.times.push(end - input)
        if (events.trusted) events.real.push(end - input)
        requestAnimationFrame(() => events.frame.push(performance.now() - input))
        events.time = 0
      }
    }
  })
  const run = async (mode, layout, real = false) => {
    await preset(layout)
    const origin = await page.evaluate(
      ({ mode, layout }) => {
        const b = window.museumApp.bench
        const area = b.plot.canvas.getBoundingClientRect(),
          stage = b.box
        if (mode === 'camera')
          return { x: stage.left + stage.width * 0.64, y: stage.top + stage.height * 0.17 }
        if (mode === 'hardware') {
          const p = b.stage.project(500)
          return { x: stage.left + p.x, y: stage.top + p.y }
        }
        return {
          x: area.left + b.plot.project(layout === 'stop' ? 530 : layout === 'relay' ? 700 : 500),
          y: area.top + area.height * 0.45
        }
      },
      { mode, layout }
    )
    await page.mouse.move(origin.x, origin.y)
    await page.mouse.down()
    const start = await page.evaluate(() => {
      const b = window.museumApp.bench
      return { mode: b.gesture?.mode, passes: b.stage.sensor.passes, frames: b.stage.frames }
    })
    assert.equal(start.mode, mode === 'camera' ? 'rotate' : 'move')
    const amplitude = layout === 'stop' ? 20 : mode === 'camera' ? 57 : 48
    await page.evaluate(
      async ({ origin, amplitude, n, real }) => {
        const b = window.museumApp.bench,
          t = window.obMeasure
        const step = () => new Promise((r) => requestAnimationFrame(r))
        const send = (i) =>
          b.root.dispatchEvent(
            new PointerEvent('pointermove', {
              pointerId: b.gesture.pointer,
              clientX: origin.x + Math.sin(i * 0.12) * amplitude,
              clientY: origin.y,
              buttons: 1,
              bubbles: true
            })
          )
        for (let i = 0; i < 24; i++) {
          send(i)
          await step()
        }
        await step()
        for (const a of Object.values(t)) if (Array.isArray(a)) a.length = 0
        t.last = t.time = 0
        t.record = true
        if (!real)
          for (let i = 0; i < n; i++) {
            send(i)
            await step()
          }
      },
      { origin, amplitude, n: N, real }
    )
    if (real)
      for (let i = 0; i < N; i++) await page.mouse.move(origin.x + amplitude * Math.sin(0.12 * i), origin.y)
    const data = await page.evaluate(async () => {
      const t = window.obMeasure,
        b = window.museumApp.bench
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
      t.record = false
      await new Promise((r) => setTimeout(r, 80))
      t.collect()
      const gl = window.museumApp.viewer.r.getContext()
      for (const q of t.queries) gl.deleteQuery(q)
      t.queries = []
      return { t, metrics: b.stage.metrics, passes: b.stage.sensor.passes, frames: b.stage.frames }
    })
    await page.mouse.up()
    const t = data.t
    result.trials[mode] = {
      layout,
      ...data.metrics,
      draws: data.frames - start.frames,
      sensorPasses: data.passes - start.passes,
      intervalMs: summary(t.intervals),
      cpuMs: summary(t.cpu),
      stageMs: summary(t.render),
      diagramMs: summary(t.plot),
      readoutMs: summary(t.ui),
      gpuTimer: t.hasTimer,
      gpuMs: summary(t.gpu),
      inputToSubmitMs: summary(t.times),
      trustedToSubmitMs: summary(t.real),
      inputToNextRafMs: summary(t.frame)
    }
    console.log(mode, summary(t.intervals), summary(t.cpu), summary(t.times), summary(t.gpu))
    await page.waitForTimeout(230)
  }
  await run('single', 'single')
  await run('relay', 'relay')
  await run('iris', 'stop')
  await run('camera', 'stop')
  await run('hardware', 'single', true)
  await preset('stop')
  await memory('warm')
  const count = () => page.evaluate(() => window.museumApp.bench.stage.frames)
  const paused = await count()
  await page.waitForTimeout(1500)
  result.framesWhileIdle = (await count()) - paused
  for (let i = 0; i < 12; i++) {
    await ob('back').click()
    await page.locator('[data-go="bench"]').click()
    await preset(['single', 'empty', 'relay', 'stop'][i % 4])
  }
  await memory('after12')
  await ob('back').click()
  await page.waitForTimeout(800)
  await memory('returned')
  mkdirSync('test-results', { recursive: true })
  writeFileSync(
    process.env.BENCH_RESULTS || 'test-results/bench-performance.json',
    JSON.stringify(result, null, 2) + '\n'
  )
  console.log(result.gpu, result.memory, result.issues)
  assert.deepEqual(result.issues, [])
  assert.equal(result.framesWhileIdle, 0)
  for (const m of Object.values(result.memory)) assert.equal(m.glError, 0)
} finally {
  await browser.close()
}
