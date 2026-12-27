import * as T from 'three'
import { radicalInverse } from '../optics/reference'
import { capacity } from './model'
import type { Target } from './model'
import { detector, screenBundle, marker } from './optics'
import type { Reading } from './optics'

/** A small asymmetric resolution target shared by the luminous plate and
 * detector. Coordinates are in the object plane. No system fonts required. */
function plate() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 512
  const texture = new T.CanvasTexture(canvas)
  texture.colorSpace = T.SRGBColorSpace
  texture.anisotropy = 4
  return {
    texture,
    paint(pattern: Target) {
      const ctx = canvas.getContext('2d')!
      ctx.setTransform(5.12, 0, 0, 5.12, 0, 0)
      ctx.fillStyle = '#000'
      ctx.fillRect(0, 0, 100, 100)
      ctx.fillStyle = '#fff6d7'
      if (pattern === 'reticle') {
        // The two traced points must sit on luminous features of the plate:
        // the upper fiducial at (50,7), and the asymmetric spot at (78,86).
        ctx.strokeStyle = '#fff6dc'
        const circle = (radius: number, width: number, begin = 0, end = Math.PI * 2) => {
          ctx.beginPath()
          ctx.lineWidth = width
          ctx.arc(50, 50, radius, begin, end)
          ctx.stroke()
        }
        circle(39.5, 3.7, 1.2, 6.92)
        circle(22, 2)
        ctx.save()
        ctx.translate(50, 50)
        for (let i = 0; i < 48; i++) {
          if (i < 5 || i > 8) {
            const major = i % 12 === 0
            ctx.fillRect(major ? -1.65 : -0.78, -36, major ? 3.3 : 1.56, major ? 29 : i % 3 === 0 ? 8 : 4)
          }
          ctx.rotate(Math.PI / 24)
        }
        ctx.restore()
        ctx.beginPath()
        ctx.moveTo(50, 0)
        ctx.lineTo(57, 11)
        ctx.lineTo(43, 11)
        ctx.fill()
        ctx.fillRect(47.5, 47.5, 5, 5)
      } else if (pattern === 'letter') {
        ctx.beginPath()
        ctx.moveTo(18, 0)
        for (const [x, y] of [
          [85, 0],
          [85, 15],
          [36, 15],
          [36, 43],
          [73, 43],
          [73, 58],
          [36, 58],
          [36, 100],
          [18, 100]
        ])
          ctx.lineTo(x, y)
        ctx.fill()
      } else if (pattern === 'arrow') {
        ctx.beginPath()
        ctx.moveTo(50, 0)
        for (const [x, y] of [
          [89, 43],
          [61, 43],
          [61, 100],
          [39, 100],
          [39, 43],
          [11, 43]
        ])
          ctx.lineTo(x, y)
        ctx.fill()
      } else {
        for (let i = 0; i < 3; i++) {
          ctx.fillRect(4 + 16 * i, 0, 8, 45)
          ctx.fillRect(55, 16 * i, 41, 8)
          ctx.fillRect(4 + 8 * i, 56, 4, 44)
          ctx.fillRect(31, 56 + 8 * i, 25, 4)
        }
      }
      ctx.fillStyle = pattern === 'reticle' ? '#ff9931' : '#ff721e'
      ctx.beginPath()
      ctx.arc((0.5 + marker.right) * 100, (0.5 - marker.up) * 100, marker.radius * 100, 0, 2 * Math.PI)
      ctx.fill()
      texture.needsUpdate = true
    }
  }
}
export const quadVertex = `varying vec2 coord;
void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}`
const samples = 192
const count = capacity + 1
const fragment = `
  uniform sampler2D objectMap;
  uniform vec2 objectAt;
  uniform float gain;
  uniform vec2 masks[${count}];
  uniform vec4 disk[${samples / 2}];
  uniform int maskCount, sampleCount;
  varying vec2 coord;
  vec3 illuminate(vec2 q,vec2 v) {
    vec2 u=objectAt.x*q+objectAt.y*v+0.5;
    if(any(greaterThan(abs(u-.5),vec2(.5))))return vec3(0.);
    for(int i=0;i<${count};i++){
      if(i>=maskCount)break;
      vec2 d=masks[i].x*q+masks[i].y*v;
      if(dot(d,d)>1.)return vec3(0.);
    }
    return textureLod(objectMap,u,0.).rgb;
  }
  void main(){
    vec2 q=(coord-.5)*vec2(${detector.width}.,${detector.height}.);
    // If the entire integration disk misses the finite plate, all terms
    // vanish. This exact support bound also holds at focus.
    if(sampleCount==0||any(greaterThan(abs(objectAt.x*q),vec2(.5+abs(objectAt.y))))){
      gl_FragColor=vec4(0.,0.,0.,1.);
      return;
    }
    vec3 energy=vec3(0.);
    if(sampleCount==1)energy=illuminate(q,vec2(0.));
    else for(int i=0;i<${samples / 2};i++){
      if(i*2>=sampleCount)break;
      energy+=illuminate(q,disk[i].xy)+illuminate(q,disk[i].zw);
    }
    gl_FragColor=vec4(1.-exp(-gain*energy/float(max(sampleCount,1))),1.);
  }`
function directions() {
  const a = new Float32Array(2 * samples)
  for (let i = 0; i < samples; i++) {
    const t = 2.399963229728653 * i,
      r = Math.sqrt(radicalInverse(i + 1))
    a[2 * i] = r * Math.cos(t)
    a[2 * i + 1] = r * Math.sin(t)
  }
  return a
}
export class Detector {
  readonly target = new T.WebGLRenderTarget(504, 354, { depthBuffer: false })
  readonly plate = plate()
  private pattern?: Target
  private last = ''
  private uniforms = {
    objectMap: { value: this.plate.texture },
    objectAt: { value: new T.Vector2() },
    gain: { value: 0 },
    masks: { value: new Float32Array(count * 2) },
    disk: { value: directions() },
    maskCount: { value: 0 },
    sampleCount: { value: 0 }
  }
  private mesh = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: quadVertex,
      fragmentShader: fragment,
      depthTest: false,
      depthWrite: false
    })
  )
  private camera = new T.Camera()
  passes = 0
  get samples() {
    return this.uniforms.sampleCount.value
  }
  constructor() {
    this.mesh.frustumCulled = false
  }
  update(renderer: T.WebGLRenderer, reading: Reading, quick: boolean) {
    const pattern = reading.object?.target ?? 'letter'
    if (pattern !== this.pattern) {
      this.plate.paint(pattern)
      this.pattern = pattern
    }
    const b = screenBundle(reading)
    const height = reading.object?.height ?? 1
    const n = !b ? 0 : Math.abs(b.image[1]) < 1e-6 && !b.tests.length ? 1 : quick ? 32 : samples
    const key = JSON.stringify([pattern, height, b, n])
    if (key === this.last) return
    this.last = key
    const u = this.uniforms
    u.gain.value = b ? 150 * b.radius * b.radius : 0
    u.maskCount.value = b?.tests.length ?? 0
    u.sampleCount.value = n
    if (b) {
      u.objectAt.value.set(b.image[0] / height, b.image[1] / height)
      b.tests.forEach((t, i) => {
        u.masks.value[2 * i] = t.a
        u.masks.value[2 * i + 1] = t.b
      })
    }
    renderer.setRenderTarget(this.target)
    renderer.render(this.mesh, this.camera)
    this.passes++
  }
  dispose() {
    this.target.dispose()
    this.plate.texture.dispose()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}
