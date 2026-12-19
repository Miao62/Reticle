import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
const credits = readFileSync('THIRD_PARTY.md', 'utf8').replaceAll('--', '—')
const entry = readFileSync('dist/index.html', 'utf8').replace(
  '</head>',
  () => '<!--\n' + credits + '\n-->\n</head>'
)
writeFileSync('dist/index.html', entry)
let js, css
const head = entry
  .replace(
    /<link rel="icon"[^>]*href="([^"]+\.svg)"[^>]*>/,
    (_, src) =>
      '<link rel="icon" href="data:image/svg+xml;base64,' +
      readFileSync(resolve('dist', src)).toString('base64') +
      '">'
  )
  .replace(/<script type="module"[^>]*src="([^"]+)"[^>]*><\/script>/, (_, src) => {
    js = readFileSync(resolve('dist', src), 'utf8')
    return ''
  })
  .replace(/<link rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/, (_, src) => {
    css = readFileSync(resolve('dist', src), 'utf8')
    return '<style>' + css + '</style>'
  })
if (!js || !css || !js.includes('base64,')) throw Error('Incomplete Vite bundle')
const all = head.replace(
  '</body>',
  () => '<script type="module">' + js.replace(/<\/script/gi, '<\\/script') + '</script></body>'
)
if (/<script[^>]+\ssrc=|<link[^>]+href="\.\//.test(all)) throw Error('External asset in offline build')
writeFileSync('dist/Reticle.html', all)
console.log('Offline build', Buffer.byteLength(all), 'bytes')
