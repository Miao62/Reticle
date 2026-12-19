import { test, expect } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import type {} from '../src/main'

test('portrait / measured specimen silhouettes stay clear of the experiment panel', async ({ browser }) => {
  const context = await browser.newContext({
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 2,
    reducedMotion: 'reduce',
    viewport: { width: 390, height: 844 }
  })
  try {
    const page = await context.newPage()
    const warnings: string[] = []
    page.on('pageerror', (e) => warnings.push(e.message))
    page.on('console', (m) => {
      if (['warning', 'error'].includes(m.type())) warnings.push(m.text())
    })
    await page.goto(pathToFileURL('dist/Reticle.html').href + '?qa')
    await page.waitForFunction(() => document.body.dataset.ready === 'true')
    const measurements = []
    for (const [width, height] of [
      [320, 568],
      [375, 667],
      [390, 844],
      [430, 932],
      [768, 1024]
    ]) {
      await page.setViewportSize({ width, height })
      await page.waitForFunction((w) => window.museumApp!.viewer.info.w === w, width)
      const result = await page.evaluate(async () => {
        const { state: s, viewer: v } = window.museumApp!
        const rect = (q: string) => document.querySelector<HTMLElement>(q)!.getBoundingClientRect()
        const measures = []
        for (let id = 0; id < 17; id++) {
          document.querySelector<HTMLButtonElement>('[data-go=select][data-val="' + id + '"]')!.click()
          document.querySelector<HTMLButtonElement>('.special')!.click()
          await new Promise(requestAnimationFrame)
          // Sample the visible surface pass, including the CSG edges rather than
          // a projected proxy box. Pixels are in WebGL lower-left order.
          v.diag = 8
          v.frame(s, false, false)
          const t = v.pipeline.source
          const data = v.pipeline.pixels(v.r, 0, 0, t.width, t.height)
          v.diag = 0
          const rgba = await data
          let first = t.height,
            last = 0,
            count = 0
          for (let i = 1; i < rgba.length; i += 4)
            if (rgba[i] > 0.5) {
              const y = Math.floor(i / 4 / t.width)
              first = Math.min(first, y)
              last = Math.max(last, y)
              count++
            }
          const top = innerHeight * (1 - (last + 1) / t.height),
            bottom = innerHeight * (1 - first / t.height)
          const panel = document.querySelector<HTMLElement>('.experiment')!
          measures.push({
            id,
            name: s.entry.name,
            width: innerWidth,
            height: innerHeight,
            pixels: count,
            gapAbove: Math.floor(top - rect('.identity').bottom),
            gapBelow: Math.floor(rect('.experiment').top - bottom),
            panelScroll: panel.scrollHeight - panel.clientHeight,
            actionsGap: Math.floor(rect('.actions').top - rect('.experiment').bottom),
            overflow: document.documentElement.scrollWidth - innerWidth
          })
        }
        return measures
      })
      measurements.push(...result)
    }
    const collision = measurements.filter(
      (m) =>
        m.pixels < 800 ||
        m.gapAbove < 0 ||
        m.gapBelow < 0 ||
        m.actionsGap < 1 ||
        m.overflow > 0 ||
        m.panelScroll > 1
    )
    mkdirSync('artifacts', { recursive: true })
    writeFileSync(
      'artifacts/portrait.json',
      JSON.stringify({ measurements, collision, warnings }, null, 2) + '\n'
    )
    expect(warnings).toEqual([])
    expect(collision).toEqual([])
  } finally {
    await context.close()
  }
})
