import * as T from 'three'
import { cards, mount, ring } from './hardware'
import type { Metal, SteelBall } from './impact'

export const metalId: Record<Metal, number> = { steel: 0, brass: 1, aluminium: 2 }
// A shared studio for the projectile, submerged part, reflections and
// impact table. The specular cards are world-fixed so orbiting changes
// the reflections. The material model is illustrative.
export const polish = `
float sphereEntry(vec3 p,vec3 dir,vec4 ball){
  vec3 q=ball.xyz-p;
  float t=dot(q,dir), disc=ball.w*ball.w-dot(q,q)+t*t;
  if(disc<=0.||ball.w<=0.)return -1.;
  return t-sqrt(disc);
}
vec3 alloyTone(float id){
  return id<.5?vec3(.68,.798,.94):(id<1.5?vec3(1.,.574,.19):vec3(.925,.95,.97));
}
vec3 chromeLight(vec3 v,vec3 n,float id,vec3 bounce){
  vec3 r=reflect(-v,n);
  float nv=clamp(dot(n,v),0.,1.);
  vec3 f0=alloyTone(id);
  vec3 f=f0+(1.-f0)*pow(1.-nv,5.);
  vec3 sky=vec3(.025,.044,.08)+vec3(.46,.51,.57)*smoothstep(.08,.98,r.y);
  sky+=vec3(.96,1.13,1.24)*exp(-sq((r.y-.26)/.12))*(.55+.42*r.z);
  sky+=vec3(.82,.86,.93)*exp(-sq((r.x+.74)/.17)-sq((r.y-.42)/.72));
  sky+=vec3(1.11,.88,.65)*exp(-sq((r.x-.77)/.13)-sq((r.y-.36)/.87));
  sky*=.32+.68*smoothstep(.035,.25,abs(r.x-.31*r.z-.19));
  sky+=vec3(2.8,2.51,2.08)*strip(r,vec3(.34,.29,.8),vec3(1.,.04,.19),vec2(.035,.63));
  sky+=vec3(1.78,2.16,2.5)*strip(r,vec3(-.73,.46,.49),vec3(-.06,1.,.06),vec2(.09,.46));
  sky+=vec3(1.28,1.42,1.65)*strip(r,vec3(.65,.61,-.48),vec3(.06,1.,-.1),vec2(.21,.56));
  vec3 floorLight=bounce*(.55+.38*r.z)+vec3(.062,.081,.126)*(.68+.32*r.x);
  floorLight+=vec3(.34,.30,.245)*exp(-sq((r.y+.1)/.034));
  floorLight+=vec3(.15,.17,.2)*exp(-sq((r.y+.8)/.16));
  vec3 env=mix(floorLight,sky,smoothstep(-.07,.014,r.y));
  env+=studio(r)*.74;
  env+=vec3(.46,.62,.71)*pow(1.-nv,3.3);
  env+=vec3(2.42)*pow(max(0.,dot(r,normalize(vec3(-.35,.76,.38)))),240.);
  if(id>1.5)env=mix(env,vec3(.4)+.28*n.y,.36);
  return env*f;
}
`
const vertexShader = `
varying vec3 P,N,localAxis;
void main() {
  localAxis=normal;
  P=(modelMatrix*vec4(position,1.)).xyz;
  N=mat3(modelMatrix)*normal;
  gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);
}`
export const globe = (scene: T.Scene, extras = false) => {
  const material = new T.ShaderMaterial({
    vertexShader,
    uniforms: {
      metal: { value: 0 },
      bounce: { value: new T.Color(0.05, 0.14, 0.18) },
      altitude: { value: 2 },
      sphereId: { value: 0 },
      others: { value: null },
      targetMetal: { value: 1 },
      gelHeight: { value: -1 },
      shattered: { value: false }
    },
    defines: extras ? { TABLE: 1 } : {},
    fragmentShader: `
    varying vec3 P,N,localAxis;
    uniform float metal,altitude;
    uniform vec3 bounce;
    uniform float gelHeight;
    uniform bool shattered;
    #ifdef TABLE
    uniform int sphereId;
    uniform vec4 others[7];
    uniform float targetMetal;
    #endif
    ${cards}
    ${polish}
    void main(){
      vec3 n=normalize(N),v=normalize(cameraPosition-P);
      vec3 c=chromeLight(v,n,metal,bounce);
      if(gelHeight>0.){
        vec3 reflected=reflect(-v,n);
        // Metal picks up the warm gel just below it and the engraved
        // platter at glancing angles. Keep the approximation local.
        if(reflected.y<-.01){
          vec2 q=P.xz-reflected.xz*P.y/reflected.y;
          float rad=length(q);
          float edge=exp(-sq((rad-15.55)/.55));
          float arc=exp(-sq((rad-13.63)/.23));
          c+=vec3(.61,.47,.26)*(edge*.86+arc*.56);
          c+=vec3(.11,.136,.17)*(1.-smoothstep(10.,15.7,rad));
          if(!shattered) {
            vec2 top=P.xz+reflected.xz*(gelHeight-P.y)/reflected.y;
            float silhouette=length(max(abs(top)-3.45,0.));
            float weight=(1.-smoothstep(1.25,2.08,silhouette))*smoothstep(-.65,.55,P.y-gelHeight);
            vec3 reflectedGel=vec3(.68,.072,.033)+vec3(.32,.074,.046)*smoothstep(-3.,3.,top.y);
            reflectedGel+=vec3(.79,.52,.41)*exp(-sq((silhouette-1.22)/.26));
            c=mix(c,reflectedGel,weight*.76);
          }
        }
      }
      #ifdef TABLE
      vec3 r=reflect(-v,n);
      float nearest=200.;
      for(int i=0;i<7;i++) {
        if(i==sphereId || others[i].w<.01)continue;
        float t=sphereEntry(P,r,others[i]);
        if(t<0.||t>nearest)continue;
        nearest=t;
        vec3 nn=normalize(P+r*t-others[i].xyz);
        vec3 tint=alloyTone(i==0?0.:targetMetal);
        c=tint*(.085+.31*smoothstep(-.1,.8,nn.y)+.44*studio(reflect(r,nn)));
      }
      // A narrow inlaid groove and off-axis fiducials belong to the
      // moving body. Reflections above stay fixed to the studio.
      vec3 ax=normalize(localAxis);
      vec3 axis=normalize(vec3(.37,.79,-.485));
      float h=dot(ax,axis);
      float line=hair(h,.026)*.98+hair(h-.056,.008)*.72;
      float d=min(length(ax-normalize(vec3(.33,.92,.22))),length(ax+normalize(vec3(.33,.92,.22))));
      float dotMark=1.-smoothstep(.074,.103,d);
      float s=hair(d-.129,.033)+hair(h+.85,.019);
      vec3 mark=metal<.5?vec3(.16,.72,.87):vec3(1.,.57,.13);
      c=mix(c,c*.052+vec3(.008),clamp(line+s+dotMark,0.,1.));
      c+=mark*(.18*hair(h,.007)+.21*hair(d-.159,.013)+.93*dotMark);
      #endif
      c*=1.-.85*(1.-smoothstep(-1.,-.54,n.y))*exp(-1.83*max(0.,altitude-1.));
      gl_FragColor=vec4(c,1.);
    }`
  })
  return mount(scene, new T.SphereGeometry(1, 64, 48), material)
}

