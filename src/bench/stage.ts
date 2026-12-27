import * as T from 'three'
import type { Viewer } from '../render/renderer'
import { Instrument, axis } from './instrument'
import { Beams } from './rays'
import { Detector, quadVertex } from './screen'
import type { Setup, CameraView } from './model'
import type { Reading, Ray } from './optics'

const composite = `
uniform sampler2D image;
uniform bool sensor;
varying vec2 coord;
void main(){
  vec3 c=texture2D(image,coord).rgb;
  vec2 uv=coord*2.-1.;
  float r2=dot(uv,uv);
  if(sensor){
    c+=vec3(.024,.026,.026)*max(.32,1.-.41*r2);
  }else{
    c+=vec3(.0016,.00175,.002);
    c*=1.-smoothstep(.74,2.,r2)*.28;
  }
  gl_FragColor=vec4(c,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`
export class Stage {
  private camera = new T.PerspectiveCamera(21, 2, 1, 30000)
  private instrument: Instrument
  private beams = new Beams()
  readonly sensor = new Detector()
  private target: T.WebGLRenderTarget
  private quad = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      vertexShader: quadVertex,
      fragmentShader: composite,
      uniforms: { image: { value: null }, sensor: { value: false } }
    })
  )
  private eye = new T.Camera()
  private aim = new T.Vector3()
  private width = 1
  private height = 1
  private vp = new T.Matrix4()
  frames = 0
  metrics = { calls: 0, triangles: 0, pixels: 0, samples: 0, framebufferMiB: 0 }
  constructor(private viewer: Viewer) {
    this.instrument = new Instrument(viewer.environment, this.sensor)
    this.instrument.scene.add(this.beams.mesh)
    this.target = new T.WebGLRenderTarget(2, 2, { type: T.HalfFloatType, samples: viewer.info.eco ? 0 : 4 })
    this.quad.frustumCulled = false
  }
  private pose(v: CameraView, box: DOMRect, frame: DOMRect) {
    // Fit within the clear part of the full window while leaving the
    // background continuous behind controls. Never fit to moving objects.
    const w = box.width,
      h = box.height
    const fitX = Math.max(0.12, frame.width / w),
      fitY = Math.max(0.12, frame.height / h)
    const offsetX = (frame.left + frame.right - 2 * box.left) / w - 1
    const offsetY = (frame.top + frame.bottom - 2 * box.top) / h - 1
    this.width = w
    this.height = h
    const camera = this.camera
    const yaw = (v.yaw * Math.PI) / 180,
      pitch = (v.pitch * Math.PI) / 180
    const dir = new T.Vector3(
      Math.sin(yaw) * Math.cos(pitch),
      Math.sin(pitch),
      Math.cos(yaw) * Math.cos(pitch)
    )
    const right = new T.Vector3(Math.cos(yaw), 0, -Math.sin(yaw))
    const up = new T.Vector3().crossVectors(dir, right)
    const tan = Math.tan((camera.fov * Math.PI) / 360)
    camera.aspect = w / h
    const corners: T.Vector3[] = []
    // Include the rail ends, posts and a normal detector. A stable framing
    // reference keeps the projection fixed while any element is dragged.
    for (const s of [-1, 1])
      for (const z of [-1, 1]) {
        corners.push(new T.Vector3(s * 532, -125, z * 52), new T.Vector3(s * 412, 141, z * 89))
      }
    let distance = 600
    for (const p of corners) {
      const x = Math.abs(p.dot(right)) / (camera.aspect * fitX * 1.035)
      const y = Math.abs(p.dot(up)) / (fitY * 1.05)
      distance = Math.max(distance, p.dot(dir) + Math.max(x, y) / tan)
    }
    let left = 0,
      rightEdge = 0,
      bottom = 0,
      top = 0
    for (const p of corners) {
      const depth = tan * (distance - p.dot(dir))
      const x = p.dot(right) / (depth * camera.aspect)
      const y = p.dot(up) / depth
      left = Math.min(left, x)
      rightEdge = Math.max(rightEdge, x)
      bottom = Math.min(bottom, y)
      top = Math.max(top, y)
    }
    this.aim.set(v.center, 88, 0)
    camera.position.copy(this.aim).addScaledVector(dir, distance / v.zoom)
    camera.lookAt(this.aim)
    // Scale depth precision with distance: front-plate layers are only
    // tenths of a millimetre apart, even in an overview from metres away.
    camera.near = Math.max(2, (distance / v.zoom) * 0.035)
    camera.far = distance / v.zoom + 2500
    camera.updateProjectionMatrix()
    camera.projectionMatrix.elements[8] = (left + rightEdge) * 0.5 - offsetX
    camera.projectionMatrix.elements[9] = (top + bottom) * 0.5 + offsetY
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
    camera.updateMatrixWorld()
    this.vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
  }
  project(x: number, y = axis, z = 0) {
    const p = new T.Vector4(x, y, z, 1).applyMatrix4(this.vp)
    return { x: (p.x / p.w + 1) * 0.5 * this.width, y: (1 - p.y / p.w) * 0.5 * this.height, depth: p.w }
  }
  /** Invert the projected axis using homogeneous endpoint weights, not a
   * linear screen-space lerp. This remains valid for oblique camera views. */
  position(px: number, py: number, y = axis, z = 0) {
    const a = this.project(0, y, z),
      b = this.project(1000, y, z)
    const dx = b.x - a.x,
      dy = b.y - a.y
    const t = ((px - a.x) * dx + (py - a.y) * dy) / (dx * dx + dy * dy)
    const denominator = (1 - t) * b.depth + t * a.depth
    return Math.abs(denominator) < 0.0001 ? 500 : (1000 * t * a.depth) / denominator
  }
  pick(x: number, y: number) {
    return this.instrument.pick((2 * x) / this.width - 1, 1 - (2 * y) / this.height, this.camera)
  }
  private blit(box: DOMRect, texture: T.Texture, clip?: DOMRect) {
    const r = this.viewer.r,
      W = r.domElement.width / innerWidth,
      H = r.domElement.height / innerHeight
    const x = Math.round(box.left * W),
      y = Math.round((innerHeight - box.bottom) * H)
    const w = Math.round(box.right * W) - x,
      h = Math.round((innerHeight - box.top) * H) - y
    // The canvas is behind the DOM. A scrolled detector must obey the
    // inspector's overflow clip, without rescaling the live image.
    const bottom = clip ? Math.max(y, Math.round((innerHeight - clip.bottom) * H)) : y
    const top = clip ? Math.min(y + h, Math.round((innerHeight - clip.top) * H)) : y + h
    if (top <= bottom) return
    r.setViewport(x, y, w, h)
    r.setScissor(x, bottom, w, top - bottom)
    const u = this.quad.material.uniforms
    u.image.value = texture
    u.sensor.value = !!clip
    r.render(this.quad, this.eye)
  }
  render(
    s: Setup,
    reading: Reading,
    rays: Ray[],
    quick: boolean,
    box: DOMRect,
    screen: DOMRect,
    frame: DOMRect,
    sensorClip: DOMRect
  ) {
    if (!box.width || !box.height) return
    const r = this.viewer.r,
      auto = r.info.autoReset,
      clear = r.autoClear
    const w = Math.max(2, Math.round(box.width * this.viewer.info.ratio))
    const h = Math.max(2, Math.round(box.height * this.viewer.info.ratio))
    this.pose(s.view, box, frame)
    this.instrument.sync(s)
    this.beams.update(s.rays ? rays : [], box.width, box.height)
    this.target.setSize(w, h)
    r.info.autoReset = false
    r.info.reset()
    try {
      this.sensor.update(r, reading, quick)
      r.setRenderTarget(this.target)
      r.render(this.instrument.scene, this.camera)
      r.setRenderTarget(null)
      r.autoClear = false
      r.clear()
      r.setScissorTest(true)
      this.blit(box, this.target.texture)
      if (screen.width && screen.bottom > 0 && screen.top < innerHeight)
        this.blit(screen, this.sensor.target.texture, sensorClip)
      const pixels = w * h,
        samples = this.target.samples
      this.metrics = {
        calls: r.info.render.calls,
        triangles: r.info.render.triangles,
        pixels,
        samples,
        framebufferMiB: (pixels * (8 + 4 + (8 + 4) * samples) + 504 * 354 * 4) / 1048576
      }
      this.frames++
    } finally {
      r.setRenderTarget(null)
      r.setScissorTest(false)
      r.setViewport(0, 0, r.domElement.width, r.domElement.height)
      r.setScissor(0, 0, r.domElement.width, r.domElement.height)
      r.info.autoReset = auto
      r.autoClear = clear
    }
  }
  suspend() {
    this.target.dispose()
  }
  dispose() {
    this.instrument.dispose()
    this.sensor.dispose()
    this.target.dispose()
    this.beams.dispose()
    this.quad.geometry.dispose()
    this.quad.material.dispose()
  }
}
