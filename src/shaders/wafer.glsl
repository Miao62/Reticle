uniform int uSiMode;
uniform float uOxide;
uniform vec3 uSpectrum[17];
float pattern(vec2 q,vec2 foot,out float duty,out float streets,out float theta,out float metal){
  // Reticle, primary scribe street, dicing test pads, die seal and logic blocks.
  vec2 dims=vec2(12.,14.),p=(fract(q/dims+.5)-.5)*dims;
  vec2 cell=floor(q/dims+.5);
  float fp=max(.004,max(foot.x,foot.y)*.48);
  vec2 edge=dims*.5-abs(p);
  float dist=min(edge.x,edge.y);
  streets=lineAt(dist,.097,fp);
  float seal=lineAt(dist-.29,.035,fp);
  float process=hash(cell);
  vec2 z=p+vec2(5.58,6.56);
  float rail=gridLine(z.x,2.82,.027,fp);
  float stripe=gridLine(z.y,3.28,.028,fp);
  float die=boxMask(p,vec2(5.57,6.51),fp);
  vec2 tile=floor(z/vec2(2.82,3.28));
  float inner=hash(tile+vec2(13.,31.));
  float lines=gridLine(z.x,.38,.043,fp)*below(fp,.26,.08);
  float trace=gridLine(z.y,.63,.042,fp)*below(fp,.44,.12);
  float bus=boxMask(p-vec2(.1,-.95),vec2(3.64,3.2),fp);
  float core=boxMask(p-vec2(-1.12,-.9),vec2(2.17,2.69),fp);
  float section=boxMask(p-vec2(1.9,4.36),vec2(3.55,1.55),fp);
  float cross=boxMask(p-vec2(-3.46,4.5),vec2(1.23,1.3),fp);
  float pad=gridLine(q.x,.77,.13,fp)*lineAt(abs(p.y)-6.68,.077,fp);
  // The CPU core, paired SRAM blocks and pads have different line densities.
  vec2 grid=(fract((p+vec2(1.12,.9))/vec2(1.08,1.31))-.5)*vec2(1.08,1.31);
  float memory=boxMask(grid,vec2(.449,.55),fp)*core;
  float transistors=gridLine(grid.y,.175,.047,fp)*below(fp,.153,.095);
  float guard=gridLine(p.y,.86,.073,fp)*boxMask(p-vec2(-4.62,0.),vec2(.73,4.46),fp);
  vec2 rails=p-vec2(2.33,-1.1);
  float io=boxMask(rails,vec2(.65,4.25),fp);
  float connector=io*gridLine(p.y,.31,.059,fp)*below(fp,.25,.10);
  float leg=gridLine(p.x,1.22,.069,fp)*section;
  float sub=boxMask(p-vec2(4.61,-1.12),vec2(.6,4.04),fp);
  float via=boxMask((fract(z/.57)-.5)*.57,vec2(.103),fp)*sub;
  float trim=gridLine(q.x,.082,.019,fp)*below(fp,.055,.043);
  float service=step(.965,hash(floor((cell+vec2(.5,-1.))/vec2(2.,1.))));
  theta=.046*(inner-.54)+.017*(process-.5)+.085*io-.078*section+.11*service;
  metal=sat(.064+guard+.41*io+.39*sub+.42*connector+via*.45+pad+.16*leg+.13*memory);
  float tileTone=mix(.56+.36*inner,.68+.18*lines+.07*trace,bus);
  tileTone=mix(tileTone,.25+.13*trace+.29*memory+.11*transistors,core);
  tileTone=mix(tileTone,.5+.18*lines,section);
  tileTone+=.24*cross-.27*max(rail,stripe)+.044*process+.08*trim+.13*leg+.18*guard-.15*sub+.22*via+.26*connector;
  tileTone=mix(tileTone,1.1-tileTone*.69,service);
  float coverage=mix(.16,tileTone,die);
  duty=mix(.56+.48*process,.45,core)*(.30+coverage+.3*memory)*(.92-.48*metal);
  duty*=1.-.68*sat(streets+seal);
  float farFade=smoothstep(1.5,3.8,fp);
  duty=mix(duty,.82,farFade);
  return mix(.35+.72*coverage+.49*streets+.37*seal+.85*pad,.85,farFade);
}
// A grating ray is A + t B + h C, t = m lambda / period. Project
// A/B/C into homogeneous box coordinates just once per light. The inner
// loop still intersects the finite rectangle for each of the 17 bands.
// Dividing by -dot(ray,N) recovers the exact same normalised box uv as
// rectXY; a homogeneous bound rejects misses before division or filtering.
struct GratingBox {
  vec3 a; vec3 b; vec3 c;
  vec2 edge; vec2 limit;
};
GratingBox projectBox(RectEmitter light,vec3 p,mat3 dirs,float blur){
  vec3 local=p-light.center;
  float k=dot(local,light.normal);
  vec3 normal=-light.normal;
  vec3 u=(normal*dot(local,light.axisU)+k*light.axisU)/light.halfSize.x;
  vec3 v=(normal*dot(local,light.axisV)+k*light.axisV)/light.halfSize.y;
  mat3 projection=transpose(mat3(u,v,normal))*dirs;
  vec2 edge=clamp(vec2(blur)/light.halfSize,vec2(.0015),vec2(4.));
  // A ray from behind a one-sided softbox cannot see the emitter.
  return GratingBox(projection[0],projection[1],projection[2],edge,
    k>0.?1.+edge:vec2(0.));
}
float bandCoverage(GratingBox r,float t,float h){
  vec3 q=r.a+r.b*t+r.c*h;
  if(q.z<=.00001||any(greaterThanEqual(abs(q.xy),r.limit*q.z)))return 0.;
  vec2 uv=q.xy/q.z;
  vec2 mask=1.-smoothstep(1.-r.edge,1.+r.edge,abs(uv));
  return mask.x*mask.y*max(.19,(.84-.29*uv.x)*(1.-.19*dot(uv,uv)));
}
// h(t)^2 is concave. Its maximum occurs at the clamped vertex and
// its minimum at an endpoint. Bound the box tests with this interval to
// skip only wavelengths that cannot reach even the antialiased border.
vec3 boxSpectrum(GratingBox box,float ratio,vec2 extent,vec2 heights,vec3 poly){
  float mid=.5*(heights.x+heights.y),dr=.5*(heights.y-heights.x);
  vec3 a=box.a+box.c*mid;
  vec3 growth=abs(box.c)*dr;
  float maxZ=a.z+growth.z+max(box.b.z*extent.x,box.b.z*extent.y);
  if(maxZ<=0.)return vec3(0.);
  vec2 bound=growth.xy+box.limit*maxZ+vec2(.0001);
  vec2 ab=max(vec2(.00001),abs(box.b.xy));
  vec2 root=-a.xy*sign(box.b.xy)/ab;
  // When a component is exactly zero its constraint is constant.
  vec2 span=bound/ab;
  vec2 lo=root-span,hi=root+span;
  vec2 tRange=vec2(max(extent.x,max(lo.x,lo.y)),min(extent.y,min(hi.x,hi.y)));
  if(tRange.x>tRange.y)return vec3(0.);
  vec2 bands=(tRange/ratio-390.)*.05;
  if(ratio<0.)bands=bands.yx;
  int first=max(0,int(ceil(bands.x-.001)));
  int last=min(16,int(floor(bands.y+.001)));
  vec3 power=vec3(0.);
  for(int i=first;i<17;i++){
    if(i>last)break;
    float t=ratio*(390.+20.*float(i));
    float h2=poly.x+t*(poly.y-t*poly.z);
    if(h2>.00001)power+=uSpectrum[i]*bandCoverage(box,t,sqrt(h2));
  }
  return power;
}
vec3 diffracted(vec3 v,vec3 n,vec3 W,vec3 g,float aa){
  vec3 vp=v-n*dot(v,n);
  vec3 result=vec3(0.);
  float blur=max(uSpan*.004,aa*1.35)+uSpan*.008;
  mat3 dirs=uRotation*mat3(-vp,g,n);
  GratingBox strip=projectBox(uLamp[3],W,dirs,blur);
  GratingBox rim=projectBox(uLamp[2],W,dirs,blur);
  float base=1.-dot(vp,vp),linear=2.*dot(vp,g),square=dot(g,g);
  for(int order=-2;order<=2;order++){
    if(order==0|| (abs(order)==2&&uDetail<.5))continue;
    float weight=abs(order)==1?1.:.109;
    float ratio=float(order)/1200.;
    vec2 interval=ratio*(order>0?vec2(390.,710.):vec2(710.,390.));
    float vertex=clamp(.5*linear/square,interval.x,interval.y);
    float top=base+vertex*(linear-vertex*square);
    if(top<=.00001)continue;
    vec2 ends=base+interval*(linear-interval*square);
    vec2 heights=sqrt(vec2(max(0.,min(ends.x,ends.y)),top));
    vec3 poly=vec3(base,linear,square);
    vec3 s=boxSpectrum(strip,ratio,interval,heights,poly);
    vec3 r=boxSpectrum(rim,ratio,interval,heights,poly);
    result+=weight*(s*uLamp[3].radiance+r*uLamp[2].radiance*.105);
  }
  return result*.169*lightColor();
}
void main(){
  vec3 P=vP,W=toWorld(P),N=normalize(vN),V=normalize(toLocal(cameraPosition)-P);
  vec2 footprint=fwidth(P.xz);
  auditRay(0.,N);
  vec3 d=uRotation*reflect(-V,N);
  float c=sat(dot(N,V));
  vec3 F=angularF(c,4);
  float rough=vZone<.5?.052:vZone<1.5?.18:.31;
  vec3 env=reflectedFloor(W,d,rough,environment(W,d,rough));
  if(vZone<.5){
    if(uSiMode==0){
      float duty,street,theta,metal;
      float mask=pattern(P.xz,footprint,duty,street,theta,metal);
      vec3 G=vec3(cos(theta),0,sin(theta));
      vec3 diffraction=diffracted(V,N,W,G,max(footprint.x,footprint.y));
      float edge=below(length(P.xz),147.4,max(.015,uPx));
      float ring=lineAt(length(P.xz)-148.,.095,uPx);
      vec3 coated=thinFilmStack(c,14.+metal*37.,true);
      vec3 padF=mix(coated,vec3(.65,.626,.58),metal*.58);
      vec3 die=env*padF*(.54*mask)+(.036*mask+.017*street+.045*metal)*vec3(.8,.92,1.)*lightColor();
      die+=diffraction*duty;
      vec3 plain=env*F;
      emitColor(mix(plain,die,edge)+ring*lightColor()*.19);
      return;
    }
    if(uSiMode==2)F=thinFilmStack(c,uOxide,true);
  }
  emitColor(env*F);
}
