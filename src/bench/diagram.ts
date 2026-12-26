import { isLens, rail } from './model'
import type { Setup } from './model'
import type { Reading, Ray, RayPoint } from './optics'
import { marker, probe } from './optics'

const warm = '#f1b964',
  cool = '#75c4ee',
  gold = '#e4c17a',
  muted = '#838c97'
export class Diagram {
  private rays: Ray[] = []
  private mid = 0
  private vertical = 1
  private left = 36
  private scale = 1
  constructor(readonly canvas: HTMLCanvasElement) {}
  position(px: number) {
    return (px - this.left) / this.scale
  }
  project(x: number) {
    return x * this.scale + this.left
  }
  pick(s: Setup, px: number) {
    let dist = 15,
      id = 0
    for (const p of s.elements) {
      const d = Math.abs(this.project(p.x) - px)
      if (d < dist) {
        dist = d
        id = p.id
      }
    }
    return id
  }
  inspect(px: number, py: number) {
    const p = probe(this.rays, this.position(px), (this.mid - py) / this.vertical)
    if (!p) return null
    const screenY = this.mid - p.y * this.vertical
    if (Math.abs(screenY - py) > 17 || screenY < 4 || screenY > this.canvas.clientHeight - 22) return null
    return { ...p, screenY, color: p.band === 'warm' ? warm : cool }
  }
  draw(s: Setup, r: Reading, rays: Ray[]) {
    const canvas = this.canvas,
      g = canvas.getContext('2d')!
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    if (!w || !h) return
    const ratio = Math.min(3, window.devicePixelRatio || 1)
    if (canvas.width !== Math.round(w * ratio)) canvas.width = Math.round(w * ratio)
    if (canvas.height !== Math.round(h * ratio)) canvas.height = Math.round(h * ratio)
    g.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0)
    g.clearRect(0, 0, w, h)
    this.left = w < 620 ? 24 : 40
    this.scale = (w - this.left - (w < 620 ? 24 : 36)) / rail
    const x = (p: number) => this.project(p)
    const top = 6,
      bottom = h - 24,
      mid = (top + bottom) * 0.5,
      sy = (mid - top) / 97
    this.rays = rays
    this.mid = mid
    this.vertical = sy
    const y = (v: number) => mid - v * sy
    const segment = (
      x1: number,
      y1: number,
      x2: number,
      y2: number,
      c: string,
      width = 1,
      dash: number[] = []
    ) => {
      g.lineWidth = width
      g.strokeStyle = c
      g.setLineDash(dash)
      g.beginPath()
      g.moveTo(x1, y1)
      g.lineTo(x2, y2)
      g.stroke()
    }
    function text(value: string, x: number, y: number, color: string, align: CanvasTextAlign = 'center') {
      g.fillStyle = color
      g.textAlign = align
      g.fillText(value, x, y)
    }
    g.font = '11px "Cascadia Mono", Consolas, monospace'
    for (let mm = 0; mm <= 1000; mm += 25) {
      const major = mm % (w < 645 ? 200 : 100) === 0
      const k = Math.round(x(mm)) + 0.5
      if (major || mm % 50 === 0) segment(k, top, k, bottom, major ? '#ffffff15' : '#ffffff08')
      segment(k, bottom + 1, k, bottom + (major ? 5 : 3), major ? '#ffffff41' : '#ffffff20')
      if (major) text(String(mm), k, h - 4, muted)
    }
    for (let mm = -75; mm <= 75; mm += 25) {
      const l = Math.round(y(mm)) + 0.5
      segment(
        x(0),
        l,
        x(rail),
        l,
        mm === 0 ? '#9ab3ca7c' : mm % 50 === 0 ? '#ffffff13' : '#ffffff08',
        1,
        mm === 0 ? [6, 4] : []
      )
      if (w > 520 && mm % 50 === 0) text(mm > 0 ? '+' + mm : String(mm), x(0) - 8, l + 4, muted, 'right')
    }
    segment(x(0), bottom, x(rail), bottom, '#ffffff1e')
    g.save()
    g.beginPath()
    g.rect(x(0) - 8, top - 4, x(rail) - x(0) + 16, bottom - top + 6)
    g.clip()
    const selected = s.elements.find((p) => p.id === s.selected)
    if (selected) {
      g.fillStyle = '#e6bf7911'
      g.fillRect(x(selected.x) - 9, top, 18, bottom - top)
    }
    const line = (a: RayPoint, b: RayPoint, c: string, dash: number[] = []) => {
      const dx = b.x - a.x,
        dy = b.y - a.y
      // Clip in physical space before converting near-infinite endpoints to canvas coordinates.
      let p = 0,
        q = 1
      for (const [v, d, lo, hi] of [
        [a.x, dx, 0, rail],
        [a.y, dy, -101, 101]
      ]) {
        if (!d) {
          if (v < lo || v > hi) return
          continue
        }
        const l = (lo - v) / d,
          h = (hi - v) / d
        p = Math.max(p, Math.min(l, h))
        q = Math.min(q, Math.max(l, h))
      }
      if (q > p) segment(x(a.x + dx * p), y(a.y + dy * p), x(a.x + dx * q), y(a.y + dy * q), c, 1.1, dash)
    }
    for (const ray of rays) {
      if (ray.band === 'axis') continue
      const c = ray.band === 'warm' ? warm : cool
      for (let i = 1; i < ray.points.length; i++) {
        line(
          ray.points[i - 1],
          ray.points[i],
          c + (ray.blocked !== null ? '65' : 'b3'),
          ray.blocked !== null ? [3, 3] : []
        )
      }
      if (ray.blocked !== null) {
        const end = ray.points.at(-1)!
        g.fillStyle = c
        g.beginPath()
        g.arc(x(end.x), y(end.y), 2, 0, 2 * Math.PI)
        g.fill()
      }
      if (ray.extension) line(ray.extension[0], ray.extension[1], c + '82', [5, 4])
    }
    const arrow = (at: number, H: number, color: string, dashed = false) => {
      const u = x(at),
        v = Math.max(top, Math.min(bottom, y(H)))
      if (Math.abs(mid - v) < 1) return
      const dir = Math.sign(H),
        size = Math.min(5, Math.abs(v - mid) * 0.45)
      segment(u, mid, u, v, color, 2, dashed ? [3, 2] : [])
      segment(u - size * 0.75, v + dir * size, u, v, color, 1.8)
      segment(u + size * 0.75, v + dir * size, u, v, color, 1.8)
    }
    if (r.object && r.cone > 0) {
      for (const a of r.intermediates) arrow(a.x, a.m * 0.43 * r.object.height, '#c1e1cfad', true)
      if (r.x !== null && r.m !== null && r.kind !== 'coincident') {
        const color = r.kind === 'virtual' ? '#d4a4ed' : '#98e3c2'
        if (r.x >= 0 && r.x <= rail && !r.focused) {
          segment(x(r.x), top, x(r.x), bottom, color + '75', 1, [2, 4])
        }
        arrow(r.x, r.m * 0.43 * r.object.height, color, r.kind === 'virtual')
      }
    }
    for (const p of s.elements) {
      const u = x(p.x),
        v = p.id === s.selected
      const active = r.pupils.some((item) => item.id === p.id) || p.kind === 'object' || p.kind === 'screen'
      const color = v ? gold : active ? '#bfd3e1' : '#666e79'
      if (isLens(p)) {
        const radius = (p.diameter * sy) / 2
        const a = radius,
          b = Math.min(8, Math.max(3, radius * 0.18)),
          positive = p.kind === 'convex'
        const f = positive ? 1.3 : b,
          k = positive ? b * 1.8 : -b * 0.5
        g.beginPath()
        g.moveTo(u - f, mid - a)
        g.quadraticCurveTo(u - k, mid, u - f, mid + a)
        g.lineTo(u + f, mid + a)
        g.quadraticCurveTo(u + k, mid, u + f, mid - a)
        g.closePath()
        g.fillStyle = v ? '#d6b16a43' : '#4c97c84d'
        g.fill()
        g.setLineDash([])
        g.lineWidth = 1.35
        g.strokeStyle = color
        g.stroke()
        segment(u, mid - a - 5, u, mid + a + 5, color + '77', 1, [2, 2])
        if (active && (v || (r.lenses.length === 1 && r.first === p))) {
          for (const side of [-1, 1]) {
            const focus = p.x + side * p.f
            if (focus < 0 || focus > rail) continue
            g.beginPath()
            g.arc(x(focus), mid, 2.4, 0, 2 * Math.PI)
            g.fillStyle = gold
            g.fill()
            if (s.elements.every((e) => Math.abs(x(e.x) - x(focus)) > 16))
              text(side === 1 ? 'F′' : 'F', x(focus), mid - 8, gold)
          }
        }
      } else if (p.kind === 'iris') {
        for (const k of [-1, 1]) {
          const edge = y((k * p.diameter) / 2)
          segment(u, y(k * 85), u, edge, color, 4)
          segment(u - 4, edge, u + 4, edge, color, 1.5)
        }
      } else if (p.kind === 'object') {
        segment(u, y(-p.height * 0.5), u, y(p.height * 0.5), color, 1)
        arrow(p.x, p.height * 0.43, warm)
        segment(u - 3, y(p.height * marker.up), u + 3, y(p.height * marker.up), cool, 2)
      } else {
        segment(u + 3, y(-59), u + 3, y(59), color + '62', 2)
        segment(u, y(-59), u, y(59), color, 1.6)
      }
      if (v) {
        g.fillStyle = gold
        g.beginPath()
        g.moveTo(u - 5, bottom)
        g.lineTo(u + 5, bottom)
        g.lineTo(u, bottom - 6)
        g.fill()
      }
    }
    g.restore()
  }
}
