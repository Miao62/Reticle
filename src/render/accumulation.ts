import * as T from 'three'
const screenVertex = 'out vec2 vUv; void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}'
const fragment = `in vec2 vUv; layout(location=0) out vec4 outPixel;
uniform sampler2D source;
uniform vec2 pixel;
uniform float dark;
`
type Uniforms = Record<string, T.IUniform>
function pass(body: string, uniforms: Uniforms, tone = false) {
  return new T.ShaderMaterial({
    name: 'OpticalPass',
    glslVersion: T.GLSL3,
    vertexShader: screenVertex,
    fragmentShader: fragment + body,
    uniforms,
    toneMapped: tone,
    depthTest: false,
    depthWrite: false
  })
}
const sumCode = `
uniform sampler2D previous;
uniform float weight;
void main(){
 vec4 v=textureLod(source,vUv,0.);
 if(weight<1.)v=mix(textureLod(previous,vUv,0.),v,weight);
 outPixel=v;
}`
const brightCode = `
void main(){
  vec3 sum=vec3(0.);
  for(int i=0;i<16;i++){
    vec2 shift=vec2(float(i%4),float(i/4))-1.5;
    vec3 c=textureLod(source,vUv+shift*pixel,0.).rgb;
    float lum=dot(c,vec3(.2126,.7152,.0722));
    sum+=c*max(0.,lum-1.)/max(.001,lum);
  }
  outPixel=vec4(sum/16.,1.);
}`
const outputCode = `
uniform bool bloom;
uniform sampler2D bright;
#define gl_FragColor outPixel
void main(){
  vec3 color=textureLod(source,vUv,0.).rgb;
  if(bloom){
    vec3 halo=textureLod(bright,vUv,1.).rgb*.28+textureLod(bright,vUv,2.4).rgb*.43+textureLod(bright,vUv,4.).rgb*.29;
    color+=.139*halo;
  }
  float y=dot(color,vec3(.2126,.7152,.0722));
  float mesopic=dark*.35*(1.-smoothstep(.00054,.012,y));
  color=mix(color,vec3(.80,.97,1.15)*y,mesopic);
  outPixel=vec4(max(color,vec3(0.)),1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  float dither=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5;
  outPixel.rgb+=dither/255.;
}`
function rt(depth: boolean, full = false) {
  return new T.WebGLRenderTarget(1, 1, {
    type: full ? T.FloatType : T.HalfFloatType,
    format: T.RGBAFormat,
    minFilter: full ? T.NearestFilter : T.LinearFilter,
    magFilter: full ? T.NearestFilter : T.LinearFilter,
    depthBuffer: depth
  })
}
export class Pipeline {
  source = rt(true)
  ping: T.WebGLRenderTarget
  pong: T.WebGLRenderTarget
  readonly bright = rt(false)
  uniform = {
    source: { value: null as T.Texture | null },
    previous: { value: null as T.Texture | null },
    pixel: { value: new T.Vector2() },
    weight: { value: 1 },
    dark: { value: 0 },
    bloom: { value: true },
    bright: { value: this.bright.texture }
  }
  sum = pass(sumCode, this.uniform)
  threshold = pass(brightCode, this.uniform)
  display = pass(outputCode, this.uniform, true)
  quad = new T.Mesh(new T.PlaneGeometry(2, 2), this.sum)
  scene = new T.Scene()
  camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  samples = 0
  revision = -1
  full: boolean
  constructor(r: T.WebGLRenderer, eco: boolean) {
    this.full = !eco && !!r.extensions.has('EXT_color_buffer_float')
    this.ping = rt(false, this.full)
    this.pong = rt(false, this.full)
    this.bright.texture.generateMipmaps = true
    this.bright.texture.minFilter = T.LinearMipmapLinearFilter
    this.quad.frustumCulled = false
    this.scene.add(this.quad)
  }
  resize(w: number, h: number) {
    for (const target of [this.source, this.ping, this.pong]) target.setSize(w, h)
    this.bright.setSize(Math.max(8, Math.floor(w / 4)), Math.max(8, Math.floor(h / 4)))
    this.uniform.pixel.value.set(1 / w, 1 / h)
    this.reset(-1)
  }
  reset(rev: number) {
    this.samples = 0
    this.revision = rev
  }
  draw(r: T.WebGLRenderer, m: T.ShaderMaterial, to: T.WebGLRenderTarget | null) {
    this.quad.material = m
    r.setRenderTarget(to)
    r.render(this.scene, this.camera)
  }
  accumulate(r: T.WebGLRenderer) {
    this.uniform.source.value = this.source.texture
    this.uniform.previous.value = this.ping.texture
    this.uniform.weight.value = 1 / ++this.samples
    this.draw(r, this.sum, this.pong)
    const tmp = this.ping
    this.ping = this.pong
    this.pong = tmp
  }
  get linear() {
    return this.samples > 0 ? this.ping : this.source
  }
  show(r: T.WebGLRenderer, dark: number, exposure: number, agx: boolean, bloom: boolean) {
    r.toneMapping = agx ? T.AgXToneMapping : T.NeutralToneMapping
    r.toneMappingExposure = 2 ** (exposure + 6 * dark)
    this.uniform.source.value = this.linear.texture
    this.uniform.dark.value = dark
    this.uniform.bloom.value = bloom
    if (bloom) this.draw(r, this.threshold, this.bright)
    this.draw(r, this.display, null)
  }
  async pixels(r: T.WebGLRenderer, x: number, y: number, width: number, height: number) {
    const t = this.linear
    if (t.texture.type === T.FloatType) {
      const buf = new Float32Array(width * height * 4)
      await r.readRenderTargetPixelsAsync(t, x, y, width, height, buf)
      return buf
    }
    const buf = new Uint16Array(width * height * 4)
    await r.readRenderTargetPixelsAsync(t, x, y, width, height, buf)
    return Float32Array.from(buf, T.DataUtils.fromHalfFloat)
  }
  // The bench shares the WebGL context but never samples the museum HDR
  // history. Three re-allocates these targets lazily on the next museum draw.
  releaseTargets() {
    this.reset(-1)
    for (const rt of [this.source, this.ping, this.pong, this.bright]) rt.dispose()
  }
  dispose() {
    this.releaseTargets()
    for (const m of [this.sum, this.threshold, this.display]) m.dispose()
    this.quad.geometry.dispose()
  }
}
