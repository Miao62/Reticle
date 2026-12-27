import * as T from 'three'
import { Rig, cards, flatVertex, plate, block } from './hardware'
import { globe, metalId, polish } from './metal'
import { HALF_X, HALF_Z, MAX_BALLS, RADIUS, TRAIL } from './collisions'
import type { ImpactTable } from './collisions'

const deck = `
varying vec3 P;
uniform vec4 balls[7];
uniform float targetMetal;
uniform vec2 arrow[7];
uniform bool ready;
uniform vec4 events[12];
${cards}
${polish}
float segment(vec2 p,vec2 a,vec2 b) {
  vec2 d=b-a;
  return length(p-a-d*clamp(dot(p-a,d)/max(.00001,dot(d,d)),0.,1.));
}
void main(){
  vec2 q=P.xz;
  vec3 v=normalize(cameraPosition-P);
  vec3 refl=reflect(-v,vec3(0.,1.,0.));
  float d=length(q),border=min(36.-abs(q.x),19.5-abs(q.y));
  vec2 grid=abs(fract(q/5.+.5)-.5)*5.;
  float dots=hair(length(grid),.073);
  float cut=hair(min(grid.x,grid.y),.025);
  float line=hair(q.y,.041)*smoothstep(.12,.15,fract(q.x*.38));
  float mark=hair(d-5.2,.041)+hair(q.x,.045)+hair(d-.44,.06);
  float ticks=hair(fract(q.x+.5)-.5,.038)*step(border,.34);
  ticks+=hair(grid.x,.04)*step(border,.64);
  float sheen=pow(max(0.,dot(refl,normalize(vec3(.08,.62,-.83)))),7.);
  vec3 base=mix(vec3(.013,.027,.045),vec3(.030,.065,.092),.35+.65*sheen);
  base+=vec3(.21,.31,.36)*(.19*cut+.47*dots+.23*mark+.36*line+.8*ticks);
  base+=vec3(.34,.23,.11)*hair(border-.85,.06);
  base*=.38+.62*smoothstep(.02,1.35,border);
  base+=.003*(hash21(floor(gl_FragCoord.xy))-.5);
  float closest=100.;
  vec3 mirror=vec3(0.);
  for(int i=0;i<7;i++){
    vec4 b=balls[i];
    if(b.w<=0.)break;
    vec2 p=q-b.xz;
    float r=length(p);
    vec3 hue=alloyTone(i==0?0.:targetMetal);
    base*=1.-.85*exp(-sq(r/(b.w*.95)));
    base*=1.-.33*exp(-sq(length(p+vec2(.93,1.71))/(b.w*1.24)));
    base+=.016*hue*exp(-sq((r-b.w)/1.68));
    float t=sphereEntry(P,refl,b);
    if(t>0.&&t<closest){
      closest=t;
      vec3 n=normalize(P+refl*t-b.xyz);
      mirror=hue*(.028+.17*studio(reflect(refl,n))+.07*smoothstep(-1.,.25,n.y));
    }
  }
  vec3 col=base+mirror*exp(-.143*closest);
  for(int i=0;i<7;i++){
    vec2 f=arrow[i];
    float mag=length(f);
    if(mag<.012)continue;
    vec2 dir=f/mag;
    vec2 s=P.xz-balls[i].xz;
    vec2 pos=vec2(dot(s,dir),dot(s,vec2(-dir.y,dir.x)));
    pos.y=abs(pos.y);
    float len=4.99+min(12.,mag*5.);
    float shaft=segment(pos,vec2(3.99,0.),vec2(len-.21,0.));
    float tip=segment(pos,vec2(len-1.21,.64),vec2(len,0.));
    float path=hair(min(shaft,tip),.098);
    if(ready&&pos.x<len-1.8)path*=smoothstep(.17,.27,fract(pos.x*.74));
    vec3 tint=i==0?vec3(.31,.79,.96):vec3(1.,.63,.21);
    col+=tint*(path+.18*exp(-min(shaft,tip)*2.55))*smoothstep(.05,.95,border);
  }
  for(int i=0;i<12;i++){
    vec4 eventData = events[i];
    if(eventData.w<=0.)break;
    float rad=distance(q,eventData.xy);
    col+=vec3(.73,.42,.11)*hair(rad-eventData.z,.095)*eventData.w;
  }
  gl_FragColor=vec4(col,1.);
}`

