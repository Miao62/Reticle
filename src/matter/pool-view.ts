import * as T from 'three'
import { Rig, cards, flatVertex, mount, block } from './hardware'
import { Pool, W, H, DX, baffleColumn, slits } from './water'
import { ProjectileView, polish } from './metal'

const surfaceVertex = `
uniform highp sampler2D heights;
uniform float depth;
varying vec3 P,N;
float lift(ivec2 xy){
  return 100.*texelFetch(heights,clamp(xy,ivec2(0),textureSize(heights,0)-1),0).r;
}
void main(){
  vec2 ab=vec2(uv.x,1.-uv.y);
  ivec2 i=ivec2(round(ab*vec2(textureSize(heights,0)-1)));
  float x=lift(i+ivec2(1,0))-lift(i-ivec2(1,0));
  float z=lift(i+ivec2(0,1))-lift(i-ivec2(0,1));
  // Smoothed geometric normal in centimetres.
  N=normalize(vec3(-x,1.1111111,-z));
  P=vec3(position.x,lift(i),position.z);
  #ifdef CAUSTIC_PASS
    vec3 sun=normalize(vec3(.22,-1.,.12));
    vec3 dir=refract(sun,N,1./1.333);
    vec3 flatRay=refract(sun,vec3(0.,1.,0.),1./1.333);
    vec2 dest=P.xz-dir.xz*(P.y+depth)/dir.y+flatRay.xz*depth/flatRay.y;
    gl_Position=vec4(dest/vec2(60.,40.),0.,1.);
  #else
    gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);
  #endif
}`

// Project each patch onto the bottom along a refracted illumination ray.
// The irradiance approximation is the area ratio; folds accumulate light.
const caustic = `
varying vec3 P;
void main(){
  vec2 dx=dFdx(P.xz),dy=dFdy(P.xz);
  float jac=abs(dx.x*dy.y-dy.x*dx.y)*40.96;
  gl_FragColor=vec4(vec3(min(5.,jac)),1.);
}`
const water = `
varying vec3 P,N;
uniform sampler2D poolLight;
uniform float depth;
uniform bool grid;
uniform vec4 striker;
${cards}
${polish}
void main(){
  vec3 v=normalize(cameraPosition-P);
  vec2 inset=vec2(60.,40.)-abs(P.xz);
  float edge=min(inset.x,inset.y);
  vec3 n=normalize(vec3(N.x*2.7,N.y,N.z*2.7)+vec3(-sign(P.x)*exp(-inset.x*4.),0.,-sign(P.z)*exp(-inset.y*4.))*.28);
  vec3 r=reflect(-v,n),d=refract(-v,n,1./1.333);
  float dist=(depth+P.y)/max(.12,-d.y);
  vec2 b=P.xz+dist*d.xz;
  vec2 q=vec2(60.,40.)-abs(b);
  // Mirror the submerged grid on the inside of the transparent cell.
  b=sign(b)*(vec2(60.,40.)-abs(q));
  vec2 pos=b/vec2(120.,80.)+.5;
  float light=texture2D(poolLight,pos).r;
  float inner=min(q.x,q.y);
  // Tone expand weak variations from the shallow cell on a dark field.
  float contrast=(light-1.)*11.;
  float L=exp(clamp(contrast,-1.3,1.5));
  float caustics=clamp(contrast-.12,0.,1.5);
  float gradient=dot(vec2(-.38,-.6),pos-.5);
  vec3 bed=mix(vec3(.003,.023,.06),vec3(.016,.196,.262),clamp(.44+gradient,0.,1.));
  vec2 cell=abs(fract(b/5.+.5)-.5)*5.;
  vec2 wide=abs(fract(b/10.+.5)-.5)*10.;
  if(grid){
    float fine=max(hair(cell.x,.055),hair(cell.y,.055));
    float major=max(hair(wide.x,.065),hair(wide.y,.065));
    float crosshair=hair(length(b)-2.8,.08)+hair(min(abs(b.x),abs(b.y)),.1)*(1.-smoothstep(1.9,3.9,length(b)));
    bed*=1.-.48*fine;
    bed+=vec3(.07,.18,.19)*(.37*major+.56*crosshair);
  }
  bed*=L*(.58+.42*smoothstep(-.7,3.8,inner));
  bed+=vec3(.225,.68,.79)*caustics*caustics*.61;
  vec3 inside=bed*exp(-vec3(.168,.044,.032)*dist)+vec3(.001,.008,.019);
  inside+=vec3(.024,.11,.125)*exp(-.3*abs(inner));
  float a=max(.0,dot(n,v));
  float fresnel=.0203+.9797*pow(1.-a,5.);
  vec3 reflection=studio(r);
  if(striker.w>0.) {
    float width=striker.w+max(0.,striker.y)*.31;
    float shade=exp(-sq(length(P.xz-striker.xz)/width));
    inside*=1.-.68*shade*exp(-.06*max(0.,striker.y));
    float through=sphereEntry(P,d,striker);
    if(through>0. && through<=dist+.08){
      vec3 nn=normalize(P+d*through-striker.xyz);
      inside=chromeLight(-d,nn,0.,bed)*exp(-vec3(.27,.115,.056)*through)+vec3(.002,.041,.062);
    }
    float mirrored=sphereEntry(P,r,striker);
    if(mirrored>0.) {
      vec3 nn=normalize(P+r*mirrored-striker.xyz);
      reflection=chromeLight(-r,nn,0.,bed);
      fresnel=max(fresnel,.31);
    }
    float rimR=sqrt(max(0.,sq(striker.w)-sq(P.y-striker.y)));
    if(rimR>.01)inside+=vec3(.44,.76,.86)*exp(-sq((length(P.xz-striker.xz)-rimR)/.19));
  }
  // A broad ceiling scrim with narrow bright edges.
  float s=dot(r,normalize(vec3(.15,.92,.33)));
  reflection+=vec3(.32,.41,.47)*exp(-sq((s-.47)/.38));
  reflection+=vec3(2.1,3.1,3.6)*exp(-sq((s-.34)/.028));
  reflection+=vec3(3.1,3.8,4.2)*exp(-sq((s-.48)/.013));
  float relief=clamp(length(n.xz),0.,.6);
  float rim=pow(max(.0,dot(reflect(-v,n),normalize(vec3(.28,.69,-.72)))),55.);
  vec3 color=mix(inside,reflection,min(1.,fresnel+.065*relief));
  color+=vec3(.75,.88,1.)*rim*(.052+relief*1.9);
  color+=vec3(.006,.028,.036)*smoothstep(-.03,.16,n.z);
  color+=vec3(.18,.42,.43)*exp(-5.*edge);
  gl_FragColor=vec4(color,1.);
}`

