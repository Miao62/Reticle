import * as T from 'three'
import { Rig, mount, disk, ring, cards, flatVertex } from './hardware'
import { Gel } from './gel'
import { ProjectileView, polish } from './metal'
import type { FragmentSkin } from './fragment-skin'
import type { Fragments } from './fragments'
import { Skin, roundedSkin } from './skin'

const glassVertex = `
varying vec3 P,N;
void main(){
  P=position;
  N=normal;
  gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);
}`
const backFragment = `
varying vec3 P,N;
void main(){ gl_FragColor=vec4(normalize(N),length(cameraPosition-P)); }`

const gelatin = `
varying vec3 P,N;
uniform mat4 projectionMatrix;
uniform sampler2D farSide;
uniform vec2 frame;
uniform bool xray;
uniform bool broken;
uniform vec4 striker;
${cards}
${polish}
void main(){
  vec3 v=normalize(cameraPosition-P);
  vec3 n=normalize(N);
  vec3 reflection=reflect(-v,n),ray=refract(-v,n,1./1.37);
  vec2 uv=gl_FragCoord.xy/frame;
  vec4 back=texture2D(farSide,uv);
  float t=clamp(back.a-length(cameraPosition-P),.05,18.);
  vec3 q=P+ray*t*.59;
  vec4 clip=projectionMatrix*viewMatrix*vec4(q,1.);
  vec4 bent=texture2D(farSide,.5+.5*clip.xy/clip.w);
  if(bent.a>0.)back=mix(back,bent,.72);
  vec3 nb=normalize(back.xyz+vec3(.0001));
  vec3 exitRay=refract(ray,-nb,1.37);
  float tir=1.-smoothstep(.0,.25,length(exitRay));
  vec3 light=mix(studio(exitRay),studio(reflect(ray,nb)),tir);
  float contact=1.-smoothstep(.0,2.,P.y+ray.y*t);
  float a=clamp(dot(v,n),0.,1.);
  float F=.027+.973*pow(1.-a,4.5);
  vec3 loss=exp(-vec3(.17,.54,.46)*t);
  if(broken)loss=exp(-vec3(.26,1.04,.79)*t);
  float key=clamp(.57+.43*dot(n,normalize(vec3(-.53,.86,.35))),0.,1.);
  float backlight=pow(max(0.,dot(n,normalize(vec3(-.52,.60,-.77)))),2.);
  vec3 transmit=vec3(.76,.17,.045)*(.53+.54*key);
  vec3 scatter=vec3(.176,.009,.026)*(.24+.74*smoothstep(.0,10.,P.y));
  scatter+=vec3(.18,.009,.004)*key*(.3+.7*backlight);
  scatter+=vec3(.65,.032,.003)*pow(max(0.,dot(n,vec3(.52,.2,-.79))),2.);
  scatter+=vec3(.97,.081,.02)*pow(1.-a,2.);
  vec3 environment=studio(reflection);
  vec3 inner=loss*(transmit+light*vec3(.35,.23,.12)+vec3(.64,.11,.02)*(.32*tir+.21));
  inner+=vec3(.28,.026,.013)*exp(-sq((P.y-.94)/1.13))*(.65+.35*key);
  float band=exp(-sq((P.y-.34)/.37));
  inner+=vec3(.98,.16,.02)*band*(.19+.7*(1.-a));
  inner+=scatter*(1.-loss);
  inner*=.49+.51*smoothstep(.0,2.2,P.y);
  inner+=vec3(.69,.21,.018)*exp(-t*.57);
  inner*=1.-.18*contact;
  float glint=strip(reflection,vec3(-.65,.48,-.68),vec3(.2,.2,1.),vec2(.072,.59));
  glint+=.68*strip(reflection,vec3(.68,.67,-.58),vec3(-.14,.97,.15),vec2(.16,.41));
  glint+=.45*strip(reflection,vec3(1.,-.14,.14),vec3(-.2,1.,0.),vec2(.045,.72));
  glint+=1.12*strip(reflection,vec3(.055,.27,-.98),vec3(.79,-.11,.3),vec2(.055,.40));
  glint+=.59*strip(reflection,vec3(-.71,.67,.11),vec3(-.07,.54,.21),vec2(.052,.61));
  float sky=smoothstep(.66,.94,reflection.y);
  vec3 c=mix(inner,environment,F*.92+.016)+vec3(1.,.98,.94)*(.88*glint+.031*sky);
  c+=vec3(.126,.018,.02)*backlight;
  c+=vec3(.25,.04,.016)*exp(-sq((a-.36)/.16));
  c+=vec3(1.36,1.14,.97)*pow(max(0.,dot(reflection,normalize(vec3(.24,.22,-.9)))),156.);
  c+=vec3(.84,.78,.72)*pow(max(0.,dot(reflection,normalize(vec3(-.2,1.,.05)))),228.);
  if(broken) {
    c*=vec3(.94,.69,.75)+vec3(.06,.31,.25)*smoothstep(.35,1.18,glint);
    c+=vec3(.051,.002,.004)*smoothstep(1.,4.,t);
  }
  if(striker.w>0.){
    float d=length(striker.xyz-P)-striker.w;
    c*=1.-.61*exp(-max(0.,d)*1.36);
    float a=sphereEntry(P,reflection,striker);
    if(a>0.) {
      vec3 norm=normalize(P+a*reflection-striker.xyz);
      c=mix(c,chromeLight(-reflection,norm,0.,vec3(.54,.03,.008)),.085+.4*F);
    }
  }
  if(xray)c*=.34;
  gl_FragColor=vec4(c,1.);
}`

