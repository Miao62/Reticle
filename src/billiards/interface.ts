import { glyph } from '../bench/panel'
import { color } from './equipment'
import type { Mode } from './rules'

export const modes: Record<Mode, string> = { solo: '单人清台', duel: '双人对局', drill: '残局练习' }
export const nameOf = (player: number) => (player === 0 ? '一号玩家' : '二号玩家')
export const soundIcon = (on: boolean) =>
  `<svg aria-hidden="true" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9H8L13 5V19L8 15H4Z"/>${on ? '<path d="M16 8q4 4 0 8M19 5q6 7 0 14"/>' : '<path d="M16 9l6 6m0-6-6 6"/>'}</svg>`
const tool = (key: string, label: string, icon = key) =>
  `<button type="button" data-br="${key}" aria-label="${label}" title="${label}" class="br-icon">${icon === 'audio' ? soundIcon(true) : glyph(icon, 19)}</button>`
function button(id: number) {
  const label = '瞄准 ' + id + ' 号球'
  return `<button data-number="${id}" aria-label="${label}" title="${label}" style="--hue:${color(id)}" class="br-bead${id > 8 ? ' br-stripe' : ''}"><b>${id}</b></button>`
}
export function roomLayout() {
  return `
  <div class="br-top">
    <div class="br-left">
      ${tool('leave', '返回碰撞台 (Esc)', 'prev')}
      <div class="br-wordmark"><span>RETICLE <i>/</i> 08</span><b>八号球房</b></div>
    </div>
    <div class="br-score">
      <div class="br-balls" role="group" aria-label="台面目标球，可按球号瞄准">${Array.from({ length: 15 }, (_, i) => button(i + 1)).join('')}</div>
      <div class="br-record"><button data-br="modes"><span id="br-mode"></span>${glyph('down', 13)}</button><i></i><span id="br-count"></span></div>
    </div>
    <div class="br-tools">
      ${tool('camera', '切换俯视和斜视 (V)', 'cube')}
      ${tool('guide', '瞄准辅助 (G)', 'focus')}
      ${tool('audio', '碰撞音效')}
      ${tool('help', '球房说明 (?)')}
      <button data-br="new" class="br-new" title="新开一局 (N)">新一局</button>
    </div>
  </div>
  <div class="br-field" role="region" aria-label="台球桌。点台面瞄准，拖动白球向后拉杆。方向键微调，空格击球" tabindex="0">
    <div class="br-tag" hidden></div>
    <div class="br-alert" hidden role="status"></div>
  </div>
  <div class="br-bottom">
    <div class="br-news">
      <b id="br-state" aria-live="polite"></b><button data-br="reposition" hidden>重摆白球</button>
      <p id="br-hint"></p>
    </div>
    <div class="br-chalk">
      <button data-br="center" title="恢复中心击球 (C)"><span id="br-offset">中杆</span><small>击点复位</small></button>
      <div class="br-tip" tabindex="0" role="group" aria-label="白球击点，上方高杆，下方低杆，左右侧旋。可用 WASD 调节" title="拖动调节击点，上高杆、下低杆，左右加塞">
        <i></i>
      </div>
    </div>
    <div class="br-force">
      <label for="br-power"><span>力度</span><output id="br-value"></output></label>
      <input id="br-power" type="range" min="1" max="100" value="94" step="1" aria-label="击球力度">
    </div>
    <div class="br-actions">
      ${tool('undo', '撤回上一杆 (Z)')}
      <button data-br="shoot" title="击球 (空格)"><span>开球</span><svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12h17m-6-6 6 6-6 6"/></svg></button>
    </div>
  </div>
  <dialog aria-label="八号球房"><div class="br-sheet"></div></dialog>`
}
export function sheet(content: string) {
  return (
    '<div class="br-cap"><span>RETICLE　/　BILLIARDS</span>' +
    tool('close', '关闭', 'close') +
    '</div>' +
    content
  )
}
export const newRack = `<h2>新一局</h2>
  <button class="br-choice" data-br="solo"><b>单人清台</b><small>自由选球，最后收黑八。可撤回上一杆。</small></button>
  <button class="br-choice" data-br="duel"><b>双人对局</b><small>在同一台设备轮流击球，分全色与花色。</small></button>
  <button class="br-choice" data-br="drill"><b>残局练习</b><small>一颗全色球和黑八。试试用两杆清台。</small></button>`
export const help = `<h2>球房约定</h2>
  <h3>瞄准与拉杆</h3>
  <p>点击台面或上方球号瞄准，调好力度后击球。也可按住白球向后拉，松手击球。按 Esc 取消拉杆。白色圆圈标记首次接触时的球心，短线给出几何方向，红色提示首碰目标有误。</p>
  <p>拖动底部白球调整击点。上推打高杆，下拉打低杆，左右偏移加侧旋。全程采用水平击球，未模拟跳球或弧线球。</p>
  <h3>一人清台与双人对局</h3>
  <p>单人先清完彩球。双人以首颗合法进袋的彩球分组，开球也可分组。打进本组继续，未进换手。开球打进黑八会重新摆回。</p>
  <p>先碰己方目标球，之后须有任一球进袋或碰库。白球落袋、未碰球或先碰错球均判自由球，在空处点选白球位置。必须在出杆前清完本组，最后一杆合法打进黑八才获胜。提前落黑八或同杆犯规判负。</p>
  <h3>键盘</h3>
  <p>左右键微调，Shift 配合左右键精调。上下键调力度，WASD 调击点，C 回中。空格击球，Z 撤回，V 转换视角，G 辅助线，Esc 返回碰撞台。</p>
  <button class="br-wide" data-br="close">回到球桌</button>`
