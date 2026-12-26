import * as T from 'three'
import type { Viewer } from '../render/renderer'
import { quadVertex } from '../bench/screen'
import type { Laboratory } from './lab'
import { V } from './hardware'
import { TankView } from './tank-view'
import { PoolView } from './pool-view'
import { Tunnel } from './tunnel'
import { GelView } from './gel-view'
import { CollisionView } from './collision-view'
import { RADIUS } from './collisions'
import { FragmentSkin } from './fragment-skin'

const composite = `
varying vec2 coord;
uniform sampler2D image;
void main(){
  vec2 uv=coord*2.-1.;
  vec3 c=texture2D(image,coord).rgb;
  c*=1.-.52*smoothstep(.46,2.,dot(uv,uv));
  c+=vec3(.002,.0024,.003);
  // A restrained diffusion halo around only the high-luminance glints.
  vec3 light=vec3(0.);
  vec2 px=1./vec2(textureSize(image,0));
  for(int i=0;i<4;i++){
    vec2 d=(i==0?vec2(1.,0.):i==1?vec2(0.,1.):i==2?vec2(-1.,0.):vec2(0.,-1.))*px*2.;
    light+=max(vec3(0.),texture2D(image,coord+d).rgb-.78);
  }
  gl_FragColor=vec4(c+.024*light,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

export class MatterStage {
  private pool?: PoolView
  private basin?: TankView
  private tunnel?: Tunnel
  private soft?: GelView
  private solid?: CollisionView
  private pieces = new FragmentSkin()
  private warmHandle = 0
  private prepared = false
  private previewCompiled = false
  private camera = new T.PerspectiveCamera(25, 1, 0.2, 8500)
  private raycaster = new T.Raycaster()
  private eye = new T.Camera()
  private target: T.WebGLRenderTarget
  private quad = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      vertexShader: quadVertex,
      fragmentShader: composite,
      depthTest: false,
      depthWrite: false,
      uniforms: { image: { value: null } }
    })
  )
  private size = new T.Vector2()
  private aim = new V()
  private up = new V()
  private right = new V()
  private unit = 0
  private yaw = 0
  frames = 0
  metrics = { calls: 0, triangles: 0, pixels: 0, samples: 0, framebufferMiB: 0 }
  constructor(
    private viewer: Viewer,
    private sim: Laboratory
  ) {
    this.target = new T.WebGLRenderTarget(2, 2, { type: T.HalfFloatType, samples: viewer.info.eco ? 0 : 4 })
    this.quad.frustumCulled = false
    this.quad.material.uniforms.image.value = this.target.texture
  }
  warm() {
    if (this.warmHandle || this.prepared || !window.requestIdleCallback) return
    this.warmHandle = window.requestIdleCallback(
      (deadline) => {
        this.warmHandle = 0
        if (deadline.timeRemaining() > 2.5 || deadline.didTimeout) {
          const until = performance.now() + Math.min(3, deadline.timeRemaining() * 0.6)
          this.prepared = this.pieces.prepare(this.sim.gel.partition, until)
        }
        if (!this.prepared) this.warm()
      },
      { timeout: 160 }
    )
  }
  private pose(w: number, h: number) {
    this.size.set(w, h)
    const { view, mode } = this.sim,
      { camera } = this
    const yaw = (this.yaw = (view.yaw * Math.PI) / 180),
      pitch = (view.pitch * Math.PI) / 180
    const dir = new V(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch))
    this.right.set(Math.cos(yaw), 0, -Math.sin(yaw))
    this.up.crossVectors(dir, this.right)
    camera.aspect = w / h
    const tan = Math.tan((camera.fov * Math.PI) / 360)
    const pad = Math.min(h * 0.26, h < 530 ? 81 : 124)
    const padding = Math.max(0.45, 1 - (pad * 1.97) / h)
    let distance = 0,
      offsetY = 0,
      offsetX = 0
    this.aim.set(0, 0, 0)
    if (mode === 'gel') {
      const ball = this.sim.gel.ball
      const visible = ball.visible
      const t = visible && ball.hit ? Math.min(1, Math.max(0, (ball.sinceHit - 0.024) / 0.29)) : 0
      const focus = visible ? 1 - t * t * (3 - 2 * t) : 0
      const scattered = this.sim.gel.broken
      const span = scattered ? 27.6 : 22.4
      const side = Math.max(
        (span + (28.5 - span) * focus) / Math.max(0.75, padding),
        (scattered ? 34 : 21) / camera.aspect
      )
      distance = side / (2 * tan)
      const base = scattered ? 3.63 : 5.65
      this.aim.set(0, base + (10.03 - base) * focus, 0)
    } else {
      const width = mode === 'tank' ? 95 : mode === 'water' ? 130 : mode === 'collision' ? 82 : 178,
        depth = mode === 'tank' ? 20 : mode === 'collision' ? 51 : 92
      const pts: T.Vector3[] = []
      for (const a of [-1, 1])
        for (const b of [-1, 1])
          for (const y of mode === 'tank' ? [-29, 24.2] : mode === 'collision' ? [-4.3, 4.1] : [-7.6, 1]) {
            const p = new V((a * width) / 2, y, (b * depth) / 2 + 1)
            pts.push(p)
            distance = Math.max(
              distance,
              p.dot(dir) +
                Math.max(
                  Math.abs(p.dot(this.right)) / (camera.aspect * 0.89),
                  Math.abs(p.dot(this.up)) / padding
                ) /
                  tan
            )
          }
      let l = 1,
        r = -1,
        b = 1,
        t = -1
      for (const p of pts) {
        const d = tan * (distance - p.dot(dir))
        const x = p.dot(this.right) / (d * camera.aspect),
          y = p.dot(this.up) / d
        l = Math.min(l, x)
        r = Math.max(r, x)
        b = Math.min(b, y)
        t = Math.max(t, y)
      }
      offsetY = (b + t) * 0.5
      offsetX = (r + l) * 0.5
    }
    camera.position.copy(this.aim).addScaledVector(dir, distance / view.zoom)
    camera.lookAt(this.aim)
    camera.updateProjectionMatrix()
    camera.projectionMatrix.elements[8] = offsetX
    camera.projectionMatrix.elements[9] = offsetY + 0.007
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
    camera.updateMatrixWorld()
    this.unit = (2 * tan * distance) / view.zoom / h
  }
  project(x: number, y: number, z: number) {
    const p = new V(x, y, z).project(this.camera)
    return { x: (p.x + 1) * 0.5 * this.size.x, y: (1 - p.y) * 0.5 * this.size.y }
  }
  pick(x: number, y: number) {
    const rc = this.raycaster
    rc.setFromCamera(new T.Vector2((2 * x) / this.size.x - 1, 1 - (2 * y) / this.size.y), this.camera)
    if (this.sim.mode === 'collision') {
      const i = this.solid?.hit(rc) ?? -1
      const point = rc.ray.intersectPlane(new T.Plane(new V(0, 1, 0), -100 * RADIUS), new V())
      if (i >= 0 && point) return { kind: 'orb', point, u: i, z: 0 } as const
      return null
    }
    const ball = this.sim.ball
    if (ball?.aiming) {
      const above = this.sim.mode === 'tank' ? new V(0, 0, 1) : new V(0, 1, 0)
      const shift = this.sim.mode === 'tank' ? 0 : ball.targetY * 100
      const onPlane = rc.ray.intersectPlane(new T.Plane(above, -shift), new V())
      const center = new V(ball.x * 100, ball.y * 100 - (this.sim.mode === 'tank' ? 23 : 0), ball.z * 100)
      const sphere = rc.ray.intersectsSphere(new T.Sphere(center, ball.r * 115))
      const span = this.sim.mode === 'water' ? 60 : this.sim.mode === 'tank' ? 42 : 9
      if (
        onPlane &&
        (sphere ||
          (Math.abs(onPlane.x) <= span &&
            (this.sim.mode === 'tank'
              ? Math.abs(onPlane.y) <= 23
              : Math.abs(onPlane.z) <= (span === 60 ? 40 : 9))))
      )
        return { kind: 'aim', point: onPlane, u: sphere ? 1 : 0, z: 0 } as const
    }
    if (this.sim.mode === 'tank') {
      const point = rc.ray.intersectPlane(new T.Plane(new V(0, 0, 1), -4), new V())
      if (point && Math.abs(point.x) <= 42 && Math.abs(point.y) <= 23)
        return { kind: 'tank', point, u: point.x + 42, z: point.y + 23 } as const
      return null
    }
    const p = rc.ray.intersectPlane(new T.Plane(new V(0, 1, 0), 0), new V())
    if (this.sim.mode === 'gel') {
      const hit = this.soft?.hit(rc)
      if (hit) return { kind: 'gel', point: hit, u: 0, z: 0 } as const
    } else if (p) {
      const water = this.sim.mode === 'water'
      const u = p.x / (water ? 120 : 168) + 0.5,
        z = p.z / 80 + 0.5
      if (!water && this.tunnel?.hit(rc)) return { kind: 'solid', point: p, u, z } as const
      if (u >= 0 && u <= 1 && z >= 0 && z <= 1)
        return { kind: water ? 'water' : 'air', point: p, u, z } as const
    }
    return null
  }
  plane(x: number, y: number, height = 0) {
    const rc = this.raycaster
    rc.setFromCamera(new T.Vector2((2 * x) / this.size.x - 1, 1 - (2 * y) / this.size.y), this.camera)
    const plane =
      this.sim.mode === 'tank'
        ? new T.Plane(new V(0, 0, 1), this.sim.ball?.aiming ? 0 : -4)
        : new T.Plane(new V(0, 1, 0), -height)
    return rc.ray.intersectPlane(plane, new V())
  }
  pull(point: T.Vector3, dx: number, dy: number) {
    return point
      .clone()
      .addScaledVector(this.right, dx * this.unit)
      .addScaledVector(this.up, -dy * this.unit)
  }
  render(box: DOMRect) {
    if (!box.width || !box.height) return
    const { viewer, sim, camera, target } = this
    const r = viewer.r,
      auto = r.info.autoReset
    this.pose(box.width, box.height)
    const W = r.domElement.width / innerWidth,
      H = r.domElement.height / innerHeight
    const x = Math.round(box.left * W),
      y = Math.round((innerHeight - box.bottom) * H)
    const w = Math.max(2, Math.round(box.right * W) - x),
      h = Math.max(2, Math.round((innerHeight - box.top) * H) - y)
    target.setSize(w, h)
    r.info.autoReset = false
    r.info.reset()
    try {
      let scene: T.Scene
      if (sim.mode === 'water') {
        this.pool ??= new PoolView(viewer.environment, sim.water)
        this.pool.update(r, sim.grid)
        scene = this.pool.rig.scene
      } else if (sim.mode === 'tank') {
        this.basin ??= new TankView(viewer.environment, sim.tank)
        this.basin.update(r)
        scene = this.basin.rig.scene
      } else if (sim.mode === 'air') {
        this.tunnel ??= new Tunnel(viewer.environment, sim.air, sim.ink, viewer.info.eco)
        this.tunnel.update(r)
        scene = this.tunnel.rig.scene
      } else if (sim.mode === 'collision') {
        this.solid ??= new CollisionView(viewer.environment, sim.collision)
        this.solid.update()
        scene = this.solid.rig.scene
      } else {
        this.soft ??= new GelView(viewer.environment, sim.gel, this.pieces)
        this.soft.update(r, camera, w, h)
        scene = this.soft.rig.scene
      }
      r.setRenderTarget(target)
      r.render(scene, camera)
      // These scenes share the hidden steel ball and placement guides.
      // Compile their programs once, with the active HDR target, so choosing
      // the first impact level doesn't block while the driver links them.
      if (!this.previewCompiled && (sim.mode === 'water' || sim.mode === 'gel')) {
        r.compile(scene, camera)
        this.previewCompiled = true
      }
      r.setRenderTarget(null)
      r.setViewport(x, y, w, h)
      r.setScissor(x, y, w, h)
      r.setScissorTest(true)
      r.render(this.quad, this.eye)
      const pixels = w * h,
        samples = target.samples
      const extra =
        sim.mode === 'water'
          ? 768 * 512 * 8
          : sim.mode === 'tank'
            ? 840 * 460 * 8
            : sim.mode === 'gel'
              ? pixels * 12
              : sim.mode === 'air'
                ? (this.tunnel?.dye.bytes ?? 0)
                : 0
      this.metrics = {
        calls: r.info.render.calls,
        triangles: r.info.render.triangles,
        pixels,
        samples,
        framebufferMiB: (pixels * 12 * (1 + samples) + extra) / 1048576
      }
      this.frames++
    } finally {
      r.setRenderTarget(null)
      r.setScissorTest(false)
      r.setViewport(0, 0, r.domElement.width, r.domElement.height)
      r.setScissor(0, 0, r.domElement.width, r.domElement.height)
      r.info.autoReset = auto
    }
  }
  releasePasses() {
    this.basin?.suspend()
    this.soft?.suspend()
    this.pool?.suspend()
    this.tunnel?.dye.suspend()
  }
  suspend() {
    if (this.warmHandle) window.cancelIdleCallback(this.warmHandle)
    this.warmHandle = 0
    this.releasePasses()
    this.target.dispose()
  }
  dispose() {
    this.suspend()
    this.basin?.dispose()
    this.soft?.dispose()
    if (!this.soft) this.pieces.geometry.dispose()
    this.pool?.dispose()
    this.tunnel?.dispose()
    this.solid?.dispose()
    this.quad.geometry.dispose()
    this.quad.material.dispose()
  }
}
