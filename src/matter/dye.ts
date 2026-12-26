import * as T from 'three'
import { quadVertex } from '../bench/screen'
import { NX, NY, AIR_DT, CELL } from './air'
import type { Ink } from './ink'

// WebGL 2 supports nearest float textures even without float-linear filtering.
export const sampleWind = `
uniform highp sampler2D flow;
vec4 getFlow(vec2 uv){
  ivec2 dims=textureSize(flow,0);
  vec2 p=clamp(uv*vec2(dims)-.5,vec2(0.),vec2(dims)-1.001);
  ivec2 k=ivec2(p);
  vec2 w=fract(p);
  return mix(mix(texelFetch(flow,k,0),texelFetch(flow,k+ivec2(1,0),0),w.x),
             mix(texelFetch(flow,k+ivec2(0,1),0),texelFetch(flow,k+ivec2(1,1),0),w.x),w.y);
}
`
// Forward and reverse advection with a local-extrema limiter. A passive
// optical sheet is sharper than repeated diffusive bilinear lookups. The
// velocity solver remains completely independent of display resolution.
const fragment = `
varying vec2 coord;
uniform sampler2D dye,forwardDye,injection;
uniform int pass;
uniform bool addSmoke;
uniform vec2 stepUV;
uniform float phase;
${sampleWind}
void main(){
  vec4 local=getFlow(coord);
  vec2 d=stepUV*local.xy;
  vec2 q=coord-stepUV*getFlow(coord-d*.5).xy;
  vec2 result=vec2(0.);
  if(pass==0 || q.x<.001){
    float y=coord.y*13.;
    y+=.027*sin(coord.y*26.+phase*2.9)+.009*sin(coord.y*96.+phase*5.);
    float s=fract(y)-.5;
    float jet=.86*exp(-230.*s*s)+.24*exp(-23.*s*s);
    float thread=exp(-1160.*(s-.14)*(s-.14));
    result.r=.014+jet+.14*thread;
  }else if(pass==1){
    result=texture2D(dye,q).rg;
  }else if(pass==2){
    vec2 r=coord+stepUV*getFlow(coord+d*.5).xy;
    vec2 predicted=texture2D(forwardDye,coord).rg;
    vec2 corrected=predicted+.5*(texture2D(dye,coord).rg-texture2D(forwardDye,r).rg);
    ivec2 dims=textureSize(dye,0);
    ivec2 a=clamp(ivec2(q*vec2(dims)-.5),ivec2(0),dims-2);
    vec2 x=texelFetch(dye,a,0).rg, y=texelFetch(dye,a+ivec2(1,0),0).rg;
    vec2 z=texelFetch(dye,a+ivec2(0,1),0).rg,w=texelFetch(dye,a+ivec2(1,1),0).rg;
    vec2 lo=min(min(x,y),min(z,w)),hi=max(max(x,y),max(z,w));
    result=mix(predicted,clamp(corrected,lo,hi),.96);
    result.g*=.993;
  }else{
    result=texture2D(dye,coord).rg;
  }
  if(addSmoke) result.g=min(1.,result.g+texture2D(injection,coord).r);
  gl_FragColor=vec4(result*step(.48,local.w),0.,1.);
}`
export class Dye {
  private flow = Array.from({ length: 3 }, () => new T.DataTexture(null, NX, NY, T.RGBAFormat, T.FloatType))
  private impulse = new T.DataTexture(null, NX, NY, T.RedFormat)
  private camera = new T.Camera()
  private previous = -1
  private revision = -1
  private current: T.WebGLRenderTarget
  private swap: T.WebGLRenderTarget
  private temporary: T.WebGLRenderTarget
  private uniforms = {
    phase: { value: 0 },
    pass: { value: 0 },
    addSmoke: { value: false },
    flow: { value: this.flow[0] },
    stepUV: { value: new T.Vector2(AIR_DT / (NX * CELL), AIR_DT / (NY * CELL)) },
    injection: { value: this.impulse },
    dye: { value: null as T.Texture | null },
    forwardDye: { value: null as T.Texture | null }
  }
  private quad = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: this.uniforms,
      vertexShader: quadVertex,
      fragmentShader: fragment
    })
  )
  constructor(
    private ink: Ink,
    eco: boolean
  ) {
    this.flow.forEach((texture, k) => (texture.image.data = ink.fields[k]))
    this.impulse.image.data = ink.smoke
    this.impulse.minFilter = this.impulse.magFilter = T.LinearFilter
    this.impulse.needsUpdate = true
    this.quad.frustumCulled = false
    const f = eco ? 3 : 6
    this.current = new T.WebGLRenderTarget(NX * f, NY * f, {
      type: T.HalfFloatType,
      format: T.RGFormat,
      depthBuffer: false
    })
    this.swap = this.current.clone()
    this.temporary = this.current.clone()
  }
  get bytes() {
    return this.current.width * this.current.height * 4 * 3
  }
  get image() {
    return this.current.texture
  }
  get field() {
    return this.uniforms.flow.value
  }
  draw(r: T.WebGLRenderer) {
    const { ink, uniforms: u } = this
    const start = this.revision !== ink.revision
    if (start) {
      this.revision = ink.revision
      this.previous = ink.number - 1
    }
    const same = this.previous === ink.number
    if (same) ink.capture()
    if (ink.pending) this.impulse.needsUpdate = true
    for (let i = Math.max(ink.number - 2, Math.min(this.previous + 1, ink.number)); i <= ink.number; i++) {
      u.flow.value = this.flow[i % 3]
      u.flow.value.needsUpdate = true
      if (same && !ink.pending) break
      u.phase.value = i * AIR_DT
      u.dye.value = this.current.texture
      u.forwardDye.value = null
      u.addSmoke.value = false
      if (!start && !same) {
        u.pass.value = 1
        r.setRenderTarget(this.temporary)
        r.render(this.quad, this.camera)
        u.forwardDye.value = this.temporary.texture
      }
      u.pass.value = start ? 0 : same ? 3 : 2
      u.addSmoke.value = ink.pending
      r.setRenderTarget(this.swap)
      r.render(this.quad, this.camera)
      if (ink.pending) {
        ink.pending = false
        ink.smoke.fill(0)
      }
      const a = this.swap
      this.swap = this.current
      this.current = a
    }
    this.previous = ink.number
  }
  // The last concentration image remains available when re-opening a
  // paused experiment. Working targets can be discarded independently.
  suspend() {
    this.swap.dispose()
    this.temporary.dispose()
  }
  dispose() {
    this.suspend()
    this.current.dispose()
    this.flow.forEach((t) => t.dispose())
    this.impulse.dispose()
    this.quad.geometry.dispose()
    this.quad.material.dispose()
  }
}
