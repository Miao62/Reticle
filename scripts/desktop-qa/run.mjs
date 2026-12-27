import { chromium } from '@playwright/test'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import { spawn } from 'node:child_process'
import pngjs from 'pngjs'
import { strict as assert } from 'node:assert'
const path = 'artifacts/desktop-qa/'
mkdirSync(path, { recursive: true })
const issues = [],
  evidence = { issues }
const browser = await chromium.connectOverCDP('http://127.0.0.1:' + parseInt(process.argv[2]))
try {
  const c = browser.contexts()[0]
  let p
  for (let i = 0; i < 150 && !p; i++) {
    p = c.pages().find((q) => q.url().startsWith('https://reticle.invalid'))
    if (!p) await new Promise((r) => setTimeout(r, 100))
  }
  if (!p) throw Error('Window content not loaded')
  p.setDefaultTimeout(12000)
  p.on('pageerror', (e) => issues.push(e.message))
  p.on('request', (r) => {
    if (!r.url().startsWith('https://reticle.invalid/') && !r.url().startsWith('data:'))
      issues.push('nonlocal request')
  })
  p.on('console', (m) => {
    if (m.type() === 'error') issues.push(m.text().slice(0, 200))
  })
  await p.waitForFunction(() => document.body.dataset.warm === 'true', null, { timeout: 70000 })
  await p.waitForTimeout(650)
  evidence.machine = await p.evaluate(() => {
    let gl = document.querySelector('#exhibit').getContext('webgl2')
    return {
      width: innerWidth,
      height: innerHeight,
      dpr: devicePixelRatio,
      agent: navigator.userAgent,
      gpu: gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL),
      exhibits: document.querySelectorAll('nav button').length,
      qa: typeof window.museumApp
    }
  })
  console.log('Native', evidence.machine)
  if (process.argv[3] === 'profile' || process.argv[3] === 'matter') {
    await (await import('./profile.mjs')).record(browser, p, evidence.machine)
    assert.deepEqual(issues, [])
    console.log('Reticle desktop profile passed')
  } else {
    assert.equal(evidence.machine.exhibits, 17)
    assert.equal(evidence.machine.qa, 'undefined')
    const shot = async (name) => {
      await p.waitForTimeout(425)
      await p.screenshot({ path: path + name + '.png', timeout: 16000 })
    }
    const ob = (k) => p.locator('[data-ob="' + k + '"]')
    const preset = async (l) => {
      await ob('menu').click()
      await p.locator('[data-layout="' + l + '"]').click()
      await p.waitForTimeout(370)
    }
    const cls = () => p.locator('#ob-class').innerText()
    async function save(ext) {
      const target = resolve(path, 'test-' + randomUUID() + '.' + ext)
      const helper = spawn(
        process.env.RETICLE_TEST_SHELL,
        ['-NoProfile', '-File', 'scripts/desktop-qa/save.ps1', '-AppId', process.argv[4], '-OutFile', target],
        { windowsHide: true, stdio: ['ignore', 'pipe', 'inherit'] }
      )
      const done = new Promise((r) => helper.once('exit', r))
      const ready = await Promise.race([
        done.then(() => false),
        new Promise((r) =>
          helper.stdout.on('data', (s) => {
            if (s.toString().includes('Ready for capture')) r(true)
          })
        )
      ])
      assert.equal(ready, true)
      if (ext === 'png') await p.keyboard.press('Control+s')
      else await ob('export').click()
      assert.equal(await done, 0)
      return target
    }
    await shot('gallery')
    await p.locator('[data-go=bench]').click()
    await p.waitForFunction(() => document.querySelector('#ob-status')?.textContent === '已合焦')
    assert.equal(await cls(), '实像 · 倒立 · 等大')
    await shot('single')
    await ob('clean').click()
    await p.waitForTimeout(500)
    await shot('immersive')
    await p.keyboard.press('Escape')
    await preset('relay')
    assert.equal(await cls(), '实像 · 正立 · 等大')
    await shot('relay')
    await preset('stop')
    await ob('adjust').click()
    await ob('plot').click()
    await p.waitForTimeout(600)
    assert.equal(await p.locator('[data-value=blur]').innerText(), '15.47 mm')
    await shot('stop')
    await ob('snapshots').click()
    await p.locator('.ob-actions input').fill('实测 · 光阑')
    await ob('store').click()
    await p.locator('.ob-entry').waitFor()
    await shot('snapshots')
    const out = await save('json')
    const data = readFileSync(out, 'utf8')
    const v = JSON.parse(data)
    assert.equal(v.name, '实测 · 光阑')
    assert.equal(v.setup.elements[2].diameter, 58)
    evidence.jsonExport = data.length
    console.log('JSON export', data.length)
    await ob('close').click()
    await preset('empty')
    await ob('snapshots').click()
    const select = p.waitForEvent('filechooser')
    await ob('import').click()
    await (await select).setFiles(out)
    await p.waitForFunction(() => document.querySelector('#ob-status').textContent === '离焦')
    assert.equal(await p.locator('[data-number=diameter]').inputValue(), '58.0')
    evidence.jsonImport = true
    console.log('JSON import OK')
    await ob('focus').click()
    await p.waitForFunction(() => document.querySelector('#ob-status').textContent === '已合焦')
    await preset('single')
    await p.locator('[data-number=distance]').fill('140')
    await p.keyboard.press('Enter')
    await p.waitForTimeout(2200)
    assert.equal(await cls(), '虚像 · 正立 · 放大')
    await shot('virtual')
    await preset('empty')
    const add = async (k) => {
      await p.locator('[data-add="' + k + '"]').click()
      await p.waitForTimeout(110)
    }
    const field = async (k, x) => {
      const input = p.locator('[data-number="' + k + '"]')
      await input.fill(String(x))
      await input.press('Enter')
      await p.waitForTimeout(115)
    }
    await add('object')
    await field('height', 56)
    await p.locator('[data-pattern=bars]').click()
    await add('screen')
    await add('convex')
    await add('concave')
    await field('x', 800)
    await field('f', -300)
    await add('iris')
    await field('x', 650)
    await field('diameter', 52)
    await ob('focus').click()
    await ob('next').click()
    await p.waitForTimeout(2500)
    assert.equal(await cls(), '实像 · 倒立 · 放大')
    assert.equal(await p.locator('[data-value=m]').innerText(), '−1.50')
    assert.equal(await p.locator('#ob-status').innerText(), '已合焦')
    await shot('custom')
    await ob('snapshots').click()
    await p.locator('.ob-actions input').fill('正负镜组 · 倒立放大')
    const custom = await save('json')
    const sample = JSON.parse(readFileSync(custom, 'utf8'))
    assert(Math.abs(sample.setup.elements.at(-1).x - 950) < 1e-6)
    writeFileSync(path + 'positive-negative.json', readFileSync(custom))
    await ob('close').click()
    await preset('empty')
    await ob('snapshots').click()
    const chooser = p.waitForEvent('filechooser')
    await ob('import').click()
    await (await chooser).setFiles(custom)
    await p.waitForFunction(() => document.querySelector('#ob-status').textContent === '已合焦')
    assert.equal(await p.locator('[data-value=m]').innerText(), '−1.50')
    evidence.custom = {
      formed: await cls(),
      objective: 'bars',
      x: sample.setup.elements.at(-1).x,
      m: -1.5,
      roundtrip: true
    }
    console.log('Custom optics assembled and reloaded')
    await ob('full').click()
    await p.waitForSelector('.fullscreen', { timeout: 5000, state: 'attached' })
    await ob('full').click()
    await p.waitForSelector('.fullscreen', { state: 'detached', timeout: 5000 })
    evidence.fullscreen = true
    await preset('relay')
    const file = await save('png')
    const image = pngjs.PNG.sync.read(readFileSync(file))
    evidence.png = [image.width, image.height]
    assert(image.width > 800 && image.height > 500)
    console.log('Screenshot and fullscreen', evidence.png)
    await ob('back').click()
    await p.locator('[data-go=gallery]').click()
    assert.equal(await p.locator('.tiles img').count(), 17)
    await p.locator('.tiles [data-val="9"]').click()
    await p.waitForTimeout(850)
    await p.keyboard.press('b')
    await p.waitForFunction(() => !document.getElementById('opticalBench').hidden)
    assert.equal(await cls(), '实像 · 正立 · 等大')
    await p.keyboard.press('b')
    await p.waitForFunction(() => document.getElementById('opticalBench').hidden)
    evidence.switching = true
    await shot('sapphire')
    evidence.matter=await (await import('./matter.mjs')).exerciseMatter(p,save)
    evidence.glError = await p.evaluate(() =>
      document.querySelector('#exhibit').getContext('webgl2').getError()
    )
    assert.equal(evidence.glError, 0)
    assert.deepEqual(issues, [])
    writeFileSync(path + 'native.json', JSON.stringify(evidence, null, 2))
    console.log('Native pass')
  }
} finally {
  await browser.close()
}
