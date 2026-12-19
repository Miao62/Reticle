// Windows x64. The Microsoft package is pinned and unmodified. The loader is a
// PE resource, not an application-directory DLL. Keep PDBs, object files,
// downloaded dependencies and the local build path out of the distribution.
import { resolve, join } from 'node:path'
import { mkdirSync, copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
if (process.platform !== 'win32' || process.arch !== 'x64')
  throw Error('Build with Windows x64 Node.js and MinGW-w64')
const root = process.cwd()
const work = resolve('.desktop-build'),
  out = resolve('release')
for (const p of [work, out]) mkdirSync(p, { recursive: true })
const ver = '1.0.4402.50'
const expected = 'ce932a5fc2e49a050839434eec3d31f8ff0b7cb8e2ffcc79cb541b256f4b1f2b'
const url =
  'https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/' +
  ver +
  '/microsoft.web.webview2.' +
  ver +
  '.nupkg'
const pkg = join(work, 'WebView2-' + ver + '.zip')
const env = { ...process.env, TMP: work, TEMP: work, TMPDIR: work }
const call = (cmd, args) => execFileSync(cmd, args, { cwd: work, windowsHide: true, env, stdio: 'inherit' })
const hash = (p) => createHash('sha256').update(readFileSync(p)).digest('hex')
if (process.env.WEBVIEW2_SDK_PACKAGE) copyFileSync(resolve(process.env.WEBVIEW2_SDK_PACKAGE), pkg)
if (!existsSync(pkg)) {
  const r = await fetch(url, { signal: AbortSignal.timeout(120000) })
  if (!r.ok) throw Error('NuGet ' + r.status)
  writeFileSync(pkg, new Uint8Array(await r.arrayBuffer()))
}
if (hash(pkg) !== expected) throw Error('Wrong WebView2 SDK checksum')
mkdirSync(join(work, 'sdk'), { recursive: true })
call(join(process.env.SystemRoot, 'System32', 'tar.exe'), [
  '-xf',
  pkg,
  '-C',
  'sdk',
  'build/native/include/WebView2.h',
  'build/native/x64/WebView2Loader.dll',
  'LICENSE.txt'
])
const sdk = join(work, 'sdk', 'build', 'native')
const dll = join(work, 'WebView2Loader.dll')
copyFileSync(join(sdk, 'x64', 'WebView2Loader.dll'), dll)
const notice = readFileSync('THIRD_PARTY.md', 'utf8').replace(/\s+/g, ' ')
const license = readFileSync(join(work, 'sdk', 'LICENSE.txt'), 'utf8')
  .replace(/\s+/g, ' ')
  .trim()
if (!notice.includes(license)) throw Error('Missing Microsoft redistribution notice')
copyFileSync('THIRD_PARTY.md', join(work, 'THIRD_PARTY.md'))
copyFileSync('dist/Reticle.html', join(work, 'Reticle.html'))
const version = JSON.parse(readFileSync('package.json', 'utf8')).version
if (!readFileSync('desktop/app.rc', 'utf8').includes('PRODUCTVERSION ' + version.split('.').join(',') + ',0'))
  throw Error('Desktop version mismatch')
for (const file of ['app.rc', 'app.manifest', 'main.cpp']) copyFileSync('desktop/' + file, join(work, file))
copyFileSync('brand/favicon.ico', join(work, 'reticle.ico'))
call('windres', ['--codepage=65001', '-O', 'coff', 'app.rc', 'resources.o'])
// Some MinGW distributions unconditionally add a second manifest. Keep
// the compiler's endfile specification, removing only the optional default.
const specs = execFileSync('g++', ['-dumpspecs'], { encoding: 'utf8', windowsHide: true })
const end = specs.match(/^\*endfile:\s*\r?\n([^\r\n]+)/m)?.[1]
const options = []
if (end?.includes('default-manifest.o')) {
  const adjusted = end.replace('%{!shared:%:if-exists(default-manifest.o%s)}', '')
  if (adjusted.includes('default-manifest.o')) throw Error('Unsupported default manifest spec')
  writeFileSync(join(work, 'app.specs'), '*endfile:\n' + adjusted + '\n\n')
  options.push('-specs=app.specs')
}
const exe = join(out, 'Reticle.exe')
call('g++', [
  ...options,
  '-std=c++20',
  '-Os',
  '-DNDEBUG',
  '-finput-charset=UTF-8',
  '-fexec-charset=UTF-8',
  '-fno-ident',
  '-ffunction-sections',
  '-fdata-sections',
  '-ffile-prefix-map=' + work + '=.',
  '-static',
  '-mwindows',
  '-s',
  '-Wl,--no-insert-timestamp,--gc-sections,--nxcompat,--dynamicbase,--high-entropy-va',
  '-isystem',
  'sdk/build/native/include',
  'main.cpp',
  'resources.o',
  '-o',
  exe,
  '-lcomdlg32',
  '-lshlwapi',
  '-lole32',
  '-loleaut32',
  '-lshell32',
  '-ldwmapi',
  '-luuid',
  '-luser32',
  '-lgdi32'
])
console.log('Microsoft WebView2Loader.dll', hash(dll))
console.log('Reticle', version, 'Windows x64', hash(exe))
