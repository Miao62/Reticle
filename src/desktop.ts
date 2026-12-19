type Bridge = {
  postMessage: (s: string) => void
  addEventListener: (name: 'message', event: (e: { data: string }) => void) => void
}
const host = (window as Window & { chrome?: { webview?: Bridge } }).chrome?.webview
// Only the embedded document has access to the two native functions.
export const desktop = !!host && location.origin === 'https://reticle.invalid'
export function sendNative(command: 'save' | 'full') {
  if (desktop) host?.postMessage(command)
}
export function listenNative(show: (message: string) => void) {
  if (!desktop) return
  host?.addEventListener('message', ({ data }) => {
    if (data === 'saved') show('已保存 PNG 截图')
    else if (data === 'failed') show('无法保存截图，请检查目标文件夹。')
    else if (data === 'fullscreen' || data === 'windowed') {
      document.body.classList.toggle('fullscreen', data === 'fullscreen')
      document.querySelector('[data-go="full"]')?.setAttribute('aria-pressed', String(data === 'fullscreen'))
    }
  })
}