const trailMaterial = () =>
  new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    forceSinglePass: true,
    vertexShader: `
    attribute float opacity;
    attribute vec3 shade;
    varying vec4 tint;
    void main(){tint=vec4(shade,opacity);gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}
  `,
    fragmentShader: 'varying vec4 tint; void main(){gl_FragColor=tint;}'
  })

class Tracks {
  private geometry = new T.BufferGeometry()
  private points = new T.BufferAttribute(new Float32Array(MAX_BALLS * TRAIL * 6), 3).setUsage(
    T.DynamicDrawUsage
  )
  private weights = new T.BufferAttribute(new Float32Array(MAX_BALLS * TRAIL * 2), 1).setUsage(
    T.DynamicDrawUsage
  )
  private mesh: T.Mesh
  constructor(scene: T.Scene) {
    const colors = new T.BufferAttribute(new Float32Array(MAX_BALLS * TRAIL * 6), 3)
    const indices: number[] = []
    for (let i = 0; i < MAX_BALLS; i++) {
      const c = i === 0 ? new T.Color(0.16, 0.68, 1) : new T.Color(1, 0.52, 0.13)
      for (let j = 0; j < TRAIL; j++) {
        const k = 2 * (i * TRAIL + j)
        colors.setXYZ(k, c.r, c.g, c.b)
        colors.setXYZ(k + 1, c.r, c.g, c.b)
        if (j > 0) indices.push(k - 2, k - 1, k, k, k - 1, k + 1)
      }
    }
    this.geometry.setIndex(indices)
    this.geometry.setAttribute('position', this.points)
    this.geometry.setAttribute('opacity', this.weights)
    this.geometry.setAttribute('shade', colors)
    this.mesh = new T.Mesh(this.geometry, trailMaterial())
    this.mesh.frustumCulled = false
    scene.add(this.mesh)
  }
  draw(t: ImpactTable) {
    this.mesh.visible = t.fired && t.trails && !t.grip
    if (!this.mesh.visible) return
    for (let i = 0; i < t.balls.length; i++) {
      const b = t.balls[i]
      let x0 = 0,
        z0 = 0
      for (let j = 0; j < TRAIL; j++) {
        const m = 2 * (i * TRAIL + j)
        const k = 2 * (Math.max(0, b.marks - TRAIL + j) % TRAIL)
        const x = b.path[k] * 100,
          z = b.path[k + 1] * 100
        const dx = x - x0,
          dz = z - z0,
          w = j ? 0.109 / Math.max(0.01, Math.hypot(dx, dz)) : 0
        this.points.setXYZ(m, x + w * dz, 0.056, z - w * dx)
        this.points.setXYZ(m + 1, x - w * dz, 0.056, z + w * dx)
        this.weights.setX(m, (0.83 * j) / TRAIL)
        this.weights.setX(m + 1, (0.83 * j) / TRAIL)
        x0 = x
        z0 = z
      }
    }
    this.geometry.setDrawRange(0, (TRAIL - 1) * 6 * t.balls.length)
    this.points.needsUpdate = this.weights.needsUpdate = true
  }
}

