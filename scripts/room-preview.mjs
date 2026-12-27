// All frames come from the offline application. Replace the wall clock
// with a fixed 30 Hz presentation clock, keeping the actual solvers,
// controller and shaders. No source footage or network is needed.
import { chromium } from 'playwright'
import { spawn, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { browserOptions } from './browser.mjs'

const dest = 'artifacts/room'
const ffmpeg = process.env.FFMPEG || 'ffmpeg'
const fps = 30,
  segment = 108
const gelVideo = dest + '/Reticle-Fracture.mp4'
const poolVideo = dest + '/Reticle-Billiards.mp4'
mkdirSync(dest, { recursive: true })
const web = (file, filter, out) =>
  execFileSync(
    ffmpeg,
    [
      '-v',
      'error',
      '-nostdin',
      '-y',
      '-i',
      file,
      '-filter_complex',
      filter,
      '-an',
      '-map',
      '[clip]',
      '-c:v',
      'libwebp_anim',
      '-loop',
      '0',
      '-quality',
      '83',
      '-compression_level',
      '4',
      dest + '/' + out + '.webp'
    ],
    { windowsHide: true }
  )
function clips() {
  const rows = [0, 1, 2].map(
    (i) =>
      '[' +
      'abc'[i] +
      ']trim=start_frame=' +
      i * segment +
      ':end_frame=' +
      (i + 1) * segment +
      ',setpts=PTS-STARTPTS,fps=20[' +
      'xyz'[i] +
      ']'
  )
  web(
    gelVideo,
    '[0:v]crop=752:648:232:230,scale=376:324:flags=lanczos,split=3[a][b][c];' +
      rows.join(';') +
      ';[x][y][z]hstack=inputs=3[clip]',
    'comparison'
  )
  web(
    poolVideo,
    '[0:v]trim=start_frame=0:end_frame=159,setpts=PTS-STARTPTS,fps=20,scale=1120:-2:flags=lanczos[clip]',
    'break'
  )
}
if (process.argv.includes('--clips')) {
  clips()
  process.exit(0)
}
let failure
async function encode(p, file, scenes) {
  const enc = spawn(
    ffmpeg,
    [
      '-v',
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
      '-preset',
      'medium',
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
      file
    ],
    { stdio: ['pipe', 'ignore', 'inherit'], windowsHide: true }
  )
  enc.on('error', (e) => (failure = e))
  enc.stdin.on('error', (e) => (failure = e))
  const done = new Promise((resolve) => enc.on('close', resolve))
  try {
    for (const [scene, count] of scenes) {
      let last
      for (let f = 0; f < count; f++) {
        if (failure) throw failure
        last = await p.evaluate(
          ({ scene, f }) => {
            const app = window.museumApp,
              a = app.matter,
              s = a.sim
            const tap = (q) => document.querySelector(q).click()
            const button = (k) => tap('[data-ml="' + k + '"]')
            const pick = (k) => tap('#matterLab [data-pick][data-val="' + k + '"]')
            const dial = (key, value) => {
              const el = document.querySelector('[data-dial="' + key + '"]')
              el.value = String(value)
              el.dispatchEvent(new Event('input', { bubbles: true }))
            }
            if (scene === 'break' || scene === 'drill') {
              if (!a.room?.active) {
                tap('[data-medium=collision]')
                pick('sling')
                button('eight')
                const r = a.room
                r.pause()
                r.schedule = () => {}
                r.resize()
                r.command('audio')
              }
              const r = a.room,
                g = r.game
              if (!f) {
                r.start(scene === 'drill' ? 'drill' : 'solo')
                if (scene === 'drill' && !r.display.tilted) r.command('camera')
              }
              if (f === 28 || (scene === 'drill' && f === 142)) r.command('shoot')
              r.frame(1000 + (1000 * f) / 30)
              if (scene === 'drill' && f === 256 && g.result !== 'won') throw Error('Missed finish')
              if (scene === 'break' && f === 248 && (g.shots !== 1 || g.phase !== 'aim'))
                throw Error('Incomplete break')
              return [g.phase, g.result, g.shots]
            }
            const spinning = scene.startsWith('spin')
            if (f === 0) {
              tap(spinning ? '[data-medium=collision]' : '[data-medium=gel]')
              button('reset')
              if (spinning) {
                pick('glance')
                pick('steel')
                dial('spin', scene === 'spinLeft' ? -42 : 42)
                s.view.pitch = 61
                s.view.yaw = -6
              } else {
                button('restore')
                for (let i = 0; i < 30; i++) s.step()
                pick('3')
                dial('launchSpeed', scene === 'mild' ? 1.9 : 2.62)
                s.gel.aim(scene === 'edge' ? 0.034 : 0, scene === 'edge' ? 0.033 : 0)
                s.view.zoom = 0.82
                s.view.pitch = 29
              }
              s.rate = 0.25
              a.transport()
              a.bounds = a.screen.getBoundingClientRect()
            }
            if (f === 21) button('fire')
            s.advance(1 / 30)
            a.stage.render(a.bounds)
            a.meter.draw(s, true)
            if (f === 95 && !(spinning ? s.collision.collisions : s.gel.broken)) throw Error('Missing impact')
            return spinning ? s.collision.collisions : s.gel.fragments?.pieces.length
          },
          { scene, f }
        )
        const img = await p.screenshot({ type: 'jpeg', quality: 96 })
        if (!enc.stdin.write(img)) await once(enc.stdin, 'drain')
      }
      console.log(scene, count, last)
    }
  } finally {
    enc.stdin.end()
    if ((await done) !== 0) throw Error('Capture failed')
  }
}
const browser = await chromium.launch(browserOptions())
try {
  const p = await browser.newPage({
    viewport: { width: 1600, height: 1000 },
    offline: true,
    reducedMotion: 'reduce'
  })
  p.on('pageerror', (e) => (failure = e))
  await p.goto(pathToFileURL('dist/Reticle.html').href + '?qa')
  await p.waitForFunction(() => document.body.dataset.warm === 'true')
  await p.locator('[data-go=matter]').click()
  await p.waitForFunction(() => window.museumApp.matter.stage.frames > 1)
  await p.mouse.move(8, 8)
  await p.evaluate(() => {
    const a = window.museumApp.matter
    a.stop()
    a.schedule = () => {}
    a.sim.reset()
    a.sync()
  })
  if (!process.argv.includes('--pool'))
    await encode(
      p,
      gelVideo,
      ['mild', 'center', 'edge', 'spinLeft', 'spinRight'].map((s) => [s, segment])
    )
  if (!process.argv.includes('--gel'))
    await encode(p, poolVideo, [
      ['break', 255],
      ['drill', 278]
    ])
  if (failure) throw failure
} finally {
  await browser.close()
}
if (!process.argv.includes('--gel') && !process.argv.includes('--pool')) clips()