// A dashed plumb line and a fine engraved target during placement only.
// Tank chrome is traced inside the same box shader as its liquid.
export class ProjectileView {
  private sphere?: ReturnType<typeof globe>
  private guide: T.Line
  private target: T.Group
  constructor(
    scene: T.Scene,
    private ball: SteelBall
  ) {
    if (ball.bed !== 'tank') {
      this.sphere = globe(scene)
      if (ball.bed === 'gel') this.sphere.material.uniforms.bounce.value.setRGB(0.178, 0.042, 0.028)
    }
    const mark = new T.MeshBasicMaterial({
      color: 0xffcd82,
      transparent: true,
      opacity: 0.9,
      depthTest: false,
      depthWrite: false
    })
    const t = (this.target = new T.Group())
    ring(t, mark, 1, 0.018, 0)
    for (let j = 0; j < 4; j++) {
      const bar = mount(t, new T.BoxGeometry(0.38, 0.027, 0.032), mark)
      const a = (j * Math.PI) / 2
      bar.rotation.y = -a
      bar.position.set(Math.cos(a) * 1.04, 0, Math.sin(a) * 1.04)
    }
    if (ball.bed === 'tank') t.rotation.x = Math.PI / 2
    t.renderOrder = 8
    this.guide = new T.Line(
      new T.BufferGeometry().setFromPoints([new T.Vector3(), new T.Vector3(0, 1, 0)]),
      new T.LineDashedMaterial({
        color: 0xf7c782,
        transparent: true,
        opacity: 0.82,
        depthWrite: false,
        dashSize: 0.075,
        gapSize: 0.062
      })
    )
    this.guide.computeLineDistances()
    this.guide.renderOrder = 7
    scene.add(this.guide, t)
  }
  update(u: T.Vector4, broken = false) {
    const b = this.ball,
      offset = b.bed === 'tank' ? -23 : 0
    const y = b.y * 100 + offset,
      r = b.r * 100
    u.set(b.x * 100, y, b.z * 100, b.visible ? r : 0)
    if (this.sphere) {
      this.sphere.visible = b.visible
      this.sphere.scale.setScalar(r)
      this.sphere.position.set(u.x, u.y, u.z)
      this.sphere.material.uniforms.altitude.value = b.bed === 'gel' ? (y - b.targetY * 100) / r : y / r
      if (b.bed === 'gel') {
        this.sphere.material.uniforms.shattered.value = broken
        this.sphere.material.uniforms.gelHeight.value = b.targetY * 100
      }
    }
    this.target.visible = this.guide.visible = b.aiming
    if (b.aiming) {
      const base = b.targetY * 100 + offset + 0.02
      this.target.position.set(u.x, base, b.bed === 'tank' ? 4.04 : u.z)
      this.target.scale.setScalar(r * 1.14)
      this.guide.position.copy(this.target.position)
      this.guide.scale.y = Math.max(0, y - base - r)
    }
  }
}
