import * as T from 'three'
import type { Viewer } from '../render/renderer'
import { quadVertex } from '../bench/screen'
import { buildTable } from './felt'
import { atlas, guidelines, makeCue, resin } from './equipment'
import { FALL, type PoolGame } from './game'
import { legal } from './rules'
import { X, Z, R, pockets, freeSpot } from './table'
import type { Point } from '../matter/rolling'

const up = new T.Vector3(0, 1, 0),
  point = new T.Vector3()
export type Display = {
  tilted: boolean
  guide: boolean
  pull: number
  pose?: Point
}

export class PoolView {
  readonly scene = new T.Scene()
  readonly camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.05, 15)
  private readonly ray = new T.Raycaster()
  private readonly horizontal = new T.Plane(up, -R)
  private readonly table = buildTable(this.scene)
  private readonly cue = makeCue(this.scene)
  private readonly line = guidelines(this.scene)
  private readonly texture = atlas()
  private readonly geometry = new T.SphereGeometry(R, 48, 32)
  private readonly balls = Array.from({ length: 16 }, (_, i) =>
    resin(this.scene, i, this.texture, this.geometry)
  )
  private readonly eye = new T.Camera()
  private readonly target: T.WebGLRenderTarget
  private readonly quad = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      vertexShader: quadVertex,
      depthTest: false,
      depthWrite: false,
      uniforms: { image: { value: null } },
      fragmentShader: `
      varying vec2 coord;
      uniform sampler2D image;
      void main(){
        vec2 q=coord*2.-1.;
        vec3 c=texture2D(image,coord).rgb;
        gl_FragColor=vec4(c*(1.-.14*smoothstep(.35,2.,dot(q,q))),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
    })
  )
  private width = 1
  private height = 1
  unit = 1
  frames = 0
  constructor(private viewer: Viewer) {
    this.target = new T.WebGLRenderTarget(2, 2, { type: T.HalfFloatType, samples: viewer.info.eco ? 0 : 4 })
    this.quad.frustumCulled = false
    this.quad.material.uniforms.image.value = this.target.texture
    this.scene.environment = viewer.environment
    this.scene.environmentIntensity = 1.24
    this.scene.background = new T.Color(0.004, 0.006, 0.009)
    this.scene.add(new T.HemisphereLight(0xfffbeb, 0x7e5947, 1.4))
    const key = new T.DirectionalLight(0xffeed6, 2.2)
    key.position.set(-0.7, 1.45, -0.8)
    this.scene.add(key)
    const rim = new T.DirectionalLight(0xc3ddf3, 1.4)
    rim.position.set(1.45, 0.86, 0.53)
    this.scene.add(rim)
    // Submit the material programs as a batch before their first draw.
    // Use the same linear HDR target and output colour space as render().
    // Nothing is compiled unless the user actually opens the room.
    const r = viewer.r,
      previous = r.getRenderTarget()
    try {
      r.setRenderTarget(this.target)
      r.compile(this.scene, this.camera)
      r.setRenderTarget(null)
      r.compile(this.quad, this.eye)
    } finally {
      r.setRenderTarget(previous)
    }
  }
  pose(width: number, height: number, tilted: boolean) {
    this.width = width
    this.height = height
    const camera = this.camera
    const portrait = width < height * 0.94
    const a = tilted ? 0.655 : 0
    const w = 2 * X + 0.415,
      h = (2 * Z + 0.36) * Math.cos(a) + 0.24 * Math.sin(a)
    const span = Math.max(portrait ? w : h, ((portrait ? h : w) * height) / width)
    this.unit = span / height
    camera.top = span / 2
    camera.bottom = -span / 2
    camera.right = (this.unit * width) / 2
    camera.left = -camera.right
    const y = tilted ? -0.053 : 0
    camera.position.set(0, Math.cos(a) * 4 + y, Math.sin(a) * 4)
    camera.up.set(portrait ? 1 : 0, 0, portrait ? 0 : -1)
    camera.lookAt(0, y, 0)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    this.line.params.pixels.value = this.unit * (portrait ? 1.2 : 1)
  }
  // Pointer coordinates in CSS pixels relative to the table viewport.
  pick(x: number, y: number) {
    const pos = new T.Vector2((2 * x) / this.width - 1, 1 - (2 * y) / this.height)
    this.ray.setFromCamera(pos, this.camera)
    this.ray.ray.intersectPlane(this.horizontal, point)
    return { x: point.x, z: point.z }
  }
  project(q: Point) {
    const v = point.set(q.x, R, q.z).project(this.camera)
    return { x: ((v.x + 1) * this.width) / 2, y: ((1 - v.y) * this.height) / 2 }
  }
  private update(g: PoolGame, display: Display) {
    const { cue, table, line } = this
    const { params: p, mesh } = line
    const aiming = g.phase === 'aim'
    cue.visible = aiming
    mesh.visible = aiming || g.phase === 'place'
    table.cue.z = 0
    if (aiming) {
      const { end, kind, target, direction } = g.line
      p.start.value.set(g.cue.x, g.cue.z)
      p.end.value.set(end.x, end.z)
      p.assisted.value = display.guide
      p.kind.value = kind === 'object' ? 0 : kind === 'cushion' ? 1 : 2
      p.legal.value = target < 0 || legal(g.goal, target)
      p.next.value.set(direction?.x ?? 0, direction?.z ?? 0)
      const dx = Math.cos(g.angle),
        dz = Math.sin(g.angle)
      const tip = g.tip
      const rear = R * Math.sqrt(1 - tip.x ** 2 - tip.y ** 2)
      let x = g.cue.x - rear * dx - tip.x * R * dz,
        z = g.cue.z - rear * dz + tip.x * R * dx
      const height = R * (1 + tip.y)
      // Raise the butt over a nearby ball or cushion. This is a visual
      // clearance constraint only; the model has no jump shots.
      const wall = Math.min(
        (X + Math.sign(dx) * x) / Math.max(1e-6, Math.abs(dx)),
        (Z + Math.sign(dz) * z) / Math.max(1e-6, Math.abs(dz))
      )
      let slope = Math.max(0.085, (0.049 - height) / Math.max(0.025, wall))
      for (let i = 1; i < 16; i++) {
        const b = g.balls[i]
        if (b.out) continue
        const along = (x - b.x) * dx + (z - b.z) * dz
        const across = (x - b.x) * dz - (z - b.z) * dx
        const r = (R + 0.007 + 0.006 * along) ** 2 - across ** 2
        if (along <= 0 || along > 1.65 || r <= 0) continue
        const h = height - R
        const a = Math.asin(Math.min(1, Math.sqrt(r) / Math.hypot(h, along))) - Math.atan2(h, along)
        slope = Math.max(slope, Math.tan(Math.min(a, 1.06)))
      }
      const lift = Math.min(1.78, slope)
      const back = display.pull / Math.hypot(1, lift)
      x -= back * dx
      z -= back * dz
      cue.position.set(x, height + lift * back, z)
      cue.quaternion.setFromUnitVectors(up, point.set(-dx, lift, -dz).normalize())
      table.cue.set(x, z, 1)
      table.rod.set(dx, dz, 0, 0)
    } else if (g.phase === 'place') {
      const q = display.pose ?? { x: -X * 0.5, z: 0 }
      p.end.value.set(q.x, q.z)
      p.kind.value = 3
      p.legal.value = freeSpot(q, g.balls)
    }
    for (let i = 0; i < 16; i++) {
      const b = g.balls[i],
        orb = this.balls[i]
      const shadow = table.shade[i]
      shadow.set(b.x, b.z, b.out ? 0 : 1)
      orb.visible = !b.out
      if (!b.out) {
        orb.position.set(b.x, R, b.z)
        orb.quaternion.copy(b.orientation)
        continue
      }
      const fall = g.drops.find((q) => q.id === i)
      if (!fall) continue
      const f = (g.clock - fall.time) / FALL
      if (f >= 1) continue
      const hole = pockets[fall.hole],
        k = 1 - (1 - Math.min(1, f * 1.95)) ** 2
      orb.visible = true
      orb.position.set(
        fall.x + (hole.x - fall.x) * k,
        R - 0.5 * 9.81 * (f * FALL) ** 2,
        fall.z + (hole.z - fall.z) * k
      )
    }
  }
  render(box: DOMRect, g: PoolGame, display: Display) {
    const r = this.viewer.r
    if (box.width < 1 || box.height < 1) return
    this.pose(box.width, box.height, display.tilted)
    this.update(g, display)
    const sx = r.domElement.width / innerWidth,
      sy = r.domElement.height / innerHeight
    const x = Math.round(box.left * sx),
      y = Math.round((innerHeight - box.bottom) * sy)
    const w = Math.round(box.right * sx) - x,
      h = Math.round((innerHeight - box.top) * sy) - y
    this.target.setSize(w, h)
    try {
      r.setRenderTarget(this.target)
      r.render(this.scene, this.camera)
      r.setRenderTarget(null)
      r.setViewport(x, y, w, h)
      r.setScissor(x, y, w, h)
      r.setScissorTest(true)
      r.render(this.quad, this.eye)
      this.frames++
    } finally {
      r.setRenderTarget(null)
      r.setScissorTest(false)
      r.setViewport(0, 0, r.domElement.width, r.domElement.height)
      r.setScissor(0, 0, r.domElement.width, r.domElement.height)
    }
  }
  suspend() {
    this.target.dispose()
  }
  dispose() {
    this.suspend()
    const resources = new Set<T.BufferGeometry | T.Material>()
    this.scene.traverse((o) => {
      if (o instanceof T.Mesh) {
        resources.add(o.geometry)
        resources.add(o.material)
      }
    })
    for (const r of resources) r.dispose()
    this.texture.dispose()
    this.quad.geometry.dispose()
    this.quad.material.dispose()
  }
}
