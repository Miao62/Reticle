import mark from '../brand/reticle-mark.svg?url'
import notices from '../THIRD_PARTY.md?raw'
import { listenNative, desktop } from './desktop'
import { diagram } from './rayDiagram'
import { groups, catalog, crystalIds, lensIds, metalIds, two } from './catalog'
import { spec, rulerLayout } from './optics/constants'
import { icon } from './icons'
import type { State } from './state'
import type { FrameInfo } from './render/renderer'

const $ = (id: string) => document.getElementById(id)!
const svg = (id: string, sz = 18) => icon(id, sz)
const pressed = (b: boolean) => 'aria-pressed="' + String(b) + '"'
const close = (name: string, label = '关闭') =>
  `<button class="close" data-go="${name}" title="${label}" aria-label="${label}">${svg('close', 16)}</button>`
function toggle(name: string, label: string, checked: boolean) {
  return `<button class="switchrow" data-go="${name}" role="switch" aria-checked="${checked}"><span>${label}</span><i aria-hidden="true"></i></button>`
}
function choice(name: string, options: string[], active: number, values?: number[]) {
  return `<div class="seg">${options.map((label, i) => `<button data-go="${name}" data-val="${values?.[i] ?? i}" ${pressed(i === active)}>${label}</button>`).join('')}</div>`
}
function valueText(key: string, value: number) {
  if (key === 'gap') return value.toFixed(1) + ' mm'
  if (key === 'goldRough') return value.toFixed(2)
  if (['blueDepth', 'pl', 'density'].includes(key)) return Math.round(value * 100) + '%'
  if (key === 'years') return value.toFixed(2) + ' 年'
  if (key === 'sweep') return (value > 0 ? '+' : '') + Math.round(value * 100) + '%'
  if (key === 'ev') return (value > 0 ? '+' : '') + value.toFixed(1) + ' EV'
  return Math.round(value) + ' nm'
}
function range(key: string, title: string, x: number, min: number, max: number, step: number) {
  return `<label class="range"><span>${title}<output data-for="${key}">${valueText(key, x)}</output></span><input aria-label="${title}" type="range" min="${min}" max="${max}" step="${step}" value="${x}" data-range="${key}" style="--fill:${(100 * (x - min)) / (max - min)}%"></label>`
}
function line(label: string, value: string) {
  return `<div class="fact"><dt>${label}</dt><dd>${value}</dd></div>`
}
const modeNames = ['影棚', '暗室', 'UV 365']
const lightIcons = ['sun', 'moon', 'uv']
const shortNames = [
  '硅晶圆',
  '蓝宝石衬底',
  '钛合金',
  '黑曜石',
  '银',
  '铂金',
  '红宝石',
  '不锈钢',
  '氚管',
  '蓝宝石',
  '黄金',
  'SiC 衬底',
  'GaN 衬底',
  '双凸',
  '平凸',
  '双凹',
  '正弯月'
]
const thumbs = import.meta.glob('./thumbs/*.webp', {
  eager: true,
  query: '?inline',
  import: 'default'
}) as Record<string, string>
function directory(s: State, filter: number) {
  return `<div class="shade library-bg" data-go="gallery"></div>
  <section class="library" role="dialog" aria-modal="true" aria-label="标本图鉴">
    <div class="lib-head"><div><span>COLLECTION &nbsp; / &nbsp; ${catalog.length}</span><h2>标本图鉴</h2></div>${close('gallery', '关闭图鉴')}</div>
    <div class="categories">${groups.map((g, i) => `<button data-go="filter" data-val="${i}" ${pressed(i === filter)}>${g.label} <small>${g.ids.length}</small></button>`).join('')}</div>
    <div class="tiles">${groups[filter].ids
      .map((i) => {
        const c = catalog[i],
          src = thumbs['./thumbs/' + two(i) + '.webp']
        return `<button data-go="select" data-val="${i}" ${pressed(i === s.id)}>
        <div class="thumbnail">${src ? `<img alt="" src="${src}" />` : svg('sample' + i, 55)}<span>${two(i)}</span></div>
        <div class="caption"><b>${c.name}</b><span>${c.en}</span></div></button>`
      })
      .join('')}</div>
  </section>`
}
function labLens(s: State) {
  return (
    diagram(s) +
    choice('chart', ['字母网格', '分辨率星'], s.chart) +
    range('gap', '靶板间距', s.gap, 0, 100, 0.5) +
    choice('axial', ['斜视', '沿轴看靶'], Number(s.axial)) +
    '<div class="lens-options">' +
    toggle('coat', '单层增透膜', s.coated) +
    ([14, 16].includes(s.id) ? toggle('flip', '翻面', s.flipped) : '') +
    '</div>'
  )
}
const lightMode = (s: State) =>
  s.mode === 1 ? '暗适应模拟 · 2.5 s / +6 EV' : s.mode === 2 ? '紫外激发 · 365 nm' : ''
