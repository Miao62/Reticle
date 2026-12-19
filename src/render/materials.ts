import * as T from 'three'
import { controlSample } from '../geometry/primitives'
import { flange, ingot, platinum, steel } from '../geometry/metals'
import { wafer } from '../geometry/wafers'
import { medal, optic } from '../geometry/optics'
import { lenses, substrates, bandIndices } from '../optics/bench'
import { catalog } from '../catalog'
import { facets, ruby, tube, blueSapphire, sapphireFacets } from '../geometry/crystals'
import { centers, polish, radii, obsidian } from '../geometry/obsidian'
import { spec } from '../optics/constants'
import { sellmeier } from '../optics/reference'
import type { loadOptics } from './studio'
import { makeRig } from './studio'
import vertex from '../shaders/surface.vert.glsl?raw'
import shared from '../shaders/common.glsl?raw'
import film from '../shaders/thinFilm.glsl?raw'
import conductor from '../shaders/conductor.glsl?raw'
import silicon from '../shaders/wafer.glsl?raw'
import plate from '../shaders/target.glsl?raw'
import reticle from '../shaders/reticle.glsl?raw'
import lens from '../shaders/lens.glsl?raw'
const target = plate
import glass from '../shaders/crystal.glsl?raw'
import obs from '../shaders/obsidian.glsl?raw'
import tritium from '../shaders/tritium.glsl?raw'
import background from '../shaders/background.glsl?raw'
export type Tables = Awaited<ReturnType<typeof loadOptics>>
export const controlId = catalog.length
export const metalRow = [4, -1, 3, -1, 0, 1, -1, 2, -1, -1, 5, -1, -1, -1, -1, -1, -1]
const planeSet = (src: T.Vector4[]) => [
  ...src,
  ...Array.from({ length: 80 - src.length }, () => new T.Vector4())
]
export const rubyPlanes = planeSet(facets)
export const bluePlanes = planeSet(sapphireFacets)
const factories = [
  () => wafer(),
  () => wafer(true),
  flange,
  obsidian,
  ingot,
  platinum,
  ruby,
  steel,
  tube,
  blueSapphire,
  medal,
  ...substrates.map((p) => () => wafer(true, p)),
  ...lenses.map((l) => () => optic(l)),
  controlSample
]
const group = [
  'si',
  'sapphire',
  'metal',
  'obsidian',
  'metal',
  'metal',
  'ruby',
  'metal',
  'tube',
  'ruby',
  'metal',
  'sapphire',
  'sapphire',
  ...lenses.map(() => 'lens'),
  'metal'
]
const shadowFrag = 'void main(){fragColor=vec4(max(0.,(toWorld(vP).y-uFloor)/uSpan),1.,0.,1.);}'
const bgVert = `uniform mat4 uUnproject;
out vec3 vRay;
out vec2 vUv;
void main(){
 vec4 ray=uUnproject*vec4(position.xy,0.,1.);
 vRay=ray.xyz-cameraPosition*ray.w;vUv=uv;
 gl_Position=vec4(position.xy,1.,1.);
}`
const fragments: Record<string, string> = {
  si: film + silicon,
  sapphire: '#define SAPPHIRE\n' + glass,
  metal: film + conductor,
  obsidian: obs,
  ruby: glass,
  tube: tritium,
  lens,
  shadow: shadowFrag,
  shadowObs: '#define SHADOW_PASS\n' + obs,
  card: target.slice(0, target.indexOf('uniform sampler2D uCard')) + reticle,
  background
}
export function uniforms(t: Tables, env: T.Texture, shadow: T.Texture) {
  const f = <T>(value: T) => ({ value })
  return {
    uEnv: f(env),
    uShadow: f(shadow),
    uLUT: f(t.fresnel),
    uFilm: f(t.film),
    uBRDF: f(t.brdf),
    uSpectrum: f(t.rainbow),
    uLamp: f(makeRig(1)),
    uRotation: f(new T.Matrix3()),
    uVP: f(new T.Matrix4()),
    uUnproject: f(new T.Matrix4()),
    uOffset: f(new T.Vector3()),
    uEmission: f(new T.Vector3()),
    uJitter: f(new T.Vector2()),
    uSpan: f(1),
    uPx: f(0.1),
    uEps: f(0.0001),
    uFloor: f(0),
    uStage: f(1),
    uDark: f(0),
    uUV: f(0),
    uLeak: f(1),
    uDetail: f(0),
    uTick: f(1),
    uSweep: f(0),
    uId: f(0),
    uDiag: f(0),
    uNormalized: f(0),
    uWhite: f(1),
    uCompare: f(false),
    uSiMode: f(0),
    uOxide: f(130),
    uMetal: f(4),
    uAnodized: f(0),
    uSteps: f(false),
    uProbe: f(false),
    uRotate: f(false),
    uSSP: f(false),
    uSlab: f(new T.Vector3(25.4, 0.215, 24.1072603)),
    uBlueDepth: f(1),
    uGoldRough: f(0.17),
    uIntaglio: f(true),
    uDensity: f(1),
    uPL: f(0.88),
    uInspect: f(false),
    uChart: f(0),
    uRes: f(1536),
    uCard: f<T.Texture | null>(null),
    uBoard: f(new T.Vector3()),
    uLens: f(new T.Vector4()),
    uGlass: f(new T.Vector3(...bandIndices)),
    uCoated: f(false),
    uIor: f(sellmeier(0.589)),
    uRubySigma: f(new T.Vector3(...spec.ruby.sigma)),
    uIndices: f(new T.Vector3(sellmeier(0.694), sellmeier(0.535), sellmeier(0.426))),
    uPlanes: f(rubyPlanes),
    uPlaneCount: f(facets.length),
    uCenter: f(centers),
    uRadius: f(radii),
    uPolish: f(polish),
    uBack: f(false),
    uAbsorb: f(new T.Vector3().fromArray(spec.glass.sigma))
  }
}
export class Collection {
  readonly uniforms: ReturnType<typeof uniforms>
  private materials = new Map<string, T.ShaderMaterial>()
  private geometries = new Map<number, T.BufferGeometry>()
  constructor(t: Tables, env: T.Texture, shadow: T.Texture) {
    this.uniforms = uniforms(t, env, shadow)
  }
  geometry(id: number) {
    if (!this.geometries.has(id)) this.geometries.set(id, factories[id]())
    return this.geometries.get(id)!
  }
  material(id: string | number) {
    const name = typeof id === 'string' ? id : group[id]
    if (!this.materials.has(name)) {
      const bg = name === 'background' || name === 'card',
        proxy = name === 'obsidian' || name === 'shadowObs'
      const material = new T.ShaderMaterial({
        name: 'Reticle_' + name,
        uniforms: this.uniforms,
        glslVersion: T.GLSL3,
        toneMapped: false,
        vertexShader: bg ? bgVert : vertex,
        fragmentShader:
          (bg ? '#define BACKGROUND\n' : '') +
          shared +
          '\n' +
          (name === 'card' ? '' : target) +
          '\n' +
          fragments[name],
        depthWrite: !bg,
        depthTest: !bg,
        side: proxy ? T.BackSide : T.FrontSide
      })
      if (proxy)
        material.defaultAttributeValues = {
          ...material.defaultAttributeValues,
          aZone: [0],
          aGrain: [1, 0, 0]
        } as typeof material.defaultAttributeValues
      this.materials.set(name, material)
    }
    return this.materials.get(name)!
  }
  dispose() {
    this.materials.forEach((m) => m.dispose())
    this.geometries.forEach((g) => g.dispose())
    this.materials.clear()
    this.geometries.clear()
  }
}
