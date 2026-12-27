import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { optic } from '../geometry/optics'
import { lenses } from '../optics/bench'
import { makeRig } from '../render/studio'
import type { Detector } from './screen'
import type { Setup, ElementSpec } from './model'
import { capacity, isLens } from './model'
import { blades, studioFloor, glass, ruler } from './surfaces'
import { detector } from './optics'

export const axis = 154
const half = Math.PI / 2
const tau = Math.PI * 2
const material = (color: number, metalness = 0.76, roughness = 0.31) =>
  new T.MeshStandardMaterial({ color, metalness, roughness })
const ink = (color: number, map?: T.Texture) =>
  new T.MeshBasicMaterial({ color, map: map ?? null, side: T.DoubleSide })
type Batch = { mesh: T.InstancedMesh; owners: number[] }
/** Batch by geometry/material, retaining a per-instance mapping for picking.
 * Editing an aperture or crossing two mounts never recreates GL buffers. */
export class Instrument {
  readonly scene = new T.Scene()
  private floor = studioFloor()
  private ruler = ruler()
  private temp = new T.Object3D()
  private raycaster = new T.Raycaster()
  private batches = new Map<string, Batch>()
  private geo = {
    block: new RoundedBoxGeometry(1, 1, 1, 2, 0.075),
    solid: new T.BoxGeometry(),
    post: new T.CylinderGeometry(1, 1, 1, 40),
    bolt: new T.CylinderGeometry(1, 1, 1, 8),
    face: new T.PlaneGeometry(),
    hoop: new T.TorusGeometry(1, 0.047, 12, 128),
    trim: new T.TorusGeometry(1, 0.013, 8, 128),
    band: new T.CylinderGeometry(1, 1, 1, 128, 1, true),
    convex: optic(lenses[0], 128, 18),
    concave: optic(lenses[2], 128, 18)
  }
  private mat
  private active = 0
  private key = ''
  constructor(environment: T.Texture, sensor: Detector) {
    this.scene.environment = environment
    this.scene.environmentIntensity = 1.62
    this.scene.background = new T.Color(0, 0, 0)
    this.scene.add(this.floor.mesh)
    this.scene.add(new T.HemisphereLight(0xeceef2, 0x867d72, 0.72))
    for (const e of makeRig(1).slice(0, 3)) {
      const l = new T.DirectionalLight(new T.Color().setRGB(e.radiance.x, e.radiance.y, e.radiance.z), 2.65)
      l.position.copy(e.center)
      this.scene.add(l)
    }
    this.mat = {
      graphite: material(0x504f4d, 0.81, 0.33),
      enamel: material(0x222427, 0.58, 0.4),
      edge: material(0x96958f, 0.81, 0.26),
      chrome: material(0xcfd0cf, 0.92, 0.19),
      brass: material(0xd2aa67, 0.82, 0.27),
      black: material(0x111215, 0.34, 0.43),
      lit: ink(0xffc560),
      pale: ink(0xc2cbd1),
      scale: ink(0xffffff, this.ruler),
      aperture: blades(),
      glass: glass(),
      print: ink(0xffffff, sensor.plate.texture),
      detector: ink(0xffffff, sensor.target.texture)
    }
    this.mat.print.color.multiplyScalar(1.78)
    this.mat.detector.color.multiplyScalar(1.51)
    this.mat.graphite.side = T.DoubleSide
    this.mat.edge.side = T.DoubleSide
  }
  private put(
    g: keyof typeof this.geo,
    m: keyof typeof this.mat,
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
    rx = 0,
    ry = 0,
    rz = 0
  ) {
    const key = g + '-' + m
    let batch = this.batches.get(key)
    if (!batch) {
      const mesh = new T.InstancedMesh(this.geo[g], this.mat[m], capacity * 16 + 80)
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
      mesh.count = 0
      mesh.frustumCulled = false
      if (m === 'glass') mesh.renderOrder = 2
      this.scene.add(mesh)
      batch = { mesh, owners: [] }
      this.batches.set(key, batch)
    }
    this.temp.position.set(x, y, z)
    this.temp.scale.set(sx, sy, sz)
    this.temp.rotation.set(rx, ry, rz)
    this.temp.updateMatrix()
    const i = batch.mesh.count++
    batch.mesh.setMatrixAt(i, this.temp.matrix)
    batch.owners[i] = this.active
    return batch.mesh
  }
  private rail() {
    this.active = 0
    this.put('solid', 'enamel', 500, -19, 0, 1058, 30, 64)
    this.put('solid', 'graphite', 500, -5, 0, 1058, 9, 68)
    for (const sign of [-1, 1]) {
      this.put('post', 'chrome', 500, 2, sign * 22, 5, 1056, 5, 0, 0, half)
      this.put('solid', 'edge', 500, -1, sign * 33, 1058, 1, 2)
      this.put('solid', 'edge', 500, -30, sign * 32, 1056, 1, 1)
      this.put('solid', 'black', 500, -12, sign * 32, 1058, 4, 2)
      this.put('face', 'scale', 500, -10.7, sign * 40.8, 1024, 20, 1, -sign * 0.76, sign < 0 ? Math.PI : 0)
    }
    this.put('solid', 'black', 500, -0.38, 0, 1058, 2, 8)
    this.put('solid', 'brass', 500, 0.72, 0, 1058, 0.5, 1.1)
    for (const x of [-23, 1023]) {
      this.put('block', 'graphite', x, -15, 0, 18, 47, 98)
      this.put('block', 'edge', x, 7, 0, 18, 5, 96)
      for (const z of [-36, 36]) {
        this.put('bolt', 'black', x, 9.6, z, 4, 1, 4)
        this.put('bolt', 'chrome', x, 10, z, 2, 1, 2)
      }
      this.put('bolt', 'edge', x, -15, 49, 5, 3, 5, half)
      this.put('bolt', 'black', x, -15, 51, 2.8, 2, 2.8, half)
    }
  }
  private mount(p: ElementSpec, selected: boolean) {
    const { x } = p
    const accent = selected ? 'brass' : 'edge'
    const tick = selected ? 'lit' : 'pale'
    this.active = p.id
    this.put('block', 'enamel', x, 8, 0, 34, 15, 94)
    this.put('block', accent, x, 16, 0, 33, 3, 93)
    this.put('block', 'graphite', x, 20, 0, 32, 7, 88)
    this.put('block', 'graphite', x, 4, 45, 33, 18, 8)
    this.put('solid', tick, x, 4, 49.25, 2, 15, 0.45)
    this.put('post', 'edge', x, 15, 49, 6, 10, 6, half)
    this.put('bolt', 'graphite', x, 15, 58, 8, 11, 8, half)
    this.put('post', accent, x, 15, 64, 6.2, 1.8, 6.2, half)
    this.put('bolt', 'black', x, 15, 65, 2.3, 1.8, 2.3, half)
    for (const z of [-34, 34]) {
      this.put('post', 'black', x, 23.6, z, 4.7, 1.5, 4.7)
      this.put('bolt', 'chrome', x, 24, z, 3, 1.6, 3)
    }
    const rise = isLens(p) ? p.diameter / 2 + 5 : p.kind === 'iris' ? 83 : p.kind === 'object' ? 63 : 66
    const end = axis - rise
    this.put('post', 'graphite', x, 29, 0, 12, 12, 12)
    this.put('post', accent, x, 35, 0, 12.4, 2, 12.4)
    this.put('post', 'graphite', x, 43, 0, 10.3, 14, 10.3)
    this.put('post', 'chrome', x, (50 + end) / 2, 0, 6.8, end - 50 + 4, 6.8)
    this.put('post', 'edge', x, 50, 0, 10.6, 2, 10.6)
    this.put('post', 'enamel', x, 30, 0, 12.14, 5.2, 12.14)
    this.put('post', 'black', x, 52, 0, 7.4, 1.9, 7.4)
    this.put('post', 'edge', x, 25.1, 0, 12.5, 1.1, 12.5)
    this.put('post', 'graphite', x, end - 4, 0, 9.6, 12, 9.6)
    this.put('post', accent, x, end - 10, 0, 9.8, 2, 9.8)
    this.put('bolt', 'enamel', x, 41, 12, 5.2, 12, 5.2, half)
    this.put('post', 'edge', x, 41, 19, 4.4, 2.7, 4.4, half)
    if (p.kind === 'screen' || p.kind === 'object') {
      const screen = p.kind === 'screen'
      const w = screen ? detector.width : 106,
        h = screen ? detector.height : 112
      this.put('block', 'graphite', x, axis, 0, 11, h + 16, w + 16)
      for (const side of [-1, 1]) {
        const f = x + side * 5.6
        this.put('face', accent, f, axis, 0, w + 6, h + 6, 1, 0, half)
        this.put('face', 'black', f + side * 0.2, axis, 0, w + 3, h + 3, 1, 0, half)
        if (screen) this.put('face', 'detector', f + side * 0.4, axis, 0, w, h, 1, 0, half)
        else this.put('face', 'print', f + side * 0.4, axis, 0, p.height, p.height, 1, 0, half)
        for (const a of [-1, 1])
          for (const b of [-1, 1]) {
            this.put('bolt', 'chrome', f, axis + a * (h / 2 + 5), b * (w / 2 + 5), 1.6, 1.2, 1.6, 0, 0, half)
          }
      }
      this.put('solid', accent, x, axis + h / 2 + 8, 0, 8, 1, 44)
      this.put('solid', 'edge', x, axis, w * 0.5 + 8, 8, h + 2, 0.9)
      this.put('solid', tick, x, axis, w * 0.5 + 8.9, 8, 1.6, 0.9)
      return
    }
    const iris = p.kind === 'iris'
    const r = iris ? 76 : p.diameter / 2
    const R = r / 0.955
    this.put('band', 'graphite', x, axis, 0, R * 1.04, 15, R * 1.04, 0, 0, half)
    this.put('band', 'enamel', x, axis, 0, R * 1.045, 6.2, R * 1.045, 0, 0, half)
    this.put('trim', 'brass', x, axis, 0, R * 1.041, R * 1.041, R * 1.041, 0, half)
    this.put('band', 'edge', x, axis, 0, r, 14, r, 0, 0, half)
    for (const i of [-1, 1]) {
      this.put('hoop', 'graphite', x + i * 6.9, axis, 0, R, R, R, 0, half)
      this.put('trim', accent, x + i * (7.3 + R * 0.046), axis, 0, R, R, R, 0, half)
      this.put('trim', 'chrome', x + i * 4.7, axis, 0, r, r, r, 0, half)
      this.put('trim', 'edge', x + i * 3.2, axis, 0, R * 1.042, R * 1.042, R * 1.042, 0, half)
    }
    this.put('block', 'graphite', x, axis + R * 1.04, 0, 14, 5, 19)
    this.put('solid', tick, x, axis + R * 1.04 + 2.8, 0, 10, 0.8, 3)
    if (iris) {
      const m = this.put('face', 'aperture', x, axis, 0, 2 * r, 2 * r, 1, 0, half)
      m.setColorAt(m.count - 1, new T.Color(p.diameter / (r * 2), 1, 1))
      this.put('post', 'brass', x, axis, 85, 4, 15, 4, half)
      this.put('bolt', 'graphite', x, axis, 94, 6, 9, 6, half)
    } else {
      this.put(p.kind, 'glass', x, axis, 0, r / 12.5, 1.68, r / 12.5, 0, 0, -half)
    }
  }
  sync(s: Setup) {
    const key = JSON.stringify([
      s.selected,
      s.elements.map((p) => [p.id, p.x, p.kind, 'diameter' in p ? p.diameter : 'height' in p ? p.height : 0])
    ])
    if (this.key === key) return
    this.key = key
    this.floor.update(s)
    for (const { mesh } of this.batches.values()) mesh.count = 0
    this.rail()
    for (const p of s.elements) this.mount(p, p.id === s.selected)
    for (const { mesh } of this.batches.values()) {
      mesh.visible = !!mesh.count
      if (!mesh.count) continue
      if (mesh.count > mesh.instanceMatrix.count) throw Error('Instrument batch overflow')
      mesh.boundingSphere = null
      mesh.instanceMatrix.clearUpdateRanges()
      mesh.instanceMatrix.addUpdateRange(0, 16 * mesh.count)
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    }
  }
  pick(x: number, y: number, camera: T.Camera) {
    this.raycaster.setFromCamera(new T.Vector2(x, y), camera)
    let nearest = Infinity,
      owner = 0
    for (const { mesh, owners } of this.batches.values()) {
      if (!mesh.visible) continue
      const hit = this.raycaster.intersectObject(mesh, false)[0]
      if (hit && hit.distance < nearest) {
        nearest = hit.distance
        owner = owners[hit.instanceId!]
      }
    }
    return owner
  }
  dispose() {
    for (const { mesh } of this.batches.values()) mesh.dispose()
    for (const g of Object.values(this.geo)) g.dispose()
    for (const m of Object.values(this.mat)) m.dispose()
    this.ruler.dispose()
    this.floor.mesh.geometry.dispose()
    this.floor.mesh.material.dispose()
  }
}
