import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { makeRig } from '../render/studio'

export const V = T.Vector3
export const half = Math.PI / 2
export const alloy = (color: number, metalness = 0.83, roughness = 0.29) =>
  new T.MeshStandardMaterial({ color, metalness, roughness })
export function mount<M extends T.Material>(
  place: T.Object3D,
  shape: T.BufferGeometry,
  mat: M,
  x = 0,
  y = 0,
  z = 0
) {
  const mesh = new T.Mesh(shape, mat)
  mesh.position.set(x, y, z)
  place.add(mesh)
  return mesh
}
export function block(
  place: T.Object3D,
  mat: T.Material,
  w: number,
  h: number,
  d: number,
  r: number,
  x = 0,
  y = 0,
  z = 0
) {
  return mount(place, new RoundedBoxGeometry(w, h, d, 3, r), mat, x, y, z)
}
export function ring(place: T.Object3D, mat: T.Material, r: number, t: number, y: number, x = 0, z = 0) {
  const mesh = mount(place, new T.TorusGeometry(r, t, 10, 128), mat, x, y, z)
  mesh.rotation.x = half
  return mesh
}
export function disk(
  place: T.Object3D,
  mat: T.Material,
  r: number,
  h: number,
  y: number,
  x = 0,
  z = 0,
  segments = 128
) {
  return mount(place, new T.CylinderGeometry(r, r, h, segments), mat, x, y, z)
}
export function plate(place: T.Object3D, mat: T.Material, width: number, depth: number, y = 0, x = 0, z = 0) {
  const mesh = mount(place, new T.PlaneGeometry(width, depth), mat, x, y, z)
  mesh.rotation.x = -half
  return mesh
}
export const flatVertex = `
varying vec3 P;
varying vec2 tex;
void main(){
  tex=uv;
  vec4 q=modelMatrix*vec4(position,1.);
  P=q.xyz;
  gl_Position=projectionMatrix*viewMatrix*q;
}`

// Reflection cards shared by the water, wet glass and gel. These light
// shapes live in world space so they move continuously during rotation.
export const cards = `
float sq(float x){return x*x;}
float strip(vec3 r,vec3 dir,vec3 axis,vec2 spread){
  vec3 n=normalize(dir);
  vec3 u=normalize(cross(axis,n)),v=cross(n,u);
  vec2 q=vec2(dot(r,u),dot(r,v))/max(.001,dot(r,n))/spread;
  float d=max(abs(q.x),abs(q.y));
  return 1.-smoothstep(.8,1.07,d);
}
vec3 studio(vec3 r){
  vec3 c=vec3(.016,.026,.048)+vec3(.09,.13,.20)*smoothstep(-.3,1.,r.y);
  c+=vec3(.30,.48,.64)*exp(-10.*sq(r.x+.42)-7.*sq(r.y-.56));
  c+=vec3(.38,.18,.076)*exp(-32.*sq(r.x-.82)-18.*sq(r.y-.33));
  c+=vec3(6.0,6.7,7.4)*strip(r,vec3(-.64,.75,-.44),vec3(.12,1.,.11),vec2(.13,.41));
  c+=vec3(3.6,4.7,5.8)*strip(r,vec3(-.87,.62,-.31),vec3(.12,1.,.11),vec2(.022,.46));
  c+=vec3(2.8,2.3,1.9)*strip(r,vec3(1.,.38,.03),vec3(.05,1.,.1),vec2(.104,.52));
  c+=vec3(1.8,2.5,3.5)*strip(r,vec3(.04,.48,-1.),vec3(0.,1.,0.),vec2(.67,.037));
  c+=vec3(2.3,2.6,3.6)*strip(r,vec3(.16,1.,.12),vec3(.12,0.,1.),vec2(.7,.16));
  return c;
}
float hash21(vec2 q){return fract(52.982*fract(dot(q,vec2(.06711,.005837))));}
float hair(float x,float w){
  float aa=max(.0001,.68*fwidth(x));
  return (1.-smoothstep(w*.35-aa,w+aa,abs(x)))*min(1.,1.7*w/aa);
}
`

function millimeterRail(width: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width * 24
  canvas.height = 84
  const c = canvas.getContext('2d')!
  c.textBaseline = 'middle'
  for (let i = 0; i <= width; i++) {
    const x = i * 24,
      major = i % 10 === 0,
      mid = i % 5 === 0
    c.fillStyle = major ? '#edcc87' : '#aebcc9'
    c.fillRect(x - 1, 0, major ? 3 : 2, major ? 34 : mid ? 26 : 15)
    if (major && i > 0 && i < width - 3) {
      c.font = '500 31px Consolas, monospace'
      c.textAlign = 'center'
      c.fillText(String(i), x, 61)
    }
  }
  c.fillStyle = '#c5cfe0'
  c.textAlign = 'right'
  c.font = '31px Consolas, monospace'
  c.fillText('cm', canvas.width - 2, 62)
  const map = new T.CanvasTexture(canvas)
  map.anisotropy = 8
  map.colorSpace = T.SRGBColorSpace
  return map
}

