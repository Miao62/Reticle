// Optional demo capture. This only drives the offline QA build; all frames
// are drawn by the application's own renderer, controls and solvers.
import { chromium } from 'playwright'
import { spawn, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { browserOptions } from './browser.mjs'

const dest = 'artifacts/matter'
const impact = process.argv.includes('--impact')
const video = dest + (impact ? '/Reticle-Impact.mp4' : '/Reticle-Matter.mp4')
const strikes = ['ripple', 'splash', 'indent', 'break', 'glance', 'rack']
const segment = 120
mkdirSync(dest, { recursive: true })
// Reuse only the solver frames above the playback controls for the README.
if (process.argv.includes('--grid')) {
  const starts = impact ? [0, 1, 3, 5].map((i) => i * segment) : [0, 165, 348, 565]
  const length = impact ? segment : 165
  const filter = [
    '[0:v]crop=1184:646:16:' +
      (impact ? 232 : 208) +
      ',scale=526:-2:flags=lanczos,setsar=1,split=4[a][b][c][d]',
    ...starts.map(
      (f, i) =>
        `[${'abcd'[i]}]trim=start_frame=${f}:end_frame=${f + length},setpts=PTS-STARTPTS,fps=${impact ? 24 : 18}[${'uvwx'[i]}]`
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
      video,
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
      dest + (impact ? '/impact.webp' : '/motion.webp')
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
    impact ? 'title=Reticle · Steel ball impact and collisions' : 'title=Reticle · Matter Lab',
    video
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
  // At 30 fps the base demo advances twice per frame. For impacts, the
  // workspace clock applies its normal slow motion to each 1/30 s interval.
  await p.evaluate(() => {
    const a = window.museumApp.matter
    a.stop()
    a.schedule = () => {}
    a.sim.reset()
    a.sync()
  })
  const frames = impact
    ? strikes.map((s) => [s, segment])
    : [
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
        ({ scene, f, impact }) => {
          const app = window.museumApp,
            a = app.matter,
            s = a.sim
          const tap = (q) => document.querySelector(q).click()
          const btn = (id) => tap('[data-ml="' + id + '"]')
          const choose = (id) => tap('[data-val="' + id + '"]')
          const ease = (x) => 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, x)))
          if (impact) {
            const gel = scene === 'break' || scene === 'indent'
            const table = scene === 'glance' || scene === 'rack'
            if (f === 0) {
              if (scene === 'splash') choose('tank')
              else if (gel) tap('[data-medium=gel]')
              else if (table) tap('[data-medium=collision]')
              btn('reset')
              if (scene === 'ripple') {
                btn('still')
                s.view.zoom = 1.075
              }
              if (gel) {
                btn('restore')
                for (let j = 0; j < 40; j++) s.step()
              }
              if (table) {
                choose(scene)
                if (scene === 'glance') btn('overhead')
              } else {
                tap('#matterLab [data-pick=level][data-val="' + (scene === 'indent' ? 2 : 3) + '"]')
                if (scene === 'splash') {
                  s.view.zoom = 0.955
                  s.tank.aim(-0.048)
                }
              }
              a.bounds = a.screen.getBoundingClientRect()
            }
            if (f === 18) btn('fire')
            if (scene === 'break') {
              // Keep the suspended sphere and the engraved plate in the
              // same crop, then move in as the fragments drop.
              s.view.zoom = 0.785 + 0.175 * ease((f - 26) / 42)
              s.view.yaw = 30 - 37 * ease((f - 23) / 94)
            }
            if (scene === 'rack') s.view.pitch = 42 + 20 * ease((f - 40) / 78)
            s.advance(1 / 30)
            a.stage.render(a.bounds)
            a.meter.draw(s, true)
            if (
              f === 96 &&
              ((scene === 'break' && !s.gel.broken) ||
                (table && !s.collision.collisions) ||
                (!table && !s.ball.hit))
            )
              throw Error('Expected an actual impact in ' + scene)
            return app.viewer.errors
          }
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
        { scene, f, impact }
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
