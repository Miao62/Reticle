import mark from '../../brand/reticle-mark.svg?url'
import { icon } from '../icons'
import { desktop } from '../desktop'
import { english, kinds, layouts, names, titles } from './model'
import type { OpticsKey } from './model'

const drawings: Record<string, string> = {
  adjust:
    '<path d="M3 7h9m4 0h5M3 17h4m5 0h9"/><circle cx="14" cy="7" r="2.5"/><circle cx="9.5" cy="17" r="2.5"/>',
  clean: '<path d="M7 3v4H3m14-4v4h4M7 21v-4H3m14 4v-4h4"/><circle cx="12" cy="12" r="2"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  object: '<path d="M6 20V4h12M6 11h9"/><circle cx="17" cy="18" r="2" fill="currentColor"/>',
  convex: '<path d="M12 2c7 3 7 17 0 20C5 19 5 5 12 2Z"/><path d="M2 12h6m8 0h6" opacity=".55"/>',
  concave:
    '<path d="M6 3h12c-4.5 7-4.5 11 0 18H6c4.5-7 4.5-11 0-18Z"/><path d="M2 12h7m6 0h7" opacity=".55"/>',
  iris: '<circle cx="12" cy="12" r="9.5"/><path d="m10 2.8 5 9M19 5.5H9.8M21 14l-5-8M14 21l-5-9M5 18.5h9.2M3 10l5 8"/>',
  screen: '<rect x="3" y="4" width="18" height="13" rx="1.3"/><path d="M12 17v4m-5 0h10M12 8v5m-2.5-2.5h5"/>',
  undo: '<path d="M8 4 3 9l5 5m-5-5h12a5.5 5.5 0 1 1 0 11h-4"/>',
  redo: '<path d="m16 4 5 5-5 5m5-5H9a5.5 5.5 0 1 0 0 11h4"/>',
  remove: '<path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15m-8 4v7m4-7v7"/>',
  labels: '<path d="M3 5v7l9 9 9-9-9-9H5a2 2 0 0 0-2 2Z"/><circle cx="8" cy="8" r="1.4"/>',
  rays: '<path d="m2 4 20 16M2 12h20M2 20 22 4"/>',
  shots: '<path d="M5 4v16l7-4 7 4V4q0-1-1-1H6Q5 3 5 4Z"/><path d="M9 9h6m-3-3v6"/>',
  help: '<circle cx="12" cy="12" r="9.5"/><path d="M9 9.5a3 3 0 1 1 5 2.2c-1.6 1.1-2 1.3-2 2.3M12 17.1h.01"/>',
  cube: '<path d="m12 2 9 5v10l-9 5-9-5V7l9-5Zm9 5-9 5-9-5m9 5v10"/>',
  front: '<rect x="3" y="5" width="18" height="14" rx="1.5"/><path d="M6 12h12m-6-4v8"/>',
  top: '<path d="M3 9h18m-4 4H7M4 17h16M12 3v4m0 8v6"/>',
  down: '<path d="m5 9 7 7 7-7"/>',
  prev: '<path d="m15 5-7 7 7 7"/>',
  export: '<path d="M4 15v5h16v-5M12 3v12m-5-5 5 5 5-5"/>',
  import: '<path d="M4 15v5h16v-5M12 15V3m-5 5 5-5 5 5"/>',
  focus: '<path d="M3 9V4h5m8 0h5v5m0 6v5h-5M8 20H3v-5M12 7v10m-5-5h10"/><circle cx="12" cy="12" r="3"/>',
  route: '<path d="M2 6h9l11 12M2 6l10 6 10-5M2 18 12 12m0-9v18"/>',
  dragBar: '<path d="M3 8h18m-18 4h18M3 16h18"/>'
}
export function glyph(id: string, n = 18) {
  return drawings[id]
    ? `<svg aria-hidden="true" width="${n}" height="${n}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round">${drawings[id]}</svg>`
    : icon(id, n)
}
export function tool(id: string, title: string, art = id) {
  return `<button type="button" class="ob-tool" data-ob="${id}" aria-label="${title}" title="${title}">${glyph(art)}</button>`
}
const knobs: Record<OpticsKey, string> = {
  x: '位置',
  distance: '物距',
  height: '物高',
  f: '焦距',
  diameter: '孔径'
}
function field(k: OpticsKey) {
  return `<div class="ob-knob" data-field="${k}" hidden><label for="ob-${k}">${knobs[k]}</label>
    <input type="range" aria-label="${knobs[k]}滑杆" data-slider="${k}" step="0.1">
    <div class="ob-value"><input aria-label="${knobs[k]}" type="number" step=".1" data-number="${k}" id="ob-${k}"><span>mm</span></div></div>`
}
function metric(k: string, title: string, help: string) {
  return `<div title="${help}"><span>${title}</span><div><strong data-value="${k}">—</strong><small>${k === 'm' ? '×' : 'mm'}</small></div></div>`
}
export function panel() {
  return `<header class="ob-top">
    <div class="wordmark"><img class="brand-mark" src="${mark}" width="34" height="34" alt=""><span>Reticle</span><i></i><b>分划</b></div>
    <div class="ob-end">
      <div class="ob-switch">
        <button data-ob="back" aria-label="标本展馆" title="返回标本展馆 (B)">${glyph('gallery')}<span>标本展馆</span></button>
        <div aria-current="page">${glyph('bench', 19)}<span>光学实验台</span></div>
        <button data-ob="matter" aria-label="物态仿真" title="物态仿真 (M)">${glyph('matter', 19)}<span>物态仿真</span></button>
      </div>
      <i></i>
      <button data-ob="snapshots" class="ob-snapshots" aria-label="实验快照" title="保存、恢复、导入及导出实验快照">${glyph('shots')}<span>实验快照</span></button>
      ${desktop ? tool('save', '保存 PNG 截图 (Ctrl + S)') + tool('full', '切换全屏 (F11)') : ''}
      ${tool('clean', '沉浸观察 (I)') + tool('help', '实验台使用说明 (?)')}
    </div>
  </header>
  <div class="ob-main">
    <div class="ob-stage" tabindex="0" role="region" aria-label="三维光学导轨，可沿轴拖动元件">
      <div class="ob-sight" aria-hidden="true"></div>
      <div class="ob-title">
        <div class="edition"><i></i>OPTICAL BENCH <strong id="ob-code"></strong></div>
        <h1><button class="ob-preset" data-ob="menu" aria-haspopup="true" aria-controls="ob-menu" aria-expanded="false" title="选择实验或从空白开始"><span id="ob-name"></span>${glyph('down', 20)}</button></h1>
        <div class="english" lang="en" id="ob-guide"></div>
        <div class="ob-summary"><span id="ob-class"></span><span id="ob-caption"></span></div>
        <div class="ob-pop" id="ob-menu" hidden>
          ${layouts.map((l, i) => `<button data-layout="${l}"><small>${i === 3 ? '+' : '0' + (i + 1)}</small><div><b>${i === 3 ? '空白实验台' : titles[l]}</b><p lang="en">${english[l]}</p></div>${glyph('check', 16)}</button>`).join('')}
        </div>
      </div>
      <div class="ob-labels"></div>
      <div id="ob-empty" hidden>选择或拖入元件</div>
      <div id="ob-tip" hidden></div>
      <div class="ob-instruments">
        <div class="ob-tray" role="group" aria-label="添加元件">
          <span>${glyph('plus', 14)}元件</span>
          ${kinds.map((k) => `<button data-add="${k}" aria-label="添加${names[k]}" title="单击或拖动${names[k]}到导轨">${glyph(k, 25)}<span>${names[k]}</span></button>`).join('')}
        </div>
        <div class="ob-bar">
          <button data-ob="rays" aria-label="显示三维光束" title="显示或隐藏三维光束 (L)">${glyph('rays')}<span>光束</span></button>
          <button data-ob="plot" aria-label="光路图" aria-controls="ob-chart" aria-expanded="false" title="展开或收起光路图 (P)">${glyph('route')}<span>光路图</span></button>
          <button data-ob="adjust" aria-label="元件调节" aria-controls="ob-controls" aria-expanded="false" title="调节所选元件与查看精密读数 (E)">${glyph('adjust')}<span id="ob-adjust">调节元件</span></button>
        </div>
        <div class="ob-views" role="group" aria-label="视角与编辑">
          ${tool('undo', '撤销 (Ctrl + Z)') + tool('redo', '重做 (Ctrl + Y)')}<i></i>
          ${tool('home', '透视图 · 复位视角 (R)', 'cube') + tool('front', '正视图') + tool('top', '俯视图') + tool('labels', '显示元件标注')}
        </div>
      </div>
    </div>
    <div class="ob-plot" id="ob-chart" hidden>
      <div class="ob-row"><b>${glyph('route', 18)}光路图</b><span class="ob-model">近轴薄透镜</span><span id="ob-image-x" title="沿导轨的理论像面坐标"></span>
        <div class="ob-legend"><span>上部光束</span><span>下部光束</span><span id="ob-extension" hidden>虚像延长线</span></div>
        <span class="ob-unit" title="指向光线测量位置、高度与倾角">x / mm</span><output class="ob-probe" hidden></output>
        ${tool('collapse', '收起光路图', 'down')}</div>
      <canvas class="ob-diagram" tabindex="0" role="img" aria-label="近轴光路图，指向光线读取坐标和近轴倾角，可水平拖动元件"></canvas><i class="ob-probe-point" hidden></i>
    </div>
  </div>
  <aside class="ob-side" aria-label="成像与调节">
    <div class="ob-sensor">
      <div class="ob-row"><b>${glyph('screen', 16)}成像屏</b><span class="ob-state" id="ob-status"></span></div>
      <div class="ob-monitor" aria-label="成像屏实时图像">
        <i></i><i></i><i></i><i></i><p id="ob-dark" hidden></p>
        <div class="ob-calibration">20 mm</div>
      </div>
      <div class="ob-row ob-focus"><span title="屏坐标减去理论像坐标">离焦 <strong data-value="delta"></strong></span>
        <button data-ob="focus" aria-label="移屏合焦">${glyph('focus', 15)}<span>合焦</span></button></div>
    </div>
    <div id="ob-controls" hidden>
      <div class="ob-edit">
        <div class="ob-row"><b id="ob-part"></b><div>${tool('prev', '前一元件') + tool('next', '后一元件', 'chevron')}<i></i>${tool('remove', '移除选中元件 (Delete)') + tool('dismiss', '收起调节', 'close')}</div></div>
        <div id="ob-fields">${(Object.keys(knobs) as OpticsKey[]).map(field).join('')}
          <div class="ob-pattern" hidden><span>图案</span><div><button data-pattern="reticle">分划</button><button data-pattern="letter">字母 F</button><button data-pattern="arrow">箭头</button><button data-pattern="bars">线对</button></div></div>
        </div>
        <p id="ob-hint"></p>
      </div>
      <div class="ob-info">
        <div class="ob-row"><b>成像读数</b><span>近轴薄透镜</span></div>
        <div class="ob-numbers">${metric('efl', '焦距 f', '当前活动镜组的等效焦距') + metric('u', '物距 u', '物面至首片透镜') + metric('q', '像距 v', '从末片透镜开始，沿光线向右为正') + metric('m', '倍率 m', '全系统带符号横向倍率')}</div>
        <div class="ob-extra"><div title="轴上物点通过光阑及镜片的光线占发射锥的比例">轴上通光率<b data-value="flux"></b></div><div title="轴上物点在当前屏面的几何弥散斑直径">弥散斑 Ø<b data-value="blur"></b></div></div>
      </div>
    </div>
  </aside>
  <button data-ob="leave" title="退出沉浸 (I / Esc)" aria-label="退出沉浸">${glyph('clean', 20)}</button>
  <div id="ob-toast" hidden role="status"></div><div id="ob-ghost" hidden></div>
  <dialog class="ob-dialog" aria-labelledby="ob-heading"></dialog>
  <input type="file" id="ob-file" accept=".json,application/json" hidden>`
}
export const guide = `<div class="ob-notes">
  <h3>搭建与调整</h3>
  <p>点左上角的名称切换实验。单击元件栏添加，或把元件拖到三维导轨或光路图。物体发光向右传播，第一块屏接收光线。每台有一个物体和一块屏，再次拖入可移动它们。透镜和光阑可放置多片。</p>
  <p>拖动镜架、标注或光路图上的符号。支架最小中心距 36 mm，拖过相邻元件即可换序。手动定位精度 0.1 mm，移屏合焦会保留计算得到的完整坐标。轻点镜架或按 E 展开参数，按 P 切换光路图，按 I 进入沉浸观察。展开后可输入数值，方向键微调 1 mm，按住 Shift 微调 0.1 mm，Delete 移除。</p>
  <h3>观察与成像</h3>
  <p>拖动空白处环绕，滚轮缩放，右键或 Shift 拖动平移，R 复位。暖白与浅蓝色分别追踪物体的上部亮纹和右下方的圆点，短虚线止于遮挡面，反向长虚线指向虚像。把指针移到二维光线上，读取横坐标 x、相对光轴的高度 y 与近轴倾角 θ，向上为正。光路图为侧向投影，颜色只用于识别光束。</p>
  <p>空气中的近轴薄透镜模型，镜片厚度只用于外观。物距从首片量起，像距从末片量起，向右为正。倍率为负表示倒立。虚像或平行出射时屏幕不显示可承接图案。过大光线斜率超出近轴近似的适用范围。</p>
  <p>屏面为 168 × 118 mm。轴上通光率按半径 0.22 的均匀发射斜率圆盘计，弥散斑为几何直径。不计衍射、像差、散射和反射损耗。合焦要求离焦量不超过 0.1 mm，且弥散斑不超过 0.05 mm。</p>
  <h3>保留实验</h3>
  <p>实验快照保存在本机，可导出 JSON。Ctrl + Z 撤销，Ctrl + Y 重做，B 返回标本展馆。切换工作区会保留本次实验。</p>
</div>`
