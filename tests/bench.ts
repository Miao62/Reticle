import { Viewer } from '../src/render/renderer'
import { State } from '../src/state'
const viewer = new Viewer(document.querySelector('canvas')!)
viewer.clean = true
const s = new State()
const bench = {
  s,
  viewer,
  select(
    id: number,
    props: Partial<State> = {},
    samples = 0,
    diag = 0,
    angle: number | null = null,
    white = 1
  ) {
    const revision = s.revision
    Object.assign(s, new State(), { revision })
    s.id = id
    s.resetPose()
    if (props.steelProbe) s.setSteelProbe(true)
    Object.assign(s, props)
    if (s.comparison || s.axial) s.q.copy(s.standardPose)
    if (props.macro) {
      s.pivot.fromArray(s.entry.focus)
      s.zoom = props.zoom ?? s.entry.zoom
      s.stageMix = 0
    }
    if (angle !== null) s.q.identity()
    viewer.testAngle = angle
    viewer.diag = diag
    viewer.white = white
    s.invalidateScene()
    this.render(samples)
    return viewer.resources()
  },
  render(samples = 0) {
    if (!samples) viewer.frame(s)
    else {
      for (let i = 0; i < samples; i++) viewer.frame(s, true, false)
      viewer.show(s)
    }
  },
  pixels(x?: number, y?: number, w?: number, h?: number) {
    const t = viewer.pipeline.linear
    return viewer.pipeline.pixels(viewer.r, x ?? 0, y ?? 0, w ?? t.width, h ?? t.height)
  },
  async center() {
    const { width, height } = viewer.pipeline.linear
    return Array.from(await this.pixels(Math.floor(width / 2), Math.floor(height / 2), 1, 1))
  },
  async screen() {
    viewer.show(s)
    const gl = viewer.r.getContext() as WebGL2RenderingContext
    const out = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4)
    const buffer = gl.createBuffer()
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer)
    gl.bufferData(gl.PIXEL_PACK_BUFFER, out.byteLength, gl.STREAM_READ)
    gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, 0)
    const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)!
    gl.flush()
    try {
      let status = gl.clientWaitSync(fence, 0, 0)
      while (status === gl.TIMEOUT_EXPIRED) {
        await new Promise<void>((resolve) => setTimeout(resolve, 4))
        status = gl.clientWaitSync(fence, 0, 0)
      }
      if (status === gl.WAIT_FAILED) throw Error('Could not read RGBA display')
      gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, out)
      return out
    } finally {
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null)
      gl.deleteBuffer(buffer)
      gl.deleteSync(fence)
    }
  },
  capture() {
    viewer.show(s)
    return viewer.r.domElement.toDataURL()
  }
}
declare global {
  interface Window {
    lab: typeof bench
    benchError?: string
  }
}
viewer
  .prepare()
  .then(() => {
    viewer.resize(s, innerWidth, innerHeight, 1)
    window.lab = bench
  })
  .catch((error) => {
    window.benchError = String(error)
    console.error(error)
  })
