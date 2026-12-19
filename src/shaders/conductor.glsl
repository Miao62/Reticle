uniform int uMetal;
uniform float uGoldRough;
uniform bool uIntaglio;
float segDist(vec2 p,vec2 a,vec2 b){
  vec2 ab=b-a;
  return length(p-a-ab*clamp(dot(p-a,ab)/dot(ab,ab),0.,1.));
}
// Relief is cut in local mm. The fine wavy lines cancel when their
// projected period falls below the pixel footprint.
float engraving(vec2 p,float fp){
  float r=length(p),a=atan(p.y,p.x+.00001);
  float ring=min(min(abs(r-12.15),abs(r-12.42)),min(abs(r-5.9),abs(r-5.65)));
  float waves=0.;
  if(r>5.97&&r<12.10){
    float ripple=sin(24.*a+.4*sin(12.*a));
    float beat=2.24*cos(12.*a)+.40*ripple;
    float gate=smoothstep(5.99,6.24,r)*below(r,11.81,.19);
    waves=gate*(.5+.5*cos((r-9.-beat)*18.))*(.40+.60*cos((r-9.+beat)*3.2))*below(fp,.12,.08);
  }
  float relief=.087*below(ring,.055,.06)+.036*waves;
  if(r<5.4){
    vec2 q=vec2(p.x,-p.y)-vec2(0.,.48);
    float mark=min(segDist(q,vec2(-3.6,-1.52),vec2(-1.76,2.58)),
                   segDist(q,vec2(-1.76,2.58),vec2(.04,-1.52)));
    mark=min(mark,segDist(q,vec2(-2.98,-.14),vec2(-.60,-.14)));
    mark=min(mark,segDist(q,vec2(.87,1.27),vec2(.87,-.41)));
    mark=min(mark,segDist(q,vec2(3.20,1.27),vec2(3.20,-1.5)));
    if(q.y<-.41)mark=min(mark,abs(length(q-vec2(2.035,-.41))-1.165));
    relief+=.18*below(mark,.215,.14);
    vec2 digit=q-vec2(0.,-3.35);
    float glyph=10.;
    for(int i=0;i<4;i++){
      vec2 x=digit-vec2(-1.84+float(i)*1.14+(i==3?.33:0.),0.);
      float loop=abs(length(x-vec2(0,.265))-.344);
      glyph=min(glyph,min(loop,segDist(x,vec2(.322,.155),vec2(-.055,-.55))));
    }
    glyph=min(glyph,length(digit-vec2(1.14,-.52))*.7);
    relief+=.075*below(glyph,.086,.053)*below(fp,.18,.09);
  }
  float beads=length(vec2((fract(a*96./TAU+.5)-.5)*TAU*12.87/96.,r-12.87));
  return relief+.078*below(beads,.135,.092);
}
uniform float uAnodized;
uniform bool uSteps,uRotate,uProbe;
float filmNm(vec3 p){
  if(!uSteps)return uAnodized;
  int i=int(clamp(floor((atan(p.z,p.x)/TAU+.5)*7.),0.,6.));
  const float steps[7]=float[7](25.,45.,65.,85.,105.,125.,150.);
  return steps[i];
}
vec3 surfaceF(float c,float film){
  vec3 result=vec3(0.);
  if(uMetal==3&&film>0.)result=thinFilmStack(c,film,false);
  else result=angularF(c,uMetal);
  return result;
}
float smithG1(vec3 w,vec2 a){
  return 2.*max(w.z,0.)/max(1.e-6,w.z+length(vec3(w.xy*a,w.z)));
}
float Dggx(vec3 H,vec2 a){
  vec3 e=vec3(H.xy/a,H.z);
  return 1./(PI*a.x*a.y*sq(dot(e,e)));
}
// Heitz visible-normal sampling in the stretched tangent frame.
// For D Gv Gl / (4 NoV NoL), the sampled light pdf cancels D and Gv.
vec3 sampleVisibleNormal(vec3 v,vec2 a,vec2 u){
  vec3 h=normalize(vec3(a*v.xy,max(v.z,.0001)));
  float len=dot(h.xy,h.xy);
  vec3 t=len>1.e-9?vec3(-h.y,h.x,0.)*inversesqrt(len):vec3(1,0,0);
  vec3 b=cross(h,t);
  float r=sqrt(u.x),phi=TAU*u.y;
  float x=r*cos(phi),y=r*sin(phi);
  y=mix(sqrt(max(0.,1.-x*x)),y,.5*(1.+h.z));
  vec3 m=x*t+y*b+sqrt(max(0.,1.-x*x-y*y))*h;
  return normalize(vec3(a*m.xy,max(0.,m.z)));
}
// Finite-area quadrature for diagnostic profile and direct GGX tails. The
// metre conversion belongs to both area and inverse square distance.
vec3 areaIntegral(vec3 w,mat3 basis,vec3 v,vec2 a,float film){
  RectEmitter r=uLamp[3];
  vec3 sum=vec3(0.);
  float gv=smithG1(v,a);
  for(int k=0;k<24;k++){
    vec2 uv=(vec2(float(k%4),float(k/4))+.5+uJitter*.42)/vec2(4,6)*2.-1.;
    vec3 ray=(r.center+r.axisU*r.halfSize.x*uv.x+r.axisV*r.halfSize.y*uv.y-w)*.001;
    vec3 ld=normalize(ray),l=transpose(basis)*ld;
    if(l.z<=0.)continue;
    vec3 h=normalize(v+l);
    float dOmega=max(0.,-dot(ld,r.normal))*(4.e-6*r.halfSize.x*r.halfSize.y/24.)/max(1.e-10,dot(ray,ray));
    sum+=surfaceF(dot(v,h),film)*Dggx(h,a)*gv*smithG1(l,a)*dOmega/max(.0001,4.*v.z);
  }
  return sum*r.radiance;
}
vec3 movingLight(vec3 w,mat3 basis,vec3 v,vec2 a,float film,float rough){
  vec3 mirror=basis*reflect(-v,vec3(0,0,1));
  vec3 simple=surfaceF(v.z,film)*sweepMirror(w,mirror,rough);
  if(rough<.125)return simple;
  vec3 sum=vec3(0.);
  int n=uDetail>.5?24:12;
  float blur=max(uPx, (.002+max(a.x,a.y)*.25)*uSpan);
  for(int k=0;k<24;k++){
    if(k>=n)break;
    vec2 xi=vec2((float(k)+.5+.88*uJitter.x)/float(n),fract(float(k)*.61803398875+uJitter.y));
    vec3 h=sampleVisibleNormal(v,a,xi);
    vec3 l=reflect(-v,h);
    if(l.z<=0.)continue;
    float vis=rectHit(uLamp[3],w,basis*l,blur);
    if(vis>0.)sum+=vis*smithG1(l,a)*surfaceF(dot(v,h),film);
  }
  return mix(simple,sum*uLamp[3].radiance/float(n),smoothstep(.125,.21,rough));
}
void main(){
  vec3 p=vP,w=toWorld(p),v=normalize(cameraPosition-w),n0=normalize(vN);
  float r=length(p.xz);
  vec2 dUV=fwidth(vCoord);
  vec3 dp=fwidth(p);
  float fr=fwidth(r);
  float fp=max(.0001,uPx);
  vec3 t0=vT;
  float zone=uCompare?0.:vZone;
  vec2 rough=vec2(.11);
  float film=0.,variance=0.;
  vec2 slope=vec2(0.);
  if(uNormalized==1){
    t0=vec3(1,0,0);rough=vec2(.2);
  }else if(uMetal==5){
    rough=vec2(zone==0.?uGoldRough:zone==1.?.195:.088);
    if(zone==0.&&!uCompare){
      t0=vec3(1,0,0);
      float brush=noise(p.xz*vec2(.42,115.))-.5;
      slope.y+=.046*brush*(uGoldRough-.07)*4.*below(fp,.08,.04);
      if(uIntaglio){
        float k=max(.018,fp*.6);
        vec2 e=vec2(k,0.);
        vec2 gradient=vec2(engraving(p.xz+e,fp)-engraving(p.xz-e,fp),
          engraving(p.xz+e.yx,fp)-engraving(p.xz-e.yx,fp))/(2.*k);
        slope+=vec2(-gradient.x,gradient.y*sign(n0.y));
      }
    }
  }else if(uMetal==3){
    rough=vec2(zone<.5?.38:zone<1.5?.16:zone<2.5?.10:zone<3.5?.30:.34);
    film=filmNm(p);
    if(zone<.5){
      float amp=below(fp,.14,.06);
      slope=vec2(noise(p.xz*25.+p.y),noise(p.zx*27.-p.y))-.5;
      slope*=.059*amp;
      variance=.003*(1.-amp);
    }else{
      float amp=below(fr,.055,.046);
      slope.y=.026*sin(r*TAU/.086)*amp;
      variance=.00020*(1.-amp);
    }
  }else if(uMetal==1){
    rough=vec2(zone<.5?.23:zone>1.5?.12:.09);
    if(zone<.5){
      float freq=below(dp.y,.096,.07);
      slope.y=(noise(vec2(p.y*72.,(p.x+p.z)*.29))-.5)*.072*freq;
      variance=.00058*(1.-freq);
    }
  }else if(uMetal==2){
    rough=zone>.5?vec2(.095):vec2(.16,.42);
    vec2 k=uRotate?vCoord.yx:vCoord;
    if(uCompare)t0=vec3(1.,0.,0.);
    if(uRotate)t0=cross(n0,t0);
    if(zone<.5&&!uProbe){
      float amp=below(max(dUV.x,dUV.y),.25,.19);
      slope.y=(noise(k*vec2(.37,18.))-.5)*.086*amp+(noise(k*vec2(.055,4.))-.5)*.031;
      variance=.00076*(1.-amp);
    }
  }else{
    float lines=p.z+p.x*.135+p.x*p.x*.00067;
    float id=floor(lines*6.);
    float scratch=lineAt(fract(lines*6.)-.5,.025,fp*6.)*step(.87,hash(vec2(id,.52)));
    slope.y=(noise(p.xz*.43)-.5)*.006+scratch*.048*noise(vec2(p.x,id));
    slope.x=(noise(p.zx*.37)-.5)*.005;
    variance=.000064*smoothstep(.02,.28,fp);
  }
  vec3 t=t0-n0*dot(n0,t0);
  if(dot(t,t)<.0001)t=cross(n0,abs(n0.z)<.92?vec3(0,0,1):vec3(0,1,0));
  t=normalize(t);
  vec3 n=normalize(uRotation*(n0+t*slope.x+cross(n0,t)*slope.y));
  t=uRotation*t;t=normalize(t-n*dot(n,t));
  mat3 basis=mat3(t,cross(n,t),n);
  auditRay(0.,n);
  vec3 viewTS=transpose(basis)*v;
  viewTS.z=clamp(viewTS.z,.0005,1.);
  // Toksvig-style variance is added in microfacet slope space, once.
  vec2 alpha=max(vec2(.001),sqrt(pow(rough,vec2(4.))+variance));
  float re=sqrt((alpha.x+alpha.y)*.5);
  vec2 e=textureLod(uBRDF,vec2(viewTS.z*63.+.5,re*47.+.5)/vec2(64,48),0.).rg;
  vec3 f0=surfaceF(1.,film),f=surfaceF(viewTS.z,film);
  vec3 compensation=1.+f0*(1./max(.005,e.x)-1.);
  vec3 d=reflect(-v,n);
  vec3 ambient=reflectedFloor(w,d,re,fixedStudio(w,d,re)*lightColor());
  // Split sum. Use the measured angular lobe at low roughness.
  vec3 integrated=mix(f*e.x,f0*(e.x-e.y)+e.y,smoothstep(.10,.43,re));
  vec3 color;
  if(uProbe){
    // Suppress the studio reflection for the isolated, finite-light profile.
    // The surface geometry, T/B directions, alpha and n,k stay unchanged.
    vec3 direct=areaIntegral(w,basis,viewTS,alpha,film)*lightColor()*compensation;
    color=direct+(uDiag==2?vec3(0.):ambient*integrated*.124);
  }else{
    vec3 sweep=movingLight(w,basis,viewTS,alpha,film,re);
    color=(ambient*integrated+sweep*lightColor())*compensation*2.07;
  }
  if(uDiag==1){
    fragColor=textureLod(uLUT,vec2((sat(viewTS.z)*255.+.5)/256.,(float(uMetal)+.5)/float(textureSize(uLUT,0).y)),0.);
    return;
  }
  // Mode 2 is the isolated profile above, on the coupon itself.
  if(uDiag==3){
    float total=0.;
    vec2 iso=vec2(re*re);
    for(int k=0;k<64;k++){
      vec2 h=vec2((float(k)+.5+uJitter.x*.97)/64.,fract(float(k)*.61803398875+uJitter.y));
      vec3 l=reflect(-viewTS,sampleVisibleNormal(viewTS,iso,h));
      if(l.z>0.)total+=smithG1(l,iso);
    }
    color=vec3(total/64./max(.001,e.x));
  }
  emitColor(color);
}