export class PoolView {
  readonly rig: Rig
  private field: T.DataTexture
  private target = new T.WebGLRenderTarget(768, 512, { depthBuffer: false, type: T.HalfFloatType })
  private projector: T.Mesh
  private rain: T.InstancedMesh
  private projectile: ProjectileView
  private bead = new T.Object3D()
  private plate: T.Group
  private barriers = new T.Group()
  private uniforms
  private camera = new T.Camera()
  private walls = new T.Group()
  constructor(
    environment: T.Texture,
    readonly pool: Pool
  ) {
    this.rig = new Rig(environment, 130, 92, -10.6)
    const { rig } = this
    this.field = new T.DataTexture(pool.h, W, H, T.RedFormat, T.FloatType)
    this.uniforms = {
      striker: { value: new T.Vector4() },
      depth: { value: pool.depth / 10 },
      heights: { value: this.field },
      poolLight: { value: this.target.texture },
      grid: { value: true }
    }
    const geom = new T.PlaneGeometry(120, 80, W - 1, H - 1).rotateX(-Math.PI / 2)
    const material = new T.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: surfaceVertex,
      fragmentShader: water
    })
    mount(rig.scene, geom, material)
    this.projector = new T.Mesh(
      geom,
      new T.ShaderMaterial({
        uniforms: this.uniforms,
        defines: { CAUSTIC_PASS: 1 },
        vertexShader: surfaceVertex,
        fragmentShader: caustic,
        transparent: true,
        forceSinglePass: true,
        side: T.DoubleSide,
        blending: T.AdditiveBlending,
        depthWrite: false,
        depthTest: false
      })
    )
    this.projector.frustumCulled = false
    // Falling exciters: 0.15 s of free fall. The display radius is
    // deliberately legible at the scale of a metre-wide basin.
    this.projectile = new ProjectileView(rig.scene, pool.ball)
    this.rain = new T.InstancedMesh(
      new T.SphereGeometry(1, 24, 18),
      new T.ShaderMaterial({
        vertexShader: `varying vec3 P,N;
        void main(){
          N=normal;
          vec4 world=modelMatrix*instanceMatrix*vec4(position,1.);
          P=world.xyz;
          gl_Position=projectionMatrix*viewMatrix*world;
        }`,
        fragmentShader: `
        varying vec3 P,N;
        ${cards}
        void main(){
          vec3 v=normalize(cameraPosition-P),n=normalize(N);
          float rim=pow(1.-max(.0,dot(v,n)),2.);
          vec3 refl=studio(reflect(-v,n));
          vec3 c=vec3(.024,.18,.24)+vec3(.21,.54,.55)*max(0.,-n.y)+vec3(.46,.88,1.)*rim;
          c+=refl*.34+vec3(1.4)*pow(max(0.,dot(n,normalize(vec3(-.56,.83,.32)))),28.);
          gl_FragColor=vec4(c,1.);
        }`
      }),
      104
    )
    this.rain.frustumCulled = false
    rig.scene.add(this.rain)
    this.plate = rig.frame(120, 80, false)
    rig.scene.add(this.walls, this.barriers)
    const glass = new T.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: flatVertex,
      side: T.DoubleSide,
      transparent: true,
      depthWrite: false,
      forceSinglePass: true,
      fragmentShader: `
        varying vec3 P;
        uniform float depth;
        uniform sampler2D heights;
        ${cards}
        void main(){
          vec3 n=abs(P.x)>59.96?vec3(sign(P.x),0.,0.):vec3(0.,0.,sign(P.z));
          vec3 v=normalize(cameraPosition-P),r=reflect(-v,n);
          vec2 p=clamp(P.xz/vec2(120.,80.)+.5,.001,.999);
          float height=100.*texture2D(heights,p).r;
          float under=1.-smoothstep(-.04,.04,P.y-height);
          float f=pow(1.-abs(dot(v,n)),4.);
          float rim=exp(-9.*abs(P.y-height))+exp(-6.*abs(P.y+depth-.35));
          vec3 c=vec3(.006,.117,.145)*under+vec3(.025,.107,.13)*rim;
          c+=studio(r)*(.046+.42*f)+vec3(.008,.055,.061)*sin(P.y*2.);
          if(!gl_FrontFacing)c*=.63;
          gl_FragColor=vec4(c,clamp(.17+.65*under+f+.35*rim,.14,1.));
        }`
    })
    for (const k of [-1, 1]) {
      const side = mount(this.walls, new T.PlaneGeometry(80, 1), glass, 60.02 * k, 0.5, 0)
      side.rotation.y = (k * Math.PI) / 2
      const face = mount(this.walls, new T.PlaneGeometry(120, 1), glass, 0, 0.5, 40.02 * k)
      if (k < 0) face.rotation.y = Math.PI
      const edge = new T.MeshBasicMaterial({ color: 0xbbe8ef, transparent: true, opacity: 0.58 })
      block(rig.scene, edge, 120.4, 0.13, 0.25, 0.06, 0, 1.1, 40.04 * k)
      block(rig.scene, edge, 0.25, 0.13, 80, 0.06, 60.04 * k, 1.1, 0)
      for (const end of [-1, 1]) {
        block(rig.scene, rig.steel, 1, 7.4, 1, 0.2, 60.12 * k, -2.48, 40.12 * end)
        block(rig.scene, rig.brass, 1.06, 0.34, 1.06, 0.11, 60.12 * k, 1.16, 40.12 * end)
      }
    }
    const cell = 100 * DX,
      x = (baffleColumn + 0.5) * cell - 60
    for (const [start, end] of slits) {
      const z = ((start + end) * cell) / 2 - 40
      block(this.barriers, rig.dark, cell * 1.65, 7, cell * (end - start), 0.16, x, -2.35, z)
      block(this.barriers, rig.brass, cell * 1.69, 0.2, cell * (end - start), 0.09, x, 1.24, z)
    }
  }
  update(r: T.WebGLRenderer, grid: boolean) {
    this.uniforms.grid.value = grid
    const d = (this.uniforms.depth.value = this.pool.depth / 10)
    this.plate.position.y = -d
    this.walls.scale.y = d + 1.1
    this.walls.position.y = -d
    this.barriers.visible = this.pool.baffle
    this.rain.count = 0
    for (const d of this.pool.falling) {
      const radius = d.r * 0.206
      this.bead.position.set(
        120 * (d.u - 0.5),
        490.5 * (0.15 * 0.15 - d.t * d.t) + radius * 0.55,
        80 * (d.z - 0.5)
      )
      this.bead.scale.set(radius, radius * (1 + d.t * 1.75), radius)
      this.bead.updateMatrix()
      this.rain.setMatrixAt(this.rain.count++, this.bead.matrix)
    }
    const b = this.pool.ball
    this.projectile.update(this.uniforms.striker.value)
    // Decorative ballistic spray. The height-field solver only measures
    // the wave itself, never these secondary droplets.
    if (b.hit && b.sinceHit < 0.6) {
      const n = 18 + 24 * b.level,
        speed = Math.min(3, b.entry)
      for (let i = 0; i < n; i++) {
        const a = i * 2.39996,
          h = ((i * 73) % 89) / 89,
          j = ((i * 37) % 61) / 61
        const t = b.sinceHit - 0.023 * j
        if (t <= 0) continue
        const y = b.hitY + (speed * (0.19 + 0.44 * h) - 4.905 * t) * t
        if (y <= 0) continue
        const radius = 100 * (b.r + speed * (0.13 + 0.25 * j) * t)
        const x = b.hitX * 100 + Math.cos(a) * radius,
          z = b.hitZ * 100 + Math.sin(a) * radius
        if (Math.abs(x) > 59.8 || Math.abs(z) > 39.8) continue
        const size = (0.12 + 0.31 * (1 - j) ** 2) * Math.min(1, y * 135)
        this.bead.position.set(x, y * 100, z)
        this.bead.scale.set(size, size * (1 + 0.47 * Math.abs(speed * h - 9.81 * t)), size)
        this.bead.updateMatrix()
        this.rain.setMatrixAt(this.rain.count++, this.bead.matrix)
      }
    }
    this.rain.instanceMatrix.needsUpdate = true
    this.field.needsUpdate = true
    r.setRenderTarget(this.target)
    r.render(this.projector, this.camera)
  }
  suspend() {
    this.target.dispose()
  }
  dispose() {
    this.rain.dispose()
    this.rig.dispose()
    this.target.dispose()
    this.field.dispose()
    ;(this.projector.material as T.Material).dispose()
  }
}
