import mark from '../../brand/reticle-mark.svg?url'
import { glyph } from '../bench/panel'
import { desktop } from '../desktop'
import { media } from './lab'
import type { Medium, Laboratory } from './lab'

const art: Record<string, string> = {
  water:
    '<path d="M12 2c-2.2 3.9-7 8.8-7 13a7 7 0 0 0 14 0c0-4.2-4.8-9.1-7-13Z"/><path d="M8 14a4 4 0 0 0 3.5 4.5"/>',
  air: '<path d="M2 8h10a3 3 0 1 0-3-3M2 12h17a2.8 2.8 0 1 0-2-4.8M4 16h9a3 3 0 1 1-3 3"/>',
  gel: '<path d="M4 5.8 10.5 2.6c1-.5 2-.5 3 0L20 5.8c1 .5 1.5 1.3 1.5 2.6v7.2c0 1.3-.5 2.1-1.5 2.6l-6.5 3.2c-1 .5-2 .5-3 0L4 18.2c-1-.5-1.5-1.3-1.5-2.6V8.4c0-1.3.5-2.1 1.5-2.6Z"/><path d="m3 7 8 3.7c.7.3 1.3.3 2 0L21 7m-9 4v10M6 11v3"/>',
  start: '<path fill="currentColor" stroke="none" d="M6 3v18l15-9Z"/>',
  pause: '<path stroke-width="3.6" d="M8 5v14M16 5v14"/>',
  step: '<path d="m5 5 10 7-10 7ZM19 5v14"/>',
  reset: '<path d="M4 10a8.4 8.4 0 1 1 .6 6.6M4 4v6h6"/>',
  tune: '<path d="M3 6h6m4 0h8M3 12h11m4 0h3M3 18h3m4 0h11"/><circle cx="11" cy="6" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="8" cy="18" r="2"/>',
  trace: '<path d="M2 12h5l3-8 4 16 3-8h5"/>',
  check: '<path d="m5 12 4.5 5L19 7"/>',
  clean:
    '<path d="M2 12c2.6-4.5 6.1-7 10-7s7.4 2.5 10 7c-2.6 4.5-6.1 7-10 7S4.6 16.5 2 12Z"/><circle cx="12" cy="12" r="3.25"/>',
  probe:
    '<circle cx="12" cy="12" r="7.2"/><path d="M12 2v5m0 10v5M2 12h5m10 0h5"/><circle cx="12" cy="12" r=".8" fill="currentColor"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  adjust: '<path d="m6 13-3-3 3-3M3 10h15M18 13l3 3-3 3M21 16H6"/>'
}
export function pic(id: string, size = 18) {
  return art[id]
    ? `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${art[id]}</svg>`
    : glyph(id, size)
}
const button = (id: string, name: string, icon = id) =>
  `<button type="button" data-ml="${id}" aria-label="${name}" title="${name}">${pic(icon)}</button>`