function labPanel(s: State) {
  const control = range('sweep', '灯箱位置', s.sweep, -1, 1, 0.005)
  const run = `<button class="small-action" data-go="scan">${svg('play', 14)}重放扫光</button>`
  const experiments = [
    () =>
      choice('silicon', ['图案', '裸硅', '氧化膜'], s.siMode) +
      (s.siMode === 2 ? range('oxide', 'SiO₂ 膜厚', s.oxide, 0, 480, 1) : control) +
      `<p>${['移动条灯，观察彩带沿着芯片阵列迁移。', '裸硅保留镜面反射，周期结构产生的彩带消失。', '改变氧化层厚度，观察薄膜干涉色。'][s.siMode]}</p>`,
    () =>
      choice('finish', ['DSP 双抛', 'SSP 单抛'], Number(s.ssp)) +
      `<p>45° 入射时横移 0.1714 mm。切换背面抛光状态，比较三线靶的清晰度。</p><button data-go="target" class="small-action">${svg('macro', 16)}<span>${s.zoom > 1.4 ? '返回整片' : '45° 靶标特写'}</span></button>`,
    () =>
      choice('steps', ['连续膜厚', '七级阶梯'], Number(s.steps)) +
      (s.steps
        ? `<div class="steps">${spec.titanium.steps.map((n) => `<button data-go="oxideStep" data-val="${n}">${n}</button>`).join('')}</div><p>从 25 到 150 nm，七段扇区共用纯钛基底。点击数值查看单一膜厚。</p>`
        : range('film', 'TiO₂ 膜厚', s.film, 0, 160, 1) +
          `<p id="voltage">约 ${(s.film / 2.2).toFixed(1)} V · 按 2.2 nm/V 估算</p>`),
    () =>
      toggle('back', '开启透射背光', s.backlight) +
      control +
      '<p>绕着薄刃转动，比较镜面与贝壳状断口的透光差异。</p>',
    () => control + '<p>沿着银锭肩部移动灯箱，观察黑旗倒影的收缩与展开。</p>' + run,
    () => control + '<p>比较缎面外圈和双道抛光切边的高光宽度。</p>' + run,
    () =>
      choice('lighting', ['影棚', 'UV 365'], s.mode === 2 ? 1 : s.mode === 0 ? 0 : -1, [0, 2]) +
      '<p>365 nm 紫外光会激发 Cr³⁺ 的红色荧光。关闭可见漏光，可单独观察发光。</p>' +
      '<button class="small-action" data-go="corundum">' +
      svg('compare', 16) +
      '同为刚玉</button>',
    () =>
      choice('tangent', ['纵向 0°', '横向 90°'], Number(s.tangent)) +
      control +
      (s.steelProbe
        ? '<p>正对试片左端，用小灯箱分离高光。切换方向，观察光斑长轴。</p>'
        : '<p>保持灯箱和试片不动，切换拉丝方向。试试平面特写。</p>') +
      '<button class="small-action" data-go="steelProbe">' +
      svg('macro', 16) +
      (s.steelProbe ? '返回折弯试片' : '平面高光特写') +
      '</button>',
    () =>
      choice('color', ['绿 530', '蓝 470', '琥珀 590'], s.color) +
      range('years', '衰变时间', s.years, 0, 49.28, 0.01) +
      `<div class="halves">${[0, 12.32, 24.64, 49.28].map((n) => `<button data-go="age" data-val="${n}">${n}</button>`).join('')}</div>
      <p id="power">剩余功率 ${(100 * 2 ** (-s.years / 12.32)).toFixed(1)}% · 发射峰单位 nm</p>` +
      '<div class="tube-toggles">' +
      toggle('equal', '等感知亮度', s.equalY) +
      toggle('bloom', '辉光', s.bloom) +
      '</div>',
    () =>
      choice('bluePreset', ['无色', '浅蓝', '深蓝'], [0, 0.5, 1].indexOf(s.blueDepth), [0, 50, 100]) +
      range('blueDepth', '铁钛相对吸收', s.blueDepth, 0, 1.6, 0.01) +
      '<p>旋转冠部，观察光程如何改变每个刻面的蓝色深浅。</p><button class="small-action" data-go="corundum">' +
      svg('compare', 16) +
      '同为刚玉</button>',
    () =>
      toggle('intaglio', '玑镂纹与印记', s.intaglio) +
      range('goldRough', '章面粗糙度', s.goldRough, 0.06, 0.48, 0.005) +
      control +
      '<p>转动条灯，留意齿边、刻纹和章面上的高光宽度。</p>',
    () =>
      toggle('inspect', '透射靶板', s.inspect) +
      range('density', '相对吸收强度', s.density, 0, 1.5, 0.01) +
      control +
      '<p>前表面反射保持明亮。光穿过晶片，靶板逐渐染上体色。</p>',
    () =>
      choice('lighting', ['影棚', 'UV 365'], s.mode === 2 ? 1 : s.mode === 0 ? 0 : -1, [0, 2]) +
      (s.mode === 2
        ? range('pl', '黄带发光强度', s.pl, 0, 1.5, 0.01) + control
        : toggle('inspect', '透射靶板', s.inspect)) +
      '<p>部分晶体中的缺陷可发出约 2.2 eV 的黄光。相对亮度仅作示意。</p>',
    ...lensIds.map(() => () => labLens(s))
  ]
  return `<section class="panel experiment lab-${s.id}${s.id >= 13 ? ' lens-lab' : s.id === 8 ? ' tube-lab' : s.id === 7 ? ' steel-lab' : ''}" aria-label="专属实验"><div class="panel-title"><span>${svg('prism', 18)}${s.id === 8 ? '半衰期与发射谱' : s.entry.action}</span>${close('experiment', '结束实验')}</div>${experiments[s.id]()}</section>`
}
function comparison(s: State) {
  const key = ['metals', 'corundum', 'plates', 'optics'].indexOf(s.compare)
  const labels = ['五金属', '刚玉', '衬底', '透镜']
  const ids = [metalIds, crystalIds, [11, 12], lensIds][key]
  const prefix = ['metal', 'crystal', '', 'lens'][key]
  const pair = [
    [s.metalA, s.metalB],
    [s.crystalA, s.crystalB],
    [11, 12],
    [s.lensA, s.lensB]
  ][key]
  const label = (id: number) => (id === 1 ? '无色刚玉' : catalog[id].name)
  function selector(i: number) {
    const side = i === 0 ? 'A' : 'B'
    const select = `<select aria-label="${i === 0 ? '左侧' : '右侧'}${key === 0 ? '金属' : labels[key]}" data-select="${prefix + side}">${ids.map((id) => `<option value="${id}" ${id === pair[i] ? 'selected' : ''}>${label(id)}</option>`).join('')}</select>${svg('chevron', 14)}`
    return `<label class="compare-label metal${side}"><span>${side}</span>${key === 2 ? label(pair[i]) : select}</label>`
  }
  return `<div id="splitLine"></div>${selector(0)}${selector(1)}
    <section class="compare-controls mode-${key}">
     ${choice('theme', labels, key)}
     ${key === 0 ? choice('layer', ['保留工艺', '仅光学常数'], Number(s.normalized)) : key === 3 ? choice('chart', ['网格', '星靶'], s.chart) : ''}
     ${close('compare', '退出对照')}
    </section>`
}
function archive(s: State) {
  const row = s.entry
  return `<div class="shade" data-go="archive"></div>
 <aside role="dialog" aria-modal="true" aria-label="材料档案" class="drawer">
  <div class="drawer-top"><span>${svg('book')}材料档案</span>${close('archive', '关闭材料档案')}</div>
  <div class="drawer-scroll">
   <div class="drawer-id">SPECIMEN &nbsp; ${two(s.id)} / ${catalog.length}</div>
   <h2>${row.name}</h2><div class="english">${row.en}</div>
   <p>${row.description}</p><dl>${line('标本尺寸', row.size)}${row.facts.map(([a, b]) => line(a, b)).join('')}</dl>
   <h3>观察方法</h3><p>${row.observe}</p>
   <h3>数据与近似</h3><p class="source">${row.data}</p>
   <details open><summary>显示设置 ${svg('chevron', 16)}</summary>
    <div class="detail-inner">
     ${choice('tone', ['Neutral', 'AgX'], Number(s.agx))}
     ${range('ev', '曝光补偿', s.ev, -2, 2, 0.1)}
     ${toggle('bloom', '辉光', s.bloom)}
     ${choice('quality', ['自动', '节能', '精细'], ['auto', 'eco', 'fine'].indexOf(s.quality))}
     <p class="source">静止时自动累积 16–64 次采样，交互时恢复实时预览。</p>
    </div>
   </details>
   <details class="keys"><summary>操作与快捷键 ${svg('chevron', 16)}</summary>
     <dl>${[
       ['旋转标本', '拖动'],
       ['手动扫光', 'Shift + 拖动'],
       ['微距拾取', '双击 / 双触'],
       ['缩放', '滚轮 / 双指'],
       ['图鉴', 'G'],
       ['全部标本', '← / →'],
       ['前 10 件', '1 – 9 / 0'],
       ['后 8 件', 'Shift + 1 – 8'],
       ...(desktop
         ? [
             ['保存画面', 'Ctrl + S'],
             ['全屏', 'F11']
           ]
         : []),
       ['专属实验', '空格'],
       ['复位', 'R'],
       ['退出', 'Esc']
     ]
       .map(([a, b]) => line(a, b))
       .join('')}</dl>
   </details>
   <details><summary>关于分划与第三方声明 ${svg('chevron', 16)}</summary><p>Reticle · 分划　v1.3.0<br>物质与光的交互式数字博物馆</p><pre class="notices"></pre></details>
   <div class="end-note">Reticle &nbsp; · &nbsp; An Optical Study of Matter</div>
  </div>
 </aside>`
}