export class Rig {
  readonly scene = new T.Scene()
  readonly steel = alloy(0x8c99a5)
  readonly silver = alloy(0xd0dbe6, 0.88, 0.2)
  readonly dark = alloy(0x262e3a, 0.66, 0.34)
  readonly obsidian = alloy(0x0b0f15, 0.42, 0.44)
  readonly brass = alloy(0xf0bf72, 0.8, 0.26)
  private maps: T.Texture[] = []
  constructor(environment: T.Texture, width: number, depth: number, floor: number, round = false) {
    const scene = this.scene
    scene.environment = environment
    scene.environmentIntensity = 1.6
    scene.background = new T.Color(0.004, 0.006, 0.011)
    scene.add(new T.HemisphereLight(0xe1edff, 0xbb9570, 0.64))
    for (const e of makeRig(1).slice(0, 3)) {
      const light = new T.DirectionalLight(
        new T.Color().setRGB(e.radiance.x, e.radiance.y, e.radiance.z),
        2.48
      )
      light.position.copy(e.center)
      scene.add(light)
    }
    const table = new T.ShaderMaterial({
      uniforms: { dims: { value: new T.Vector2(width, depth) }, roundBase: { value: round } },
      vertexShader: flatVertex,
      fragmentShader: `
        varying vec3 P;
        uniform vec2 dims;
        uniform bool roundBase;
        void main(){
          vec2 x=P.xz/dims.x,p=P.xz/dims;
          vec2 v=x-vec2(-.05,-.24);
          float L=exp(-2.5*dot(v,v));
          vec3 col=vec3(.003,.004,.007)+vec3(.028,.036,.052)*L;
          float shadow=roundBase?length(p)-.5:length(max(abs(p)-.492,0.));
          col*=.16+.84*smoothstep(-.005,.14,shadow);
          float fade=1.-smoothstep(.36,1.06,length(x));
          vec2 d=fract(x*19.+.5)-.5;
          float r=length(d),aa=max(.001,fwidth(r));
          float rim=exp(-2000.*(r-.092)*(r-.092))*max(.0,.35+d.y*7.-d.x*2.);
          col=col*(1.-.76*fade*(1.-smoothstep(.062-aa,.072+aa,r)))+.032*fade*rim;
          float noise=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))))-.5;
          gl_FragColor=vec4(col+.0014*noise,1.);
        }`
    })
    plate(scene, table, width * 60, width * 60, floor)
  }
  frame(width: number, depth: number, air: boolean) {
    const base = new T.Group(),
      { silver, steel, dark, brass, obsidian } = this
    this.scene.add(base)
    block(base, obsidian, width + 8.8, 2.1, depth + 10.8, 0.88, 0, -3.18, 1)
    block(base, steel, width + 9.5, 0.48, depth + 11.5, 0.21, 0, -2.25, 1)
    block(base, dark, width + 10, 2.4, depth + 12, 1, 0, -1.25, 1)
    const print = millimeterRail(width)
    this.maps.push(print)
    plate(
      base,
      new T.MeshBasicMaterial({ map: print, transparent: true, depthWrite: false }),
      width,
      3.5,
      0.03,
      0,
      depth / 2 + 3.95
    )
    for (const sign of [-1, 1]) {
      const z = sign * (depth / 2 + 0.45),
        x = sign * (width / 2 + 0.45)
      block(base, silver, width + 2, 0.39, 0.96, 0.14, 0, 0.12, z)
      block(base, silver, 0.96, 0.39, depth, 0.14, x, 0.12, 0)
      block(base, brass, 0.15, 0.06, depth - 3, 0.025, x + sign * 1.1, 0.02, 0)
      block(base, obsidian, 0.36, 0.11, depth - 5, 0.04, x + sign * 2.65, 0.02, 0)
      if (air) {
        const led = new T.MeshBasicMaterial({ color: sign < 0 ? 0xa1edff : 0xf6cb86 })
        for (let i = -6; i <= 6; i++)
          block(base, led, 0.45, 0.12, 3.7, 0.045, x + sign * 2.65, 0.075, i * 5.5)
      }
      for (const end of [-1, 1]) {
        const ax = sign * (width / 2 + 2.9),
          az = end * (depth / 2 + 2.5)
        disk(base, obsidian, 1.24, 0.16, 0.03, ax, az, 36)
        disk(base, steel, 0.98, 0.19, 0.1, ax, az, 36)
        ring(base, silver, 0.91, 0.048, 0.192, ax, az)
        disk(base, obsidian, 0.48, 0.1, 0.16, ax, az, 6)
      }
    }
    block(base, brass, width - 2, 0.07, 0.12, 0.025, 0, 0.015, -depth / 2 - 2.48)
    return base
  }
  dispose() {
    const materials = new Set<T.Material>(),
      shapes = new Set<T.BufferGeometry>()
    this.scene.traverse((o) => {
      if (o instanceof T.Mesh || o instanceof T.Line || o instanceof T.Points) {
        shapes.add(o.geometry)
        for (const m of [o.material].flat()) materials.add(m)
      }
    })
    shapes.forEach((g) => g.dispose())
    materials.forEach((m) => m.dispose())
    this.maps.forEach((t) => t.dispose())
    this.scene.clear()
  }
}
