import * as T from 'three'
import { capacity } from './model'
import type { Setup } from './model'

const vertex = `
varying vec3 worldPos, normalW;
varying vec2 vUv;
void main() {
  mat4 model=modelMatrix;
  vec3 n=normal;
  #ifdef USE_INSTANCING
    model=modelMatrix*instanceMatrix;
    mat3 m=mat3(instanceMatrix);
    n/=vec3(dot(m[0],m[0]),dot(m[1],m[1]),dot(m[2],m[2]));
    n=m*n;
  #endif
  normalW=normalize(mat3(modelMatrix)*n);
  vUv=uv;
  vec4 p=model*vec4(position,1.);
  worldPos=p.xyz;
  gl_Position=projectionMatrix*viewMatrix*p;
}`

/** Project a continuous backdrop through the active off-centre camera.
 * Grounding and reflections are evaluated on the actual support plane,
 * leaving the light sheets free to blend over the finished studio. */
export function studioFloor() {
  const centers = { value: new Float32Array(capacity) }
  const mounts = { value: 0 }
  const material = new T.ShaderMaterial({
    uniforms: { centers, mounts },
    depthWrite: false,
    depthTest: false,
    vertexShader: `
      varying vec2 coord;
      varying vec3 look;
      void main() {
        coord=position.xy;
        vec2 xy=(coord+projectionMatrix[2].xy)/vec2(projectionMatrix[0].x,projectionMatrix[1].y);
        look=vec3(xy,-1.)*mat3(viewMatrix);
        gl_Position=vec4(coord,0.,1.);
      }`,
    fragmentShader: `
      varying vec2 coord;
      varying vec3 look;
      uniform float centers[${capacity}];
      uniform int mounts;
      float sq(float x){return x*x;}
      void main(){
        vec2 v=coord-vec2(-.07,.265);
        float sweep=exp(-dot(v*vec2(1.27,1.38),v*vec2(1.27,1.38)));
        float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))))-.5;
        vec3 color=vec3(.016,.018,.022)+vec3(.052,.054,.054)*sweep+grain*.0014;
        gl_FragColor=vec4(color,1.);
        if(look.y>-.0001||cameraPosition.y<=-39.)return;
        vec2 p=cameraPosition.xz+look.xz*((-39.-cameraPosition.y)/look.y)-vec2(500.,0.);
        if (abs(p.x)>1200.||abs(p.y)>950.)return;
        float d=max(0.,abs(p.x)-523.);
        float contact=exp(-sq(d/10.)-sq(p.y/44.));
        float ambient=exp(-sq(d/58.)-sq((p.y+7.)/76.));
        float penumbra=exp(-sq(max(abs(p.x+16.)-505.,0.)/122.)-sq((p.y+49.)/116.));
        float shade=(1.-.94*contact)*(1.-.78*ambient)*(1.-.52*penumbra);
        float reflected=0.;
        for(int i=0;i<${capacity};i++){
          if(i>=mounts)break;
          vec2 q=p-vec2(centers[i]-500.,0.);
          shade*=1.-.43*exp(-sq((q.x-12.)/29.)-sq((q.y+24.)/88.));
          reflected+=exp(-sq(q.x/19.)-sq((q.y-47.)/64.));
        }
        float sheen=exp(-sq((p.x+180.)/674.)-sq((p.y-156.)/189.));
        color+=vec3(.007,.007,.007)*sheen+vec3(.017,.016,.014)*reflected;
        gl_FragColor=vec4(color*shade,1.);
      }`
  })
  const mesh = new T.Mesh(new T.PlaneGeometry(2, 2), material)
  mesh.frustumCulled = false
  mesh.renderOrder = -100
  return {
    mesh,
    update(s: Setup) {
      mounts.value = s.elements.length
      s.elements.forEach((p, i) => (centers.value[i] = p.x))
    }
  }
}
// Visual glass only. All image and ray calculations use the zero-thickness
// principal planes in optics.ts; apparent curvature is a mounting cue.
export function glass() {
  return new T.ShaderMaterial({
    transparent: true,
    side: T.DoubleSide,
    depthWrite: false,
    forceSinglePass: true,
    vertexShader: vertex,
    fragmentShader: `
      varying vec3 worldPos,normalW;
      float stripe(float v,float w){return 1.-smoothstep(w*.68,w,abs(v));}
      void main(){
        vec3 v=normalize(cameraPosition-worldPos);
        vec3 n=normalize(normalW);
        vec3 r=reflect(-v,n);
        float F=.035+.965*pow(1.-min(1.,abs(dot(n,v))),4.5);
        float band=stripe(r.y-.35*r.z+.18,.1)*smoothstep(-.85,.15,r.z);
        float soft=stripe(r.y-.35*r.z+.18,.45)*.32;
        float cool=stripe(r.z+.52*r.y+.36,.19);
        float tip=stripe(r.y+.46*r.z-.68,.031);
        float edge=pow(max(0.,1.-abs(dot(n,v))),2.);
        float shell=stripe(r.z+.9*r.y-.25,.075);
        vec3 light=vec3(.105,.167,.19)*(.4+.6*F)+vec3(.67,.83,.86)*(band*.65+soft)
          +vec3(.18,.43,.5)*cool*.65+vec3(1.,.94,.81)*tip*1.6
          +vec3(.32,.26,.45)*shell*.28+vec3(.11,.23,.19)*edge;
        float a=clamp(.12+F*.64+band*.42+cool*.27+tip*.54+shell*.2,.08,.84);
        gl_FragColor=vec4(light,a);
      }`
  })
}
/** Each instance receives its own clear radius through instanceColor.r. */
export function blades() {
  return new T.ShaderMaterial({
    side: T.DoubleSide,
    vertexShader: 'varying float opening;\n' + vertex.replace('vUv=uv;', 'vUv=uv;opening=instanceColor.r;'),
    fragmentShader: `
      varying float opening;
      varying vec2 vUv;
      void main(){
        vec2 p=vUv*2.-1.;
        float r=length(p);
        if(r>1.||r<opening)discard;
        float theta=atan(p.y,p.x);
        float a=fract((theta+1.1*r-.45*opening)*1.90986);
        float f=.55+.45*cos(theta+.6);
        float line=smoothstep(.0,.035,a);
        vec3 c=vec3(.053,.065,.082)*(.54+f*.95)*(.75+a*.38)*(.22+.78*line);
        c+=vec3(.16,.15,.132)*(.5+f)*smoothstep(.975,1.,a);
        c+=vec3(.26,.21,.16)*(1.-smoothstep(.002,.016,r-opening));
        float ticks=smoothstep(.81,.98,cos(theta*60.));
        float major=step(.8,cos(theta*12.));
        c+=vec3(.44,.345,.20)*ticks*smoothstep(.982-.037*major,.99,r);
        gl_FragColor=vec4(c,1.);
      }`
  })
}
export function ruler() {
  const canvas = document.createElement('canvas')
  canvas.width = 4096
  canvas.height = 80
  const g = canvas.getContext('2d')!
  const surface = g.createLinearGradient(0, 0, 0, 80)
  surface.addColorStop(0, '#bcbab2')
  surface.addColorStop(0.11, '#8c8b85')
  surface.addColorStop(0.88, '#656563')
  surface.addColorStop(1, '#323332')
  g.fillStyle = surface
  g.fillRect(0, 0, 4096, 80)
  g.fillStyle = '#111315'
  g.font = 'bold 34px Consolas, monospace'
  g.textAlign = 'center'
  for (let i = 0; i <= 1000; i++) {
    const x = 48 + i * 4,
      major = i % 50 === 0
    g.fillRect(x - 1, 0, i % 10 === 0 ? 4 : 2, major ? 33 : i % 10 === 0 ? 26 : i % 5 === 0 ? 20 : 11)
    if (major) g.fillText(String(i), x, 68)
  }
  const tex = new T.CanvasTexture(canvas)
  tex.colorSpace = T.SRGBColorSpace
  tex.anisotropy = 8
  return tex
}
