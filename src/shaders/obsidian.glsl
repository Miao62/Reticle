uniform vec3 uCenter[7],uRadius[7],uAbsorb;
uniform vec4 uPolish;
uniform bool uBack;
vec2 ellipsoid(vec3 o,vec3 d,int i){
  vec3 q=(o-uCenter[i])/uRadius[i],v=d/uRadius[i];
  float a=dot(v,v),b=dot(q,v),c=dot(q,q)-1.;
  float h=b*b-a*c;
  if(h<0.)return vec2(FAR_T,-FAR_T);
  float r=sqrt(h);
  return vec2(-b-r,-b+r)/a;
}
vec3 surfaceNormal(vec3 p,int i){
  if(i<0)return uPolish.xyz;
  vec3 n=(p-uCenter[i])/(uRadius[i]*uRadius[i]);
  return normalize(i==0?n:-n);
}
bool solidInterval(vec3 o,vec3 d,out vec2 range,out ivec2 ids){
  range=ellipsoid(o,d,0);
  ids=ivec2(0);
  float q=uPolish.w-dot(uPolish.xyz,o),k=dot(uPolish.xyz,d);
  if(abs(k)<1.e-7){if(q<0.)return false;}
  else if(k>0.&&q/k<range.y){range.y=q/k;ids.y=-1;}
  else if(k<0.&&q/k>range.x){range.x=q/k;ids.x=-1;}
  range.x=max(0.,range.x);
  if(range.x>=range.y)return false;
  vec2 cut[6];
  for(int i=0;i<6;i++)cut[i]=ellipsoid(o,d,i+1);
  for(int passId=0;passId<6;passId++){
    bool changed=false;
    for(int i=0;i<6;i++){
      if(cut[i].x<=range.x+.000001&&cut[i].y>range.x){
        range.x=cut[i].y;ids.x=i+1;changed=true;
      }
    }
    if(!changed)break;
  }
  for(int i=0;i<6;i++){
    if(cut[i].x>range.x+.000001&&cut[i].x<range.y){range.y=cut[i].x;ids.y=i+1;}
  }
  return range.y>range.x+.000001;
}
void main(){
  #ifdef SHADOW_PASS
    vec3 d=transpose(uRotation)*vec3(0,1,0);
    vec3 o=vP-d*(uSpan*2.);
  #else
    vec3 o=toLocal(cameraPosition),d=normalize(vP-o);
  #endif
  vec2 hit;ivec2 id;
  if(!solidInterval(o,d,hit,id))discard;
  vec3 p=o+d*hit.x,w=toWorld(p),n=surfaceNormal(p,id.x);
  vec4 clip=uVP*vec4(w,1.);
  gl_FragDepth=clip.z/clip.w*.5+.5;
  #ifdef SHADOW_PASS
    fragColor=vec4(max(0.,(w.y-uFloor)/uSpan),1.,0.,1.);
  #else
    float rough=id.x<0?.03:id.x==0?.33:.12;
    vec3 smoothN=n;
    if(id.x>0){
      vec3 strike=uCenter[id.x]+uRadius[id.x]*vec3(.17,-.85,.12);
      vec3 radial=p-strike;
      float s=length(radial),theta=atan(radial.z,radial.x);
      float ring=sin(s*4.9+sin(s*2.6)+noise(p.xz*1.2)*.5);
      float ridge=sin(s*15.1+theta*.9)*below(uPx,.19,.11);
      vec3 tv=radial-n*dot(radial,n);
      n=normalize(n+safeUnit(tv)*(.044*ring+.016*ridge)+.004*vec3(sin(p.z*2.),0,sin(p.x*3.)));
    }
    if(id.x==0){
      n=normalize(n+.045*vec3(noise(p.xy*4.)-.5,noise(p.zy*4.)-.5,noise(p.zx*4.)-.5));
    }
    auditRay(hit.y-hit.x,n);
    float F=dielectric(dot(-d,n),1.49);
    vec3 mirror=uRotation*reflect(d,n);
    vec3 studio=reflectedFloor(w,mirror,rough,environment(w,mirror,rough));
    // Dark-field exposure: polished glass returns only ~4% at normal incidence.
    vec3 color=F*studio*4.8;
    vec3 inner=refract(d,smoothN,1./1.49);
    vec3 origin=p-smoothN*uEps;
    vec2 span;ivec2 cut;
    float path=0.;
    vec3 transmitted=vec3(0.);
    if(solidInterval(origin,inner,span,cut)){
      path=span.y;auditRay(path,smoothN);
      vec3 end=origin+path*inner,no=surfaceNormal(end,cut.y);
      vec3 exitDir=refract(inner,-no,1.49);
      if(dot(exitDir,exitDir)>.01){
        vec3 l=uRotation*exitDir;
        vec3 back=environment(toWorld(end),l,.11);
        if(uBack){
          RectEmitter backbox;
          backbox.normal=normalize(vec3(0.,.56,.83));
          backbox.axisU=vec3(1.,0.,0.);
          backbox.axisV=cross(backbox.normal,backbox.axisU);
          backbox.center=(-.94*backbox.normal+vec3(.69*uSweep+.14,0.,0.))*uSpan;
          backbox.halfSize=vec2(.48,1.04)*uSpan;
          backbox.radiance=vec3(5.3,5.05,4.8);
          back+=backbox.radiance*rectHit(backbox,toWorld(end),l,.14*uSpan)*lightColor();
        }
        transmitted=(1.-F)*(1.-dielectric(dot(no,inner),1./1.49))*exp(-uAbsorb*path)*back;
      }
    }
    if(uDiag==6)color=vec3(path,transmitted.r,1.);
    else color+=transmitted;
    emitColor(color);
  #endif
}