// Soft irradiance and contact estimate splatted from all control points.
// The plate engraving is a metric ruler; neither affects the solver.
const base = `
uniform sampler2D shade;
uniform vec4 striker;
varying vec3 P;
${cards}
void main(){
  vec2 p=P.xz;
  float r=length(p);
  vec2 uv=p/32.+.5;
  vec2 radius=vec2(.009,0.);
  vec3 projected=texture2D(shade,uv).rgb*.2;
  for(int k=0;k<4;k++){
    radius=vec2(-radius.y,radius.x);
    projected+=.12*texture2D(shade,uv+radius).rgb+.08*texture2D(shade,uv+radius*2.6).rgb;
  }
  float theta=atan(p.x,p.y);
  float mark=hair(fract(theta*57.29578+.5)-.5,.10)*smoothstep(14.14,14.18,r);
  mark=max(mark,hair(fract(theta*11.459156+.5)-.5,.033)*smoothstep(13.81,13.84,r));
  float grid=hair(fract(r+.5)-.5,.023);
  float major=hair((fract(r*.2+.5)-.5)*5.,.044);
  float crosshair=hair(min(abs(p.x),abs(p.y)),.026);
  vec3 col=vec3(.032,.045,.063)+vec3(.045,.044,.045)*pow(.5+.5*cos(2.*theta-.43),3.);
  col+=vec3(.44,.5,.55)*(.08*grid+.18*major+.22*crosshair+mark*.69);
  col+=vec3(.68,.43,.19)*hair(r-13.61,.039);
  col*=1.-projected.x*.87;
  col+=vec3(.125,.013,.01)*projected.y*(1.-.87*projected.x);
  col+=vec3(.25,.025,.005)*projected.z*(1.-projected.x);
  if(striker.w>0.) {
    float y=max(0.,striker.y-striker.w),d=distance(p,striker.xz);
    col*=1.-.85*exp(-sq(d/(striker.w+.22*y))-.37*y);
    col+=vec3(.045,.074,.09)*exp(-sq((d-striker.w)/.55)-.72*y);
  }
  col+=vec3(.005)*(hash21(floor(gl_FragCoord.xy))-.5);
  gl_FragColor=vec4(col,1.);
}`

