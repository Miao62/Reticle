// Playwright simulates focus on every page. Use a separate headless Chrome
// profile and its private debugging pipe for the real foreground-tab test.
import { chromium } from '@playwright/test'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, rmSync, writeFileSync, mkdirSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, basename, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'
import assert from 'node:assert/strict'
import { browserOptions } from './browser.mjs'

const dist = pathToFileURL('dist/Reticle.html').href + '?qa'
const options = browserOptions()
const temp = realpathSync(tmpdir())
const profile = mkdtempSync(join(temp, 'reticle-visibility-'))
const chrome = spawn(
  options.executablePath ?? chromium.executablePath(),
  [
    '--headless=new',
    '--remote-debugging-pipe',
    '--user-data-dir=' + profile,
    '--no-first-run',
    '--disable-extensions',
    '--no-default-browser-check',
    '--disable-background-networking',
    '--disable-sync',
    '--window-size=900,640',
    '--no-startup-window',
    ...options.args
  ],
  { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'] }
)
const done = once(chrome, 'exit').catch(() => {})
let seq = 0,
  queue = ''
const subscribers = new Map()
chrome.stderr.resume()
chrome.stdio[4].setEncoding('utf8').on('data', (chunk) => {
  queue += chunk
  while (queue.includes('\0')) {
    const idx = queue.indexOf('\0')
    const packet = JSON.parse(queue.slice(0, idx))
    queue = queue.slice(idx + 1)
    const sub = subscribers.get(packet.id)
    if (sub) sub(packet)
  }
})
function send(method, params = {}, sessionId) {
  const id = ++seq
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      subscribers.delete(id)
      reject(Error('Chrome did not answer ' + method))
    }, 12000)
    subscribers.set(id, (packet) => {
      subscribers.delete(id)
      clearTimeout(timer)
      if (packet.error) reject(Error(JSON.stringify(packet.error)))
      else resolve(packet.result)
    })
    chrome.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + '\0')
  })
}
try {
  const { targetId } = await send('Target.createTarget', { url: dist })
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true })
  const evaluate = async (expression) => {
    const answer = await send(
      'Runtime.evaluate',
      { expression, returnByValue: true, awaitPromise: true },
      sessionId
    )
    if (answer.exceptionDetails)
      throw Error(answer.exceptionDetails.exception?.description ?? answer.exceptionDetails.text)
    return answer.result.value
  }
  for (let i = 0; i < 140; i++) {
    if (await evaluate("document.body?.dataset.warm==='true'")) break
    await delay(100)
  }
  const start = await evaluate(`(()=>{
   const app=window.museumApp
   const s=app.state,v=app.viewer
   const frame=v.frame.bind(v)
   const probe=window.probe={changes:[],frames:0,hiddenFrames:0}
   v.frame=(...args)=>{
     if(document.hidden)probe.hiddenFrames++
     probe.frames++
     frame(...args)
   }
   document.addEventListener('visibilitychange',event=>{
     probe.changes.push({time:performance.now(),hidden:document.hidden,frames:probe.frames,revision:s.revision,realEvent:event.isTrusted})
   })
   document.querySelector('[data-go="lighting"][data-val="1"]').click()
   return {gpu:v.info.renderer,visibility:document.visibilityState}
 })()`)
  await delay(180)
  const other = await send('Target.createTarget', {
    url: 'about:blank',
    newWindow: false,
    background: false
  })
  await send('Target.activateTarget', { targetId: other.targetId })
  await delay(670)
  const away = await evaluate('document.visibilityState')
  await send('Target.activateTarget', { targetId })
  await delay(310)
  const probe = await evaluate('window.probe')
  console.log(JSON.stringify({ start, away, probe }))
  assert.equal(start.visibility, 'visible')
  assert.equal(away, 'hidden')
  assert.deepEqual(
    probe.changes.map((v) => v.hidden),
    [true, false]
  )
  const [hide, resume] = probe.changes
  assert.ok(hide.realEvent && resume.realEvent)
  assert.ok(hide.frames > 0 && resume.time - hide.time > 450)
  assert.equal(hide.frames, resume.frames)
  assert.equal(probe.hiddenFrames, 0)
  assert.equal(hide.revision, resume.revision)
  assert.ok(probe.frames > resume.frames)
  // Exercise a running simulation through the same real tab switch.
  await evaluate(`(()=>{
    document.querySelector('[data-go="matter"]').click()
    const m=window.museumApp.matter
    const events=window.matterEvents=[]
    document.addEventListener('visibilitychange', e => events.push({
      hidden:document.hidden, trusted:e.isTrusted, frames:m.stage.frames, time:m.sim.time
    }))
  })()`)
  for (let i = 0; i < 100; i++) {
    if (await evaluate('window.museumApp.matter.sim.time>0.12')) break
    await delay(60)
  }
  await send('Target.activateTarget', { targetId: other.targetId })
  await delay(680)
  assert.equal(await evaluate('document.visibilityState'), 'hidden')
  await send('Target.activateTarget', { targetId })
  await delay(460)
  const matter = await evaluate(`({
    events:window.matterEvents, frames:window.museumApp.matter.stage.frames,
    time:window.museumApp.matter.sim.time
  })`)
  const [off, on] = matter.events
  assert.deepEqual(
    matter.events.map((e) => e.hidden),
    [true, false]
  )
  assert(off.trusted && on.trusted && off.time > 0)
  assert.equal(off.frames, on.frames)
  assert.equal(off.time, on.time)
  assert(matter.frames > on.frames && matter.time > on.time)
  console.log('Matter visibility', JSON.stringify(matter))
  mkdirSync('artifacts', { recursive: true })
  writeFileSync('artifacts/visibility.json', JSON.stringify({ start, away, probe, matter }, null, 2) + '\n')
} finally {
  await send('Browser.close').catch(() => {})
  if (chrome.exitCode === null) {
    const timer = setTimeout(() => chrome.kill(), 4000)
    await done
    clearTimeout(timer)
  }
  // Only the exact, fresh profile made by mkdtemp in the system temp directory.
  if (
    dirname(profile) === temp &&
    basename(profile).startsWith('reticle-visibility-') &&
    realpathSync(profile) === profile
  )
    rmSync(profile, { recursive: true, force: true, maxRetries: 4, retryDelay: 200 })
}
