import * as T from 'three'
import { flatVertex, mount, plate, cards, block, disk } from '../matter/hardware'
import { X, Z, R, pockets, cushions } from './table'

// All drawings use the solver's metre coordinates. The six leather
// pockets, cutouts in the bed and shadows share the same centres.
const common = `
${cards}
const vec2 bed=vec2(${X},${Z});
float pocket(vec2 p){
  p=abs(p);
  return min(length(p-bed-.012)-.059,length(p-vec2(0.,bed.y+.029))-.055);
}
float box(vec2 p,vec2 b,float r){
  vec2 q=abs(p)-b+r;
  return length(max(q,0.))+min(max(q.x,q.y),0.)-r;
}
float rnd(vec2 p) {
  vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
float fleck(vec2 p){
  vec2 i=floor(p),f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(rnd(i),rnd(i+vec2(1,0)),f.x),mix(rnd(i+vec2(0,1)),rnd(i+1.),f.x),f.y);
}
`
const floor = `
varying vec3 P;
${common}
void main(){
  vec2 p=P.xz;
  float rim=box(p,bed+.16,.12);
  float pool=exp(-.54*dot(p,p));
  vec3 col=mix(vec3(.0038,.0058,.0082),vec3(.018,.029,.031),pool);
  col+=vec3(.007,.005,.002)*exp(-2.*sq(p.y+.65)-1.6*sq(p.x+.92));
  col*=1.-.91*exp(-10.*max(0.,rim));
  col+=.0017*(hash21(floor(gl_FragCoord.xy))-.5);
  gl_FragColor=vec4(col,1.);
}`
const cloth = `
varying vec3 P;
uniform vec3 cue;
uniform vec4 rod;
uniform vec3 shade[16];
${common}
void main(){
  vec2 p=P.xz, q=abs(p);
  float well=pocket(p);
  if(well<0.)discard;
  float b=min(bed.x-q.x,bed.y-q.y);
  if(b<.12) {
    float corner=dot(bed-q,vec2(.7071))-.06152;
    float side=.070-q.x;
    b=max(b,max(-corner,side));
  }
  // The wool nap is procedural, with two scales of cross-weave. Its
  // contrast tapers at the pixel footprint to avoid shimmer on the cue.
  float fibres=fleck(p*vec2(90.,510.))-.5;
  float weave=fleck(p*vec2(670.,170.))-.5;
  float grain=hash21(floor(gl_FragCoord.xy))-.5;
  vec2 v=(p+vec2(.15,.19))*vec2(.66,.86);
  float spot=exp(-1.18*dot(v,v));
  float local=exp(-7.*sq(p.y+.23)-sq(p.x-.63));
  vec3 col=mix(vec3(.006,.067,.064),vec3(.015,.234,.184),.35+.65*spot);
  col+=vec3(.012,.033,.032)*local;
  col*=1.+.059*fibres+.071*weave+.065*grain+.024*(fleck(27.*p)-.5);
  col*=.65+.35*smoothstep(.0,.09,b);
  col*=1.-.41*exp(-max(.0,b)*107.);
  col*=.17+.83*smoothstep(0.,.028,well);
  // Break line, foot spot and the instrument's fine head mark.
  float head=hair(p.x+.635,.00082)*smoothstep(.01,.08,b);
  float arc=hair(length(p+vec2(.635,0.))-.197,.0008)*step(p.x,-.635);
  col+=vec3(.265,.27,.193)*(.4*head+.35*arc+.42*hair(length(q-vec2(.635,0.))-.008,.0016));
  col*=1.-.57*(1.-smoothstep(.006,.008,distance(q,vec2(.635,0.))));
  // Local contact shadows. A ball already down a pocket contributes none.
  float shadow=1.;
  for(int i=0;i<16;i++){
    vec3 b=shade[i];
    vec2 d=p-b.xy;
    if(abs(d.x)>.117||abs(d.y)>.117||b.z<.001)continue;
    vec2 t=d/${R};
    shadow*=1.-b.z*.95*exp(-1.73*dot(t,t));
    t-=vec2(.37,.59);
    shadow*=1.-b.z*.44*exp(-.56*dot(t,t));
    col+=vec3(.011,.024,.018)*exp(-2.65*sq(length(t)-1.37))*b.z;
  }
  if(cue.z>0.) {
    vec2 d=p-cue.xy;
    float along=dot(d,-rod.xy);
    float h=clamp(along*1.2,0.,1.);
    float r=abs(dot(d,vec2(-rod.y,rod.x))-.007-.012*h);
    shadow*=1.-.49*exp(-sq(r/(.009+h*.017)))*smoothstep(-.01,.01,along)*cue.z;
  }
  gl_FragColor=vec4(col*shadow,1.);
}`
const bodyVertex = `
varying vec3 P,N;
void main(){
  vec4 world=modelMatrix*vec4(position,1.);
  P=world.xyz;
  N=normalize(mat3(modelMatrix)*normal);
  gl_Position=projectionMatrix*viewMatrix*world;
}`
const frame = `
varying vec3 P,N;
${common}
void main(){
  vec2 p=P.xz;
  vec2 a=abs(p)-bed;
  vec2 wood=a.x>a.y?p.yx:p.xy;
  float w=wood.y+.009*sin(wood.x*5.+p.y)+.004*sin(19.*wood.x);
  float fibre=fleck(vec2(5.*wood.x,310.*w))+.33*fleck(vec2(15.*wood.x,770.*w));
  float growth=sin(320.*w+4.*fleck(wood*vec2(3.,22.)));
  vec3 n=normalize(N);
  vec3 col=mix(vec3(.022,.009,.006),vec3(.132,.05,.021),.155+.24*fibre+.083*growth+.19*fleck(wood*vec2(2.4,39.)));
  col*=.53+.39*n.y;
  float h=box(p,bed+.146,.094);
  float inlay=hair(h+.017,.0019)+.48*hair(h+.022,.0009)+.45*hair(h+.09,.0012);
  vec3 view=normalize(vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]));
  vec3 r=reflect(-view,n);
  col+=.028*min(studio(r),vec3(.45))+vec3(.08,.04,.023)*exp(-sq((p.x+.53)*1.9)-sq((p.y+.71)*12.));
  col+=vec3(.074,.052,.032)*exp(-sq((p.x-.92)*3.)-sq((p.y-.724)*12.));
  col+=vec3(.11,.094,.073)*exp(-sq((p.x+1.4)*12.)-sq((p.y-.28)*5.));
  col*=.4+.6*smoothstep(.004,.03,pocket(p));
  col=mix(col,vec3(.34,.188,.057),.75*inlay);
  gl_FragColor=vec4(col+.003*(hash21(floor(gl_FragCoord.xy))-.5),1.);
}`
const rubber = `
varying vec3 P,N;
${common}
void main(){
  vec3 n=normalize(N);
  float s=max(abs(P.x)-bed.x,abs(P.z)-bed.y);
  float shade=.4+.57*max(0.,n.y)+.13*max(.0,dot(n,normalize(vec3(-.1,.51,-.5))));
  vec3 c=vec3(.012,.116,.10)*shade;
  c+=vec3(.039,.093,.078)*exp(-318.*abs(s-.009));
  c*=1.-.36*hair(s-.042,.0018);
  c*=.72+.28*smoothstep(.003,.041,pocket(P.xz));
  c*=1.+.13*(hash21(floor(gl_FragCoord.xy))-.5);
  gl_FragColor=vec4(c,1.);
}`

