// Local +X capsule. A sealed glass jacket and a shorter inner capsule give
// solid tapered ends. The emission layer is integrated across a bounded chord.
vec2 ball(vec3 ro,vec3 rd,vec3 o,float r){
  vec3 q=ro-o;
  float b=dot(q,rd),det=b*b-dot(q,q)+r*r;
  return det>=0.?-b+vec2(-1.,1.)*sqrt(det):vec2(FAR_T,-FAR_T);
}
vec2 capsule(vec3 p,vec3 d,float halfBody,float r){
  float a=dot(d.yz,d.yz),b=dot(d.yz,p.yz),c=dot(p.yz,p.yz)-r*r;
  float disc=b*b-a*c;
  vec2 t=vec2(FAR_T,-FAR_T);
  if(disc>=0.&&a>1.e-10){
    vec2 span=(-b+vec2(-1.,1.)*sqrt(disc))/a;
    float inv=abs(d.x)<1.e-8?1.e8:1./d.x;
    vec2 clip=(vec2(-halfBody,halfBody)-p.x)*inv;
    t=vec2(max(span.x,min(clip.x,clip.y)),min(span.y,max(clip.x,clip.y)));
    if(t.x>t.y)t=vec2(FAR_T,-FAR_T);
  }
  for(int j=0;j<2;j++){
    vec2 cap=ball(p,d,vec3(j==0?-halfBody:halfBody,0,0),r);
    t=vec2(min(t.x,cap.x),max(t.y,cap.y));
  }
  return t;
}
vec3 capNorm(vec3 p,float h){return normalize(p-vec3(clamp(p.x,-h,h),0,0));}
void main(){
  vec3 p=vP,n=normalize(vN),v=normalize(toLocal(cameraPosition)-p),w=toWorld(p);
  float f=dielectric(dot(n,v),1.47);
  vec3 mirror=uRotation*reflect(-v,n);
  vec3 reflected=reflectedFloor(w,mirror,.036,environment(w,mirror,.036));
  vec3 d=refract(-v,n,1./1.47);
  vec3 start=p-n*uEps;
  vec2 bore=capsule(start,d,4.43,.75);
  vec2 outer=capsule(start,d,5.,1.);
  auditRay(outer.y,n);
  vec3 color=f*reflected*2.1;
  float rim=pow(1.-sat(dot(v,n)),2.);
  color+=uEmission*rim*.64*below(abs(p.x),5.6,.5);
  vec3 light=vec3(0.);
  if(bore.x>0.&&bore.x<bore.y&&bore.x<outer.y){
    vec3 q=start+d*bore.x;
    vec3 normal=capNorm(q,4.43);
    float cosG=sat(dot(-d,normal));
    float coating=below(abs(q.x),4.55,max(.012,uPx*.7));
    float F2=dielectric(cosG,1.05);
    float travel=min(.21,.036/max(.12,cosG));
    auditRay(travel,normal);
    float bound=(1.-exp(-11.*travel))/(1.-exp(-11.*.036));
    float grains=1.+.095*(noise(vec2(q.x,atan(q.z,q.y))*85.)-.5)*below(uPx,.031,.021);
    float powder=.345+.43*normal.y+.18*max(0.,dot(normal,normalize(vec3(-.3,.45,.89))));
    powder=clamp(powder,.08,.94);
    vec3 body=vec3(1.,.963,.776)*powder*grains*lightColor();
    light=uEmission*bound*coating*grains;
    vec3 cover=environment(toWorld(q),uRotation*reflect(d,normal),.09);
    vec3 endseal=cover*.47+vec3(.058,.062,.064)*lightColor()+uEmission*.24;
    // Unresolved internal image of the luminous coat reflected into the outer glass.
    float shell=pow(sat(1.-dot(n,v)),.71);
    float gloss=exp(-sq((dot(n,normalize(vec3(0,1.,-.32)))-.635)/.034));
    color+=uEmission*gloss*.26*coating;
    color+=uEmission*shell*.22*exp(-sq((abs(q.x)-4.53)/.075));
    color+=lightColor()*(.36*gloss+.08*rim);
    color+=(1.-f)*mix(endseal,(body+light)*(1.-F2)+F2*cover,coating);
  }else{
    vec3 q=start+outer.y*d,no=capNorm(q,5.);
    vec3 outD=refract(d,-no,1.47);
    if(dot(outD,outD)>.1){
      float r=dielectric(dot(d,no),1./1.47);
      vec3 dir=uRotation*outD;
      vec3 back=stageSample(toWorld(q),dir,uPx,environment(toWorld(q),dir,.051));
      color+=(1.-f)*((1.-r)*back+r*environment(toWorld(q),uRotation*reflect(d,no),.061));
    }else{
      color+=(1.-f)*environment(toWorld(q),uRotation*reflect(d,no),.047)*.74;
    }
  }
  float seal=abs(p.x);
  color+=uEmission*(.045+.16*pow(sat(1.-abs(dot(n,v))),.68))*smoothstep(4.46,4.64,seal)*below(seal,5.83,.21);
  if(uDiag==7)color=light;
  emitColor(color);
}
