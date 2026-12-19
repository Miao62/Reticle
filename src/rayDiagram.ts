import { lenses, firstLens, paraxial, traceParallel, sag, flipped } from './optics/bench'
import type { State } from './state'

/** A second, independent trace at the d-line for the meridional inset.
 * The focal scale is the same on each axis. Dashed rays are backward extensions. */
export function diagram(s: State) {
  const base = lenses[s.id - firstLens],
    l = s.flipped ? flipped(base) : base
  const { efl, bfl } = paraxial(l)
  const fx = l.d + bfl,
    virtual = efl < 0
  const a = virtual ? fx - 9 : -20,
    b = virtual ? 20 : fx + 10
  const k = Math.min(226 / (b - a), 2.4)
  const x = (z: number) => (120 + (z - (a + b) / 2) * k).toFixed(2)
  const y = (h: number) => (39 - h * k).toFixed(2)
  const xy = (z: number, h: number) => x(z) + ',' + y(h)
  const line = (p: string, extra = '') => `<path d="${p}" ${extra}/>`
  const bounds = []
  for (let i = 0; i <= 48; i++) {
    const h = (i / 24 - 1) * l.radius
    bounds.push(xy(sag(h, l.r1), h))
  }
  for (let i = 48; i >= 0; i--) {
    const h = (i / 24 - 1) * l.radius
    bounds.push(xy(l.d + sag(h, l.r2), h))
  }
  let strokes = ''
  for (const h of [-8, -3, 0, 3, 8]) {
    const hit = traceParallel(l, h)
    if (!hit) continue
    const { x1, x2, h2, slope } = hit
    const end = Math.min(b, x2 + (14 - Math.abs(h2)) / Math.max(0.0001, Math.abs(slope)))
    strokes += line(
      `M${xy(a, h)}L${xy(x1, h)}L${xy(x2, h2)}L${xy(virtual ? end : b, h2 + slope * ((virtual ? end : b) - x2))}`
    )
    if (virtual && h !== 0)
      strokes += line(
        `M${xy(x2, h2)}L${xy(fx, h2 + slope * (fx - x2))}`,
        'stroke-dasharray="2 2" opacity=".65"'
      )
  }
  const sign = efl > 0 ? '+' : ''
  return `<div class="diagram">
    <div><span>平行光 · d 线</span><b>${virtual ? '虚焦点' : '实焦点'} · f ${sign}${efl.toFixed(2)} mm</b></div>
    <svg viewBox="0 0 240 78" role="img" aria-label="平行光从左侧入射，${virtual ? '出射光发散，虚线反向延长至虚焦点' : '出射光会聚于右侧'}">
      <path d="M${bounds.join('L')}Z" stroke="#b3d7e5" stroke-width=".92" fill="#a1d4ef" fill-opacity=".16"/>
      <g fill="none" stroke="#f4ca8f" stroke-width=".88">${strokes}</g>
      <circle cx="${x(fx)}" cy="39" r="2.6" fill="#ffe3b7"/>
      <text x="${x(fx)}" y="29" fill="#efdbbc" text-anchor="middle" font-family="Georgia" font-style="italic" font-size="12">F′</text>
    </svg>
    <div class="bfl">后焦距 ${bfl.toFixed(2)} mm · 平行入射参考</div>
  </div>`
}
