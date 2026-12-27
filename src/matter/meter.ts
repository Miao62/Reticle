import { titles } from './panel'
import type { Laboratory } from './lab'

export class Meter {
  private readonly canvas: HTMLCanvasElement
  private readonly digits: HTMLElement
  private readonly label: HTMLElement
  private readonly time: HTMLElement
  private readonly report: HTMLElement
  private readonly heading: HTMLElement
  private readonly status: HTMLElement
  private readonly note: HTMLElement
  private lastLabel = ''
  private recorded = -1
  private density = 0
  constructor(root: HTMLElement) {
    this.canvas = root.querySelector('.ml-chart')!
    this.digits = root.querySelector('.ml-output')!
    this.label = root.querySelector('.ml-scale span')!
    this.time = root.querySelector('time')!
    this.report = root.querySelector('.ml-report')!
    this.heading = root.querySelector('.ml-head p')!
    this.status = root.querySelector('.ml-state')!
    this.note = root.querySelector('.ml-note')!
  }
  change(sim: Laboratory) {
    const t = titles[sim.mode]
    this.recorded = -1
    this.lastLabel = ''
    this.digits.innerHTML = [4, 6]
      .map((i) => `<div><span>${t[i]}</span><b>—</b><small>${t[i + 1]}</small></div>`)
      .join('')
  }
  private feedback(sim: Laboratory) {
    const b = sim.ball,
      m = sim.mode
    const status = sim.paused ? '已暂停' : sim.rate < 1 ? '慢镜 ' + sim.rate + '×' : '运行中'
    if (this.status.textContent !== status) this.status.textContent = status
    let label = '',
      value = '',
      desc: string = titles[m][3]
    if (m === 'collision') {
      const t = sim.collision,
        e = t.last
      desc = t.sling
        ? '按住任意球，向后拖动蓄力，松开发射。'
        : '拖动金属球摆位，按 F 发射。切到拉射可自选方向。'
      if (t.fired && !t.grip) {
        const p = t.balls[t.launcher]
        const phase =
          p.slip > 0.0001 ? '滑动' : p.speed > 0.0001 ? '滚动' : p.angularSpeed > 0.001 ? '自旋' : '静止'
        desc =
          (t.launcher ? '靶球' : '主球') +
          phase +
          '　' +
          p.speed.toFixed(2) +
          ' m/s　·　' +
          p.angularSpeed.toFixed(1) +
          ' rad/s'
      }
      if (t.grip?.sling) {
        label = '拉射'
        value = Math.hypot(t.grip.u, t.grip.v).toFixed(2) + ' m/s'
      } else if (e) {
        label = e.simultaneous > 1 ? e.simultaneous + ' 处同时碰撞' : '最近碰撞'
        value =
          '总动能 ' +
          e.before.toFixed(3) +
          ' → ' +
          e.after.toFixed(3) +
          ' J　·　' +
          (e.simultaneous > 1 ? '最大冲量 ' : '') +
          e.impulse.toFixed(2) +
          ' N·s'
      } else if (t.fired) {
        label = '已发射'
        value = '转动动能 ' + t.balls.reduce((s, b) => s + b.rotationEnergy, 0).toFixed(3) + ' J'
      } else {
        label = '待发'
        value = '主球 ' + t.balls[0].mass.toFixed(2) + ' kg　·　靶球 ' + t.balls[1].mass.toFixed(2) + ' kg'
      }
    } else if (b?.visible) {
      if (b.aiming) {
        label = '落点定位'
        desc = '拖动钢球或点选落点，按 F 投球。'
        value = '初速 ' + b.initialSpeed.toFixed(2) + ' m/s'
        if (m === 'gel') value += '　·　破裂阈值 ' + sim.gel.threshold.toFixed(2) + ' J'
      } else if (!b.hit) {
        label = '下落中'
        value = b.speed.toFixed(2) + ' m/s'
      } else {
        if (b.baseFirst) label = m === 'gel' ? '落在底座' : '先触箱底'
        else
          label =
            m === 'gel'
              ? sim.gel.broken
                ? `碎裂 · ${sim.gel.fragments!.pieces.length} 块`
                : sim.gel.fracturing
                  ? '受压'
                  : '弹性撞击'
              : '钢球入水'
        value =
          (m === 'gel' ? '法向相对速度 ' : '入射 ') +
          b.entry.toFixed(2) +
          ' m/s　·　' +
          b.energy.toFixed(2) +
          ' J'
      }
    }
    if (m === 'gel' && sim.gel.broken) {
      const peak = (100 * Math.max(...sim.gel.fragments!.pieces.map((q) => q.mass))).toFixed(1)
      desc = '最大碎块占 ' + peak + '% 质量　·　拖动碎片或复原果冻'
      if (!b?.visible) {
        label = `碎裂 · ${sim.gel.fragments!.pieces.length} 块`
        value = '已收球'
      }
    }
    const stamp = label + value + desc
    if (this.lastLabel === stamp) return
    this.lastLabel = stamp
    const broken = m === 'gel' && sim.gel.broken
    this.note.querySelector('b')!.textContent = broken ? '独立碎块 · 位置约束' : titles[m][8]
    this.note.querySelector('p')!.textContent = broken
      ? `最大碎块占 ${(100 * Math.max(...sim.gel.fragments!.pieces.map((q) => q.mass))).toFixed(1)}% 质量。再选一次落点，比较裂面分布。`
      : titles[m][9]
    this.heading.textContent = desc
    this.report.hidden = !label
    this.report.querySelector('em')!.textContent = label
    this.report.querySelector('span')!.textContent = value
  }
  clock(seconds: number) {
    const value = seconds.toFixed(2) + ' s'
    if (this.time.textContent !== value) this.time.textContent = value
  }
  draw(sim: Laboratory, force: boolean) {
    const { trace, mode } = sim
    this.feedback(sim)
    // Only throttle the chart. A paused frame must show its actual time.
    this.clock(sim.time)
    const live = sim.ball?.active || (mode === 'collision' && sim.collision.fired)
    if (!force && this.recorded >= 0 && Math.abs(this.recorded - trace.index) < (live ? 1 : 3)) return
    this.recorded = trace.index
    const { value, second } = sim.read()
    this.digits.querySelector('b')!.textContent = value.toFixed(mode === 'gel' ? 1 : 2)
    const measured = this.digits.querySelector('div:last-child b')!
    measured.textContent = second === null ? '遮挡' : second.toFixed(mode === 'collision' ? 0 : 2)
    measured.classList.toggle('ml-blocked', second === null)
    const canvas = this.canvas
    if (force || !this.density) {
      const dpr = Math.min(devicePixelRatio || 1, 2)
      const w = Math.max(2, Math.round(canvas.clientWidth * dpr)),
        h = Math.max(2, Math.round(canvas.clientHeight * dpr))
      if (canvas.width !== w) canvas.width = w
      if (canvas.height !== h) canvas.height = h
      this.density = dpr
    }
    const ctx = canvas.getContext('2d')!,
      w = canvas.width,
      h = canvas.height
    const color =
      mode === 'water' || mode === 'tank'
        ? '#74d4ed'
        : mode === 'air'
          ? '#9bc4ff'
          : mode === 'collision'
            ? '#edc385'
            : '#ffa47e'
    const values = trace.values,
      n = values.length,
      quantity = Math.min(trace.index, n)
    let peak = 0
    for (let k = 0; k < n; k++) peak = Math.max(peak, values[k])
    const max =
      mode === 'tank'
        ? 46
        : mode === 'water'
          ? Math.max(2, Math.ceil(peak / 2) * 2)
          : mode === 'air' || mode === 'collision'
            ? Math.max(1, Math.ceil(peak * 2) / 2)
            : Math.max(5, Math.ceil(peak / 5) * 5)
    this.label.textContent = titles[mode][4] + '　0–' + max + ' ' + titles[mode][5]
    ctx.clearRect(0, 0, w, h)
    ctx.lineWidth = this.density * 0.85
    ctx.strokeStyle = '#b4cfef19'
    ctx.beginPath()
    for (let i = 1; i < 8; i++) {
      ctx.moveTo((w * i) / 8, 0)
      ctx.lineTo((w * i) / 8, h)
    }
    for (let j = 1; j < 4; j++) {
      ctx.moveTo(0, (h * j) / 4)
      ctx.lineTo(w, (h * j) / 4)
    }
    ctx.stroke()
    if (!quantity) return
    const x = (k: number) => 5 + ((w - 11) * (n - quantity + k)) / (n - 1)
    const y = (k: number) => h - 5 - ((h - 10) * values[(trace.index - quantity + k) % n]) / max
    ctx.beginPath()
    for (let k = 0; k < quantity; k++) ctx.lineTo(x(k), y(k))
    ctx.strokeStyle = color
    ctx.lineWidth = 1.35 * this.density
    ctx.lineJoin = 'round'
    ctx.stroke()
    const silk = ctx.createLinearGradient(0, 0, 0, h)
    silk.addColorStop(0, color + '44')
    silk.addColorStop(1, color + '05')
    ctx.lineTo(x(quantity - 1), h)
    ctx.lineTo(x(0), h)
    ctx.closePath()
    ctx.fillStyle = silk
    ctx.fill()
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(x(quantity - 1), y(quantity - 1), 2.2 * this.density, 0, Math.PI * 2)
    ctx.fill()
  }
}
