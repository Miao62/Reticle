import type { Setup } from './model'
import { copy, titles } from './model'
import { exportBench, desktop } from '../desktop'
import { guide, glyph, tool } from './panel'
import { maxBytes, readLibrary, writeLibrary, snapshot, parse } from './snapshots'
import type { Snapshot } from './snapshots'
export class Library {
  private dialog: HTMLDialogElement
  private picker: HTMLInputElement
  private list: Snapshot[] = []
  private problem = ''
  constructor(
    root: HTMLElement,
    private current: () => Setup,
    private restore: (s: Setup) => void,
    private toast: (s: string) => void
  ) {
    this.dialog = root.querySelector('dialog')!
    this.picker = root.querySelector('#ob-file')!
    this.dialog.addEventListener('click', this.click)
    this.dialog.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && e.target === this.input() && !e.isComposing) {
        e.preventDefault()
        this.save()
      }
    })
    this.picker.addEventListener('change', this.load)
  }
  get visible() {
    return this.dialog.open
  }
  close() {
    this.dialog.close()
  }
  show(help: boolean) {
    this.dialog.innerHTML =
      `<div class="ob-row"><h2 id="ob-heading">${help ? '实验台使用说明' : '实验快照'}</h2>${tool('close', '关闭', 'close')}</div>` +
      (help
        ? guide
        : `<p>保存元件参数、选中项、相机视角与显示选项。</p>
        <div class="ob-actions"><input aria-label="快照名称" maxlength="60" placeholder="快照名称"><button data-ob="store">保存快照</button></div>
        <div class="ob-filebar"><button data-ob="export">${glyph('export', 16)}导出当前实验</button><button data-ob="import">${glyph('import', 16)}导入 JSON</button></div>
        <p class="ob-feedback" role="status"></p><div class="ob-list"></div>`)
    if (!help) {
      this.input()!.value =
        titles[this.current().layout] + ' · ' + new Date().toLocaleTimeString('zh-CN', { hour12: false })
      this.refresh()
    }
    this.dialog.showModal()
    this.input()?.select()
  }
  private input() {
    return this.dialog.querySelector<HTMLInputElement>('.ob-actions input')
  }
  private refresh() {
    this.problem = ''
    try {
      this.list = readLibrary()
    } catch {
      this.problem = '无法读取本机快照库，当前实验仍可导出。'
      this.list = []
    }
    const items = this.dialog.querySelector('.ob-list')!
    items.replaceChildren()
    if (!this.list.length) {
      const empty = document.createElement('p')
      empty.textContent = this.problem || '尚未保存实验快照。'
      items.appendChild(empty)
    }
    this.list.forEach((v, i) => {
      const row = document.createElement('div')
      row.className = 'ob-entry'
      row.dataset.index = String(i)
      row.innerHTML = `<div><b></b><small></small></div><button data-ob="restore">恢复</button>${tool('discard', '删除快照', 'remove')}`
      row.querySelector('b')!.textContent = v.name
      row.querySelector('small')!.textContent =
        new Date(v.created).toLocaleString('zh-CN', { hour12: false }) +
        ' · ' +
        v.setup.elements.length +
        ' 件'
      items.appendChild(row)
    })
  }
  notice = (msg: string) => {
    const text = this.dialog.querySelector('.ob-feedback')
    if (this.visible && text) text.textContent = msg
    else this.toast(msg)
  }
  private capture() {
    return snapshot(this.current(), this.input()?.value.trim() || titles[this.current().layout])
  }
  private save() {
    if (this.problem) return this.notice(this.problem)
    try {
      writeLibrary([this.capture(), ...readLibrary()])
      this.refresh()
      this.notice('已保存在这台设备上。')
    } catch {
      this.notice('未能保存快照，请改用导出 JSON。')
    }
  }
  private download() {
    const data = JSON.stringify(this.capture(), null, 2)
    if (desktop) {
      exportBench(data)
      return
    }
    const url = URL.createObjectURL(new Blob([data], { type: 'application/json;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url
    a.download = 'Reticle-Bench-' + Date.now() + '.json'
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 5000)
  }
  private load = async () => {
    const file = this.picker.files?.[0]
    this.picker.value = ''
    if (!file) return
    try {
      if (file.size > maxBytes) throw Error('文件超过 64 KiB')
      const v = parse(await file.text())
      if (!this.visible) return
      this.close()
      this.restore(copy(v.setup))
      this.toast('已导入 ' + v.name)
    } catch (error) {
      this.notice('导入失败 · ' + (error instanceof Error ? error.message : '文件无法读取'))
    }
  }
  private click = (event: MouseEvent) => {
    const target = event.target as HTMLElement
    const btn = target.closest('button')
    if (!btn) return
    const action = btn.dataset.ob
    const index = Number(btn.closest<HTMLElement>('[data-index]')?.dataset.index)
    const item = this.list[index]
    if (action === 'close') this.close()
    if (action === 'store') this.save()
    if (action === 'export') this.download()
    if (action === 'import') this.picker.click()
    if (action === 'restore' && item) {
      this.close()
      this.restore(copy(item.setup))
      this.toast('已恢复 ' + item.name)
    }
    if (action === 'discard' && item) {
      const old = this.dialog.querySelector('[data-confirm]')
      old?.removeAttribute('data-confirm')
      if (old && old !== btn) old.innerHTML = glyph('remove', 16)
      if (old !== btn) {
        btn.dataset.confirm = 'true'
        btn.textContent = '确认'
        this.notice('再次点击确认删除。')
        return
      }
      try {
        const current = readLibrary()
        if (JSON.stringify(current[index]) !== JSON.stringify(item)) {
          this.refresh()
          return this.notice('快照库已变化，请重新选择。')
        }
        current.splice(index, 1)
        writeLibrary(current)
        this.refresh()
        this.notice('已删除快照。')
      } catch {
        this.notice('删除失败，已保留快照。')
      }
    }
  }
}
