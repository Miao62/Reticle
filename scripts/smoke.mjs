import { chromium } from '@playwright/test'
import { browserOptions } from './browser.mjs'
import { createServer } from 'node:http'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
const server = createServer((req, res) => {
  const filename = req.url.slice(1)
  if (['three.module.js', 'three.core.js'].includes(filename)) {
    res.setHeader('Content-Type', 'text/javascript')
    res.end(readFileSync('node_modules/three/build/' + filename))
  } else res.end('<!doctype html><html><head><link rel="icon" href="data:,"></head><body></body></html>')
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
let browser
try {
  browser = await chromium.launch(browserOptions())
  const page = await browser.newPage()
  const errors = []
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.goto('http://127.0.0.1:' + server.address().port)
  const result = await page.evaluate(async () => {
    const T = await import('/three.module.js')
    const r = new T.WebGLRenderer({ antialias: false })
    r.setSize(32, 32)
    r.toneMapping = T.NeutralToneMapping
    r.outputColorSpace = T.SRGBColorSpace
    const gl = r.getContext()
    const dbg = gl.getExtension('WEBGL_debug_renderer_info')
    const hdr = new T.WebGLRenderTarget(32, 32, { type: T.HalfFloatType, format: T.RGBAFormat })
    const scene = new T.Scene(),
      cam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 3)
    cam.position.z = 1
    const material = new T.ShaderMaterial({
      glslVersion: T.GLSL3,
      vertexShader: 'void main(){gl_Position=vec4(position,1.);}',
      fragmentShader:
        'layout(location=0) out vec4 pixel;\n#define gl_FragColor pixel\nvoid main(){pixel=vec4(2.,0.25,0.125,1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}'
    })
    const plane = new T.Mesh(new T.PlaneGeometry(2, 2), material)
    scene.add(plane)
    r.setRenderTarget(hdr)
    if (r.extensions.has('KHR_parallel_shader_compile')) await r.compileAsync(scene, cam)
    else r.compile(scene, cam)
    r.render(scene, cam)
    const src = new Uint16Array(4)
    r.readRenderTargetPixels(hdr, 16, 16, 1, 1, src)
    const internal = gl.getFramebufferAttachmentParameter(
      gl.FRAMEBUFFER,
      gl.COLOR_ATTACHMENT0,
      gl.FRAMEBUFFER_ATTACHMENT_RED_SIZE
    )
    r.setRenderTarget(null)
    r.render(scene, cam)
    const pixel = new Uint8Array(4)
    gl.readPixels(16, 16, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
    const data = {
      engine: T.REVISION,
      renderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : 'private',
      webgl: gl.getParameter(gl.VERSION),
      glsl: gl.getParameter(gl.SHADING_LANGUAGE_VERSION),
      extFloat: !!gl.getExtension('EXT_color_buffer_float'),
      redBits: internal,
      hdr: Array.from(src, T.DataUtils.fromHalfFloat),
      neutral: [...pixel],
      glError: gl.getError()
    }
    plane.geometry.dispose()
    material.dispose()
    hdr.dispose()
    r.dispose()
    return data
  })
  const report = JSON.stringify({ browser: browser.version(), ...result, errors }, null, 2)
  console.log(report)
  mkdirSync('artifacts', { recursive: true })
  writeFileSync('artifacts/smoke.json', report + '\n')
  assert.deepEqual(errors, [])
  assert.equal(result.glError, 0)
  assert.match(result.webgl, /WebGL 2/)
  assert.equal(result.redBits, 16)
  assert.deepEqual(result.hdr, [2, 0.25, 0.125, 1])
  assert.ok(
    result.neutral[0] > result.neutral[1] && result.neutral[1] > result.neutral[2] && result.neutral[2] > 0
  )
} finally {
  if (browser) await browser.close()
  server.close()
}