export class CollisionView {
  readonly rig: Rig
  private items: ReturnType<typeof globe>[] = []
  private tracks: Tracks
  private uniforms = {
    balls: { value: Array.from({ length: MAX_BALLS }, () => new T.Vector4()) },
    targetMetal: { value: 1 },
    arrow: { value: Array.from({ length: MAX_BALLS }, () => new T.Vector2()) },
    ready: { value: true },
    events: { value: Array.from({ length: 12 }, () => new T.Vector4()) }
  }
  constructor(
    environment: T.Texture,
    readonly table: ImpactTable
  ) {
    const width = 200 * HALF_X,
      depth = 200 * HALF_Z
    const rig = (this.rig = new Rig(environment, width + 10, depth + 12, -4.3))
    const { scene, obsidian, steel, brass, dark } = rig
    rig.frame(width, depth, false)
    plate(
      scene,
      new T.ShaderMaterial({ vertexShader: flatVertex, fragmentShader: deck, uniforms: this.uniforms }),
      width,
      depth,
      0.024
    )
    for (const side of [-1, 1]) {
      const x = (width * 0.5 + 0.71) * side,
        z = (depth * 0.5 + 0.71) * side
      block(scene, obsidian, 1.42, 2.45, depth + 2.84, 0.27, x, 1.12)
      block(scene, steel, 1.23, 0.23, depth + 2.6, 0.095, x, 2.37)
      block(scene, dark, width, 1.58, 1.42, 0.29, 0, 0.78, z)
      block(scene, brass, width - 0.35, 0.095, 0.17, 0.034, 0, 1.567, z)
      block(scene, obsidian, width - 0.35, 0.51, 0.12, 0.05, 0, 0.88, z - 0.67 * side)
      for (const k of [-1, 0, 1]) {
        const color = k === 0 ? brass : new T.MeshBasicMaterial({ color: 0x89d5ee })
        block(scene, color, 0.24, 0.065, 3.4, 0.03, x, 2.493, k * 12.8)
      }
    }
    this.tracks = new Tracks(scene)
    for (let i = 0; i < MAX_BALLS; i++) {
      const ball = globe(scene, true)
      ball.scale.setScalar(RADIUS * 100)
      const u = ball.material.uniforms
      u.sphereId.value = i
      u.others.value = this.uniforms.balls.value
      u.targetMetal = this.uniforms.targetMetal
      u.altitude.value = 1
      u.bounce.value.setRGB(0.054, 0.113, 0.16)
      this.items.push(ball)
    }
    this.update()
  }
  hit(rc: T.Raycaster) {
    let first = Infinity,
      index = -1
    for (let i = 0; i < this.table.balls.length; i++) {
      const q = rc.intersectObject(this.items[i], false)[0]
      if (q && q.distance < first) {
        first = q.distance
        index = i
      }
    }
    return index
  }
  update() {
    const { table: t, uniforms: u } = this,
      g = t.grip
    u.targetMetal.value = metalId[t.metal]
    u.ready.value = !t.fired && !g?.sling
    for (let i = 0; i < this.items.length; i++) {
      const b = t.balls[i],
        mesh = this.items[i],
        q = u.balls.value[i],
        a = u.arrow.value[i]
      a.set(0, 0)
      mesh.visible = !!b
      if (!b) {
        q.set(0, 0, 0, 0)
        continue
      }
      q.set(b.x * 100, RADIUS * 100 + 0.035, b.z * 100, RADIUS * 100)
      mesh.position.set(q.x, q.y, q.z)
      mesh.quaternion.copy(b.orientation)
      mesh.material.uniforms.metal.value = metalId[b.metal]
      if (g?.sling && g.index === i) a.set(g.u, g.v)
      else if (t.arrows) {
        if (!t.fired && !g?.sling && i === 0) a.set(t.speed, 0)
        if (t.fired && !g) a.set(b.vx, b.vz)
      }
    }
    for (let i = 0; i < u.events.value.length; i++) {
      const e = t.events[t.events.length - 1 - i]
      const q = u.events.value[i]
      if (!e || g) {
        q.w = 0
        break
      }
      const age = (t.time - e.time) / 0.18
      q.set(e.x * 100, e.z * 100, 0.3 + 5.2 * age, (1 - age) ** 2 * Math.min(1, e.impulse * 2))
    }
    this.tracks.draw(t)
  }
  dispose() {
    this.rig.dispose()
  }
}
