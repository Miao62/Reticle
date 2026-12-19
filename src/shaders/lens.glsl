uniform vec4 uLens; // front radius, rear radius, centre thickness, semi-diameter
uniform vec3 uGlass;
uniform bool uCoated;
const vec3 wavelengths = vec3(656.2725,587.5618,486.1327);
// Single-layer MgF2. Evaluate both polarisations for a reciprocal air/glass
// interface. For a reverse ray use the external cosine, enforcing TIR first.
float coatPower(float ca,float index,int ch){
  if(!uCoated) return dielectric(ca,index);
  const float nf=1.38;
  float v=1.-sq(sat(ca));
  float fc=sqrt(max(0.,1.-v/sq(nf)));
  float gc=sqrt(max(0.,1.-v/sq(index)));
  vec2 ag=vec2(1.,1.)*ca;
  vec2 mid=vec2(nf,1./nf)*fc;
  vec2 end=vec2(index,1./index)*gc;
  vec2 a=(ag-mid)/(ag+mid),b=(mid-end)/(mid+end),ab=a*b;
  float phase=cos(PI*550.*fc/wavelengths[ch]);
  vec2 reflectance=(a*a+b*b+2.*ab*phase)/(1.+ab*ab+2.*ab*phase);
  return .5*(reflectance.x+reflectance.y);
}
// Test the hemisphere containing the apex. The second root can belong to
// the opposite cap, especially for a concave surface viewed from the edge.
void capCandidate(vec3 p,vec3 d,float face,float R,inout float nearT,inout vec3 N){
  float vertex=face*uLens.z*.5;
  if(abs(R)<.000001){
    if(d.y*face<=.000001)return;
    float t=(vertex-p.y)/d.y;
    vec2 xy=p.xz+d.xz*t;
    if(t>uEps*.1 && t<nearT && dot(xy,xy)<=sq(uLens.w)+.002){
      nearT=t;N=vec3(0.,face,0.);
    }
    return;
  }
  vec3 oc=p-vec3(0.,vertex-R,0.);
  float b=dot(d,oc),c=dot(oc,oc)-R*R;
  float det=b*b-c;
  if(det<0.)return;
  // outward crossing at the far root for convex, near root for concave
  float t=-b+sign(R)*face*sqrt(det);
  if(t<=uEps*.1||t>=nearT)return;
  vec3 pos=oc+t*d;
  if(pos.y*R<=0.||dot(pos.xz,pos.xz)>sq(uLens.w)+.002)return;
  nearT=t;N=normalize(pos)*sign(R)*face;
}
float lensExit(vec3 p,vec3 d,out vec3 normal){
  float dist=FAR_T;
  normal=vec3(0.,1.,0.);
  float a=dot(d.xz,d.xz),b=dot(d.xz,p.xz),c=dot(p.xz,p.xz)-sq(uLens.w);
  if(a>.00000001){
    float t=(-b+sqrt(max(0.,b*b-a*c)))/a;
    if(t>uEps*.1){
      dist=t;normal=safeUnit(vec3(p.x+t*d.x,0.,p.z+t*d.z));
    }
  }
  capCandidate(p,d,1.,uLens.x,dist,normal);
  capCandidate(p,d,-1.,uLens.y,dist,normal);
  return dist;
}
vec3 lensCards(vec3 p,vec3 d,float blur){
  vec3 w=toWorld(p),L=uRotation*d;
  vec3 env=environment(w,L,blur);
  vec3 lf=reflectedFloor(w,L,blur,env);
  // A long reflected edge card and the unlit gap beside it draw the meniscus.
  float rim=below(abs(L.x+.12*L.z-.66),.048,.022+blur*.23)*smoothstep(.06,.48,L.y);
  float arc=below(abs(L.z+.31*L.x+.16),.053,.016+blur*.11)*smoothstep(.32,.92,L.y);
  return 2.1*lf+lightColor()*(rim*vec3(2.8,3.3,4.)+arc*vec3(1.8,1.63,1.42));
}
float path(vec3 p,vec3 v,vec3 n,int ch,float fp){
  float ior=uGlass[ch];
  vec3 d=refract(-v,n,1./ior);
  float F=coatPower(sat(dot(v,n)),ior,ch);
  float color=F*lensCards(p,reflect(-v,n),.012)[ch]*1.9;
  float power=1.-F;
  // Project onto the analytic cap to remove tessellation error from ray starts.
  p-=n*uEps;
  for(int j=0;j<5;j++){
    vec3 N;
    float t=lensExit(p,d,N);
    if(t>2.*uSpan)break;
    auditRay(t,N);
    p+=t*d;
    power*=exp(-t*vec3(.00053,.00028,.00069)[ch]);
    if(abs(N.y)<.001){
      color+=power*(.145*lightColor()[ch]+.24*lensCards(p,reflect(d,N),.28)[ch]);
      break;
    }
    vec3 exitDir=refract(d,-N,ior);
    if(dot(exitDir,exitDir)>.5){
      float R=coatPower(sat(dot(exitDir,N)),ior,ch);
      vec3 w=toWorld(p),worldDir=uRotation*exitDir;
      vec3 ghost=environment(w,worldDir,j==0?.021:.09);
      vec3 image=stageSample(w,worldDir,fp,ghost);
      if(!uInspect){
        // Reflection cards behind the lens make both the rim and the
        // opposing surface readable against the neutral studio.
        vec3 r=safeUnit(worldDir+w/(uSpan*1.8));
        float glow=exp(-sq((r.x+.21)/.53)-sq((r.z+.23)/.45));
        float strip=below(abs(.31*r.x+r.z+.11),.074,.046);
        float cool=below(abs(r.x+.34*r.z-.23),.22,.09);
        image+=lightColor()*(vec3(.056,.114,.157)*glow+vec3(.069,.094,.105)*strip
          +vec3(.012,.051,.094)*cool)*smoothstep(.04,.62,-r.y);
        if(j>0)image+=lensCards(p,exitDir,.023)*.74;
      }
      color+=image[ch]*(1.-R)*power;
      power*=R;
    }
    if(power<.002|| (j>=1&&uDetail<.5))break;
    d=reflect(d,N);
    p-=N*uEps;
  }
  return color;
}
void main(){
  vec3 p=vP,n=normalize(vN);
  vec3 v=normalize(toLocal(cameraPosition)-p);
  float fp=max(uPx*.48,length(fwidth(p))*.29);
  float r=length(p.xz);
  if(uDiag==9){
    // Bench test: a parallel d-line ray at a specified entrance height.
    float h=uWhite,R=uLens.x;
    float sag=R==0.?0.:h*h/(R*(1.+sqrt(max(0.,1.-sq(h/R)))));
    vec3 x=vec3(h,uLens.z*.5-sag,0.);
    vec3 face=R==0.?vec3(0,1,0):normalize(vec3(h/R,(R-sag)/R,0));
    vec3 dir=refract(vec3(0,-1,0),face,1./uGlass.g);
    vec3 outN;
    float t=lensExit(x,dir,outN);
    x+=t*dir;
    vec3 ray=refract(dir,-outN,uGlass.g);
    fragColor=vec4(-x.y-uLens.z*.5+x.x*ray.y/ray.x,ray.x,x.x,1.);
    return;
  }
  vec3 color=vec3(0.);
  if(vZone==1.){
    float grind=noise(vec2(vCoord.x*13.,p.y*77.));
    vec3 ref=lensCards(p,reflect(-v,n),.28);
    color=(.114+.047*grind)*vec3(.82,.96,1.)*lightColor()+.33*ref;
  }else{
    float face=sign(n.y);
    float R=face>0.?uLens.x:uLens.y;
    if(abs(R)>.00001){
      float sy=sqrt(max(0.,1.-sq(r/R)));
      p.y=face*uLens.z*.5-R*(1.-sy);
      n=vec3(p.x/R,sy,p.z/R)*face;
    }
    for(int i=0;i<3;i++)color[i]=path(p,v,n,i,fp);
    float bevel=below(abs(uLens.w-r),.095,fp);
    if(bevel>0.){
      vec3 rim=normalize(n+.83*vec3(p.x,0.,p.z)/uLens.w);
      color=mix(color,.74*lensCards(p,reflect(-v,rim),.064)+.16*lightColor(),bevel);
    }
  }
  emitColor(max(vec3(0.),color));
}
