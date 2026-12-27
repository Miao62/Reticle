import { strict as assert } from 'node:assert'

// Instrument only this disposable WebView2 test instance. Observe submission
// of the final quad to the default framebuffer, not just browser callbacks.
// This measures application latency, not scan-out or display response.
export async function profileMatter(p, output, memory, stats) {
  await memory('gallery')
  const cmd = (id) => p.locator('[data-ml="' + id + '"]').click()
  const mode = (id) => p.locator('[data-medium="' + id + '"]').click()
  const wave = () => p.locator('[data-val=water]').click()
  const tank = () => p.locator('[data-val=tank]').click()
  const enter = () => p.locator('[data-go=matter]').click()
  await enter()
  await p.waitForTimeout(900)
  const box = await p.locator('.ml-stage').boundingBox()
  const move = (a, b) => p.mouse.move(box.x + box.width * a, box.y + box.height * b)
  await p.evaluate(() => {
    const gl = document.querySelector('#exhibit').getContext('webgl2')
    const bind = gl.bindFramebuffer,
      draw = gl.drawElements
    let onscreen = true
    const q = (window.mlAudit = { times: [], latency: [], next: [], t: null, active: false })
    const pointer = (e) => {
      if (q.active && e.isTrusted && e.buttons === 1 && q.t === null) q.t = performance.now()
    }
    window.addEventListener('pointermove', pointer, true)
    gl.bindFramebuffer = function (target, id) {
      if (target === gl.FRAMEBUFFER || target === gl.DRAW_FRAMEBUFFER) onscreen = id === null
      return bind.call(this, target, id)
    }
    gl.drawElements = function (...args) {
      const result = draw.apply(this, args)
      if (onscreen && q.active) {
        const now = performance.now()
        q.times.push(now)
        if (q.t !== null) {
          const start = q.t
          q.t = null
          q.latency.push(now - start)
          requestAnimationFrame(() => q.next.push(performance.now() - start))
        }
      }
      return result
    }
    window.undoAudit = () => {
      gl.bindFramebuffer = bind
      gl.drawElements = draw
      window.removeEventListener('pointermove', pointer, true)
    }
  })
  const begin = () =>
    p.evaluate(() => {
      const q = window.mlAudit
      q.active = true
      q.times = []
      q.latency = []
      q.next = []
      q.t = null
    })
  const finish = async () => {
    await p.waitForTimeout(80)
    const q = await p.evaluate(() => {
      window.mlAudit.active = false
      return window.mlAudit
    })
    const intervals = q.times.slice(1).map((v, i) => v - q.times[i])
    return {
      frameMs: stats(intervals),
      inputToSubmitMs: stats(q.latency),
      inputToNextRafMs: stats(q.next),
      fps: +((intervals.length * 1000) / (q.times.at(-1) - q.times[0])).toFixed(2)
    }
  }
  output.scenes = {}
  for (const key of ['water', 'tank', 'air', 'gel']) {
    if (key === 'tank') await tank()
    if (key === 'air' || key === 'gel') await mode(key)
    await p.waitForTimeout(1300)
    await memory(key)
    await p.waitForTimeout(420)
    await begin()
    await p.waitForFunction(() => window.mlAudit.times.length >= 181, null, { timeout: 30000 })
    const playing = await finish()
    await move(key === 'air' ? 0.36 : 0.5, key === 'tank' ? 0.62 : 0.5)
    await p.mouse.down()
    const draggingObject = await p.locator('.ml-stage').getAttribute('data-drag')
    assert.equal(draggingObject, key === 'air' ? 'solid' : key)
    await begin()
    for (let i = 0; i < 120; i++) {
      const a = (i * Math.PI) / 60
      const y = key === 'gel' ? 0.5 - 0.18 * Math.sin(a * 0.5) : key === 'tank' ? 0.62 : 0.5
      await move((key === 'air' ? 0.36 : 0.5) + 0.13 * Math.sin(a), y + 0.052 * Math.sin(2 * a))
    }
    const dragging = await finish()
    await p.mouse.up()
    assert(dragging.inputToSubmitMs.count > 25)
    await cmd('pause')
    await p.waitForTimeout(250)
    await begin()
    await p.waitForTimeout(820)
    const paused = await p.evaluate(() => {
      window.mlAudit.active = false
      return window.mlAudit.times.length
    })
    assert.equal(paused, 0)
    output.scenes[key] = { playing, dragging, paused }
    console.log('Performance', key, JSON.stringify(output.scenes[key]))
    await cmd('pause')
  }
  // Measure first selection through fracture, then a repeat shot with
  // the existing geometry buffers, and the settled fragments.
  const pick = (id) => p.locator('#matterLab [data-pick][data-val="' + id + '"]').click()
  const watch = async (key, n) => {
    await p.waitForFunction((min) => window.mlAudit.times.length >= min, n, { timeout: 45000 })
    output.scenes[key] = await finish()
    console.log('Impact', key, JSON.stringify(output.scenes[key]))
  }
  await cmd('restore')
  await p.waitForTimeout(230)
  await begin()
  await pick('3')
  await cmd('fire')
  await watch('firstBreak', 120)
  assert((await p.locator('.ml-report').innerText()).includes('碎裂'))
  await memory('fragments')
  await cmd('restore')
  await pick('3')
  await p.waitForTimeout(360)
  await begin()
  await cmd('fire')
  await watch('repeatBreak', 120)
  await begin()
  await watch('settledPieces', 180)
  await cmd('restore')
  await pick('3')
  await p.locator('[data-dial=launchSpeed]').press('End')
  await p.waitForTimeout(350)
  await begin()
  await cmd('fire')
  await watch('highEnergyBreak', 150)
  output.highEnergyReport = await p.locator('.ml-report').innerText()
  assert(output.highEnergyReport.includes('碎裂'))
  // Sample the actual seconds displayed by the production executable, from
  // the first animation frame after launch to well beyond the old auto-slow
  // interval. No access to simulator internals or synthetic stepping.
  output.transport = []
  for (const rate of [1, 0.5, 0.25]) {
    await cmd('restore')
    await pick('3')
    await p.locator('[data-rate="' + rate + '"]').click()
    await p.waitForTimeout(310)
    await p.evaluate(() => {
      const button = document.querySelector('[data-ml=fire]')
      button.addEventListener(
        'click',
        () => {
          const time = document.querySelector('.ml-controls time')
          const read = () => parseFloat(time.textContent)
          const samples = []
          const frame = (stamp) => {
            samples.push([stamp, read()])
            const elapsed = stamp - samples[0][0]
            if (elapsed < 2000) return requestAnimationFrame(frame)
            const first = samples[0][1]
            const perFrame = samples.slice(1).map(([ms], i) => ms - samples[i][0])
            const half = samples.find(([ms]) => ms - samples[0][0] >= 1000)
            window.transportResult = {
              frames: samples.length,
              maxFrameMs: Math.max(...perFrame),
              elapsed: elapsed / 1000,
              advanced: read() - first,
              midway: half[1] - first,
              midwayWall: (half[0] - samples[0][0]) / 1000
            }
          }
          requestAnimationFrame(frame)
        },
        { once: true }
      )
      window.transportResult = null
    })
    await cmd('fire')
    await p.waitForFunction(() => !!window.transportResult)
    const t = await p.evaluate(() => window.transportResult)
    assert((await p.locator('.ml-report').innerText()).includes('碎裂'))
    assert.equal(await p.locator('[data-rate][aria-pressed=true]').getAttribute('data-rate'), String(rate))
    // Frames over the explicitly documented 125 ms suspension cap are
    // reported separately. The readout is rounded to centiseconds.
    if (t.maxFrameMs <= 125) {
      assert(Math.abs(t.advanced - rate * t.elapsed) < 0.035, JSON.stringify(t))
      assert(Math.abs(t.midway - rate * t.midwayWall) < 0.035, JSON.stringify(t))
    }
    output.transport.push({ rate, ...t })
    console.log('Transport', rate, JSON.stringify(t))
  }
  await p.locator('[data-rate="1"]').click()
  await mode('water')
  await wave()
  await cmd('still')
  await pick('3')
  await p.waitForTimeout(380)
  await begin()
  await cmd('fire')
  await watch('waveEntry', 120)
  await tank()
  await cmd('reset')
  await pick('3')
  await p.waitForTimeout(380)
  await begin()
  await cmd('fire')
  await watch('tankEntry', 120)
  await mode('collision')
  await cmd('reset')
  await p.waitForTimeout(910)
  await memory('collision')
  await begin()
  await cmd('fire')
  await watch('rack', 180)
  assert(Number(await p.locator('.ml-output b').last().innerText()) > 0)
  await cmd('overhead')
  await pick('head')
  await p.waitForTimeout(350)
  // Locate the primary ball with the real hit test, independent of DPR.
  let ux
  for (let i = 0; i < 34; i++) {
    const x = 0.11 + 0.01 * i
    await move(x, 0.493)
    await p.mouse.down()
    if ((await p.locator('.ml-stage').getAttribute('data-drag')) === 'orb') {
      ux = x
      break
    }
    await p.mouse.up()
  }
  assert(ux !== undefined)
  await begin()
  for (let i = 0; i < 120; i++) {
    const phase = (i * Math.PI) / 60
    await move(ux + 0.07 * (1 - Math.cos(phase)), 0.493 + 0.08 * Math.sin(phase))
  }
  output.scenes.place = await finish()
  await p.mouse.up()
  assert(output.scenes.place.inputToSubmitMs.count > 25)
  await cmd('pause')
  await p.waitForTimeout(210)
  await begin()
  await p.waitForTimeout(820)
  const idle = await p.evaluate(() => {
    window.mlAudit.active = false
    return window.mlAudit.times.length
  })
  assert.equal(idle, 0)
  output.scenes.collisionPausedFrames = idle
  await pick('sling')
  await p.waitForTimeout(160)
  const br = (id) =>
    p
      .locator('[data-br="' + id + '"]')
      .first()
      .click()
  await p.evaluate(() => {
    document.querySelector('[data-ml=eight]').addEventListener(
      'click',
      () => {
        window.startRoom = performance.now()
      },
      { once: true, capture: true }
    )
  })
  await begin()
  await cmd('eight')
  await p.waitForSelector('#eightRoom:not([hidden])[data-phase=aim]')
  await p.waitForFunction(() => window.mlAudit.times.length >= 1)
  output.roomEntryMs = await p.evaluate(() => window.mlAudit.times[0] - window.startRoom)
  await finish()
  await p.waitForTimeout(590)
  await memory('room')
  const f = await p.locator('.br-field').boundingBox()
  const aim = (x, y) => p.mouse.move(f.x + x * f.width, f.y + y * f.height)
  await aim(0.71, 0.46)
  await p.mouse.down()
  await begin()
  for (let i = 0; i < 120; i++) {
    const a = (i * Math.PI) / 60
    await aim(0.72 + 0.12 * Math.sin(a), 0.5 - 0.22 * Math.sin(a))
  }
  output.scenes.aim = await finish()
  await p.mouse.up()
  assert(output.scenes.aim.inputToSubmitMs.count > 20)
  await p.locator('[data-number="1"]').click()
  await p.waitForTimeout(200)
  await begin()
  await br('shoot')
  await p.waitForSelector('#eightRoom[data-phase=moving]')
  await watch('break', 150)
  await p.waitForSelector('#eightRoom[data-phase=aim]')
  await p.waitForTimeout(220)
  await begin()
  await p.waitForTimeout(900)
  const idleRoom = await p.evaluate(() => {
    window.mlAudit.active = false
    return window.mlAudit.times.length
  })
  output.scenes.roomIdleFrames = idleRoom
  assert.equal(idleRoom, 0)
  await br('leave')
  for (let j = 0; j < 6; j++) {
    await cmd('eight')
    await p.waitForTimeout(170)
    await br('leave')
    await p.waitForTimeout(150)
  }
  await memory('afterSevenRoomVisits')
  await cmd('pause')
  await p.evaluate(() => window.undoAudit())
  await cmd('pause')
  for (let i = 0; i < 4; i++) {
    await mode('water')
    await wave()
    await p.waitForTimeout(140)
    await tank()
    await p.waitForTimeout(140)
    await mode('air')
    await p.waitForTimeout(140)
    await mode('gel')
    await p.waitForTimeout(140)
    await mode('collision')
    await p.waitForTimeout(140)
  }
  await memory('pausedAfterFourCycles')
  await cmd('back')
  await p.waitForTimeout(4300)
  await memory('returnedIdle')
  for (let i = 1; i <= 8; i++) {
    await enter()
    await mode(i % 2 === 0 ? 'air' : 'gel')
    await p.waitForTimeout(260)
    await cmd('back')
    await p.waitForTimeout(360)
    if (i === 4 || i === 8) {
      await p.waitForTimeout(3900)
      await memory('returnedAfter' + i)
    }
  }
}
