import * as T from 'three'
import { cards, flatVertex, mount, plate } from '../matter/hardware'
import { R, X, Z } from './table'

export const colors = [
  '#fcf7e7',
  '#f5b616',
  '#1b62d6',
  '#dc392c',
  '#7935ac',
  '#ee701b',
  '#128456',
  '#932946',
  '#18161e'
]
export const color = (n: number) => colors[n > 8 ? n - 8 : n]

// Black numerals with an underline for 6 and 9. Texture coordinates are
// local to both poles of the rolling ball, never billboards.
export function atlas() {
  const font = document.createElement('canvas')
  font.width = font.height = 768
  const ctx = font.getContext('2d')!
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = '#fff'
  for (let i = 1; i <= 15; i++) {
    const x = 192 * ((i % 4) + 0.5),
      y = 192 * (Math.floor(i / 4) + 0.5)
    ctx.font = 'bold ' + (i < 10 ? 159 : 136) + 'px Arial'
    ctx.fillText(String(i), x, y + 6, 156)
    if (i === 6 || i === 9) ctx.fillRect(x - 32, y + 68, 64, 8)
  }
  const texture = new T.CanvasTexture(font)
  texture.anisotropy = 4
  return texture
}
export function resin(scene: T.Scene, id: number, map: T.Texture, geometry: T.SphereGeometry) {
  const material = new T.ShaderMaterial({
    uniforms: { hue: { value: new T.Color(color(id)) }, numerals: { value: map }, num: { value: id } },
    vertexShader: `
      varying vec3 P,N,local;
      void main(){
        local=normal;
        N=normalize(mat3(modelMatrix)*normal);
        vec4 w=modelMatrix*vec4(position,1.);
        P=w.xyz;
        gl_Position=projectionMatrix*viewMatrix*w;
      }`,
    fragmentShader: `
      varying vec3 P,N,local;
      uniform sampler2D numerals;
      uniform vec3 hue;
      uniform float num;
      ${cards}
      void main(){
        vec3 n=normalize(N);
        vec3 v=normalize(vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]));
        vec3 r=reflect(-v,n);
        vec3 l=normalize(local);
        float aa=max(.015,fwidth(l.z)*.54);
        vec3 ivory=vec3(.975,.933,.832);
        vec3 base=hue;
        if(num>8.)base=mix(base,ivory,smoothstep(.56-aa,.56+aa,abs(l.z)));
        vec2 pole=vec2(l.x*sign(l.y),l.z);
        float disk=1.-smoothstep(.497-aa,.497+aa,length(pole));
        vec2 q=clamp(pole*.986+.5,.012,.988);
        vec2 uv=vec2((mod(num,4.)+q.x)*.25,1.-(floor(num*.25)+q.y)*.25);
        float ink=smoothstep(.135,.72,texture2D(numerals,uv).a);
        if(num>0.){
          base=mix(base,mix(ivory,vec3(.004,.002,.001),ink),disk);
        }else{
          float spot=max(max(abs(l.x),abs(l.y)),abs(l.z));
          base=mix(ivory,vec3(.48,.028,.009),smoothstep(.988-aa*.03,.997,spot));
        }
        vec3 key=normalize(vec3(-.47,.9,-.69));
        float lambert=max(.0,dot(n,key));
        float bounce=max(0.,-n.y);
        vec3 col=base*(.31+.52*lambert+.23*max(n.y,0.));
        col+=base*vec3(.05,.24,.2)*bounce;
        col+=vec3(.017,.059,.045)*max(-r.y,0.);
        col+=vec3(.32,.44,.43)*pow(1.-max(0.,dot(n,v)),3.4);
        vec3 spec=.112*studio(r);
        spec+=vec3(1.,.89,.695)*strip(r,vec3(.425,1.,-.35),vec3(.92,.1,.03),vec2(.255,.075));
        spec+=vec3(.88,.91,1.)*pow(max(0.,dot(r,key)),37.);
        col+=spec*(num>0.?1.-.96*disk:1.-.65*max(.0,n.y));
        col*=smoothstep(-.026,.025,P.y);
        gl_FragColor=vec4(col,1.);
      }`
  })
  return mount(scene, geometry, material, 0, R, 0)
}

