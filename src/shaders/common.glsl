precision highp float;
precision highp int;
#define ENVMAP_TYPE_CUBE_UV
#define CUBEUV_TEXEL_WIDTH (1./384.)
#define CUBEUV_TEXEL_HEIGHT (1./512.)
#define CUBEUV_MAX_MIP 7.0
#include <cube_uv_reflection_fragment>
const float PI=3.141592653589793;
const float TAU=6.283185307179586;
const float FAR_T=1e8;
struct RectEmitter {vec3 center; vec3 axisU; vec3 axisV; vec3 normal; vec3 radiance; vec2 halfSize;};
uniform RectEmitter uLamp[4];
uniform sampler2D uEnv,uLUT,uFilm,uBRDF,uShadow;
uniform mat3 uRotation;
uniform mat4 uVP;
uniform vec3 uOffset,uEmission;
uniform vec2 uJitter;
uniform float uSpan,uPx,uEps,uFloor,uStage,uDark,uUV,uLeak,uDetail,uTick,uSweep;
uniform int uId,uDiag,uNormalized;
uniform float uWhite;
uniform bool uCompare;
layout(location=0) out vec4 fragColor;
#ifndef BACKGROUND
in vec3 vP,vN,vT;
in vec2 vCoord;
flat in float vZone;
#endif
float sat(float a){return clamp(a,0.,1.);}
float sq(float a){return a*a;}
float peak(vec3 a){return max(a.x,max(a.y,a.z));}
float hash(vec2 p){
  vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
float noise(vec2 p){
  vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}
vec3 toWorld(vec3 p){return uRotation*p+uOffset;}
vec3 toLocal(vec3 w){return transpose(uRotation)*(w-uOffset);}
vec3 safeUnit(vec3 v){return v*inversesqrt(max(1.e-18,dot(v,v)));}
vec3 lightColor(){
  return vec3(max(0.,1.-uUV-uDark)*exp2(-18.*uDark)+.00024*uDark)+vec3(.056,.012,.145)*uUV*uLeak*exp2(-6.*uDark);
}
float below(float x,float a,float width){
  return 1.-smoothstep(a-width,a+width,x);
}
float lineAt(float x,float w,float aa){
  float a=max(aa,.00001);
  return max(0.,min(x+a,w)-max(x-a,-w))/(2.*a);
}
float boxMask(vec2 p,vec2 h,float aa){
  vec2 d=abs(p)-h;
  return 1.-smoothstep(-aa,aa,max(d.x,d.y));
}
float dielectric(float c,float ior){
  c=sat(c);
  float k=1.-(1.-c*c)/(ior*ior);
  if(k<=0.)return 1.;
  float ct=sqrt(k);
  return .5*(sq((c-ior*ct)/(c+ior*ct))+sq((ior*c-ct)/(ior*c+ct)));
}
vec3 angularF(float c,int row){
  return textureLod(uLUT,vec2((sat(c)*255.+.5)/256.,(float(row)+.5)/float(textureSize(uLUT,0).y)),0.).rgb;
}
vec2 rectXY(RectEmitter light,vec3 W,vec3 L){
  float den=dot(L,light.normal);
  if(den>=-.00001)return vec2(12.);
  float t=dot(light.center-W,light.normal)/den;
  vec3 p=W+L*t-light.center;
  return t>0.?vec2(dot(p,light.axisU),dot(p,light.axisV))/light.halfSize:vec2(12.);
}
float rectHit(RectEmitter light,vec3 W,vec3 L,float blur){
  vec2 xy=rectXY(light,W,L),q=abs(xy);
  vec2 edge=clamp(vec2(blur)/light.halfSize,vec2(.0015),vec2(4.));
  vec2 m=1.-smoothstep(1.-edge,1.+edge,q);
  return m.x*m.y*max(.19,(.84-.29*xy.x)*(1.-.19*dot(xy,xy)));
}
float blackFlags(vec3 d,float blur){
  float a=dot(d,normalize(vec3(-.83,.27,.98)));
  float b=dot(d,normalize(vec3(.72,.62,-.86)));
  float f=below(abs(dot(d,normalize(vec3(.75,-.03,.64)))),.205,blur)*smoothstep(.56,.66,a);
  float g=below(abs(dot(d,normalize(vec3(.8,-.31,.445)))),.092,blur)*smoothstep(.57,.72,b);
  return max(f,g);
}
// Key/fill/rim use one representation per roughness. The moving strip is never in PMREM.
vec3 fixedStudio(vec3 w,vec3 d,float rough){
  float a=rough*rough,blur=max(uPx*1.2,(.0006+a*2.2)*uSpan);
  vec3 c=vec3(1.025,1.,.98)*(.034+.048*max(0.,d.y)+.009*d.z);
  for(int j=0;j<3;j++){
    float m=rectHit(uLamp[j],w,d,blur);
    c=mix(c,uLamp[j].radiance,m);
  }
  c*=1.-blackFlags(d,max(.005,1.2*a));
  float wgt=smoothstep(.14,.46,rough);
  c=mix(c,textureCubeUV(uEnv,d,max(.04,rough)).rgb,wgt);
  float arch=exp(-sq((d.x+.165)/.365))*exp(-sq((d.y-.65)/.37))*smoothstep(.17,.66,-d.z);
  float cut=smoothstep(-.01,.014+rough*rough*1.6,d.x+.045+.19*d.y);
  c+=vec3(.56,.558,.55)*arch*(1.-.985*cut);
  return c;
}
vec3 sweepMirror(vec3 w,vec3 d,float rough){
  float b=uSpan*(.001+rough*rough*2.4);
  return uLamp[3].radiance*rectHit(uLamp[3],w,d,max(uPx,b))*min(1.,uLamp[3].halfSize.x/b);
}
vec3 environment(vec3 w,vec3 d,float rough){
  return (fixedStudio(w,d,rough)+sweepMirror(w,d,rough))*lightColor();
}
// Graded light reflected off a curved white studio sweep. Its two narrow
// vertical black cards provide the opposing high-contrast boundaries.
// The sweep has no direct diffuse or emissive term on the specimen itself.
vec3 sweepCard(vec3 w,vec3 d,float rough){
  vec2 h=d.xz;
  float az=atan(h.x,h.y)+.22*w.x/uSpan;
  float edge=max(.008,rough*rough*1.6);
  float lobe=exp(-sq((az+.54)/.66));
  float high=exp(-sq((az-1.87)/.29));
  float soft=exp(-sq((az+2.46)/.29));
  float cut=below(abs(az-.63),.27,.025+edge);
  float white=below(abs(az+1.26),.15,.018+edge);
  float gate=1.-smoothstep(-.14,.24,d.y);
  float stripe=(.55*lobe+.62*high+.18*soft+.49*white)*gate;
  return vec3(1.,1.005,1.015)*(.023+stripe)*(1.-.982*cut);
}
float stageHit(vec3 w,vec3 d,out vec3 floorPoint){
  float t=(uFloor-w.y)/min(-.000001,d.y);
  floorPoint=w+max(0.,t)*d;
  return (d.y<-.00001&&t>0.)?uStage*below(length(floorPoint.xz)/uSpan,1.2,.85):0.;
}
float shadowValue(vec2 uv,float lod){
  vec2 h=textureLod(uShadow,clamp(uv,.002,.998),lod).rg;
  return h.y*exp(-3.6*h.x/max(.00001,h.y))*boxMask(uv-.5,vec2(.496),.008);
}
vec3 plateBase(vec3 p){
  vec2 uv=p.xz/uSpan;
  float foot=length(uv);
  float spot=exp(-dot(uv+vec2(.22,.3),uv+vec2(.22,.3))*1.5);
  float value=.029+.058*spot+.008*exp(-foot*2.);
  vec2 st=(p.xz-uOffset.xz)/(1.55*uSpan)+.5;
  float mask=.40*shadowValue(st,1.35)+.45*shadowValue(st-vec2(.011,.005),3.50)+.15*shadowValue(st-.018,5.45);
  float absorb=(uId==1||uId>=11)?.16:(uId==6||uId==9)?.62:uId==8?.54:.88;
  float penumbra=shadowValue(st-vec2(.035,.026),4.6);
  value*=1.-absorb*sat(.82*mask+.31*penumbra);
  float grain=hash(floor(p.xz/max(uPx*.81,.001)));
  vec3 albedo=vec3(.927,.97,1.048)*value*(.984+.032*grain);
  return albedo;
}
vec3 lineIrradiance(vec3 w){
  vec3 outL=vec3(0.);
  for(int i=0;i<8;i++){
    vec3 dl=(toWorld(vec3((float(i)-3.5)*1.14,0.,0.))-w)*.001;
    float d2=dot(dl,dl)+.00000015;
    outL+=uEmission*max(0.,dl.y*inversesqrt(d2))*(.00000043/d2);
  }
  return outL;
}
vec3 reflectedFloor(vec3 w,vec3 d,float rough,vec3 env){
  vec3 p;
  float wt=stageHit(w,d,p);
  vec3 floorLight=env;
  if(wt>.001)floorLight=mix(env,plateBase(p)*lightColor(),wt*(1.-.15*rough));
  float edge=smoothstep(-.995,-.84,d.y)*(1.-smoothstep(-.17,.17,d.y));
  float side=smoothstep(.12,.58,length((w.xz-uOffset.xz)/uSpan)+.21);
  return mix(floorLight,sweepCard(w,d,rough)*lightColor(),edge*side*(1.-.31*rough));
}
float gridLine(float coord,float gap,float width,float aa){
  return lineAt((fract(coord/gap+.5)-.5)*gap,width,aa);
}
// ANGLE/FXC can optimise isnan/isinf away under fast-math. Inspect the
// exponent instead; an all-ones exponent denotes either NaN or infinity.
bool nonFinite(float value){return (floatBitsToUint(value)&0x7f800000u)==0x7f800000u;}
bool nonFinite3(vec3 v){return nonFinite(v.x)||nonFinite(v.y)||nonFinite(v.z);}
bool pathFault=false;
void auditRay(float d,vec3 outward){
  if(uDiag==8)pathFault=pathFault||nonFinite(d)||d<0.||abs(dot(outward,outward)-1.)>.002||nonFinite3(outward);
}
void emitColor(vec3 color){
  #ifndef BACKGROUND
  if(uDiag==8){
    bool bad=pathFault||nonFinite3(color)||min(color.x,min(color.y,color.z))<-.0001;
    fragColor=vec4(bad?1.:0.,1.,0.,1.);return;
  }
  #endif
  fragColor=vec4(color,1.);
}
