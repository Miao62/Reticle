import * as T from 'three'
import { Rig, plate, disk, ring, mount, flatVertex, cards } from './hardware'
import { Wind, NX, NY, foil } from './air'
import { Ink } from './ink'
import { Dye, sampleWind } from './dye'

const tracer = `
${sampleWind}
uniform sampler2D dye;
uniform vec4 cylinder;
uniform int mode;
varying vec3 P;
${cards}
void main(){
  vec2 uv=P.xz/vec2(168.,80.)+.5;
  vec4 f=getFlow(uv);
  vec2 q=texture2D(dye,uv).rg;
  vec2 point=abs(fract(P.xz/10.+.5)-.5)*10.;
  float net=max(hair(point.x,.056),hair(point.y,.056));
  float glow=exp(-3.*sq(uv.y-.5));
  vec3 color=vec3(.003,.006,.014)+vec3(.001,.006,.015)*glow;
  float fog=q.r;
  float plume=q.g;
  float speed=length(f.xy)/1.92;
  float spin=clamp(f.z*.012,-1.,1.);
  if(mode==0){
    vec3 white=mix(vec3(.061,.31,.64),vec3(.6,.9,1.),smoothstep(.16,.94,fog));
    color+=white*(.69*fog*fog+.48*fog);
    color+=vec3(.034,.28,.414)*max(0.,speed-.31)*.42;
    color+=vec3(.018,.092,.17)*abs(spin);
    color+=vec3(.021,.046,.075)*(.13+.24*net);
    color+=vec3(1.4,.58,.15)*smoothstep(0.,.72,plume);
  }else if(mode==1){
    color=mix(color,vec3(.02,.17,.38),smoothstep(.0,.31,speed));
    color=mix(color,vec3(.043,.65,.68),smoothstep(.28,.54,speed));
    color=mix(color,vec3(1.,.47,.085),smoothstep(.51,.82,speed));
    color=mix(color,vec3(1.,.9,.53),smoothstep(.78,1.,speed));
    color+=.046*net;
  }else{
    color+=mix(vec3(.1,.47,1.),vec3(1.,.24,.08),step(0.,spin))*pow(abs(spin),.65)*1.2;
    color+=vec3(.045,.049,.086)*(.32+net*.36);
  }
  vec2 enclosure=vec2(84.,40.)-abs(P.xz);
  float d=min(enclosure.x,enclosure.y);
  color*=.53+.47*smoothstep(0.,5.,d);
  color+=vec3(.02,.09,.16)*exp(-d*.32);
  vec2 shadow=P.xz-cylinder.xy;
  float dist=length(shadow-vec2(1.,.74))-cylinder.z;
  color*=1.-.79*exp(-max(dist,0.)*.31)*cylinder.w;
  gl_FragColor=vec4(color,1.);
}`
const cap = `
varying vec2 tex;
varying vec3 P;
${cards}
void main(){
  vec2 q=tex*2.-1.;
  float r=length(q),theta=atan(q.y,q.x);
  float grain=hash21(vec2(floor(r*465.),0.));
  float spec=pow(.5+.5*cos(2.*theta-.93),3.);
  vec3 metal=vec3(.093,.116,.148)*(.79+.23*grain)+vec3(.21,.25,.28)*spec;
  metal*=1.-.45*hair(r-.86,.012);
  metal+=vec3(.47,.34,.17)*hair(r-.91,.008);
  float target=hair(r-.32,.012)+hair(min(abs(q.x),abs(q.y)),.014)*smoothstep(.07,.16,r)*(1.-smoothstep(.39,.42,r));
  metal+=vec3(.72,.69,.61)*target;
  gl_FragColor=vec4(metal,1.);
}`