export function makeCue(scene: T.Scene) {
  const handle = new T.Group()
  scene.add(handle)
  const shader = new T.ShaderMaterial({
    vertexShader: `
      varying vec3 N;
      varying vec2 tex;
      void main(){
        N=normalize(mat3(modelMatrix)*normal);
        tex=uv;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec3 N;
      varying vec2 tex;
      ${cards}
      void main(){
        vec3 n=normalize(N);
        float t=tex.y;
        float h=tex.x*6.2831853;
        float grain=sin(148.*h+2.*sin(7.*t+h*5.))+1.4*cos(h*18.+cos(h*5.+19.*t));
        vec3 maple=vec3(.77,.474,.211)+vec3(.022,.017,.01)*grain;
        vec3 ebony=vec3(.026,.017,.012)+.007*grain;
        vec3 c=mix(maple,ebony,step(.55,t));
        float points=abs(sin(3.*h));
        if(t>.342+.205*points && t<.555)c=mix(vec3(.56,.266,.061),ebony,step(.351+.205*points,t));
        if(t>.67&&t<.95)c=vec3(.012,.018,.019)*(.97+.23*sin(890.*t));
        if(t<.018)c=vec3(.94,.885,.725);
        if(t<.004)c=vec3(.046,.149,.24);
        if(abs(t-.547)<.004||abs(t-.659)<.0025||abs(t-.667)<.002||abs(t-.967)<.004)c=vec3(.80,.46,.12);
        float a=dot(n,normalize(vec3(-.46,.96,-.53)));
        c=c*(.4+.74*max(0.,a))+vec3(.24,.21,.19)*pow(max(.0,a),20.);
        gl_FragColor=vec4(c,1.);
      }`
  })
  mount(handle, new T.CylinderGeometry(0.015, 0.006, 1.476, 36), shader, 0, 0.738, 0)
  return handle
}

// A contact circle and a short geometric continuation. This is an aiming
// aid, not a prediction of the friction-dependent path after impact.
export function guidelines(scene: T.Scene) {
  const params = {
    start: { value: new T.Vector2() },
    end: { value: new T.Vector2() },
    next: { value: new T.Vector2() },
    kind: { value: 0 },
    legal: { value: true },
    assisted: { value: true },
    pixels: { value: 0.002 }
  }
  const mesh = plate(
    scene,
    new T.ShaderMaterial({
      uniforms: params,
      transparent: true,
      depthWrite: false,
      vertexShader: flatVertex,
      fragmentShader: `
      varying vec3 P;
      uniform vec2 start,end,next;
      uniform float kind,pixels;
      uniform bool legal,assisted;
      ${cards}
      float seg(vec2 p,vec2 a,vec2 b){
        vec2 v=b-a;
        return length(p-a-v*clamp(dot(p-a,v)/max(.00000001,dot(v,v)),0.,1.));
      }
      void main(){
        vec2 p=P.xz;
        vec3 ivory=vec3(.86,.89,.8);
        vec3 gold=legal?vec3(1.,.736,.338):vec3(1.,.29,.18);
        float rad=${R};
        float w=max(.00086,pixels*.79);
        float d=length(p-end);
        if(kind>2.5){
          float a=hair(d-rad,w*1.45)*.92+.62*(1.-smoothstep(rad-w,rad+w,d));
          a+=.4*hair(d-1.42*rad,w);
          gl_FragColor=vec4(legal?ivory:gold,min(1.,a));
          return;
        }
        float dist=length(end-start);
        float line=0.;
        vec2 dir=(end-start)/max(.00001,dist);
        float along=dot(p-start,dir);
        if(dist>2.1*rad){
          line=hair(seg(p,start+dir*rad*1.13,end-dir*rad),w*.84);
          line*=.3+.7*smoothstep(.10,.16,fract(along*36.));
        }
        if(!assisted){
          gl_FragColor=vec4(ivory,line*(1.-smoothstep(.09,.18,along))*.76);
          return;
        }
        float circle=hair(d-rad,w);
        float disc=(1.-smoothstep(rad-w,rad+w,d))*.13;
        float crosshair=hair(d,w*1.5);
        float branch=0.;
        if(kind<1.5){
          float separate=kind<.5?3.16*rad:1.14*rad;
          float extent=kind<.5?.258:.199;
          branch=hair(seg(p,end+next*separate,end+next*extent),w*1.18);
          branch*=1.-smoothstep(.106,extent,d);
        }
        float alpha=max(max(.82*circle,disc),max(.65*line,.87*branch));
        gl_FragColor=vec4(mix(ivory,gold,max(max(branch,crosshair),circle)),max(alpha,crosshair));
      }`
    }),
    2 * X,
    2 * Z,
    R
  )
  return { params, mesh }
}
