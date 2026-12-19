import * as T from 'three'
import type { State } from '../state'
import { conductors, spec } from '../optics/constants'
import fresnelURL from '../optics/fresnel.bin?url'
import filmURL from '../optics/thinfilm.bin?url'
import brdfURL from '../optics/brdf.bin?url'
import integrals from '../optics/integrals.json' with { type: 'json' }

const V = T.Vector3
export class RectEmitter {
  center = new V()
  axisU = new V()
  axisV = new V()
  normal = new V()
  radiance = new V()
  halfSize = new T.Vector2()
  set(x: number, y: number, z: number, w: number, h: number, power: number, twist: number, span = 1) {
    this.center.set(x, y, z).multiplyScalar(span)
    this.normal.copy(this.center).normalize().negate()
    this.axisU
      .set(1, 0, 0)
      .addScaledVector(this.normal, -this.normal.x)
      .normalize()
      .applyAxisAngle(this.normal, twist)
    this.axisV.crossVectors(this.normal, this.axisU).normalize()
    this.halfSize.set(w * span, h * span)
    this.radiance.setScalar(power)
    return this
  }
}
export function makeRig(span: number) {
  const key = new RectEmitter().set(-1.1, 1.17, -0.73, 0.78, 0.96, 1, -0.3, span)
  const fill = new RectEmitter().set(0.92, 0.64, 0.92, 0.56, 1.1, 0.24, 0.2, span)
  const rim = new RectEmitter().set(0.98, 0.56, -1.08, 0.185, 1.18, 1.05, 0.35, span)
  key.radiance.multiply(new V(1, 0.973, 0.929))
  fill.radiance.multiply(new V(0.9, 0.956, 1))
  rim.radiance.multiply(new V(0.91, 0.95, 1))
  return [key, fill, rim, new RectEmitter()]
}
export function placeSweep(rig: RectEmitter[], s: State, span: number, elevation: number) {
  const sweep = rig[3],
    a = s.sweep
  if (s.steelProbe) {
    // Normal-incidence goniometric check on the existing folded coupon.
    // A small square softbox separates the two GGX slope widths.
    sweep.center.fromArray(spec.steel.probe).add(new V(a * 8, 12.2, 0))
    sweep.axisU.set(1, 0, 0)
    sweep.axisV.set(0, 0, 1)
    sweep.normal.set(0, -1, 0)
    sweep.halfSize.setScalar(0.176)
    sweep.radiance.setScalar(75)
  } else if (s.id === 0 && !s.comparison) {
    sweep.set(0.635 + a * 1.22, 0.866, -1.04, 0.043, 0.93, 2.55, 0.16, span)
  } else {
    const tube = s.id === 8,
      angle = elevation
    const x = a * 1.52 + ([1, 11, 12].includes(s.id) ? 0.39 : [6, 9].includes(s.id) ? 0.41 : -0.19)
    sweep.set(
      x,
      1.36 * Math.sin(angle),
      -1.36 * Math.cos(angle),
      tube ? 0.082 : [6, 9].includes(s.id) ? 0.031 : 0.071,
      0.89,
      2.1,
      s.id === 7 ? 0.07 : -0.32,
      span
    )
  }
}
/** A single spectral-neutral, equirectangular radiance field. No photographic textures. */
export function buildPMREM(renderer: T.WebGLRenderer) {
  const w = 512,
    h = w / 2,
    buffer = new Uint16Array(w * h * 4),
    lamps = makeRig(1).slice(0, 3)
  const flags = [
    new RectEmitter().set(-0.83, 0.27, 0.98, 0.29, 1.3, 0, 0.1),
    new RectEmitter().set(0.72, 0.62, -0.86, 0.11, 1.16, 0, 0.35)
  ]
  const ray = new V(),
    c = new V()
  for (let y = 0; y < h; y++) {
    const lat = ((y + 0.5) / h - 0.5) * Math.PI
    for (let x = 0; x < w; x++) {
      const lon = ((x + 0.5) / w - 0.5) * 2 * Math.PI
      ray.set(Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon))
      const base = 0.034 + 0.048 * Math.max(0, ray.y) + 0.009 * ray.z
      c.set(base * 1.025, base, base * 0.98)
      for (const l of [...lamps, ...flags]) {
        const d = ray.dot(l.normal)
        if (d > -0.01) continue
        const t = l.center.dot(l.normal) / d
        const a = (ray.dot(l.axisU) * t) / l.halfSize.x,
          b = (ray.dot(l.axisV) * t) / l.halfSize.y
        if (Math.abs(a) <= 1 && Math.abs(b) <= 1)
          c.copy(l.radiance).multiplyScalar(1 - 0.17 * (a * a + b * b))
      }
      const k = (y * w + x) * 4
      for (let j = 0; j < 3; j++) buffer[k + j] = T.DataUtils.toHalfFloat(c.getComponent(j))
      buffer[k + 3] = T.DataUtils.toHalfFloat(1)
    }
  }
  const tex = new T.DataTexture(buffer, w, h, T.RGBAFormat, T.HalfFloatType)
  tex.mapping = T.EquirectangularReflectionMapping
  tex.colorSpace = T.LinearSRGBColorSpace
  tex.minFilter = tex.magFilter = T.LinearFilter
  tex.needsUpdate = true
  const generator = new T.PMREMGenerator(renderer)
  const target = generator.fromEquirectangular(tex)
  generator.dispose()
  tex.dispose()
  return target
}
async function readLUT(url: string, width: number, height: number) {
  const bytes = url.startsWith('data:')
    ? Uint8Array.from(atob(url.split(',')[1]), (v) => v.charCodeAt(0)).buffer
    : await (await fetch(url)).arrayBuffer()
  if (bytes.byteLength !== width * height * 8) throw Error('光学查找表长度不正确')
  const tex = new T.DataTexture(new Uint16Array(bytes), width, height, T.RGBAFormat, T.HalfFloatType)
  tex.minFilter = tex.magFilter = T.LinearFilter
  tex.needsUpdate = true
  return tex
}
export async function loadOptics() {
  const [fresnel, film, brdf] = await Promise.all([
    readLUT(fresnelURL, 256, conductors.length),
    readLUT(filmURL, spec.film.width, spec.film.height * 2),
    readLUT(brdfURL, 64, 48)
  ])
  return { fresnel, film, brdf, rainbow: integrals.rainbow.map((v) => new V().fromArray(v)) }
}
export function tubeRadiance(s: State) {
  const col = integrals.emissions[s.color],
    gain = s.equalY ? integrals.emissions[0].luminance / col.luminance : 1
  return new V()
    .fromArray(col.rgb)
    .multiplyScalar(0.0086 * gain * (2 ** (-s.years / spec.tube.halfLife) + s.uv * 14))
}
