// Physical inspection cards. These are at a second depth, never painted on the specimen.
uniform int uChart;
uniform float uRes;
float ringAt(float r,float R,float width,float fp){return lineAt(r-R,width,fp);}
vec3 inspectionCard(vec2 p){
  float aa=12.5/uRes;
  float r=length(p), a=atan(p.y,p.x+.000001);
  float back=below(r,11.83,aa);
  if(back<.0001) return vec3(.017);
  vec3 paper=vec3(.77,.745,.688)*(.985+.015*noise(p*9.));
  vec3 ink=vec3(.033,.045,.057);
  float field=below(r,10.58,aa);
  float rings=max(ringAt(r,10.87,.040,aa),ringAt(r,11.60,.055,aa));
  float tick=lineAt((fract(a*120./TAU+.5)-.5)*TAU*r/120.,.035,aa)*ringAt(r,11.24,.164,aa);
  tick=max(tick,lineAt((fract(a*24./TAU+.5)-.5)*TAU*r/24.,.066,aa)*ringAt(r,11.19,.293,aa));
  float bar=max(gridLine(p.x,1.55,.026,aa),gridLine(p.y,1.55,.026,aa));
  float major=max(gridLine(p.x,6.2,.040,aa),gridLine(p.y,6.2,.040,aa));
  vec3 inner;
  if(uId==11||uId==12){
    // Transmission reticle: annuli, orientation arrows and alternating pitches.
    float h=max(ringAt(r,8.45,.056,aa),ringAt(r,6.3,.035,aa));
    h=max(h,max(lineAt(p.x,.036,aa),lineAt(p.y,.036,aa))*smoothstep(2.6,2.7,r));
    h=max(h,lineAt((fract(a*72./TAU+.5)-.5)*TAU*r/72.,.044,aa)*ringAt(r,8.08,.16,aa));
    vec2 cell=abs(p)-vec2(3.7,3.7);
    h=max(h,fiducial(cell,aa));
    h=max(h,boxMask(abs(p)-vec2(0,9.),vec2(.22,.65),aa));
    h=max(h,triad(p-vec2(1.05,0),.29,aa));
    h=max(h,triad(p.yx+vec2(0,1.05),.29,aa));
    inner=mix(paper,ink,max(h,.22*bar));
  }else if(uChart==0){
    // Asymmetric F, graded grid and separated bars keep inversion legible.
    float x=boxMask(p-vec2(-1.62,0.),vec2(.48,2.95),aa);
    x=max(x,boxMask(p-vec2(.04,-2.47),vec2(2.10,.48),aa));
    x=max(x,boxMask(p-vec2(-.18,-.13),vec2(1.78,.39),aa));
    float ring=ringAt(r,4.25,.065,aa);
    inner=mix(paper,ink,max(.38*bar,.56*major));
    inner=mix(inner,vec3(.020,.032,.046),below(r,4.02,aa));
    inner=mix(inner,paper,x);
    inner=mix(inner,vec3(.91,.285,.069),below(length(p-vec2(1.73,2.22)),.64,aa));
    inner=mix(inner,ink,ring);
    float arc=ringAt(r,7.65,.27,aa)*smoothstep(-.78,-.64,cos(8.*a));
    vec3 hue=mix(vec3(.048,.33,.39),vec3(.89,.25,.055),step(0.,sin(4.*a)));
    inner=mix(inner,hue,arc);
  }else{
    float radial=step(0.,sin(36.*a));
    radial=mix(radial,.5,smoothstep(.5,1.2,aa*36./max(.01,r)));
    float slots=ringAt(r,5.30,.16,aa)+ringAt(r,8.3,.13,aa);
    inner=mix(ink,paper,radial);
    inner=mix(inner,vec3(.807,.383,.12),sat(slots+below(r,.39,aa)));
  }
  vec3 outer=mix(ink,paper,sat(max(rings,tick)));
  vec3 face=mix(outer,inner,field);
  return face;
}
in vec2 vUv;
void main(){
  vec3 plate=inspectionCard((vUv-.5)*25.);
  fragColor=vec4(plate,1.);
}
