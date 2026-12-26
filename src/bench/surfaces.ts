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

/** Procedural black anodised breadboard. Analytic rings are filtered in
 * screen space to keep distant rows of tapped holes stable while orbiting. */
export function breadboard() {
  const centers = { value: new Float32Array(capacity) }
  const mounts = { value: 0 }
  const material = new T.ShaderMaterial({
    uniforms: { centers, mounts },
    vertexShader: vertex,
    fragmentShader: `
      varying vec3 worldPos;
      uniform float centers[${capacity}];
      uniform int mounts;
      float sq(float x){return x*x;}
      void main(){
        vec2 p=worldPos.xz-vec2(500.,0.);
        vec2 d=(fract(p/32.+.5)-.5)*32.;
        float r=length(d);
        float w=max(.025,.55*fwidth(r));
        float hole=1.-smoothstep(3.05-w,3.05+w,r);
        float bevel=exp(-sq((r-3.8)/(.45+.6*w)))*min(1.,.92/w);
        float fall=exp(-sq((p.x+45.)/925.)-sq((p.y-25.)/475.));
        float sheen=exp(-sq((p.x*.4-p.y+93.)/272.));
        float uplight=exp(-sq((p.x-170.)/750.)-sq((p.y+425.)/430.));
        float occlusion=1.-.94*exp(-sq(p.y/75.))*(1.-smoothstep(508.,582.,abs(p.x)));
        float shadow=1.;
        for(int i=0;i<${capacity};i++){
          if(i>=mounts)break;
          vec2 q=p-vec2(centers[i]-500.,0.);
          shadow=min(shadow,1.-.8*exp(-sq((q.x-12.)/31.)-sq((q.y-10.)/94.)));
        }
        float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))))-.5;
        vec3 base=mix(vec3(.015,.017,.020),vec3(.046,.053,.064),.16+.84*sheen);
        base+=vec3(.022,.021,.019)*uplight;
        base=base*(1.-.91*hole)+bevel*vec3(.034,.038,.043)*clamp(.3+.18*d.y-.13*d.x,0.,1.);
        base+=.003*grain;
        vec3 haze=vec3(.013,.014,.018)+uplight*vec3(.029,.030,.032);
        gl_FragColor=vec4(mix(haze,base*occlusion*shadow,fall),1.);
      }`
  })
  const mesh = new T.Mesh(new T.PlaneGeometry(40000, 40000), material)
  mesh.rotation.x = -Math.PI / 2
  mesh.position.set(500, -39, 0)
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
        float F=.04+.96*pow(1.-min(1.,abs(dot(n,v))),5.);
        float band=stripe(r.y-.35*r.z+.18,.16)*smoothstep(-.85,.15,r.z);
        float cool=stripe(r.z+.52*r.y+.36,.14);
        float tip=stripe(r.y+.46*r.z-.68,.04);
        vec3 light=vec3(.24,.57,.82)*(.23+.4*F)+vec3(.86,.97,1.)*band*1.4
          +vec3(.15,.58,1.)*cool*.92+vec3(1.,.94,.82)*tip*2.;
        float a=clamp(.14+F*.43+band*.44+cool*.34+tip*.56,.08,.83);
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
  surface.addColorStop(0, '#b7b8b9')
  surface.addColorStop(0.11, '#86898d')
  surface.addColorStop(0.88, '#595d63')
  surface.addColorStop(1, '#252831')
  g.fillStyle = surface
  g.fillRect(0, 0, 4096, 80)
  g.fillStyle = '#090f17'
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
