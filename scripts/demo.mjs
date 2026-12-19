// Render each panel at every frame. The codec comes from the browser. Mux
// those opaque VP8 frames into a single looping animated WebP without a second
// lossy encode or a dependency on an external video encoder.
import { chromium } from 'playwright'
import { browserOptions } from './browser.mjs'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const u24 = (n) => {
  const b = Buffer.alloc(3)
  b.writeUIntLE(n, 0, 3)
  return b
}
function chunk(id, bytes) {
  const h = Buffer.alloc(8)
  h.write(id)
  h.writeUInt32LE(bytes.length, 4)
  return Buffer.concat([h, bytes, Buffer.alloc(bytes.length % 2)])
}
function imagePayload(still) {
  if (still.toString('ascii', 8, 12) !== 'WEBP') throw Error('Canvas must support WebP')
  for (let at = 12; at + 8 < still.length; ) {
    const n = still.readUInt32LE(at + 4)
    if (still.toString('ascii', at, at + 4) === 'VP8 ') return still.subarray(at, at + 8 + n + (n % 2))
    at += 8 + n + (n % 2)
  }
  throw Error('No VP8 bitstream')
}
const w = 360,
  h = 282,
  width = 3 * w,
  frames = 96
const dims = Buffer.concat([u24(width - 1), u24(h - 1)])
const parts = [
  Buffer.from('WEBP'),
  chunk('VP8X', Buffer.concat([Buffer.from([2, 0, 0, 0]), dims])),
  chunk('ANIM', Buffer.from([16, 13, 11, 255, 0, 0]))
]
const frameHeader = Buffer.concat([Buffer.alloc(6), dims, u24(60), Buffer.from([2])])
const browser = await chromium.launch(browserOptions())
try {
  const page = await browser.newPage({
    viewport: { width: w, height: h },
    offline: true,
    deviceScaleFactor: 1,
    reducedMotion: 'reduce'
  })
  await page.goto(pathToFileURL(resolve('dist/Reticle.html')).href + '?qa')
  await page.waitForFunction(() => document.body.dataset.warm === 'true', undefined, { timeout: 90000 })
  for (let t = 0; t < frames; t++) {
    const image = await page.evaluate(
      ({ t, frames, w, h }) => {
        const { viewer: v, state: s } = window.museumApp
        v.clean = true
        const strip = document.createElement('canvas')
        strip.width = w * 3
        strip.height = h
        const ctx = strip.getContext('2d', { alpha: false })
        const a = (Math.PI * 2 * t) / frames
        for (const [col, id] of [0, 9, 13].entries()) {
          s.id = id
          s.dark = s.uv = 0
          s.stageMix = 1
          s.resetLab()
          s.resetPose()
          if (id === 0) {
            s.sweep = 0.3 * Math.sin(a)
            s.zoom = 1.08
          } else if (id === 9) {
            const x = ((8 + 10 * Math.sin(a)) * Math.PI) / 360
            const y = ((-15 + 21 * (1 - Math.cos(a))) * Math.PI) / 360
            s.q.set(
              Math.sin(x) * Math.cos(y),
              Math.cos(x) * Math.sin(y),
              Math.sin(x) * Math.sin(y),
              Math.cos(x) * Math.cos(y)
            )
            s.zoom = 1.04
          } else {
            s.experiment = s.axial = true
            s.resetPose()
            s.gap = 6 + 7 * (1 - Math.cos(a))
            s.coated = true
          }
          s.invalidateScene()
          for (let k = 0; k < 8; k++) v.frame(s, true, false)
          v.show(s)
          ctx.drawImage(v.r.domElement, col * w, 0, w, h)
        }
        const { glError, errors } = v.resources()
        if (glError || errors.length) throw Error('WebGL failure')
        return strip.toDataURL('image/webp', 0.875).split(',')[1]
      },
      { t, frames, w, h }
    )
    parts.push(chunk('ANMF', Buffer.concat([frameHeader, imagePayload(Buffer.from(image, 'base64'))])))
  }
  const output = chunk('RIFF', Buffer.concat(parts))
  const checked = await page.evaluate(async (encoded) => {
    const data = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0))
    const decoder = new ImageDecoder({ type: 'image/webp', data })
    await decoder.tracks.ready
    const track = decoder.tracks.selectedTrack
    let decoded = 0
    for (let i = 0; i < track.frameCount; i++) {
      const f = await decoder.decode({ frameIndex: i })
      if (f.complete && f.image.displayWidth === 1080 && f.image.displayHeight === 282) decoded++
      f.image.close()
    }
    decoder.close()
    return decoded
  }, output.toString('base64'))
  if (checked !== frames) throw Error('Incomplete demo animation')
  mkdirSync('docs/images', { recursive: true })
  writeFileSync('docs/images/tour.webp', output)
  console.log('Decoded', checked, 'frames,', output.length, 'bytes')
} finally {
  await browser.close()
}