export const titles = {
  water: [
    '水',
    'WATER',
    '水面波纹',
    '点击水面投下一滴水，按住拖动划出波纹。',
    '最大位移',
    'mm',
    '浅水波速',
    'm/s',
    '线性浅水波',
    '波遇到槽壁会反射。打开双缝挡板，观察两组波纹穿过窄缝后如何叠加。'
  ],
  tank: [
    '水',
    'WATER',
    '流体水箱',
    '在水中按住拖动，或点「溃坝」释放左侧水柱。',
    '最高水点',
    'cm',
    '平均流速',
    'm/s',
    '二维粒子流体 · PBF',
    '拖动时金色圆环会推开周围的水。晃动采用随容器移动的参考系，改变装水量会重新布置粒子。'
  ],
  air: [
    '空气',
    'AIR',
    '风洞绕流',
    '在气流中划出金色烟迹，拖动障碍物改变绕流。',
    '峰值流速',
    'm/s',
    '下游轴向速度',
    'm/s',
    '二维不可压流',
    '烟线显示空气的运动。拖动障碍物，或切换涡量视图观察尾流的旋转方向。'
  ],
  gel: [
    '果冻',
    'GEL',
    '弹性形变',
    '点按轻戳果冻，或拖动提起再松手看它回弹。',
    '均方根应变',
    '%',
    '最高点',
    'cm',
    '三维软体 · XPBD',
    '打开节点骨架，观察按压时内部结构的变化。降低阻尼可延长回弹。'
  ]
} as const
type Dial = [string, string, number, number, number, string, number]
export const dials: Record<Medium, Dial[]> = {
  water: [
    ['depth', '静水深度', 12, 60, 1, 'mm', 0],
    ['strength', '扰动强度', 5, 100, 1, '%', 0],
    ['frequency', '滴落频率', 0.5, 9, 0.1, 'Hz', 1],
    ['decay', '衰减系数', 0.2, 5, 0.05, 's⁻¹', 2]
  ],
  tank: [
    ['fill', '装水量', 15, 60, 1, '%', 0],
    ['viscosity', '黏滞强度', 0, 100, 1, '%', 0],
    ['gravity', '重力加速度', 1, 20, 0.01, 'm/s²', 2]
  ],
  air: [
    ['speed', '入口风速', 0.1, 1.2, 0.01, 'm/s', 2],
    ['diameter', '圆柱直径', 10, 29, 1, 'cm', 0],
    ['angle', '翼型倾角', -22, 22, 1, '°', 0]
  ],
  gel: [
    ['firmness', '硬度', 1, 100, 1, '%', 0],
    ['damping', '内部阻尼', 0.5, 24, 0.5, 's⁻¹', 1],
    ['gravity', '重力加速度', 1, 20, 0.01, 'm/s²', 2]
  ]
}
export function layout() {
  return `<div class="ob-top">
    <div class="wordmark"><img class="brand-mark" src="${mark}" width="34" height="34" alt=""><span>Reticle</span><i></i><b>分划</b></div>
    <div class="ob-switch">
      <button data-ml="back" aria-label="标本展馆" title="返回标本展馆 (M)">${pic('gallery')}<span>标本展馆</span></button>
      <button data-ml="bench" aria-label="光学实验台" title="光学实验台 (B)">${pic('bench', 20)}<span>光学实验台</span></button>
      <div aria-current="page">${pic('matter', 20)}<span>物态仿真</span></div>
    </div>
    <div class="ob-end">
      ${button('clean', '沉浸观察 (I)')}
      ${desktop ? button('save', '保存 PNG 截图 (Ctrl + S)') + button('full', '切换全屏 (F11)') : ''}
      ${button('help', '仿真使用说明 (?)')}
    </div>
  </div>
  <div class="ml-view">
    <div class="ml-stage" tabindex="0" role="region" aria-label="三维仿真区，左键施力，右键转动视角，滚轮缩放"></div>
    <div class="ml-head">
      <div class="ob-overline"><b></b><i></i>MATTER LAB</div>
      <h1></h1><p></p>
    </div>
    <div class="ml-monitor" aria-hidden="true" hidden></div>
    <div class="ml-probe" hidden></div>
    <div class="ml-angles">${button('probe', '悬停测量 (P)')}<i></i>${button('perspective', '透视观察', 'cube')}${button('overhead', '俯视观察', 'top')}<i></i>${button('home', '复位视角 (R)', 'focus')}</div>
    <div class="ml-key" hidden></div>
    <div class="ml-controls">
      ${button('pause', '暂停 (空格)') + button('step', '单步前进 1/60 秒 (.)') + button('reset', '重置当前实验')}
      <i></i><time>0.00 s</time><i></i>
      ${[0.25, 0.5, 1].map((rate) => `<button data-rate="${rate}" title="${rate} 倍速">${rate}×</button>`).join('')}
    </div>
    <div class="ml-hint">右键旋转　·　滚轮缩放</div>
    <button data-ml="leave" title="退出沉浸观察 (I)">${pic('clean', 17)}返回控制台</button>
    <div class="ml-toast" role="status" hidden></div>
  </div>
  <aside class="ml-side" aria-label="仿真控制台">
    <div class="ml-tabs" aria-label="选择实验介质">
      ${media.map((m, i) => `<button data-medium="${m}" aria-label="${titles[m][0]}" title="${titles[m][0]} (${i + 1})">${pic(m, 24)}<span>${titles[m][0]}</span><small>${titles[m][1]}</small></button>`).join('')}
    </div>
    <div class="ml-params"></div>
    <section class="ml-meter">
      <div class="ml-line"><strong>${pic('trace')}实时测量</strong><span class="ml-state"></span></div>
      <div class="ml-output"></div>
      <canvas class="ml-chart" aria-label="最近四秒的仿真测量曲线"></canvas>
      <div class="ml-scale"><span></span><span>最近 4 s</span></div>
    </section>
    <div class="ml-note"><b></b><p></p></div>
  </aside>
  <dialog aria-label="仿真使用说明">
    <div class="ml-line"><strong>${pic('matter')}物态仿真</strong>${button('close', '关闭说明')}</div>
    <p>点击或拖动实验对象。右键拖动或拖动台面外的空白区域旋转视角，滚轮缩放。按 P 打开悬停测量。暂停时可调整参数和施加扰动，单步查看下一帧。</p>
    <h3>水 · 线性浅水波</h3><p>液面由高度场表示。静水深度改变传播速度，挡板和槽壁反射波。测量取全槽最大绝对位移。落滴只施加扰动，不会增加水量。表面反光与聚光对比经过增强，模型省略飞溅、破波和表面张力。</p>
    <h3>水 · 流体水箱</h3><p>在二维剖面中，用粒子与密度约束近似液体运动。画面沿纵深延展以便观察。金环代表外部推动器。装水量控制初始粒子数，黏滞强度是相对参数，最高水点包括飞溅的粒子。容器四周均有限位。</p>
    <h3>空气 · 二维风洞</h3><p>左进右出，障碍物不透流。浅色烟线和粒子是示踪物，金色烟迹来自拖动。下游测点位于通道长的 78% 处、横向居中。按 P 显示金色十字，测点在障碍物内时读数显示「遮挡」。涡量按俯视方向标色。计算简化了黏性和三维湍流。</p>
    <h3>果冻 · 三维弹性体</h3><p>216 个节点通过长度和局部体积约束相连，按压后校正总体积。应变是全部连接的相对长度变化的均方根。硬度是相对控制量。边缘设有限位，外观和参数未经实物材料标定。</p>
    <div class="ml-shortcuts"><span>1 / 2 / 3　切换介质</span><span>空格　暂停或继续</span><span>.　单步前进</span><span>R　复位视角</span><span>P　悬停测量</span><span>I　沉浸观察</span><span>Esc　返回</span></div>
  </dialog>`
}