export type Action = (name: string, value?: number) => void
export class UI {
  private root = $('hud')
  private state: State
  drawer = false
  gallery = false
  filter = 0
  notice = 0
  private activeElement: HTMLElement | null = null
  private events = new AbortController()
  constructor(s: State, act: Action, stop: () => void) {
    this.state = s
    listenNative((msg) => this.message(msg))
    const options = { signal: this.events.signal }
    this.root.addEventListener(
      'click',
      (event) => {
        const el = (event.target as Element).closest<HTMLElement>('[data-go]')
        if (el) {
          if (event.detail > 0) el.blur()
          act(el.dataset.go!, Number(el.dataset.val || 0))
        }
      },
      options
    )
    this.root.addEventListener(
      'change',
      (e) => {
        const el = e.target as HTMLSelectElement
        if (el.dataset.select) act(el.dataset.select, +el.value)
      },
      options
    )
    this.root.addEventListener(
      'input',
      (e) => {
        const el = e.target as HTMLInputElement
        if (el.dataset.range) act(el.dataset.range === 'sweep' ? 'sweepValue' : el.dataset.range, +el.value)
      },
      options
    )
    this.root.addEventListener('pointerdown', stop, options)
    this.root.addEventListener(
      'wheel',
      (event) => {
        const nav = (event.target as HTMLElement).closest('nav')
        if (nav && nav.scrollWidth > nav.clientWidth && Math.abs(event.deltaY) > Math.abs(event.deltaX)) {
          event.preventDefault()
          nav.scrollLeft += event.deltaY
        }
      },
      { ...options, passive: false }
    )
    this.root.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Tab' && (this.drawer || this.gallery)) {
          const all = Array.from(
            this.root.querySelectorAll<HTMLElement>(
              '.drawer button,.drawer summary,.drawer input,.library button'
            )
          ).filter((n) => n.offsetParent)
          if (e.shiftKey && document.activeElement === all[0]) {
            e.preventDefault()
            all.at(-1)?.focus()
          } else if (!e.shiftKey && document.activeElement === all.at(-1)) {
            e.preventDefault()
            all[0]?.focus()
          }
        }
      },
      options
    )
    this.build()
  }
  dispose() {
    this.events.abort()
    clearTimeout(this.notice)
    this.root.replaceChildren()
  }
  build() {
    const s = this.state,
      row = s.entry
    const prevGallery = this.root.querySelector('.library')
    const galleryOffset = this.root.querySelector('.tiles')?.scrollTop ?? 0
    const drawerOffset = this.root.querySelector('.drawer-scroll')?.scrollTop ?? 0
    const wasOpen = !!this.root.querySelector('.drawer')
    const opens = Array.from(this.root.querySelectorAll<HTMLDetailsElement>('details')).map((n) => n.open)
    const focus = this.root.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null
    const id = focus?.dataset.go,
      val = focus?.dataset.val
    if (this.drawer && !wasOpen) this.activeElement = focus
    const chosen =
      s.id === 0
        ? ['图案化测试晶圆', '裸硅晶圆', '氧化膜晶圆'][s.siMode]
        : s.id === 1
          ? s.ssp
            ? 'C 面单抛基片'
            : 'C 面双抛基片'
          : row.finish
    const buttons = modeNames
      .map(
        (text, i) =>
          `<button data-go="lighting" aria-label="${text}" title="${text}" data-val="${i}" ${pressed(i === s.mode)}>${svg(lightIcons[i], 17)}${text}</button>`
      )
      .join('')
    const nav = catalog
      .map(
        (c, i) =>
          `<button data-go="select" data-val="${i}" aria-label="${two(i)} ${c.name}" ${i === s.id && !s.comparison ? 'aria-current="true"' : ''}><span class="idx">${two(i)}</span>${icon('sample' + i, 31)}<span class="nav-name">${shortNames[i]}</span></button>`
      )
      .join('')
    this.root.className = [
      s.macro ? 'is-macro' : '',
      s.experiment ? 'has-lab' : '',
      s.comparison ? 'comparison' : '',
      s.mode === 1 ? 'is-dark' : ''
    ].join(' ')
    this.root.innerHTML = `
    <div id="surface" ${this.drawer || this.gallery ? 'inert' : ''}>
    <header>
      <button class="wordmark" data-go="reset" aria-label="Reticle · 分划 · 复位" title="复位 (R)"><img class="brand-mark" src="${mark}" width="39" height="39" alt=""><span>Reticle</span><i></i><b>分划</b></button>
      <div class="tools">
        <button class="tool open-bench" data-go="bench" title="光学实验台 (B)" aria-label="光学实验台">${svg('bench',20)}<span>实验台</span></button>
        <button class="tool open-bench open-matter" data-go="matter" title="物态仿真 (M)" aria-label="物态仿真">${svg('matter',20)}<span>物态仿真</span></button>
        <button class="tool browse" data-go="gallery" title="标本图鉴 (G)" aria-label="标本图鉴">${svg('gallery', 18)}<span>图鉴</span></button>
        <div class="lighting" aria-label="光照模式">${buttons}</div>
        <span class="divider"></span>
        <button class="tool" data-go="stage" ${pressed(s.stage && !s.macro)} ${s.macro ? 'disabled' : ''} title="显示或隐退展台" aria-label="展台">${svg('stage', 20)}<span>展台</span></button>
        <button class="tool" data-go="compare" ${pressed(s.comparison)} title="同步对照" aria-label="对照">${svg('compare', 19)}<span>对照</span></button>
        ${desktop ? `<span class="divider native"></span><button data-go="save" class="tool native" title="保存 PNG 截图 (Ctrl + S)" aria-label="保存截图">${svg('save', 19)}</button><button data-go="full" class="tool native" ${pressed(document.body.classList.contains('fullscreen'))} title="切换全屏 (F11)" aria-label="全屏" ${pressed(document.body.classList.contains('fullscreen'))}>${svg('full', 19)}</button>` : ''}
      </div>
    </header>
    ${s.mode !== 0 ? `<div class="light-note">${lightMode(s)}${s.mode === 2 ? toggle('violet', '405 nm 漏光', s.violet) : ''}</div>` : ''}
    ${
      s.comparison
        ? comparison(s)
        : `<section class="identity">
      <div class="edition"><i></i>SPECIMEN <strong>${two(s.id)}</strong><span>/ ${catalog.length}</span></div>
      <h1>${row.name}</h1><div class="english" lang="en">${row.en}</div>
      <div class="metadata"><span>${row.formula}</span><i></i>${chosen}</div>
      <div class="dimension">${row.size}</div>
      <button class="archive" data-go="archive">${svg('book', 17)}材料档案${svg('arrow', 15)}</button>
    </section>`
    }
    ${s.experiment && !s.comparison ? labPanel(s) : ''}
    <div class="ruler" title="焦平面毫米标尺" hidden><span></span><i></i></div>
    <div class="actions">
      <button data-go="sweep" title="进入扫光模式，或按住 Shift 拖动" ${pressed(s.sweeping)}>${svg('sweep', 19)}${s.sweeping ? '结束扫光' : '扫光'}</button>
      <button data-go="macro" title="双击标本可选择微距中心" ${pressed(s.macro)}>${svg('macro', 18)}${s.macro ? '退出微距' : '微距'}</button>
      ${!s.comparison ? `<button class="special" data-go="experiment" ${pressed(s.experiment)}>${svg('prism', 20)}${s.id === 8 && s.experiment ? '半衰期实验' : row.action}</button>` : ''}
      ${s.compare === 'optics' ? range('gap', '靶板间距', s.gap, 0, 100, 0.5) : ''}
      <button class="reset" data-go="reset" title="复位 (R)" aria-label="复位" hidden>${svg('reset', 18)}</button>
    </div>
    <nav aria-label="全部标本" style="--total:${catalog.length}">${nav}</nav>
    <div id="note" role="status" hidden></div>
    </div>
    ${this.drawer ? archive(s) : this.gallery ? directory(s, this.filter) : ''}`
    if (this.gallery) {
      if (!prevGallery)
        this.root.querySelector<HTMLButtonElement>('.library .close')?.focus({ preventScroll: true })
      else if (id !== 'filter') this.root.querySelector('.tiles')!.scrollTop = galleryOffset
    }
    if (prevGallery && !this.gallery) document.getElementById('exhibit')?.focus({ preventScroll: true })
    if (this.drawer) {
      this.root.querySelector('.notices')!.textContent = notices
      if (wasOpen)
        Array.from(this.root.querySelectorAll<HTMLDetailsElement>('details')).forEach(
          (n, i) => (n.open = opens[i])
        )
      const body = this.root.querySelector<HTMLElement>('.drawer-scroll')!
      body.scrollTop = drawerOffset
      if (!wasOpen)
        this.root.querySelector<HTMLButtonElement>('.drawer .close')?.focus({ preventScroll: true })
    }
    if (wasOpen && !this.drawer && this.activeElement)
      this.root.querySelector<HTMLButtonElement>('.archive')?.focus({ preventScroll: true })
    else if (id && wasOpen === this.drawer && !!prevGallery === this.gallery) {
      const target = this.root.querySelector<HTMLElement>(
        (this.drawer ? '.drawer ' : this.gallery ? '.library ' : '') +
          '[data-go="' +
          id +
          '"]' +
          (val !== undefined ? '[data-val="' + val + '"]' : '')
      )
      if (target) target.focus({ preventScroll: true })
    }
    const active = this.root.querySelector<HTMLElement>('nav [aria-current]')
    const bar = this.root.querySelector('nav')!
    if (active && bar.scrollWidth > bar.clientWidth)
      bar.scrollLeft = active.offsetLeft + active.clientWidth / 2 - bar.clientWidth / 2
  }
  // Compute the safe portrait band only after layout changes, never per sample.
  portraitBand() {
    if (!this.state.experiment || innerWidth > 900 || innerHeight <= innerWidth) return null
    const name = this.root.querySelector('.identity')?.getBoundingClientRect()
    const panel = this.root.querySelector('.experiment')?.getBoundingClientRect()
    if (!name || !panel) return null
    return { top: name.bottom + 8, bottom: panel.top - 10 }
  }
  updateRange(key: string, x: number) {
    const el = this.root.querySelector<HTMLInputElement>('[data-range="' + key + '"]')
    if (!el) return
    el.value = String(x)
    el.style.setProperty('--fill', (100 * (x - +el.min)) / (+el.max - +el.min) + '%')
    const out = this.root.querySelector('output[data-for="' + key + '"]')
    if (out) out.textContent = valueText(key, x)
    if (key === 'blueDepth')
      this.root
        .querySelectorAll<HTMLButtonElement>('[data-go=bluePreset]')
        .forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.val) === Math.round(x * 100))))
    if (key === 'film' && $('voltage'))
      $('voltage').textContent = '约 ' + (x / 2.2).toFixed(1) + ' V · 按 2.2 nm/V 估算'
    if (key === 'years' && $('power'))
      $('power').textContent = '剩余功率 ' + (100 * 2 ** (-x / 12.32)).toFixed(1) + '% · 发射峰单位 nm'
  }
  refresh(info: FrameInfo, modified: boolean) {
    const s = this.state,
      scale = this.root.querySelector<HTMLElement>('.ruler')!
    this.root.querySelector<HTMLElement>('.reset')!.hidden = !modified
    if (scale.hidden !== !s.macro) scale.hidden = !s.macro
    if (s.macro && info.mmPerPixel > 0) {
      const { width, count } = rulerLayout(info.tick, info.mmPerPixel)
      scale.style.setProperty('--mark', width + 'px')
      scale.classList.toggle('double', count === 2)
      scale.querySelector('span')!.textContent =
        (count === 2 ? '2 × ' : '') + Number(info.tick.toPrecision(4)) + ' mm'
    }
    if (s.id === 1 && s.experiment) {
      const text = s.zoom > 1.4 ? '返回整片' : '45° 靶标特写'
      const label = this.root.querySelector('[data-go="target"] span')
      if (label && label.textContent !== text) label.textContent = text
    }
    this.root.classList.toggle('is-moving', s.active)
    this.root.classList.toggle('is-close', s.macro || s.zoom > 1.17)
  }
  message(text: string, time = 2200) {
    clearTimeout(this.notice)
    const node = $('note')
    node.hidden = false
    node.textContent = text
    this.notice = window.setTimeout(() => (node.hidden = true), time)
  }
}
