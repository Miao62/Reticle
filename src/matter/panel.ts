import mark from '../../brand/reticle-mark.svg?url'
import { glyph } from '../bench/panel'
import { desktop } from '../desktop'
import { media } from './lab'
import type { Medium, Laboratory } from './lab'
import { strengths } from './impact'

const art: Record<string, string> = {
  collision:
    '<circle cx="5.3" cy="12" r="4.3"/><circle cx="18.7" cy="12" r="4.3"/><path d="M10 4l2 2 2-2m-4 16 2-2 2 2M3.7 11.3l1-1M17 11.3l1-1"/>',
  ball: '<circle cx="12" cy="15" r="6.6"/><path d="M9 14a3.1 3.1 0 0 1 2.6-2.1M12 2v3M6 3.5v3m12-3v3"/>',
  launch:
    '<path d="M12 1v12m-4-4 4 4 4-4M4 20l4-2m12 2-4-2M3 14l3 .5m15-.5-3 .5"/><circle cx="12" cy="18.5" r="2.5"/>',
  slow: '<path d="M12 2a10 10 0 1 1-9 14M3 11v-.1M5 6l.1-.1"/><path d="M10 8l6 4-6 4Z"/>',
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
    '点按水面造波。选择金属球档位可调整落点，按 F 投球。',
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
    '拖动金环推水。选择金属球档位后，可左右移动落点。',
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
    '拖动提起果冻，或选「击碎」后按 F 投球。',
    '均方根应变',
    '%',
    '最高点',
    'cm',
    '三维软体 · XPBD',
    '调节硬度，观察同一档撞击带来的形变。复原果冻会保留当前参数。'
  ],
  collision: [
    '碰撞',
    'IMPACT',
    '固体碰撞',
    '拖动球体摆位，按 F 发射。切到拉射可瞄准任意方向。',
    '总动能',
    'J',
    '球间碰撞',
    '次',
    '球体 · 滑动与滚动',
    '球面刻线随自转移动。按 P 查看角速度。将摩擦调为零，可观察理想光滑碰撞。'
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
    ['launchSpeed', '投球初速', 0, 3.4, 0.01, 'm/s', 2],
    ['firmness', '硬度', 1, 100, 1, '%', 0],
    ['damping', '内部阻尼', 0.5, 24, 0.5, 's⁻¹', 1],
    ['gravity', '重力加速度', 1, 20, 0.01, 'm/s²', 2]
  ],
  collision: [
    ['speed', '发射速度', 0.15, 2.5, 0.05, 'm/s', 2],
    ['bounce', '恢复系数', 0, 100, 1, '%', 0],
    ['drag', '滑动摩擦系数', 0, 0.36, 0.01, '', 2],
    ['spin', '发射侧旋', -45, 45, 1, 'rad/s', 0]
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
      <div class="edition"><i></i>MATTER LAB <b></b></div>
      <h1></h1><p></p>
      <div class="ml-report" hidden><em></em><span></span></div>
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
    <h3>钢球冲击 · 四档</h3><p>选档后拖动钢球或点击目标调整落点，按 F 或点击「投球」。球径和初速逐档增加。播放倍率由你控制，选「慢镜」可全程用 0.25× 观察。点「收球」可移走钢球，保留水波或碎块。</p>
    <p>水面记录首次入水的速率和动能。波纹水槽在入水时激发环形波，飞沫仅作显示。水箱中的球与水粒子会相互推挤。溃坝时，球可能先落到干燥的箱底，此时读数标为「先触箱底」。</p>
    <p>果冻受撞时先形变。以钢球与接触面的法向接近速度估算冲击能。冲击能达到破裂阈值后，按实际落点、局部拉伸和冲击强度逐次生成裂面。投球初速可以微调，飞行中调整只影响下一球。每块仍可变形和抓取，应变改为统计块内连接。硬度越高，阈值越高。增大重力后，「重击」也可能击碎较软的果冻。点「复原果冻」可保留材料参数并恢复原形。切面和阈值仅供演示。</p>
    <h3>固体碰撞 · 平动与自转</h3><p>选择布局和靶球材质，拖动摆位，按 F 发射主球。切换到「拉射」，按住任意球向出射方向的反向拖动，松开即发射。速度上限取自发射速度。摆位后按 F 会从保存的位置发射主球。拉射和取消操作都保留原摆位。</p>
    <p>球面刻线显示真实转动。按 P 悬停查看角速度。滑动摩擦系数为 μ，滚动阻力系数取 μ/20，球间与边框摩擦系数分别取 μ/2 和 μ。侧旋改变碰撞时的相对滑动。动能包含平动与自转。球间计数不含撞壁。模型约束球心高度，忽略跳球和永久形变。</p>
    <div class="ml-shortcuts"><span>1 / 2 / 3 / 4　切换实验</span><span>F　投球或发射</span><span>空格　暂停或继续</span><span>.　单步前进</span><span>R　复位视角</span><span>P　悬停测量</span><span>I　沉浸观察</span><span>Esc　返回</span></div>
  </dialog>`
}

const choices = (key: string, options: string[][], current: string) =>
  `<div class="ml-choices">${options.map(([k, name]) => `<button data-pick="${key}" data-val="${k}" aria-pressed="${k === current}">${name}</button>`).join('')}</div>`
const check = (name: string, id: string, value: boolean) =>
  `<button data-ml="${id}" aria-pressed="${value}" class="ml-check"><i>${pic('check', 13)}</i>${name}</button>`
export function settings(lab: Laboratory) {
  const { mode: m, air, gel, water, collision: t, ball: b } = lab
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
  const heading =
    m === 'water'
      ? '波源'
      : m === 'tank'
        ? '水箱扰动'
        : m === 'air'
          ? '障碍物'
          : m === 'collision'
            ? '靶球材质'
            : '施加外力'
  const controls =
    m === 'collision'
      ? choices(
          'metal',
          [
            ['steel', '钢'],
            ['brass', '黄铜'],
            ['aluminium', '铝']
          ],
          t.metal
        )
      : m === 'water'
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
    m === 'collision'
      ? check('速度箭头', 'arrows', t.arrows) + check('运动轨迹', 'trails', t.trails)
      : m === 'water'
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
  const slow = `<button class="ml-slow" data-ml="slow" title="全程以 0.25× 播放，再按恢复 1×" aria-pressed="${lab.rate === 0.25}">${pic('slow', 15)}慢镜</button>`
  const projectile = b
    ? `<div class="ml-shot">
    <div class="ml-line"><strong>${pic('ball')}金属球</strong><small id="ml-weight">Ø${Math.round(b.r * 2000)} mm · ${Math.round(b.mass * 1000)} g</small>${slow}</div>
    <div class="ml-line ml-launch-row">
      ${choices(
        'level',
        strengths.map((s, i) => [String(i), m === 'gel' && i === 3 ? '击碎' : s]),
        String(b.level)
      )}
      <button data-ml="fire" class="ml-primary" title="投放钢球 (F)">${pic('launch', 16)}投球</button>
    </div>
  </div>`
    : m === 'collision'
      ? `<div class="ml-shot">
    <div class="ml-line"><strong>${pic('collision')}碰撞布局</strong>${slow}</div>
    ${choices(
      'pattern',
      [
        ['head', '正碰'],
        ['glance', '偏碰'],
        ['chain', '连撞'],
        ['rack', '散射']
      ],
      t.pattern
    )}
    <div class="ml-line ml-launch-row">${choices(
      'tool',
      [
        ['place', '摆位'],
        ['sling', '拉射']
      ],
      t.sling ? 'sling' : 'place'
    )}
      ${t.sling ? '<button data-ml="eight" class="ml-eight" aria-label="彩蛋 · 八号球房" title="八号球房 · 进来打几杆"><span><b>8</b></span></button>' : ''}
      <button data-ml="fire" class="ml-primary" title="从摆位发射主球 (F)">${pic('start', 14)}发射</button>
    </div></div>`
      : ''
  return `${selector}${projectile}<div class="ml-line"><strong>${pic('tune')}${heading}</strong>${m === 'water' ? '<button data-ml="still">平息水面</button>' : m === 'air' && air.shape !== 'none' ? '<button data-ml="center">障碍复位</button>' : m === 'tank' ? `<small id="ml-count">${lab.tank.count} 粒子</small>` : m === 'gel' ? '<button data-ml="restore">复原果冻</button>' : m === 'collision' ? '<button data-ml="arrange">回到摆位</button>' : ''}</div>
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
    <div class="ml-checks">${extra}${b ? '<button data-ml="recall" class="ml-recall">收球</button>' : ''}</div>`
}