export class Tunnel {
  readonly rig: Rig
  readonly dye: Dye
  private cylinder = new T.Group()
  private wing = new T.Group()
  private lines: T.LineSegments
  private uniforms
  constructor(
    environment: T.Texture,
    readonly air: Wind,
    readonly ink: Ink,
    eco: boolean
  ) {
    const rig = (this.rig = new Rig(environment, NX + 10, NY + 12, -4.4))
    this.dye = new Dye(ink, eco)
    this.uniforms = {
      flow: { value: this.dye.field },
      dye: { value: this.dye.image },
      mode: { value: 0 },
      cylinder: { value: new T.Vector4() }
    }
    rig.frame(NX, NY, true)
    const material = new T.ShaderMaterial({
      vertexShader: flatVertex,
      fragmentShader: tracer,
      uniforms: this.uniforms
    })
    plate(rig.scene, material, NX, NY, 0.032)
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.BufferAttribute(ink.tails, 3).setUsage(T.DynamicDrawUsage))
    this.lines = new T.LineSegments(
      g,
      new T.LineBasicMaterial({
        color: 0xd4f3ff,
        opacity: 0.115,
        transparent: true,
        blending: T.AdditiveBlending,
        depthWrite: false
      })
    )
    this.lines.frustumCulled = false
    rig.scene.add(this.cylinder, this.wing, this.lines)
    const body = this.cylinder
    disk(body, rig.dark, 0.5, 5.42, 2.68)
    ring(body, rig.silver, 0.485, 0.018, 5.39)
    ring(body, rig.brass, 0.499, 0.015, 4.63)
    const crown = mount(
      body,
      new T.CircleGeometry(0.47, 128),
      new T.ShaderMaterial({ vertexShader: flatVertex, fragmentShader: cap }),
      0,
      5.42
    )
    crown.rotation.x = -Math.PI / 2
    const contour = new T.Shape()
    contour.moveTo(-0.5, 0)
    for (let i = 1; i <= 80; i++) contour.lineTo(i / 80 - 0.5, -foil(i / 80, true))
    for (let i = 79; i >= 0; i--) contour.lineTo(i / 80 - 0.5, -foil(i / 80, false))
    const solid = new T.ExtrudeGeometry(contour, {
      depth: 0.12,
      bevelThickness: 0.004,
      bevelSize: 0.003,
      bevelSegments: 3
    })
    solid.rotateX(-Math.PI / 2)
    mount(this.wing, solid, rig.steel)
    for (const x of [-0.26, 0.14]) {
      disk(this.wing, rig.dark, 0.022, 0.006, 0.125, x, -0.024, 30)
      disk(this.wing, rig.brass, 0.01, 0.007, 0.127, x, -0.024, 6)
    }
  }
  update(r: T.WebGLRenderer) {
    const { air, cylinder, wing, lines } = this
    this.dye.draw(r)
    this.uniforms.flow.value = this.dye.field
    this.uniforms.dye.value = this.dye.image
    lines.visible = air.streams
    if (lines.visible) {
      ;(lines.material as T.LineBasicMaterial).opacity = air.view === 'smoke' ? 0.082 : 0.045
      lines.geometry.attributes.position.needsUpdate = true
    }
    const x = (air.cx - 0.5) * NX,
      z = (air.cz - 0.5) * NY
    cylinder.visible = air.shape === 'circle'
    wing.visible = air.shape === 'wing'
    const d = air.diameter
    cylinder.position.set(x, 0, z)
    cylinder.scale.set(d, 1, d)
    wing.position.set(x, 0, z)
    wing.rotation.y = (-air.angle * Math.PI) / 180
    wing.scale.setScalar(d * 2)
    this.uniforms.cylinder.value.set(x, z, d / 2, cylinder.visible ? 1 : 0)
    this.uniforms.mode.value = air.view === 'smoke' ? 0 : air.view === 'speed' ? 1 : 2
  }
  hit(ray: T.Raycaster) {
    const q = this.cylinder.visible ? this.cylinder : this.wing.visible ? this.wing : null
    return q ? ray.intersectObject(q, true)[0]?.point : undefined
  }
  dispose() {
    this.rig.dispose()
    this.dye.dispose()
  }
}
