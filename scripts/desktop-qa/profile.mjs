import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { strict as assert } from 'node:assert'
function quantile(a, p) {
  return a.length
    ? +a
        .slice()
        .sort((a, b) => a - b)
        [Math.min(a.length - 1, Math.floor(p * a.length))].toFixed(3)
    : null
}
function stats(a) {
  return { count: a.length, median: quantile(a, 0.5), p95: quantile(a, 0.95), max: quantile(a, 1) }
}
export async function record(browser, p, info) {
  const session = await p.context().newCDPSession(p)
  const host = await browser.newBrowserCDPSession()
  const output = { ...info, memory: {}, drag: {}, timestamp: new Date().toISOString() }
  const shellpid = Number(process.argv[4])
  const memory = async (key) => {
    await session.send('HeapProfiler.collectGarbage')
    const { usedSize } = await session.send('Runtime.getHeapUsage')
    const { processInfo } = await host.send('SystemInfo.getProcessInfo')
    const ids = [
      ...new Set([shellpid, ...processInfo.map((e) => e.id)].filter((n) => Number.isInteger(n) && n > 0))
    ]
    const gpu = processInfo.find((p) => p.type === 'GPU')?.id
    output.memory[key] = { jsHeapMiB: +(usedSize / 1048576).toFixed(3) }
    if (!ids.includes(gpu)) return
    const cmd = `$p=Get-Process -Id ${ids.join(',')} -ErrorAction SilentlyContinue
   $g=Get-CimInstance -ClassName Win32_PerfFormattedData_GPUPerformanceCounters_GPUProcessMemory -Filter "Name LIKE 'pid_${gpu}_%'" -ErrorAction SilentlyContinue
   [ordered]@{privateMiB=[math]::Round(($p|Measure-Object -Property PrivateMemorySize64 -Sum).Sum/1MB,2)
   gpuDedicatedMiB=$(if($g){[math]::Round(($g|Measure-Object -Property DedicatedUsage -Sum).Sum/1MB,2)})
   gpuSharedMiB=$(if($g){[math]::Round(($g|Measure-Object -Property SharedUsage -Sum).Sum/1MB,2)})
   }|ConvertTo-Json -Compress`
    Object.assign(
      output.memory[key],
      JSON.parse(
        execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', cmd], {
          encoding: 'utf8',
          windowsHide: true,
          timeout: 12000
        })
      )
    )
    console.log(key, output.memory[key])
  }
  if (process.argv[3] === 'matter') {
    try {
      await (await import('./matter-profile.mjs')).profileMatter(p, output, memory, stats)
      writeFileSync('artifacts/desktop-qa/matter-perf.json', JSON.stringify(output, null, 2))
    } finally {
      await session.detach()
      await host.detach()
    }
    return
  }
  await memory('gallery')
  const open = p.locator('[data-go="bench"]')
  await p.evaluate(() => {
    const b = document.querySelector('[data-go="bench"]')
    b.addEventListener(
      'click',
      () => {
        const start = performance.now()
        const obs = new MutationObserver(() => {
          if (document.querySelector('#ob-status')?.textContent === '已合焦') {
            obs.disconnect()
            window.openReading = performance.now() - start
          }
        })
        obs.observe(document.querySelector('#museum'), {
          subtree: true,
          childList: true,
          characterData: true
        })
      },
      { once: true, capture: true }
    )
  })
  await open.click()
  await p.waitForFunction(() => window.openReading > 0)
  output.openToReadoutMs = await p.evaluate(() => window.openReading)
  await p.waitForTimeout(1000)
  await memory('bench')
  await p.waitForTimeout(3100)
  await memory('benchIdle')
  await p.locator('[data-ob=labels]').click()
  await p.locator('[data-ob=adjust]').click()
  await p.locator('[data-ob=plot]').click()
  await p.waitForTimeout(450)
  const lens = p.locator('.ob-labels [data-piece="2"]')
  const box = await lens.boundingBox()
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2
  await p.mouse.move(x, y)
  await p.mouse.down()
  await p.mouse.move(x + 20, y, { steps: 12 })
  await p.evaluate(() => {
    const input = document.querySelector('[data-piece="2"] small')
    const q = (window.report = { arrivals: [], durations: [], next: [], inputs: [] })
    let start = 0
    const event = (e) => {
      if (e.isTrusted && e.buttons === 1) {
        start = performance.now()
        q.inputs.push(start)
      }
    }
    const obs = new MutationObserver(() => {
      if (!start) return
      const t = start
      start = 0
      const end = performance.now()
      q.arrivals.push(end)
      q.durations.push(end - t)
      requestAnimationFrame(() => q.next.push(performance.now() - t))
    })
    window.addEventListener('pointermove', event, true)
    obs.observe(input, { subtree: true, childList: true, characterData: true })
    window.stopReporting = () => {
      window.removeEventListener('pointermove', event, true)
      obs.disconnect()
    }
  })
  for (let i = 1; i <= 180; i++) {
    const dx = i <= 60 ? 20 + 1.5 * i : i <= 120 ? 110 - 3 * (i - 60) : -70 + 1.5 * (i - 120)
    await p.mouse.move(x + dx, y + 0.22 * dx)
  }
  await p.waitForTimeout(150)
  const q = await p.evaluate(() => {
    window.stopReporting()
    return window.report
  })
  await p.mouse.up()
  assert(q.arrivals.length >= 120)
  const intervals = q.arrivals.slice(1).map((a, i) => a - q.arrivals[i])
  output.drag = {
    received: q.inputs.length,
    inputIntervalMs: stats(q.inputs.slice(1).map((a, i) => a - q.inputs[i])),
    readoutIntervalMs: stats(intervals),
    trustedPointerToReadoutMs: stats(q.durations),
    trustedPointerToNextRafMs: stats(q.next)
  }
  console.log(output.drag)
  await p.waitForTimeout(750)
  await memory('dragged')
  await p.waitForTimeout(3100)
  await memory('draggedIdle')
  const toGallery = [],
    toBench = []
  const timedSwitch = async (selector) =>
    p.evaluate(
      (selector) =>
        new Promise((done) => {
          const start = performance.now()
          document.querySelector(selector).click()
          requestAnimationFrame(() => requestAnimationFrame(() => done(performance.now() - start)))
        }),
      selector
    )
  for (let i = 0; i < 6; i++) {
    toGallery.push(await timedSwitch('[data-ob="back"]'))
    await p.waitForTimeout(200)
    toBench.push(await timedSwitch('[data-go="bench"]'))
    await p.waitForTimeout(220)
  }
  output.twoRafSwitchMs = { gallery: stats(toGallery), bench: stats(toBench) }
  console.log('Time to second animation frame', output.twoRafSwitchMs)
  await p.waitForTimeout(900)
  await memory('sixRoundtrips')
  await p.locator('[data-ob=back]').click()
  await p.waitForTimeout(1200)
  await memory('returned')
  await p.waitForTimeout(4000)
  await memory('returnedIdle')
  await session.detach()
  await host.detach()
  writeFileSync('artifacts/desktop-qa/native-perf.json', JSON.stringify(output, null, 2))
}
