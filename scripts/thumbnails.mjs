// Rebuild from a current offline build, then rebuild once to embed the thumbnails.
import { chromium } from 'playwright'
import { browserOptions } from './browser.mjs'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
const browser = await chromium.launch(browserOptions())
try {
  const p = await browser.newPage({
    viewport: { width: 350, height: 200 },
    deviceScaleFactor: 1,
    reducedMotion: 'reduce',
    offline: true
  })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  await p.goto(pathToFileURL(resolve('dist/Reticle.html')).href + '?qa')
  await p.waitForFunction(() => document.body.dataset.warm === 'true', undefined, { timeout: 90000 })
  const count = await p.locator('nav button').count()
  if (count !== 17) throw Error('Unexpected collection size')
  mkdirSync('src/thumbs', { recursive: true })
  for (let id = 0; id < count; id++) {
    const data = await p.evaluate((id) => {
      const { viewer: v, state: s } = window.museumApp
      v.clean = true
      s.id = id
      s.dark = 0
      s.uv = 0
      s.stageMix = 1
      s.sweep = 0
      s.resetLab()
      s.resetPose()
      if (id === 2) s.film = 65
      if (id === 8) s.dark = 1
      if (id === 15) {
        s.experiment = true
        s.axial = true
        s.resetPose()
      }
      s.zoom = id === 8 ? 1.03 : id === 0 ? 1.05 : 0.985
      s.invalidateScene()
      for (let i = 0; i < 16; i++) v.frame(s, true, false)
      v.show(s)
      const { glError, errors } = v.resources()
      if (glError || errors.length) throw Error('Graphics failure')
      return v.r.domElement.toDataURL('image/webp', 0.92)
    }, id)
    if (!data.startsWith('data:image/webp;') || errors.length) throw Error('Thumbnail capture failed')
    const image = Buffer.from(data.split(',')[1], 'base64')
    writeFileSync('src/thumbs/' + String(1 + id).padStart(2, '0') + '.webp', image)
    console.log('rendered', id + 1, image.length)
  }
} finally {
  await browser.close()
}
