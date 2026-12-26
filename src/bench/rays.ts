import * as T from 'three'
import type { Ray } from './optics'
import { axis } from './instrument'
import { capacity } from './model'

const max = 6 * 16 * (capacity + 1)
/** Constant apparent width for the sampled meridional rays. The fragment
 * profile gives each segment a fine core and a separate low-energy halo. */
export class Beams {
  private data = new T.InterleavedBuffer(new Float32Array(max * 10), 10).setUsage(T.DynamicDrawUsage)
  private resolution = new T.Vector2()
  private geometry = new T.BufferGeometry()
  private material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    side: T.DoubleSide,
    forceSinglePass: true,
    uniforms: { resolution: { value: this.resolution } },
    vertexShader: `
      attribute vec3 other;
      attribute float signY;
      attribute vec3 tint;
      uniform vec2 resolution;
      varying vec3 colorRay;
      varying float sideRay;
      void main(){
        vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.);
        vec4 q=projectionMatrix*modelViewMatrix*vec4(other,1.);
        vec2 delta=(q.xy/q.w-p.xy/p.w)*resolution;
        vec2 n=normalize(vec2(-delta.y,delta.x)+1.e-7);
        p.xy+=n*signY*11./resolution*p.w;
        sideRay=signY*sign(other.x-position.x);
        colorRay=tint;
        gl_Position=p;
      }`,
    fragmentShader: `
      varying vec3 colorRay;
      varying float sideRay;
      void main(){
        float d=sideRay*5.5;
        gl_FragColor=vec4(colorRay*(exp(-4.1*d*d)+.071*exp(-.135*d*d)),1.);
      }`
  })
  readonly mesh = new T.Mesh(this.geometry, this.material)
  constructor() {
    for (const [name, size, offset] of [
      ['position', 3, 0],
      ['other', 3, 3],
      ['signY', 1, 6],
      ['tint', 3, 7]
    ] as const) {
      this.geometry.setAttribute(name, new T.InterleavedBufferAttribute(this.data, size, offset))
    }
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 3
  }
  update(rays: Ray[], w: number, h: number) {
    this.resolution.set(w, h)
    this.mesh.visible = rays.length > 0
    if (!rays.length) return
    const a = this.data.array
    let n = 0
    for (const ray of rays) {
      const rgb =
        ray.band === 'warm'
          ? [1.52, 0.69, 0.152]
          : ray.band === 'cool'
            ? [0.115, 0.665, 1.16]
            : [0.56, 0.64, 0.74]
      const power = ray.blocked !== null ? 0.16 : ray.band === 'axis' ? 0.15 : 0.76
      for (let k = 1; k < ray.points.length; k++) {
        const l = ray.points[k - 1],
          r = ray.points[k]
        if (l.x === r.x) continue
        for (const v of [-1, 2, 1, -1, -2, 2]) {
          const right = Math.abs(v) === 2,
            p = right ? r : l,
            t = right ? l : r
          a[n++] = p.x
          a[n++] = axis + p.y
          a[n++] = p.z ?? 0
          a[n++] = t.x
          a[n++] = axis + t.y
          a[n++] = t.z ?? 0
          a[n++] = Math.sign(v) * (right ? -1 : 1)
          a[n++] = power * rgb[0]
          a[n++] = power * rgb[1]
          a[n++] = power * rgb[2]
        }
      }
    }
    this.geometry.setDrawRange(0, n / 10)
    this.data.clearUpdateRanges()
    this.data.addUpdateRange(0, n)
    this.data.needsUpdate = true
  }
  dispose() {
    this.geometry.dispose()
    this.material.dispose()
  }
}
