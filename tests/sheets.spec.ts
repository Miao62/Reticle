import { test, expect } from '@playwright/test'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { PNG } from 'pngjs'
import { catalog } from '../src/catalog'
import type {} from './bench'
import type { State } from '../src/state'

type Shot = Partial<State> & { focus?: [number, number, number] }
type Experiment = { label: string; main: Shot; details: [string, Shot][] }
const pair = (a: number, b: number, normalized = false): Shot => ({
  compare: 'metals',
  metalA: a,
  metalB: b,
  normalized
})
const along: Shot = { experiment: true, axial: true }
const experiments: Experiment[] = [
  {
    label: '光栅衍射 · 1,200 nm',
    main: { sweep: 0.115 },
    details: [
      ['裸硅', { siMode: 1 }],
      ['图案晶圆', { siMode: 0 }],
      ['氧化膜 130 nm', { siMode: 2 }]
    ]
  },
  {
    label: '45° 折射 · USAF 1951',
    main: { zoom: 1.72, focus: [-4, 0.215, 0] },
    details: [
      ['DSP · 双抛', { zoom: 2.6, focus: [-8, 0.215, 0] }],
      ['SSP · 单抛', { zoom: 2.6, focus: [-8, 0.215, 0], ssp: true }]
    ]
  },
  {
    label: 'TiO₂ · 七级阳极氧化',
    main: { steps: true },
    details: [
      ['25 nm', { film: 25 }],
      ['65 nm', { film: 65 }],
      ['125 nm', { film: 125 }]
    ]
  },
  {
    label: '背光 · 薄刃透射',
    main: { backlight: true },
    details: [
      ['关闭背光', {}],
      ['左侧背光', { backlight: true, sweep: -0.88 }],
      ['右侧背光', { backlight: true, sweep: 0.92 }]
    ]
  },
  {
    label: '银锭扫光 · 同形保留工艺',
    main: { sweep: 0.205 },
    details: [
      ['Ag   /   Pt', pair(4, 5)],
      ['Ti   /   316L', pair(2, 7)]
    ]
  },
  {
    label: '素圈掠射 · 仅换光学常数',
    main: { sweep: -0.39 },
    details: [
      ['Ag   /   Pt', pair(4, 5, true)],
      ['Ti   /   316L', pair(2, 7, true)]
    ]
  },
  {
    label: '365 nm 激发 · 694 nm 荧光',
    main: { uv: 1, violet: false },
    details: [
      ['刚玉 · 无色 / 掺铬', { compare: 'corundum' }],
      ['同形 UV 365', { compare: 'corundum', uv: 1 }]
    ]
  },
  {
    label: '各向异性 · 切线转向',
    main: { tangent: true, sweep: 0.13 },
    details: [
      ['平面高光 · 0°', { steelProbe: true, tangent: false }],
      ['平面高光 · 90°', { steelProbe: true, tangent: true }]
    ]
  },
  {
    label: '暗室 · 粉层发光',
    main: { dark: 1, bloom: false },
    details: [
      ['470 nm', { dark: 1, color: 1 }],
      ['530 nm · 12.32 年', { dark: 1, years: 12.32 }],
      ['590 nm', { dark: 1, color: 2 }]
    ]
  },
  {
    label: '铁钛吸收 · 光程差',
    main: { sweep: 0.17 },
    details: [
      ['无色', { blueDepth: 0 }],
      ['浅蓝', { blueDepth: 0.45 }],
      ['浓蓝', { blueDepth: 1.38 }]
    ]
  },
  {
    label: '足金 · 玑镂与滚花',
    main: { sweep: -0.17 },
    details: [
      ['素面', { intaglio: false }],
      ['缎面', { goldRough: 0.4 }],
      ['金 / 银', pair(10, 4, true)]
    ]
  },
  {
    label: '4H-SiC · 透射靶',
    main: { experiment: true },
    details: [
      ['无吸收', { experiment: true, density: 0 }],
      ['示意吸收', { experiment: true, density: 1.3 }]
    ]
  },
  {
    label: 'GaN · 黄带发光',
    main: { uv: 1, violet: false },
    details: [
      ['可见光', { experiment: true }],
      ['365 nm 激发', { uv: 1, violet: false, pl: 0.45 }]
    ]
  },
  {
    label: '双凸镜 · 倒像',
    main: along,
    details: [
      ['6 mm', along],
      ['96 mm', { ...along, gap: 96 }],
      ['分辨率星', { ...along, chart: 1 }]
    ]
  },
  {
    label: '平凸镜 · 镜片翻面',
    main: { ...along, chart: 1 },
    details: [
      ['凸面朝前', along],
      ['平面朝前', { ...along, flipped: true }]
    ]
  },
  {
    label: '双凹镜 · 正立虚像',
    main: along,
    details: [
      ['6 mm', along],
      ['30 mm', { ...along, gap: 30 }],
      ['72 mm', { ...along, gap: 72 }]
    ]
  },
  {
    label: '弯月镜 · 减反射',
    main: { ...along, gap: 12 },
    details: [
      ['未镀膜', {}],
      ['MgF₂', { coated: true }]
    ]
  }
]
const macroNames = [
  '芯片阵列与划片道',
  '三线靶 · 带靶近看',
  '亮切边与沉头孔',
  '抛光面与断口纹理',
  '圆角与锭面交界',
  '缎面与双道亮边',
  '冠部及亭部回光',
  '折弯处拉丝',
  '玻璃端封与粉层',
  '台面与冠部',
  '径向刻纹',
  '含氮晶体',
  '晶片表面',
  '双面凸曲率',
  '平面与弧面',
  '边缘加厚',
  '弯月形轮廓'
]
const macro: Shot[] = [
  { macro: true, zoom: 4.3 },
  { zoom: 2.32, focus: [-8, 0.215, 1.4] },
  { macro: true },
  { macro: true, focus: [-8, 1, 5], zoom: 2.25 },
  { macro: true, zoom: 2.46 },
  { macro: true, zoom: 2.32 },
  { macro: true, zoom: 2.12 },
  { macro: true },
  { macro: true },
  { macro: true },
  { macro: true },
  { macro: true, focus: [35, 0.17, 25], zoom: 2.25 },
  { macro: true, focus: [17, 0.2, 12], zoom: 2.25 },
  ...Array.from({ length: 4 }, () => ({ macro: true, zoom: 2.15 }))
]
const mark = 'data:image/svg+xml;base64,' + readFileSync('brand/reticle-mark.svg').toString('base64')
test('Reticle / six contact sheets for seventeen specimens from the WebGL framebuffer', async ({ page }) => {
  test.setTimeout(process.env.SOFTWARE === '1' ? 1_200_000 : 300_000)
  const browserErrors: string[] = []
  page.on('pageerror', (e) => browserErrors.push(e.message))
  page.on('console', (m) => {
    if (['error', 'warning'].includes(m.type())) browserErrors.push(m.text())
  })
  await page.goto('/bench.html')
  await page.waitForFunction(() => window.lab || window.benchError)
  mkdirSync('artifacts', { recursive: true })
  const spp = 16
  for (const offset of [0, 9])
    for (const [sheet, title] of ['studio', 'macro', 'experiments'].entries()) {
      const key = title + (offset ? '-collection' : '')
      const items = catalog
        .map((o, i) => ({
          id: i,
          name: o.name,
          en: o.en,
          caption: [o.size, macroNames[i], experiments[i].label][sheet],
          main: [{}, macro[i], experiments[i].main][sheet],
          details: sheet === 2 ? experiments[i].details : []
        }))
        .slice(offset, offset + 9)
      const out = await page.evaluate(
        async ({ sheet, items, spp, mark, offset }) => {
          const b = window.lab,
            { s, viewer } = b
          const cw = 744,
            ch = sheet === 2 ? 590 : 504,
            gap = 18,
            margin = 38,
            header = 138,
            cap = 64
          const canvas = document.createElement('canvas')
          const cols = offset ? 4 : 3,
            rows = Math.ceil(items.length / cols)
          canvas.width = margin * 2 + cw * cols + gap * (cols - 1)
          canvas.height = header + (ch + cap) * rows + gap * (rows - 1) + margin
          const ctx = canvas.getContext('2d', { willReadFrequently: true })!
          ctx.fillStyle = '#0b1119'
          ctx.fillRect(0, 0, canvas.width, canvas.height)
          const sans = '"Segoe UI","Microsoft YaHei",sans-serif',
            mono = 'Consolas,"Microsoft YaHei",monospace'
          const gold = '#e0bf8f',
            white = '#f3efe8',
            gray = '#b7b5af'
          function text(
            value: string,
            x: number,
            y: number,
            size: number,
            color = white,
            font = sans,
            alignment: CanvasTextAlign = 'left',
            weight = '400'
          ) {
            ctx.font = weight + ' ' + size + 'px ' + font
            ctx.fillStyle = color
            ctx.textAlign = alignment
            ctx.fillText(value, x, y)
          }
          const head = ['影棚标准展示', '微距与局部细节', '光学实验与同形对照'][sheet]
          const en = ['STUDIO', 'MACRO', 'EXPERIMENTS'][sheet]
          const logo = new Image()
          logo.src = mark
          await logo.decode()
          ctx.drawImage(logo, margin, 36, 64, 64)
          text('Reticle', margin + 83, 78, 28, white, sans, 'left', '600')
          text('分划', margin + 206, 78, 25, gray)
          text('0' + (sheet + (offset ? 4 : 1)) + '   /   06', canvas.width / 2 - 206, 78, 23, gold, mono)
          text(head, canvas.width / 2 - 45, 79, 31)
          text(
            en + '     ·     WEBGL 2     /     NEUTRAL     /     ' + spp + ' SPP',
            canvas.width - margin,
            78,
            21,
            gray,
            mono,
            'right'
          )
          const reports: { id: number; hi: number; lo: number; spp: number }[] = []
          function photograph(id: number, shot: Shot, x: number, y: number, w: number, h: number) {
            const { focus, ...props } = shot
            viewer.resize(s, w, h, 1)
            b.select(id, props, 0)
            if (focus) s.pivot.fromArray(focus)
            s.invalidateScene()
            b.render(spp)
            ctx.drawImage(viewer.r.domElement, x, y, w, h)
            const sample = ctx.getImageData(x, y, w, h).data
            let hi = 0,
              lo = 255
            for (let i = 0; i < sample.length; i += 80) {
              const v = Math.max(sample[i], sample[i + 1], sample[i + 2])
              hi = Math.max(hi, v)
              lo = Math.min(lo, v)
            }
            reports.push({ id, hi, lo, spp: viewer.pipeline.samples })
          }
          for (let i = 0; i < items.length; i++) {
            const o = items[i],
              x = margin + (i % cols) * (cw + gap),
              y = header + Math.floor(i / cols) * (ch + cap + gap)
            const n = o.details.length,
              h = n ? 392 : ch
            photograph(o.id, o.main, x, y, cw, h)
            if (n) {
              const slot = cw / n,
                H = ch - h - 40
              ctx.fillStyle = '#121b25'
              ctx.fillRect(x, y + h, cw, ch - h)
              for (const [j, [label, shot]] of o.details.entries()) {
                photograph(o.id, shot, x + j * slot, y + h + 2, slot, H)
                text(label, x + (j + 0.5) * slot, y + ch - 12, 17, gray, sans, 'center')
              }
            }
            ctx.fillStyle = '#18222c'
            ctx.fillRect(x, y + ch, cw, cap)
            const iy = y + ch + 41
            text(String(o.id + 1).padStart(2, '0'), x + 19, iy, 21, gold, mono)
            text(o.name, x + 66, iy, 24)
            if (!n) text(o.en, x + 82 + o.name.length * 24, iy, 19, gray, 'Georgia,serif', 'left', 'italic')
            text(o.caption, x + cw - 20, iy - 1, 19, n ? gold : gray, n ? sans : mono, 'right')
            await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
          }
          return { url: canvas.toDataURL(), reports, resources: viewer.resources() }
        },
        { sheet, items, spp, mark, offset }
      )
      const bytes = Buffer.from(out.url.split(',')[1], 'base64')
      const image = PNG.sync.read(bytes)
      writeFileSync('artifacts/contact-sheet-' + key + '.png', bytes)
      console.log(key, image.width, image.height, out.reports.length, 'captures')
      expect(out.resources.errors).toEqual([])
      expect(out.resources.glError).toBe(0)
      expect(out.reports.every((a) => a.spp === spp && a.hi - a.lo > 15)).toBe(true)
      expect(new Set(out.reports.map((a) => a.id)).size).toBe(offset ? 8 : 9)
    }
  expect(browserErrors).toEqual([])
})