const mapSize = 144
export class GelView {
  readonly rig: Rig
  private skin = new Skin(roundedSkin())
  private shell: T.Mesh
  private far: T.Mesh
  private farSide = new T.WebGLRenderTarget(2, 2, { type: T.HalfFloatType })
  private shadowMap = new T.DataTexture(new Uint8Array(mapSize * mapSize * 4), mapSize, mapSize)
  private bubbles: Skin
  private wire: T.LineSegments
  private projectile: ProjectileView
  private wholeWire: T.BufferGeometry
  private wholeDots: T.BufferGeometry
  private fragmentWire?: T.BufferGeometry
  private fragmentNodes?: T.BufferGeometry
  private nodes: T.Points
  private dots: T.Points
  private uniforms = {
    broken: { value: false },
    striker: { value: new T.Vector4() },
    farSide: { value: this.farSide.texture },
    frame: { value: new T.Vector2() },
    xray: { value: false }
  }
  constructor(
    environment: T.Texture,
    readonly gel: Gel,
    private brokenSkin: FragmentSkin
  ) {
    const rig = (this.rig = new Rig(environment, 32, 32, -2.1, true))
    const { scene, steel, obsidian, brass, dark, silver } = rig
    this.projectile = new ProjectileView(scene, gel.ball)
    disk(scene, obsidian, 15.3, 0.67, -1.74)
    disk(scene, steel, 15.7, 0.28, -1.48)
    disk(scene, dark, 16, 1.18, -0.82)
    ring(scene, silver, 15.83, 0.139, -0.22)
    ring(scene, brass, 15.98, 0.035, -1.08)
    disk(scene, obsidian, 15.75, 0.19, -0.143)
    ring(scene, steel, 14.89, 0.07, -0.026)
    ring(scene, brass, 15.49, 0.044, -0.054)
    const tex = this.shadowMap
    tex.minFilter = tex.magFilter = T.LinearFilter
    const dial = mount(
      scene,
      new T.CircleGeometry(14.79, 160),
      new T.ShaderMaterial({
        uniforms: { shade: { value: tex }, striker: this.uniforms.striker },
        vertexShader: flatVertex,
        fragmentShader: base
      })
    )
    dial.rotation.x = -Math.PI / 2
    this.shell = mount(
      scene,
      this.skin.geometry,
      new T.ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader: glassVertex,
        fragmentShader: gelatin
      })
    )
    this.far = new T.Mesh(
      this.skin.geometry,
      new T.ShaderMaterial({
        vertexShader: glassVertex,
        fragmentShader: backFragment,
        side: T.BackSide
      })
    )
    const cloud = new T.BufferGeometry(),
      points: number[] = [],
      radius: number[] = []
    let seed = 981
    const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
    for (let i = 0; i < 124; i++) {
      points.push(0.087 * (rand() - 0.5), rand() * 0.084 + 0.008, 0.087 * (rand() - 0.5))
      radius.push(0.035 + rand() ** 3 * 0.166)
    }
    cloud.setAttribute('position', new T.Float32BufferAttribute(points, 3))
    cloud.setAttribute('diameter', new T.Float32BufferAttribute(radius, 1))
    this.bubbles = new Skin(cloud, false)
    const dots = (this.dots = new T.Points(
      cloud,
      new T.ShaderMaterial({
        uniforms: this.uniforms,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        vertexShader: `
        attribute float diameter;
        uniform vec2 frame;
        uniform vec4 striker;
        varying float size;
        void main(){
          gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
          if(striker.w>0.){
            vec3 viewRay=normalize(position-cameraPosition);
            float along=dot(striker.xyz-cameraPosition,viewRay);
            if(along<length(position-cameraPosition) && length(cameraPosition+along*viewRay-striker.xyz)<striker.w)
              gl_Position=vec4(2.,2.,2.,1.);
          }
          size=.5*frame.y*projectionMatrix[1][1]*diameter/gl_Position.w;
          gl_PointSize=max(size,1.);
        }`,
        fragmentShader: `
        varying float size;
        void main(){
          vec2 q=gl_PointCoord*2.-1.;
          float r=length(q);
          if(r>1.)discard;
          float s=exp(-4.3*length(q-vec2(-.31,-.49)))+.39*smoothstep(.68,.91,r);
          vec3 c=vec3(.066,.002,.006)+vec3(1.75,1.22,.84)*(s+.22*max(0.,q.y));
          gl_FragColor=vec4(c,.78*min(1.,size*.48)*(1.-smoothstep(.75,1.,r)));
        }`
      })
    ))
    dots.frustumCulled = false
    scene.add(dots)
    const lattice = (this.wholeWire = new T.BufferGeometry())
    const attr = new T.BufferAttribute(gel.p, 3).setUsage(T.DynamicDrawUsage)
    lattice.setAttribute('position', attr)
    const ids: number[] = []
    for (let i = 0; i < gel.links.length; i += 2) {
      const a = gel.links[i] / 3,
        b = gel.links[i + 1] / 3
      if ([1, 6, 36].includes(b - a)) ids.push(a, b)
    }
    lattice.setIndex(ids)
    this.wire = new T.LineSegments(
      lattice,
      new T.LineBasicMaterial({
        color: 0xffbc77,
        depthWrite: false,
        depthTest: false,
        transparent: true,
        opacity: 0.38
      })
    )
    const pointsGeo = (this.wholeDots = new T.BufferGeometry())
    pointsGeo.setAttribute('position', attr)
    this.nodes = new T.Points(
      pointsGeo,
      new T.PointsMaterial({
        color: 0xfff0b5,
        size: 0.16,
        transparent: true,
        depthTest: false,
        depthWrite: false
      })
    )
    for (const mesh of [this.wire, this.nodes]) {
      mesh.scale.setScalar(100)
      mesh.frustumCulled = false
      scene.add(mesh)
    }
  }
  private fragmentGeometry(f: Fragments) {
    this.brokenSkin.prepare(f)
    const points = new T.BufferAttribute(f.p, 3).setUsage(T.DynamicDrawUsage)
    this.fragmentWire = new T.BufferGeometry()
    this.fragmentWire.setAttribute('position', points)
    this.fragmentWire.setIndex(new T.BufferAttribute(f.wire, 1))
    this.fragmentNodes = new T.BufferGeometry()
    this.fragmentNodes.setAttribute('position', points)
  }
  private shadow(p: Float32Array) {
    const d = this.shadowMap.image.data as Uint8Array
    d.fill(0)
    for (let i = 0; i < p.length; i += 3) {
      const y = p[i + 1] * 100,
        contact = Math.exp(-y * 1.17)
      const x = ((p[i] * 100) / 32 + 0.5) * mapSize,
        z = ((p[i + 2] * 100) / 32 + 0.5) * mapSize
      const f = Math.exp(-y * 0.175)
      for (let j = Math.max(0, Math.floor(z) - 17); j <= Math.min(mapSize - 1, z + 17); j++) {
        for (let k = Math.max(0, Math.floor(x) - 17); k <= Math.min(mapSize - 1, x + 17); k++) {
          const q = 4 * (k + j * mapSize),
            r2 = (j - z) ** 2 + (k - x) ** 2
          const a = Math.max(0, 1 - r2 * 0.00345) ** 2
          d[q] = Math.min(255, d[q] + Math.max(0, 1 - r2 * 0.0057) ** 2 * contact * 109)
          d[q + 1] = Math.min(255, d[q + 1] + a * f * 15)
          d[q + 2] = Math.min(255, d[q + 2] + Math.max(0, 1 - r2 * 0.011) ** 2 * f * 42)
        }
      }
    }
    this.shadowMap.needsUpdate = true
  }
  update(r: T.WebGLRenderer, camera: T.Camera, width: number, height: number) {
    const { gel, uniforms } = this
    const parts = gel.fragments
    this.projectile.update(uniforms.striker.value, gel.broken)
    uniforms.broken.value = gel.broken
    if (parts) {
      if (!this.fragmentWire) this.fragmentGeometry(parts)
      this.brokenSkin.update(parts.p)
      this.wire.geometry = this.fragmentWire!
      this.nodes.geometry = this.fragmentNodes!
      this.shell.geometry = this.far.geometry = this.brokenSkin.geometry
      const bubbles = this.bubbles.geometry.attributes.position
      for (let i = 0; i < bubbles.count; i++) {
        const part = parts.pieces[i % parts.pieces.length]
        const j = part.start,
          k = j + 3 + 3 * (i % part.cell.vertices.length)
        const p = parts.p
        bubbles.setXYZ(i, 52 * p[j] + 48 * p[k], 52 * p[j + 1] + 48 * p[k + 1], 52 * p[j + 2] + 48 * p[k + 2])
      }
      bubbles.needsUpdate = true
    } else {
      this.shell.geometry = this.far.geometry = this.skin.geometry
      this.wire.geometry = this.wholeWire
      this.nodes.geometry = this.wholeDots
      this.skin.update(gel)
      this.bubbles.update(gel)
    }
    this.shadow(parts?.p ?? gel.p)
    uniforms.frame.value.set(width, height)
    uniforms.xray.value = this.wire.visible = this.nodes.visible = gel.cage
    this.dots.visible = !gel.cage
    if (gel.cage) this.wire.geometry.attributes.position.needsUpdate = true
    this.farSide.setSize(width, height)
    r.setRenderTarget(this.farSide)
    r.render(this.far, camera)
  }
  hit(ray: T.Raycaster) {
    return ray.intersectObject(this.shell, false)[0]?.point
  }
  suspend() {
    this.farSide.dispose()
  }
  dispose() {
    for (const g of [
      this.wholeWire,
      this.wholeDots,
      this.skin.geometry,
      this.fragmentWire,
      this.fragmentNodes,
      this.brokenSkin.geometry
    ])
      if (g && g !== this.wire.geometry && g !== this.nodes.geometry && g !== this.shell.geometry) g.dispose()
    this.rig.dispose()
    this.farSide.dispose()
    this.shadowMap.dispose()
    ;(this.far.material as T.Material).dispose()
  }
}
