// Optional demo capture. This only drives the offline QA build; all frames
// are drawn by the application's own renderer, controls and solvers.
import { chromium } from 'playwright'
import { spawn, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { browserOptions } from './browser.mjs'

const dest = 'artifacts/matter'
mkdirSync(dest, { recursive: true })
// Reuse only the solver frames above the playback controls for the README.
if (process.argv.includes('--grid')) {
  const starts = [0, 165, 348, 565]
  const filter = [
    '[0:v]crop=1184:646:16:208,scale=526:-2:flags=lanczos,setsar=1,split=4[a][b][c][d]',
    ...starts.map(
      (f, i) =>
        `[${'abcd'[i]}]trim=start_frame=${f}:end_frame=${f + 165},setpts=PTS-STARTPTS,fps=18[${'uvwx'[i]}]`
    ),
    '[u][v][w][x]xstack=inputs=4:layout=0_0|w0+4_0|0_h0+4|w0+4_h0+4:fill=0x161f2c:shortest=1[out]'
  ].join(';')
  execFileSync(
    process.env.FFMPEG || 'ffmpeg',
    [
      '-v',
      'error',
      '-nostdin',
      '-y',
      '-threads',
      '3',
      '-i',
      dest + '/Reticle-Matter.mp4',
      '-filter_complex',
      filter,
      '-map',
      '[out]',
      '-an',
      '-c:v',
      'libwebp_anim',
      '-compression_level',
      '4',
      '-quality',
      '82',
      '-loop',
      '0',
      dest + '/motion.webp'
    ],
    { windowsHide: true, stdio: 'inherit' }
  )
  process.exit(0)
}
const browser = await chromium.launch(browserOptions())
const fps = 30
const enc = spawn(
  process.env.FFMPEG || 'ffmpeg',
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
    '16',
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
    '-metadata',
    'title=Reticle · Matter Lab',
    dest + '/Reticle-Matter.mp4'
  ],
  { stdio: ['pipe', 'ignore', 'inherit'], windowsHide: true }
)
let failure
enc.on('error', (e) => (failure = e))
enc.stdin.on('error', (e) => (failure = e))
const result = new Promise((resolve) => enc.on('close', resolve))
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
  // Replace only wall-clock scheduling, keeping all real fixed steps. At
  // 30 fps there are exactly two 1/60 s simulation ticks per captured frame.
  await p.evaluate(() => {
    const a = window.museumApp.matter
    a.stop()
    a.schedule = () => {}
    a.sim.reset()
    a.sync()
  })
  const frames = [
    ['water', 165],
    ['tank', 177],
    ['air', 216],
    ['gel', 195]
  ]
  for (const [scene, count] of frames) {
    for (let f = 0; f < count; f++) {
      if (failure) throw failure
      const point = async (x, y, z) => {
        const pos = await p.evaluate(
          ([x, y, z]) => {
            const a = window.museumApp.matter,
              q = a.stage.project(x, y, z)
            return [q.x + a.bounds.left, q.y + a.bounds.top]
          },
          [x, y, z]
        )
        await p.mouse.move(...pos)
      }
      const ease = (x) => 0.5 - 0.5 * Math.cos(Math.PI * x)
      if (scene === 'air') {
        if (f === 62) {
          await point(-10, 0, 1)
          await p.mouse.down()
        }
        if (f > 62 && f <= 80) {
          const q = ease((f - 62) / 18)
          await point(-10 + 24 * q, 0, 1 + 12 * Math.sin(q * Math.PI))
        }
        if (f === 81) await p.mouse.up()
      } else if (scene === 'gel') {
        if (f === 94) {
          await point(0, 5, 0)
          await p.mouse.down()
        }
        if (f > 94 && f <= 127) {
          const t = ease((f - 94) / 33)
          await point(4.8 * t, 5 + 6.5 * t, 0)
        }
        if (f === 134) await p.mouse.up()
      }
      const errors = await p.evaluate(
        ({ scene, f }) => {
          const app = window.museumApp,
            a = app.matter,
            s = a.sim
          const tap = (q) => document.querySelector(q).click()
          const btn = (id) => tap('[data-ml="' + id + '"]')
          const choose = (id) => tap('[data-val="' + id + '"]')
          const ease = (x) => 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, x)))
          if (f === 0 && scene !== 'water') {
            if (scene === 'tank') choose('tank')
            else tap('[data-medium="' + scene + '"]')
            a.bounds = a.screen.getBoundingClientRect()
            a.stage.render(a.bounds)
          }
          if (scene === 'water') {
            if (f === 0) {
              btn('still')
              choose('pair')
            }
            if (f === 68) btn('baffle')
            s.view.yaw = -14 + 14 * ease((f - 68) / 53)
            s.view.pitch = 43 + 24 * ease((f - 68) / 53)
          } else if (scene === 'tank') {
            if (f === 2) btn('dam')
            if (f === 72) btn('rocking')
            if (f === 120) btn('particles')
            if (f === 153) btn('particles')
          } else if (scene === 'air') {
            if (f === 0) {
              for (let k = 0; k < 86; k++) {
                s.step()
                if (k % 2 === 1) a.stage.render(a.bounds)
              }
            }
            if (f === 130) choose('curl')
            if (f === 173) {
              choose('wing')
              choose('speed')
            }
          } else {
            if (f === 22) btn('press')
            if (f === 57) btn('toss')
            if (f === 152) {
              btn('cage')
              btn('push')
            }
            if (f === 182) btn('cage')
          }
          s.step()
          s.step()
          a.stage.render(a.bounds)
          a.meter.draw(s, true)
          return app.viewer.errors
        },
        { scene, f }
      )
      if (errors.length) throw Error(errors.join('\n'))
      const frame = await p.screenshot({ type: 'jpeg', quality: 95 })
      if (!enc.stdin.write(frame)) await once(enc.stdin, 'drain')
    }
    console.log(scene, count)
  }
  enc.stdin.end()
  if ((await result) !== 0) throw Error('Encoding failed')
} finally {
  if (!enc.stdin.writableEnded) enc.stdin.end()
  await browser.close()
}
