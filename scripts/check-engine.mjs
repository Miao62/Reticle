import { readFileSync, readdirSync } from 'node:fs'
import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
const root = 'node_modules/'
const read = (f) => readFileSync(root + f, 'utf8')
for (const dep of ['three', '@types/three']) console.log(dep, JSON.parse(read(dep + '/package.json')).version)
console.log('build', readdirSync(root + 'three/build').join(' '))
console.log('addons', readdirSync(root + 'three/examples/jsm').join(' '))
for (const name of [
  'WebGLRenderer',
  'ShaderMaterial',
  'RawShaderMaterial',
  'GLSL3',
  'PMREMGenerator',
  'WebGLRenderTarget',
  'NeutralToneMapping',
  'AgXToneMapping'
]) {
  if (THREE[name] === undefined) throw Error('Missing ' + name)
  console.log(name, typeof THREE[name] === 'function' ? THREE[name].name : THREE[name])
}
console.log(EffectComposer.name, OutputPass.name)
for (const f of [
  'src/renderers/WebGLRenderer',
  'src/renderers/WebGLRenderTarget',
  'src/materials/ShaderMaterial',
  'src/materials/RawShaderMaterial',
  'src/extras/PMREMGenerator',
  'examples/jsm/postprocessing/EffectComposer',
  'examples/jsm/postprocessing/OutputPass',
  'src/constants'
]) {
  console.log(f)
  const src = read('@types/three/' + f + '.d.ts')
  console.log(
    src
      .split('\n')
      .filter((l) =>
        /^\s*(constructor|compileAsync|compile\(|readRenderTargetPixels|fromScene|fromEquirectangular|glslVersion|toneMapping:|render\(|export (declare )?(class|const (AgXToneMapping|NeutralToneMapping|GLSL3)))/.test(
          l
        )
      )
      .join('\n')
  )
}
console.log(read('three/src/renderers/WebGLRenderer.js').match(/this\.compileAsync = function .+/)?.[0])
console.log(
  read('three/src/renderers/shaders/ShaderChunk/tonemapping_pars_fragment.glsl.js')
    .split('\n')
    .filter((l) => l.includes('vec3 NeutralToneMapping') || l.includes('vec3 AgXToneMapping'))
    .join('\n')
)
