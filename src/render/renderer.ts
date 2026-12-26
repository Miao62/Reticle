import * as T from 'three'
import { State, rad, smooth, clamp } from '../state'
import { catalog } from '../catalog'
import { epsilon, tickStep } from '../optics/constants'
import { radicalInverse } from '../optics/reference'
import { support } from '../geometry/primitives'
import { csgHit, obsidianSupport } from '../geometry/obsidian'
import { buildPMREM, loadOptics, makeRig, placeSweep, tubeRadiance } from './studio'
import { lenses, firstLens, plateIndex, substrates } from '../optics/bench'
import { sellmeier } from '../optics/reference'
import { facets, sapphireFacets } from '../geometry/crystals'
import { sapphire } from '../optics/constants'
import { Collection, metalRow, controlId, rubyPlanes, bluePlanes } from './materials'
import type { Tables } from './materials'
import { Pipeline } from './accumulation'
const V = T.Vector3
export type FrameInfo = {
  w: number
  h: number
  mmPerPixel: number
  tick: number
  ratio: number
  capacity: number
  renderer: string
  eco: boolean
}
const scratch = new T.Matrix4()

export class Viewer {
  readonly r: T.WebGLRenderer
  readonly info: FrameInfo
  readonly camera = new T.PerspectiveCamera(22, 1, 0.01, 4000)
  readonly scene = new T.Scene()
  private table!: Tables
  private pmrem!: T.WebGLRenderTarget
  get environment() {
    return this.pmrem.texture
  }
  collection!: Collection
  pipeline!: Pipeline
  specimen!: T.Mesh<T.BufferGeometry, T.ShaderMaterial>
  private backdrop!: T.Mesh<T.PlaneGeometry, T.ShaderMaterial>
  private shadowCamera = new T.OrthographicCamera(-1, 1, 1, -1, 0.01, 10)
  private shadow = new T.WebGLRenderTarget(256, 256, {
    type: T.HalfFloatType,
    format: T.RGBAFormat,
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter
  })
  private card = new T.WebGLRenderTarget(1536, 1536, {
    depthBuffer: false,
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter
  })
  private cardKey = -1
  private shadowKey = ''
  private lastSpan = 0
  private poseKey = ''
  private drop = 0
  private width = 0
  private height = 0
  private dead = false
  readonly errors: string[] = []
  diag = 0
  white = 1
  testAngle: number | null = null
  clean = false
  portraitBand: { top: number; bottom: number } | null = null
  constructor(canvas: HTMLCanvasElement) {
    const context = canvas.getContext('webgl2', {
      antialias: false,
      alpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false
    })
    if (!context) throw Error('无法启动 WebGL 2。请检查显卡驱动及系统的图形加速设置。')
    if (
      !context.getExtension('EXT_color_buffer_float') &&
      !context.getExtension('EXT_color_buffer_half_float')
    )
      throw Error('显卡暂不支持半浮点 HDR 渲染目标。')
    const debug = context.getExtension('WEBGL_debug_renderer_info')
    const gpu = String(
      debug ? context.getParameter(debug.UNMASKED_RENDERER_WEBGL) : context.getParameter(context.RENDERER)
    )
    const eco =
      /SwiftShader|llvmpipe|Mali|Adreno|PowerVR|Apple A/i.test(gpu) || matchMedia('(pointer:coarse)').matches
    this.info = {
      w: 0,
      h: 0,
      mmPerPixel: 0,
      tick: 1,
      ratio: 1,
      capacity: eco ? 16 : 32,
      renderer: gpu,
      eco
    }
    this.r = new T.WebGLRenderer({ canvas, context, antialias: false, alpha: false })
    this.r.toneMapping = T.NeutralToneMapping
    this.r.outputColorSpace = T.SRGBColorSpace
    this.r.debug.onShaderError = (gl, program, v, f) => {
      const msg = [gl.getProgramInfoLog(program), gl.getShaderInfoLog(v), gl.getShaderInfoLog(f)]
        .filter(Boolean)
        .join('\n')
      this.errors.push(msg)
      console.error('WebGL program', msg)
    }
    this.r.setClearColor(0, 0)
  }
  private async compile(scene: T.Scene) {
    if (this.r.extensions.has('KHR_parallel_shader_compile')) await this.r.compileAsync(scene, this.camera)
    else this.r.compile(scene, this.camera)
  }
  async prepare() {
    this.table = await loadOptics()
    this.pmrem = buildPMREM(this.r)
    this.collection = new Collection(this.table, this.pmrem.texture, this.shadow.texture)
    this.pipeline = new Pipeline(this.r, this.info.eco)
    this.specimen = new T.Mesh(this.collection.geometry(0), this.collection.material(0))
    this.backdrop = new T.Mesh(new T.PlaneGeometry(2, 2), this.collection.material('background'))
    this.backdrop.frustumCulled = false
    this.backdrop.renderOrder = -10
    this.specimen.frustumCulled = false
    this.scene.add(this.backdrop, this.specimen)
    this.r.setRenderTarget(this.pipeline.source)
    await this.compile(this.scene)
    this.r.setRenderTarget(null)
  }
  async prewarm() {
    for (const i of [1, 2, 3, 6, 8, firstLens, 9, 10, 11, 12, 4, 5, 7, 14, 15, 16, controlId]) {
      await new Promise<void>((r) => {
        if ('requestIdleCallback' in window) requestIdleCallback(() => r(), { timeout: 400 })
        else setTimeout(r, 32)
      })
      if (this.dead) return
      if (document.hidden) {
        await new Promise<void>((resume) =>
          document.addEventListener('visibilitychange', () => resume(), { once: true })
        )
        if (this.dead) return
      }
      const object = new T.Mesh(this.collection.geometry(i), this.collection.material(i))
      const temp = new T.Scene()
      temp.add(object)
      if (i === 3) temp.add(new T.Mesh(object.geometry, this.collection.material('shadowObs')))
      await this.compile(temp)
      temp.clear()
    }
  }
  resize(s: State, w: number, h: number, forceRatio?: number) {
    const eco = s.quality === 'eco' || (s.quality === 'auto' && this.info.eco)
    const capped = matchMedia('(pointer:coarse)').matches || w <= 700
    const cap = eco ? 1.25 : capped ? 1.5 : s.quality === 'fine' ? 2 : 1.75
    const budget = eco ? 1350000 : s.quality === 'fine' ? 5600000 : 3700000
    const dpr = forceRatio ?? Math.min(window.devicePixelRatio || 1, cap, Math.sqrt(budget / (w * h)))
    this.info.capacity = eco ? 16 : s.quality === 'fine' ? 64 : 32
    // Draw full even halves in both comparison orientations. A partial last
    // pixel can otherwise retain data from a previous specimen.
    this.width = Math.max(2, 2 * Math.floor((w * dpr) / 2))
    this.height = Math.max(2, 2 * Math.floor((h * dpr) / 2))
    if (forceRatio !== undefined) {
      this.width = Math.round(w * forceRatio)
      this.height = Math.round(h * forceRatio)
    }
    this.r.setSize(this.width, this.height, false)
    this.pipeline.resize(this.width, this.height)
    Object.assign(this.info, { w, h, ratio: this.width / w })
    s.invalidateScene()
  }
  get splitVertical() {
    return this.info.w <= 900 && this.info.h > this.info.w
  }
  private setup(s: State, id: number, geometryId: number, index: number, refining: boolean) {
    const row = catalog[id],
      g = this.collection.geometry(geometryId)
    const u = this.collection.uniforms
    const standard = s.compare === 'metals' || geometryId === controlId,
      span = standard ? 29 : geometryId === 6 ? 9 : row.span
    const posture = standard ? catalog[0] : catalog[geometryId]
    const elev =
      s.steelProbe || s.axial || s.compare === 'optics'
        ? 89.99 * rad
        : this.testAngle !== null
          ? this.testAngle * rad
          : posture.elevation * rad
    const camera = this.camera,
      mesh = this.specimen,
      rt = this.pipeline.source
    mesh.geometry = g
    mesh.material = this.collection.material(geometryId)
    const isPlate = geometryId === 11 || geometryId === 12
    const isLens = geometryId >= firstLens && geometryId < controlId
    const q = isLens ? s.objectPose : s.q
    const poseKey =
      geometryId +
      '|' +
      q
        .toArray()
        .map((x) => x.toFixed(7))
        .join(',')
    if (poseKey !== this.poseKey) {
      const down = new V(0, -1, 0).applyQuaternion(q.clone().invert())
      this.drop = geometryId === 3 ? obsidianSupport(down) : support(g, down)
      this.poseKey = poseKey
    }
    const lift = Math.min(2, Math.max(0.15, 0.025 * span)) * s.lift
    const pivot = s.pivot.clone()
    const turned = pivot.applyQuaternion(q)
    // Keep the camera still during a hand lift. In arcball mode the picked
    // point remains fixed in world space, including relative to the lamps.
    const center = s.macro && s.anchor ? s.anchor : turned
    mesh.position.copy(center).sub(turned)
    mesh.position.y += lift
    mesh.quaternion.copy(q)
    mesh.updateMatrixWorld()
    u.uRotation.value.setFromMatrix4(mesh.matrixWorld)
    u.uOffset.value.copy(mesh.position)
    const split = s.comparison,
      vertical = split && this.splitVertical
    const w = split && !vertical ? Math.floor(this.width / 2) : this.width,
      h = vertical ? Math.floor(this.height / 2) : this.height
    const ox = split && !vertical ? index * w : 0,
      oy = vertical ? (1 - index) * h : 0
    rt.viewport.set(ox, oy, w, h)
    rt.scissor.set(ox, oy, w, h)
    rt.scissorTest = split
    const ratio = this.info.ratio,
      cw = w / ratio,
      ch = h / ratio,
      portrait = this.info.w <= 900 && this.info.h > this.info.w && !split
    const padding = this.clean ? 0 : vertical ? 116 : portrait ? 260 : ch < 620 ? 146 : 205
    const available = Math.max(ch * 0.54, ch - padding)
    const aspect = w / h
    let pixelSpan = Math.min(
      cw * (split ? 0.83 : portrait ? 0.89 : 0.78),
      available * (geometryId === 8 ? 1.72 : geometryId === 4 || geometryId === 7 ? 1.39 : 1.12)
    )
    if (this.clean) pixelSpan = Math.min(cw * 0.82, ch * (geometryId === 8 ? 1.56 : 1.055))
    if (split) pixelSpan *= vertical ? 0.82 : 0.93
    pixelSpan *= (standard ? 0.93 : posture.framing) * s.zoom
    if (!this.clean && s.experiment && !portrait && !split)
      pixelSpan = Math.min(pixelSpan, Math.max(cw * 0.46, cw - 640) * s.zoom)
    if (s.axial && !this.clean && !split) pixelSpan *= 0.89
    const band = !this.clean && portrait && s.experiment ? this.portraitBand : null
    if (band) {
      const room = Math.max(70, band.bottom - band.top)
      // Width of each object at its default angle per unit projected height.
      const fit =
        [1.18, 1.18, 1.07, 1.02, 1.62, 1.04, 1.09, 1.48, 2.7, 0.94, 1.07, 1.12, 1.12, 0.92, 0.92, 0.92, 0.92][
          geometryId
        ] || 1
      pixelSpan = Math.min(pixelSpan, room * fit * s.zoom)
    }
    const perPx = span / pixelSpan
    camera.fov = geometryId === 6 || geometryId === 9 ? 12 : isLens ? 16 : 22
    const distance = (perPx * ch * 0.5) / Math.tan(camera.fov * rad * 0.5)
    const pad =
      band?.top !== undefined
        ? 0.5 - ((band.top + band.bottom) * 0.5) / this.info.h
        : this.clean
          ? 0
          : vertical
            ? index === 0
              ? -0.143
              : 0.132
            : portrait
              ? s.experiment
                ? 0.075
                : 0.006
              : split
                ? 0.012
                : ch < 620
                  ? 0.093
                  : 0.087
    const pan = this.clean || split || portrait ? 0 : s.experiment ? -0.035 : 0.018
    const sample = this.pipeline.samples + 1
    const jx = refining ? radicalInverse(sample, 2) - 0.5 : 0,
      jy = refining ? radicalInverse(sample, 3) - 0.5 : 0
    const roll =
      !s.steelProbe && !s.axial && s.compare !== 'optics' && this.testAngle === null ? posture.roll * rad : 0
    const eye = new V(0, Math.sin(elev), Math.cos(elev))
    camera.position.copy(center).addScaledVector(eye, distance)
    camera.up.set(0, 1, 0)
    camera.lookAt(center)
    camera.rotateZ(roll)
    camera.aspect = aspect
    camera.near = Math.max(span * 0.0001, distance - span * 1.35)
    camera.far = distance + span * 5 + center.length()
    camera.updateProjectionMatrix()
    camera.projectionMatrix.elements[8] += 2 * (jx / w - pan)
    camera.projectionMatrix.elements[9] += 2 * (jy / h - pad)
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
    camera.updateMatrixWorld()
    this.info.mmPerPixel = perPx
    this.info.tick = tickStep(perPx)
    u.uUnproject.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse)
    u.uSpan.value = span
    u.uPx.value = perPx / ratio
    u.uEps.value = epsilon(span, posture.wall)
    u.uFloor.value = -this.drop - u.uEps.value * 2
    const stageDot = eye.y
    const tip =
      geometryId === 0 || geometryId === 1 || isPlate ? 1 - smooth((this.drop / span - 0.075) / 0.18) : 1
    u.uStage.value = s.stageMix * smooth((stageDot - 0.05) / 0.2) * tip
    if (this.lastSpan !== span) {
      u.uLamp.value = makeRig(span)
      this.lastSpan = span
    }
    placeSweep(u.uLamp.value, s, span, elev)
    u.uProbe.value = s.steelProbe
    u.uSweep.value = s.sweep
    u.uEmission.value.copy(tubeRadiance(s))
    u.uDark.value = s.dark
    u.uUV.value = s.uv
    u.uLeak.value = s.violet ? 1 : 0
    u.uJitter.value.set(
      refining ? radicalInverse(sample, 5) - 0.5 : 0,
      refining ? radicalInverse(sample, 7) - 0.5 : 0
    )
    u.uDetail.value = refining ? 1 : 0
    u.uTick.value = this.info.tick
    u.uId.value = id
    u.uMetal.value = metalRow[id] ?? -1
    const plate = isPlate ? substrates[geometryId - 11] : sapphire
    u.uIor.value = isPlate ? plateIndex(id, 589) : sellmeier(0.589)
    u.uSlab.value.set(plate.radius, plate.thickness / 2, Math.sqrt(plate.radius ** 2 - (plate.flat / 2) ** 2))
    u.uPlanes.value = geometryId === 9 ? bluePlanes : rubyPlanes
    u.uPlaneCount.value = geometryId === 9 ? sapphireFacets.length : facets.length
    u.uBlueDepth.value = s.blueDepth
    u.uDensity.value = s.density
    u.uPL.value = s.pl
    u.uGoldRough.value = s.goldRough
    u.uIntaglio.value = s.intaglio
    u.uInspect.value = (isPlate || isLens) && s.inspect && (s.experiment || s.comparison)
    u.uChart.value = s.chart
    u.uCoated.value = s.coated
    const targetY = u.uFloor.value - (isLens ? s.gap : 0.06)
    u.uBoard.value.set(targetY, isLens ? targetY / Math.tan(elev) : 0, isLens ? span * 1.16 : span * 0.887)
    if (isLens) {
      const { r1, r2, d, radius } = lenses[geometryId - firstLens]
      u.uLens.value.set(r1, r2, d, radius)
    }
    u.uCompare.value = split
    u.uNormalized.value = standard && s.normalized ? 1 : 0
    u.uDiag.value = this.diag
    u.uWhite.value = this.white
    u.uSiMode.value = s.siMode
    u.uOxide.value = s.oxide
    u.uSSP.value = s.ssp
    u.uAnodized.value = split ? 0 : s.film
    u.uSteps.value = s.steps && !split
    u.uRotate.value = s.tangent && !split
    u.uBack.value = s.backlight
    // Bake the vector reticle on demand. Reuse one mipmapped texture across
    // both sides of a comparison and every internal reflection.
    const cardKey = isPlate ? 2 : s.chart
    if (u.uInspect.value && this.cardKey !== cardKey) {
      const b = this.backdrop,
        previous = b.material
      b.material = this.collection.material('card')
      this.r.setRenderTarget(this.card)
      this.r.render(b, this.camera)
      b.material = previous
      u.uCard.value = this.card.texture
      this.cardKey = cardKey
    }
    const shadowKey = poseKey + '|' + lift
    if (shadowKey !== this.shadowKey && u.uStage.value > 0.0001) {
      this.shadowKey = shadowKey
      const sc = this.shadowCamera
      sc.left = sc.bottom = -0.775 * span
      sc.right = sc.top = 0.775 * span
      sc.position.set(0, -span * 2, 0)
      sc.up.set(0, 0, 1)
      sc.lookAt(0, 0, 0)
      sc.near = 0.01 * span
      sc.far = span * 4
      sc.updateProjectionMatrix()
      sc.updateMatrixWorld()
      u.uVP.value.multiplyMatrices(sc.projectionMatrix, sc.matrixWorldInverse)
      const original = mesh.material
      mesh.material = this.collection.material(geometryId === 3 ? 'shadowObs' : 'shadow')
      this.backdrop.visible = false
      this.r.setRenderTarget(this.shadow)
      this.r.render(this.scene, sc)
      this.backdrop.visible = true
      mesh.material = original
    }
    u.uVP.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    this.r.setRenderTarget(rt)
    this.r.render(this.scene, camera)
  }
  frame(s: State, refining = false, show = true) {
    const pipeline = this.pipeline
    if (pipeline.revision !== s.revision || !refining) pipeline.reset(s.revision)
    if (s.compare === 'metals') {
      this.setup(s, s.metalA, controlId, 0, refining)
      this.setup(s, s.metalB, controlId, 1, refining)
    } else if (s.compare === 'corundum') {
      this.setup(s, s.crystalA, 6, 0, refining)
      this.setup(s, s.crystalB, 6, 1, refining)
    } else if (s.compare === 'optics') {
      this.setup(s, s.lensA, s.lensA, 0, refining)
      this.setup(s, s.lensB, s.lensB, 1, refining)
    } else if (s.compare === 'plates') {
      this.setup(s, 11, 11, 0, refining)
      this.setup(s, 12, 12, 1, refining)
    } else this.setup(s, s.id, s.id, 0, refining)
    if (refining) pipeline.accumulate(this.r)
    if (show) this.show(s)
  }
  show(s: State) {
    this.pipeline.show(this.r, s.dark, s.ev, s.agx, s.bloom)
  }
  pick(s: State, x: number, y: number) {
    const xN = s.comparison && !this.splitVertical ? (x * 2) % 1 : x
    const yN = s.comparison && this.splitVertical ? (y * 2) % 1 : y
    const rc = new T.Raycaster()
    rc.setFromCamera(new T.Vector2(xN * 2 - 1, 1 - yN * 2), this.camera)
    const inv = scratch.copy(this.specimen.matrixWorld).invert()
    if (s.id === 3 && !s.comparison) return csgHit(rc.ray.applyMatrix4(inv))?.point ?? null
    const hit = rc.intersectObject(this.specimen, false)[0]
    return hit ? hit.point.applyMatrix4(inv) : null
  }
  resources() {
    const gl = this.r.getContext()
    return {
      ...this.r.info.memory,
      programs: this.r.info.programs?.length || 0,
      glError: gl.getError(),
      lost: gl.isContextLost(),
      errors: [...this.errors]
    }
  }
  dispose() {
    this.dead = true
    this.collection.dispose()
    this.pipeline.dispose()
    this.backdrop.geometry.dispose()
    this.pmrem.dispose()
    this.card.dispose()
    this.shadow.dispose()
    this.table.brdf.dispose()
    this.table.film.dispose()
    this.table.fresnel.dispose()
    this.r.dispose()
  }
}
