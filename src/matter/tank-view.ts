import * as T from 'three'
import { Rig, flatVertex, cards, block, mount, ring, disk } from './hardware'
import { Tank, TW, TH } from './tank'
import { ProjectileView, polish } from './metal'

// The 2D particles are splatted into an optical density field. The camera
// sees a shallow extrusion of that contour, not a 3D pressure solve.
const point = `
attribute float speed;
varying float energy;
void main(){
  energy=speed;
  gl_Position=vec4(2.*position.xy/vec2(84.,46.)-1.,0.,1.);
  gl_PointSize=64.;
}`
const splat = `
varying float energy;
void main(){
  vec2 q=gl_PointCoord*4.-2.;
  float r2=dot(q,q);
  float w=.498*pow(max(0.,1.-r2),3.);
  float dotLight=(1.-smoothstep(.048,.075,r2))*(.46+.54*max(0.,1.-length(q+vec2(.07,.1))*3.));
  gl_FragColor=vec4(w,energy*w,dotLight,.1245*pow(max(0.,1.-r2*.25),3.));
}`
const body = `
varying vec3 P;
uniform sampler2D field;
uniform bool particles;
uniform vec3 paddle;
uniform vec4 striker;
${cards}
${polish}
const vec2 box=vec2(84.,46.);
const vec3 halfBox=vec3(42.,23.,4.);
vec3 measure(vec2 p){
  return texture2D(field,p/box+.5).rgb;
}
// Taper the thick sheet down to a small bead near isolated particles.
vec3 volumeAt(vec3 p){
  vec4 channels=texture2D(field,p.xy/box+.5);
  float extent=.49+5.15*smoothstep(.145,.63,channels.w);
  channels.x=min(channels.x,.285+.57*(extent-abs(p.z)));
  return channels.xyz;
}
vec3 board(vec2 p){
  vec2 mark=abs(fract((p+halfBox.xy)/5.+.5)-.5)*5.;
  float grid=max(hair(mark.x,.048),hair(mark.y,.048));
  float mid=hair(p.x,.058);
  float ct=smoothstep(-28.,28.,p.y);
  vec3 bg=mix(vec3(.022,.054,.079),vec3(.003,.008,.017),ct);
  bg+=vec3(.064,.092,.116)*(.64*grid+.42*mid);
  bg+=vec3(.08,.094,.11)*exp(-.23*(42.-min(abs(p.x),42.)));
  return bg;
}
void main(){
  vec3 v=normalize(cameraPosition-P);
  vec3 ray=-v;
  vec3 dist=(halfBox*sign(ray)-P)/(ray+vec3(.00001));
  float limit=min(min(dist.x,dist.y),dist.z);
  float t=0.;
  vec3 pos=P;
  vec3 info=volumeAt(P);
  if(info.x<.285){
    float stepSize=min(.69,.47/max(.002,length(ray.xy)));
    for(int j=0;j<32;j++){
      if(t>limit)break;
      t+=stepSize;
      pos=P+ray*t;
      info=volumeAt(pos);
      if(info.x>.285){
        for(int k=0;k<4;k++){
          stepSize*=.5;
          t+=info.x>.285?-stepSize:stepSize;
          pos=P+ray*t;info=volumeAt(pos);
        }
        break;
      }
    }
  }
  vec2 back=P.xy+ray.xy*max(0.,limit);
  vec3 color=board(back);
  if(particles){
    vec3 rho=measure(P.xy);
    color=mix(color,vec3(.035,.11,.16),smoothstep(.02,.83,rho.x));
    color+=mix(vec3(.22,.68,.84),vec3(1.,.5,.22),smoothstep(.08,1.,rho.y))*rho.z;
  }else if(t<limit&&info.x>.19){
    vec3 a=vec3(.29,0.,0.);
    vec2 g=vec2(volumeAt(pos-a).x-volumeAt(pos+a).x,volumeAt(pos-a.yxz).x-volumeAt(pos+a.yxz).x);
    float gz=volumeAt(pos-a.yzx).x-volumeAt(pos+a.yzx).x;
    float side=1.-smoothstep(.01,.17,42.-abs(pos.x));
    float top=1.-smoothstep(.02,.13,23.-abs(pos.y));
    g+=vec2(sign(pos.x)*side,sign(pos.y)*top);
    float surface=smoothstep(.017,.45,length(g))*(1.-smoothstep(.72,1.,info.x));
    surface=max(surface,smoothstep(.001,.04,t));
    vec3 n=normalize(vec3(g*surface*1.7,.013+1.-surface+gz*1.7));
    vec3 r=reflect(-v,n);
    vec3 dir=refract(-v,n,1./1.333);
    vec3 under=board(pos.xy+dir.xy*(pos.z+4.)/max(.3,-dir.z));
    float fresnel=.021+.979*pow(1.-clamp(dot(n,v),0.,1.),5.);
    float high=clamp((pos.y+23.)/31.,0.,1.);
    float churning=smoothstep(.34,1.58,info.g/max(.39,info.r));
    vec3 volume=mix(vec3(.002,.019,.058),vec3(.009,.23,.33),high);
    volume+=vec3(.006,.022,.033)*min(1.4,info.x);
    vec2 bed=pos.xy;
    vec4 spread=texture2D(field,pos.xy/box+.5);
    float glow=max(0.,1.-abs(spread.w-.66)*4.3);
    volume+=vec3(.02,.088,.078)*glow;
    float trace=sin(bed.x*.28+bed.y*.08+info.g*.97);
    volume+=vec3(.002,.013,.017)*trace+vec3(.025,.061,.059)*exp(-sq((trace-.8)/.12));
    volume+=vec3(.016,.128,.14)*churning;
    vec3 light=studio(r)+vec3(.53,.81,.95)*exp(-sq((r.y-.8)/.2));
    float rim=exp(-sq((info.x-.448)/.18));
    float base=exp(-1.6*(23.+pos.y));
    color=mix(volume+under*.7,light,clamp(fresnel,.03,.86));
    color+=vec3(.13,.46,.57)*(.24*surface+.12*base+.17*rim);
    color+=vec3(1.2,1.7,1.8)*pow(max(0.,dot(r,normalize(vec3(-.26,.84,.63)))),32.);
    color+=vec3(.36,.68,.8)*exp(-sq((info.x-.61)/.09))*smoothstep(.12,.32,length(g));
  }
  if(striker.w>0.) {
    float tBall=sphereEntry(P,ray,striker);
    float gap=length(P.xy-striker.xy)-striker.w;
    color*=1.-.4*exp(-sq(max(0.,gap)/1.1));
    if(tBall>=0.&&tBall<=limit+.001) {
      vec3 hit=P+ray*tBall, n=normalize(hit-striker.xyz);
      vec2 outPos=striker.xy+normalize(hit.xy-striker.xy+vec2(.0001))*(striker.w+.85);
      float wet=smoothstep(.04,.8,measure(outPos).r);
      vec3 alloy=chromeLight(v,n,0.,vec3(.008,.214,.27));
      alloy*=1.-.82*(1.-smoothstep(-1.,-.64,n.y))*exp(-max(0.,hit.y+23.));
      color=mix(alloy,alloy*vec3(.37,.79,.89)+vec3(.001,.046,.07),.7*wet);
      color+=vec3(.06,.26,.32)*pow(1.-max(0.,dot(v,n)),2.)*wet;
    }
  }
  float edge=exp(-2.7*(42.-abs(P.x)))+exp(-2.2*(23.-abs(P.y)));
  color+=vec3(.09,.17,.21)*edge;
  color+=vec3(.05,.11,.14)*exp(-sq((P.x*.68+P.y*.31+18.)/2.6))*.26;
  if(paddle.z>0.){
    float radius=length(P.xy-paddle.xy);
    color+=vec3(.93,.58,.20)*(hair(radius-paddle.z,.14)+.19*(1.-smoothstep(paddle.z-.5,paddle.z,radius)));
  }
  gl_FragColor=vec4(color,1.);
}`
function graduated() {
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 1472
  const p = c.getContext('2d')!
  p.textAlign = 'center'
  p.textBaseline = 'middle'
  p.font = '37px Consolas, monospace'
  for (let y = 0; y <= 46; y++) {
    p.fillStyle = y % 5 === 0 ? '#f6c575' : '#b7cadb'
    p.fillRect(0, c.height - y * 32 - 1, y % 5 === 0 ? 38 : 21, 3)
    if (y % 5 === 0 && y > 0) p.fillText(String(y), 82, c.height - y * 32)
  }
  const t = new T.CanvasTexture(c)
  t.colorSpace = T.SRGBColorSpace
  t.anisotropy = 6
  return t
}
export class TankView {
  readonly rig: Rig
  private fill = new T.WebGLRenderTarget(TW * 10, TH * 10, { type: T.HalfFloatType, depthBuffer: false })
  private cloud: T.Points
  private data = new Float32Array(TW * TH * 3)
  private speed = new Float32Array(TW * TH)
  private camera = new T.Camera()
  private rule = graduated()
  private projectile: ProjectileView
  private parameters = {
    striker: { value: new T.Vector4() },
    field: { value: this.fill.texture },
    particles: { value: false },
    paddle: { value: new T.Vector3() }
  }
  constructor(
    environment: T.Texture,
    readonly tank: Tank
  ) {
    const rig = (this.rig = new Rig(environment, 98, 22, -29))
    const { scene, silver, brass, obsidian, dark, steel } = rig
    this.projectile = new ProjectileView(scene, tank.ball)
    const points = new T.BufferGeometry()
    points.setAttribute('position', new T.BufferAttribute(this.data, 3).setUsage(T.DynamicDrawUsage))
    points.setAttribute('speed', new T.BufferAttribute(this.speed, 1).setUsage(T.DynamicDrawUsage))
    this.cloud = new T.Points(
      points,
      new T.ShaderMaterial({
        vertexShader: point,
        fragmentShader: splat,
        transparent: true,
        depthWrite: false,
        depthTest: false,
        blending: T.CustomBlending,
        blendSrc: T.OneFactor,
        blendDst: T.OneFactor
      })
    )
    this.cloud.frustumCulled = false
    mount(
      scene,
      new T.BoxGeometry(TW, TH, 8),
      new T.ShaderMaterial({
        vertexShader: flatVertex,
        fragmentShader: body,
        uniforms: this.parameters
      })
    )
    block(scene, obsidian, 94, 1.4, 19, 0.66, 0, -28.25)
    block(scene, steel, 94.3, 0.39, 19.3, 0.15, 0, -27.64)
    block(scene, dark, 95, 3.6, 20, 0.83, 0, -25.72)
    block(scene, brass, 87, 0.13, 0.12, 0.05, 0, -26.42, 10)
    block(scene, steel, 89, 0.91, 9, 0.22, 0, -23.45)
    block(scene, dark, 91, 1.13, 9.35, 0.31, 0, 23.6)
    block(scene, silver, 88, 0.18, 0.31, 0.082, 0, 23.18, 4.66)
    for (const a of [-1, 1]) {
      block(scene, dark, 4.38, 47.4, 8.9, 0.44, 44.19 * a, 0, 0)
      block(scene, silver, 0.16, 46.06, 0.22, 0.07, 42.07 * a, 0, 4.45)
      block(scene, steel, 0.17, 44, 0.28, 0.05, 46.26 * a, 0, 3.51)
      for (const x of [-1, 1]) {
        const screw = disk(scene, obsidian, 0.8, 0.17, 0, 0, 0, 32)
        screw.position.set(45.34 * a, 22.62 * x, 4.59)
        screw.rotation.x = Math.PI / 2
        const rim = ring(scene, steel, 0.71, 0.067, 0)
        rim.rotation.x = 0
        rim.position.copy(screw.position)
        rim.position.z += 0.094
        const recess = disk(scene, steel, 0.32, 0.1, 0, 0, 0, 6)
        recess.position.copy(screw.position)
        recess.position.z += 0.12
        recess.rotation.x = Math.PI / 2
      }
    }
    mount(
      scene,
      new T.PlaneGeometry(3.95, 46),
      new T.MeshBasicMaterial({ map: this.rule, transparent: true, depthWrite: false }),
      43.75,
      0,
      4.67
    )
    block(scene, brass, 0.17, 40, 0.16, 0.057, -44, 0, 4.51)
    for (const k of [-1, 0, 1])
      block(scene, new T.MeshBasicMaterial({ color: 0x83e7fa }), 0.31, 5, 0.15, 0.032, -44, 12 * k, 4.61)
  }
  update(r: T.WebGLRenderer) {
    const { tank: t, cloud, data, speed, parameters: u } = this
    for (let i = 0; i < t.count; i++) {
      data[3 * i] = t.x[i]
      data[3 * i + 1] = t.y[i]
      speed[i] = Math.sqrt(t.vx[i] ** 2 + t.vy[i] ** 2) * 0.01
    }
    cloud.geometry.setDrawRange(0, t.count)
    cloud.geometry.attributes.position.needsUpdate = true
    cloud.geometry.attributes.speed.needsUpdate = true
    u.particles.value = t.particles
    this.projectile.update(u.striker.value)
    u.paddle.value.set(t.paddle.x - TW / 2, t.paddle.y - TH / 2, t.paddle.on ? t.paddle.r : 0)
    r.setRenderTarget(this.fill)
    r.render(cloud, this.camera)
  }
  suspend() {
    this.fill.dispose()
  }
  dispose() {
    this.rig.dispose()
    this.suspend()
    this.rule.dispose()
    this.cloud.geometry.dispose()
    ;(this.cloud.material as T.Material).dispose()
  }
}
