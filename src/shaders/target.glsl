// Vector USAF 1951 triads, six elements per group. Units here are mm.
float triad(vec2 p,float w,float fp){
  float x=abs(p.x);
  float bars=max(lineAt(x,w*.5,fp),lineAt(x-2.*w,w*.5,fp));
  float envelope=boxMask(p,vec2(2.5*w),fp);
  return mix(bars,.6,smoothstep(.5,1.65,fp/w))*envelope;
}
float fiducial(vec2 p,float fp){
  float rr=length(p);
  float a=lineAt(rr-.81,.044,fp);
  float b=lineAt(min(abs(p.x),abs(p.y)),.03,fp)*below(rr,1.08,fp);
  return max(a,b);
}
float digit(vec2 p,int n,float fp){
  // Seven-segment glyphs use the same mm footprint as the target itself.
  const int bits[7]=int[7](119,36,93,109,46,107,123);
  int mask=bits[clamp(n,0,6)];
  vec2 xy=vec2(.31,.48);
  float ink=0.;
  for(int j=0;j<7;j++){
    if((mask&(1<<j))==0)continue;
    bool hor=j==0||j==3||j==6;
    vec2 center=hor?vec2(0.,float(j/3-1)*xy.y):vec2((j==1||j==4)?-xy.x:xy.x,(j<3?-.5:.5)*xy.y);
    ink=max(ink,boxMask(p-center,hor?vec2(.335,.053):vec2(.052,.27),fp));
  }
  return ink;
}
vec3 resolutionPlate(vec3 base,vec2 p,float fp){
  vec2 q=abs(p);
  float outside=boxMask(p,vec2(18.4,12.9),fp);
  if(outside<=0.)return base;
  vec3 face=vec3(.445,.432,.401);
  float edge=boxMask(p,vec2(17.96,12.45),fp)-boxMask(p,vec2(17.86,12.35),fp);
  float mark=fiducial(q-vec2(16.,10.7),fp);
  // Groups 0, 1, 2 with horizontal and vertical line pairs.
  float row=clamp(floor((p.y+9.6)/3.2),0.,5.);
  float bar=0.;
  for(int g=0;g<3;g++){
    float w=.5*exp2(-float(g)-row/6.);
    vec2 cell=p-vec2(-10.+float(g)*10.,(row-2.5)*3.2);
    bar=max(bar,triad(cell+vec2(3.15*w,0.),w,fp));
    bar=max(bar,triad(cell.yx-vec2(0.,3.15*w),w,fp));
  }
  float ruler=gridLine(p.x,1.,.032,fp)*boxMask(vec2(p.x,q.y-11.75),vec2(13.6,.29),fp);
  ruler=max(ruler,gridLine(p.y,.5,.026,fp)*boxMask(vec2(q.x-17.34,p.y),vec2(.23,9.),fp));
  float split=lineAt(abs(p.x)-5.,.02,fp)*below(q.y,9.,fp);
  float ink=max(max(edge,mark),max(bar,max(ruler,split)));
  ink=max(ink,digit(vec2(p.x+10.,p.y+10.73),0,fp));
  ink=max(ink,digit(vec2(p.x,p.y+10.73),1,fp));
  ink=max(ink,digit(vec2(p.x-10.,p.y+10.73),2,fp));
  if(p.x< -13.25)ink=max(ink,digit((p-vec2(-14.75,(row-2.5)*3.2))/.74,int(row)+1,fp/.74));
  face=mix(face,vec3(.009),sat(ink));
  return mix(base,face,outside);
}
uniform sampler2D uCard;
uniform vec3 uBoard;
uniform float uRes;
uniform bool uInspect;
vec3 stageSample(vec3 w,vec3 d,float footprint,vec3 empty){
  vec3 p=vec3(0.);
  float alpha=stageHit(w,d,p);
  vec3 result=empty;
  if(alpha>.0001){
  vec3 base=plateBase(p);
  if(uId==1&&!uCompare)base=resolutionPlate(base,p.xz,footprint);
  if(uId==8){
    float tick=gridLine(p.x,uTick*.2,.012,footprint)*boxMask(vec2(p.x,p.z-1.8),vec2(6.,.13),footprint);
    tick=max(tick,gridLine(p.x,uTick,.021,footprint)*boxMask(vec2(p.x,p.z-1.9),vec2(6.,.24),footprint));
    base+=tick*.13;
  }
  vec3 surface=base*lightColor();
  if(uId==8)surface+=(base*1.6+.065)*lineIrradiance(p);
  result=mix(empty,surface,alpha);
  }
  if(uInspect&&uStage>.0001&&d.y<-.0001){
    float t=(uBoard.x-w.y)/d.y;
    vec2 uv=(w.xz+t*d.xz-vec2(0.,uBoard.y))/uBoard.z;
    if(t>0.&&dot(uv,uv)<.25){
      float mask=below(length(uv),.4732,max(.00003,footprint/uBoard.z));
      float lod=max(0.,log2(max(.0001,footprint*uRes/uBoard.z)));
      vec3 face=textureLod(uCard,.5+uv,lod).rgb;
      result=mix(result,face*lightColor(),uStage*mask);
    }
  }
  return result;
}