const choices = (key: string, options: string[][], current: string) =>
  `<div class="ml-choices">${options.map(([k, name]) => `<button data-pick="${key}" data-val="${k}" aria-pressed="${k === current}">${name}</button>`).join('')}</div>`
const check = (name: string, id: string, value: boolean) =>
  `<button data-ml="${id}" aria-pressed="${value}" class="ml-check"><i>${pic('check', 13)}</i>${name}</button>`
export function settings(lab: Laboratory) {
  const { mode: m, air, gel, water } = lab
  const selector =
    m === 'water' || m === 'tank'
      ? choices(
          'basin',
          [
            ['water', '波纹水槽'],
            ['tank', '流体水箱']
          ],
          m
        )
      : ''
  const heading = m === 'water' ? '波源' : m === 'tank' ? '水箱扰动' : m === 'air' ? '障碍物' : '施加外力'
  const controls =
    m === 'water'
      ? choices(
          'source',
          [
            ['manual', '手动'],
            ['pair', '双波源'],
            ['rain', '落雨']
          ],
          water.source
        )
      : m === 'tank'
        ? '<div class="ml-choices ml-forces"><button data-ml="dam">溃坝</button><button data-ml="shake">晃动</button><button data-ml="settle">复平</button></div>'
        : m === 'air'
          ? choices(
              'shape',
              [
                ['circle', '圆柱'],
                ['wing', '翼型'],
                ['none', '无']
              ],
              air.shape
            )
          : `<div class="ml-choices ml-forces"><button data-ml="press">按压</button><button data-ml="push">侧推</button><button data-ml="toss">抛落</button></div>`
  const extra =
    m === 'water'
      ? `${check('双缝挡板', 'baffle', water.baffle)}${check('槽底网格', 'grid', lab.grid)}`
      : m === 'tank'
        ? `${check('持续晃动', 'rocking', lab.tank.rocking)}${check('粒子视图', 'particles', lab.tank.particles)}`
        : m === 'air'
          ? `${check('示踪粒子', 'streams', air.streams)}<button data-ml="gust">施加阵风</button>`
          : check('节点骨架', 'cage', gel.cage)
  const body = lab.body as unknown as Record<string, number>
  const fields = dials[m]
    .map(([key, label, min, max, step, unit, decimals]) => {
      const wing = key === 'diameter' && air.shape === 'wing'
      if ((key === 'angle' && air.shape !== 'wing') || (key === 'diameter' && air.shape === 'none')) return ''
      if (m === 'water' && key === 'frequency' && water.source === 'manual') return ''
      const factor = wing ? 2 : 1
      if (wing) label = '翼型弦长'
      if (key === 'frequency' && water.source === 'pair') label = '波源频率'
      return `<label class="ml-dial"><span>${label}</span><output>${(body[key] * factor).toFixed(decimals)} <small>${unit}</small></output>
      <input type="range" aria-label="${label}" min="${min * factor}" max="${max * factor}" step="${step * factor}" value="${body[key] * factor}" data-dial="${key}" data-factor="${factor}" data-decimals="${decimals}" style="--pos:${(100 * (body[key] - min)) / (max - min)}%"></label>`
    })
    .join('')
  return `${selector}<div class="ml-line"><strong>${pic('tune')}${heading}</strong>${m === 'water' ? '<button data-ml="still">平息水面</button>' : m === 'air' && air.shape !== 'none' ? '<button data-ml="center">障碍复位</button>' : m === 'tank' ? `<small id="ml-count">${lab.tank.count} 粒子</small>` : ''}</div>
    ${controls}<div class="ml-dials">${fields}</div>
    ${
      m === 'air'
        ? choices(
            'view',
            [
              ['smoke', '烟线'],
              ['speed', '流速'],
              ['curl', '涡量']
            ],
            air.view
          )
        : ''
    }
    <div class="ml-checks">${extra}</div>`
}