// Solid mahogany rail with one continuous inner profile around all six
// mouths. Shape coordinates (u,v) map to world coordinates (x,-z).
function rim() {
  const w = X + 0.146,
    h = Z + 0.146,
    r = 0.094
  const outer = new T.Shape()
  outer.moveTo(w, -h + r)
  outer.lineTo(w, h - r)
  outer.absarc(w - r, h - r, r, 0, Math.PI / 2, false)
  outer.lineTo(-w + r, h)
  outer.absarc(-w + r, h - r, r, Math.PI / 2, Math.PI, false)
  outer.lineTo(-w, -h + r)
  outer.absarc(-w + r, -h + r, r, Math.PI, 1.5 * Math.PI, false)
  outer.lineTo(w - r, -h)
  outer.absarc(w - r, -h + r, r, 1.5 * Math.PI, 2 * Math.PI, false)
  const p = new T.Path(),
    pi = Math.PI
  const x = X + 0.012,
    z = Z + 0.012,
    mid = Z + 0.029
  const gap = 0.045,
    cr = 0.069,
    mr = 0.065
  const t = Math.asin((gap - 0.012) / cr),
    s = Math.asin((gap - 0.029) / mr)
  p.absarc(0, mid, mr, pi - s, s, true)
  p.absarc(x, z, cr, pi - t, t - pi / 2, true)
  p.absarc(x, -z, cr, pi / 2 - t, t - pi, true)
  p.absarc(0, -mid, mr, -s, s - pi, true)
  p.absarc(-x, -z, cr, -t, t - 1.5 * pi, true)
  p.absarc(-x, z, cr, 1.5 * pi - t, t, true)
  p.closePath()
  outer.holes.push(p)
  return outer
}
function slab(shape: T.Shape, y: number, height: number, bevel: number) {
  const geo = new T.ExtrudeGeometry(shape, {
    depth: height,
    curveSegments: 28,
    bevelEnabled: true,
    bevelSegments: 3,
    bevelThickness: bevel,
    bevelSize: bevel
  })
  geo.rotateX(-Math.PI / 2)
  geo.translate(0, y, 0)
  return geo
}
function stripArc(x: number, z: number, inner: number, outer: number, start: number, sweep: number) {
  const s = new T.Shape()
  s.absarc(x, -z, outer, start, start + sweep, false)
  s.absarc(x, -z, inner, start + sweep, start, true)
  s.closePath()
  return s
}
const brass = new T.Color(0xd5a459)
export function buildTable(scene: T.Scene) {
  const shade = { value: Array.from({ length: 16 }, () => new T.Vector3()) }
  const cue = { value: new T.Vector3() },
    rod = { value: new T.Vector4() }
  const felt = new T.ShaderMaterial({
    uniforms: { shade, cue, rod },
    vertexShader: flatVertex,
    fragmentShader: cloth
  })
  const leather = new T.MeshStandardMaterial({ color: 0x32241e, roughness: 0.46, metalness: 0.1 })
  const ebony = new T.MeshStandardMaterial({ color: 0x171315, roughness: 0.37, metalness: 0.29 })
  const gold = new T.MeshStandardMaterial({ color: brass, metalness: 0.78, roughness: 0.28 })
  const satin = new T.MeshStandardMaterial({ color: 0xffedbe, metalness: 0.35, roughness: 0.34 })
  const well = new T.ShaderMaterial({
    vertexShader: flatVertex,
    fragmentShader: `
    varying vec3 P;
    ${common}
    void main(){
      float t=-pocket(P.xz);
      vec3 c=mix(vec3(.0105,.0065,.0049),vec3(.00048,.00058,.00092),smoothstep(.001,.024,t));
      c+=vec3(.009,.005,.003)*hair(t-.007,.001);
      c*=.92+.22*hash21(floor(gl_FragCoord.xy));
      gl_FragColor=vec4(c,1.);
    }`
  })
  plate(scene, new T.ShaderMaterial({ vertexShader: flatVertex, fragmentShader: floor }), 25, 25, -0.195)
  block(scene, ebony, 2 * X + 0.256, 0.121, 2 * Z + 0.256, 0.054, 0, -0.115)
  mount(scene, slab(rim(), -0.092, 0.005, 0.0015).scale(0.986, 1, 0.976), gold)
  block(scene, ebony, 2 * X + 0.272, 0.048, 2 * Z + 0.272, 0.021, 0, -0.065)
  mount(
    scene,
    slab(rim(), -0.046, 0.084, 0.004),
    new T.ShaderMaterial({ vertexShader: bodyVertex, fragmentShader: frame })
  )
  plate(scene, felt, 2 * X + 0.092, 2 * Z + 0.092)
  const pad = new T.ShaderMaterial({ vertexShader: bodyVertex, fragmentShader: rubber })
  for (const pts of cushions) {
    const poly = new T.Shape(pts.map((q) => new T.Vector2(q.x, -q.z)))
    mount(scene, slab(poly, 0.0015, 0.035, 0.0032), pad)
  }
  for (const h of pockets) {
    const { x, z, radius: r } = h
    disk(scene, well, r + 0.015, 0.003, -0.034, x, z, 64)
    const lining = new T.CylinderGeometry(r + 0.007, r - 0.002, 0.094, 64, 1, true)
    lining.scale(-1, 1, 1)
    mount(scene, lining, leather, x, -0.006, z)
    const angle = x === 0 ? (Math.sign(-z) * Math.PI) / 2 : Math.atan2(-Math.sign(z), Math.sign(x))
    const width = x === 0 ? 1.39 : 1.95
    const piece = (a: number, b: number) => stripArc(x, z, a, b, angle - width, 2 * width)
    mount(scene, slab(piece(r + 0.001, r + 0.022), 0.002, 0.041, 0.002), leather)
    mount(scene, slab(piece(r + 0.017, r + 0.0195), 0.045, 0.0008, 0.0004), gold)
  }
  // Mother-of-pearl sights, inlaid flush with the rail.
  const kite = new T.OctahedronGeometry(1).scale(0.009, 0.0032, 0.014)
  for (const side of [-1, 1]) {
    for (let i = -3; i <= 3; i++)
      if (i !== 0) mount(scene, kite, satin, (i * X) / 4, 0.042, side * (Z + 0.092))
    for (let i = -1; i <= 1; i++)
      mount(scene, kite, satin, side * (X + 0.092), 0.042, (i * Z) / 2).rotation.y = Math.PI / 2
  }
  // Tiny brass pinheads in the four corner caps.
  for (const i of [-1, 1])
    for (const j of [-1, 1]) {
      disk(scene, gold, 0.007, 0.003, 0.042, i * (X + 0.094), j * (Z + 0.094), 20)
      disk(scene, ebony, 0.0028, 0.003, 0.043, i * (X + 0.094), j * (Z + 0.094), 12)
    }
  return { shade: shade.value, cue: cue.value, rod: rod.value }
}
