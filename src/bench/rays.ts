import * as T from 'three'
import type { Ray, RayPoint } from './optics'
import { axis } from './instrument'
import { capacity } from './model'

const max = 6 * 16 * (capacity + 1)
// A faint sheet between the two marginal rays visualises the illuminated
// meridional section. Its shape follows the clipped rays, never the virtual
// extensions. It is a display aid, not a radiometric scattering model.
class Pencil {
  private buffer = new T.InterleavedBuffer(new Float32Array(2 * 12 * (capacity + 1) * 7), 7).setUsage(
    T.DynamicDrawUsage
  )
  private geometry = new T.BufferGeometry()
  private material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    side: T.DoubleSide,
    forceSinglePass: true,
    vertexShader: `
      attribute vec3 tint;
      attribute float transverse;
      varying vec3 beam;
      varying float t;
      void main(){
        beam=tint;t=transverse;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec3 beam;
      varying float t;
      void main(){
        float edge=1.-smoothstep(.2,1.,abs(t));
        gl_FragColor=vec4(beam*(.10+.90*edge),1.);
      }`
  })
  readonly mesh = new T.Mesh(this.geometry, this.material)
  constructor() {
    this.geometry.setAttribute('position', new T.InterleavedBufferAttribute(this.buffer, 3, 0))
    this.geometry.setAttribute('tint', new T.InterleavedBufferAttribute(this.buffer, 3, 3))
    this.geometry.setAttribute('transverse', new T.InterleavedBufferAttribute(this.buffer, 1, 6))
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 1
  }
  update(rays: Ray[]) {
    const a = this.buffer.array
    let n = 0
    for (const band of ['warm', 'cool'] as const) {
      const pass = rays.filter((r) => r.band === band && r.blocked === null)
      if (pass.length < 2) continue
      const left = pass[0].points,
        right = pass[pass.length - 1].points
      const tint = band === 'warm' ? [0.024, 0.015, 0.006] : [0.004, 0.012, 0.018]
      const point = (p: RayPoint, t: number) => {
        a[n++] = p.x
        a[n++] = axis + p.y
        a[n++] = p.z ?? 0
        a[n++] = tint[0]
        a[n++] = tint[1]
        a[n++] = tint[2]
        a[n++] = t
      }
      for (let k = 1; k < left.length; k++) {
        const l = left[k - 1],
          r = right[k - 1],
          L = left[k],
          R = right[k]
        const before = r.y - l.y,
          after = R.y - L.y
        if (before * after < -1e-10) {
          // Insert the exact crossing instead of drawing a folded quad.
          const t = before / (before - after)
          const at = {
            x: l.x + (L.x - l.x) * t,
            y: l.y + (L.y - l.y) * t,
            z: (l.z ?? 0) + ((L.z ?? 0) - (l.z ?? 0)) * t
          }
          point(l, -1)
          point(r, 1)
          point(at, 0)
          point(at, 0)
          point(L, -1)
          point(R, 1)
        } else {
          point(l, -1)
          point(r, 1)
          point(L, -1)
          point(L, -1)
          point(r, 1)
          point(R, 1)
        }
      }
    }
    this.mesh.visible = n > 0
    this.geometry.setDrawRange(0, n / 7)
    this.buffer.clearUpdateRanges()
    this.buffer.addUpdateRange(0, n)
    this.buffer.needsUpdate = n > 0
  }
  dispose() {
    this.geometry.dispose()
    this.material.dispose()
  }
}
/** Constant apparent width for the sampled meridional rays. The fragment
 * profile gives each segment a fine core and a separate low-energy halo. */
export class Beams {
  private pencil = new Pencil()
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
        p.xy+=n*signY*20./resolution*p.w;
        sideRay=signY*sign(other.x-position.x);
        colorRay=tint;
        gl_Position=p;
      }`,
    fragmentShader: `
      varying vec3 colorRay;
      varying float sideRay;
      void main(){
        float d=sideRay*10.;
        gl_FragColor=vec4(colorRay*(exp(-6.*d*d)+.081*exp(-.33*d*d)+.017*exp(-.035*d*d)),1.);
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
    this.mesh.add(this.pencil.mesh)
  }
  update(rays: Ray[], w: number, h: number) {
    this.resolution.set(w, h)
    this.pencil.update(rays)
    this.mesh.visible = rays.length > 0
    if (!rays.length) return
    const a = this.data.array
    let n = 0
    for (const ray of rays) {
      const rgb =
        ray.band === 'warm'
          ? [1.07, 0.74, 0.39]
          : ray.band === 'cool'
            ? [0.36, 0.61, 0.73]
            : [0.56, 0.64, 0.74]
      const power = ray.blocked !== null ? 0.105 : ray.band === 'axis' ? 0.09 : 0.52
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
    this.pencil.dispose()
    this.geometry.dispose()
    this.material.dispose()
  }
}
