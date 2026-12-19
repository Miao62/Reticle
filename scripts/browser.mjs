import { existsSync } from 'node:fs'
export function browserOptions(software = process.env.SOFTWARE === '1') {
  const executablePath =
    process.env.BROWSER_PATH ||
    [
      'C:/Program Files/Google/Chrome/Application/chrome.exe',
      'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/usr/bin/google-chrome',
      '/usr/bin/chromium'
    ].find((p) => existsSync(p))
  return {
    executablePath,
    headless: true,
    timeout: 35000,
    args: [
      '--enable-webgl',
      '--enable-unsafe-swiftshader',
      '--disable-background-timer-throttling',
      ...(software ? ['--use-angle=swiftshader', '--use-gl=angle'] : [])
    ]
  }
}
