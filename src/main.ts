import './styles.css'
import './collection.css'
import { App } from './App'
declare global {
  interface Window {
    museumApp?: App
  }
}
async function start() {
  const app = new App(document.querySelector<HTMLCanvasElement>('#exhibit')!)
  if (new URLSearchParams(location.search).has('qa')) window.museumApp = app
  await app.init()
  window.addEventListener('pagehide', (e) => {
    if (!e.persisted) app.dispose()
  })
}
start().catch((err) => {
  console.error(err)
  const boot = document.getElementById('boot')!
  boot.hidden = false
  boot.replaceChildren()
  const title = document.createElement('b')
  title.textContent = 'Reticle'
  const note = document.createElement('small')
  note.textContent = err instanceof Error ? err.message : '未能初始化光学展台。'
  const retry = document.createElement('button')
  retry.textContent = '重新加载'
  retry.addEventListener('click', () => location.reload())
  boot.append(title, note, retry)
})
