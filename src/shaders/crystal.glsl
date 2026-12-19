uniform bool uSSP;
uniform vec3 uSlab; // radius, half-thickness, distance of flat from centre
uniform float uDensity,uPL;
uniform float uIor;
uniform vec3 uRubySigma,uIndices;
uniform vec4 uPlanes[80];
uniform float uBlueDepth;
uniform int uPlaneCount;
float safeRatio(float a,float b){return abs(b)>1.e-8?a/b:FAR_T;}
float slabBoundary(vec3 p,vec3 l,out vec3 n){
  float radius=uSlab.x,h=uSlab.y,chord=uSlab.z;
  float t=safeRatio((l.y>0.?h:-h)-p.y,l.y);
  n=vec3(0,sign(l.y),0);
  float a=dot(l.xz,l.xz),b=dot(l.xz,p.xz),c=dot(p.xz,p.xz)-radius*radius;
  float side=(-b+sqrt(max(0.,b*b-a*c)))/max(1.e-10,a);
  if(side>uEps*.1&&side<t){
    t=side;n=normalize(vec3(p.x+t*l.x,0.,p.z+t*l.z));
  }
  if(l.z>1.e-7){
    float end=(chord-p.z)/l.z;
    if(end>0.&&end<t){t=end;n=vec3(0,0,1);}
  }
  return t;
}
vec3 refractedView(vec3 w,vec3 d,float fp){
  vec3 env=environment(w,d,.04);
  vec3 empty=mix(env,vec3(.067,.066,.062)*lightColor(),smoothstep(.04,.22,-d.y));
  return stageSample(w,d,fp,empty);
}
vec3 substrate(vec3 p,vec3 v,vec3 n,float fp){
  vec3 world=toWorld(p);
  float ca=sat(dot(v,n)),F=dielectric(ca,uIor);
  float rough=vZone==1.?.24:(uSSP&&n.y<0.?.32:.015);
  vec3 reflected=uRotation*reflect(-v,n);
  vec3 front=reflectedFloor(world,reflected,rough,environment(world,reflected,rough));
  vec3 inside=refract(-v,n,1./uIor),outN;
  vec3 start=p-n*uEps;
  float len=slabBoundary(start,inside,outN);
  auditRay(len,outN);
  vec3 x=start+inside*len;
  vec3 outD=refract(inside,-outN,uIor);
  if(uDiag==4){
    vec3 path=x-p;
    return vec3(length(path-dot(path,v)*v),(1.-F)/(1.+F),max(0.,dot(-outD,v)));
  }
  // Secondary path exits through the entrance face at a different point.
  vec3 rear=reflect(inside,outN),entryN;
  float t=slabBoundary(x-uEps*outN,rear,entryN);
  vec3 y=x-uEps*outN+t*rear;
  vec3 rearOut=refract(rear,-entryN,uIor);
  vec3 echo=vec3(0.);
  if(dot(rearOut,rearOut)>.1)echo=environment(toWorld(y),uRotation*rearOut,uSSP?.32:.015);
  float last=dielectric(dot(inside,outN),1./uIor);
  vec3 trans=vec3(0.);
  float blur=(uSSP?.63:0.)+fp;
  if(dot(outD,outD)>.1){
    vec3 w=toWorld(x),d=uRotation*outD;
    trans=refractedView(w,d,blur);
    if(uSSP){
      vec3 axisX=uRotation[0],axisZ=uRotation[2];
      vec3 sum=trans;
      for(int i=0;i<8;i++){
        float a=2.399963*float(i)+uJitter.y;
        vec3 off=(axisX*cos(a)+axisZ*sin(a))*(.28+.062*float(i));
        sum+=refractedView(w+off,d,.34+fp);
      }
      trans=mix(sum/9.,vec3(.26)*lightColor(),.33);
    }
  }else{
    vec3 l=rear;vec3 q=x;
    for(int i=0;i<3;i++){
      q-=uEps*outN;
      float distance=slabBoundary(q,l,outN);q+=distance*l;
      vec3 d=refract(l,-outN,uIor);
      if(dot(d,d)>.1){trans=refractedView(toWorld(q),uRotation*d,fp+.14);last=0.;break;}
      l=reflect(l,outN);
    }
  }
  if(uId==11||uId==12){
    // Incoherent internal reflections of a high-index absorbing substrate.
    // Real index dispersion and phenomenological absorption are separate.
    vec3 sigma=uId==11?mix(vec3(.09,.06,.12),vec3(3.84,.82,2.21),uDensity):vec3(.11,.19,.87);
    vec3 A=exp(-max(0.,len)*sigma);
    vec3 den=max(vec3(.0001),1.-last*F*A*A);
    if(!uInspect && dot(outD,outD)>.5){
      // Frosted light table seen through the plate, separate from the specular strip.
      vec2 q=(p.xz/uSpan);
      float falloff=.15+.74*exp(-dot(q+vec2(-.27,.13),q+vec2(-.27,.13))*3.3);
      float window=below(abs(q.x+.83*q.y+.15),.39,.24);
      trans+=vec3(falloff*(.51+.49*window))*lightColor()*uStage;
    }
    vec3 body=(1.-F)*((1.-last)*A*trans+last*(1.-F)*A*A*echo)/den;
    vec3 color=F*front+body;
    float edge=1.-smoothstep(.2,.996,abs(n.y));
    color=mix(color,front*.42+lightColor()*.124*exp(-sigma*.39),edge*.68);
    if(uId==12){
      // Illustrative 2.2 eV yellow defect band; the violet leak affects
      // reflections only. A soft excitation beam is fixed to the bench.
      // Low-contrast variations move with the material and are illustrative.
      // They do not encode measured luminescence maps or dopant densities.
      vec2 pos=toWorld(p).xz/vec2(14.6,20.)-vec2(1.45*uSweep-.17,-.12);
      float spot=.105+1.42*exp(-dot(pos,pos));
      vec2 q=p.xz+vec2(3.6,1.8);
      float variation=noise(q*.23)+.32*noise(q*1.27)+.075*noise(q*8.8);
      float striae=sin(length(q+vec2(16.,-23.))*3.4+variation*2.);
      float yieldFactor=(.77+.31*variation+.028*striae)*(1.-.67*edge);
      float emission=uUV*uPL*spot*yieldFactor*(1.-exp(-8.*max(0.,len)))*exp2(-6.*uDark);
      color+=vec3(1.08,.694,.072)*emission;
    }
    return max(color,vec3(0.));
  }
  float denom=max(.0001,1.-last*F);
  vec3 color=1.6*F*front+(1.-F)/denom*((1.-last)*trans+last*(1.-F)*echo);
  float side=1.-smoothstep(.1,.99,abs(n.y));
  color=mix(color,front*.52+lightColor()*.14,side*.72);
  return max(color,vec3(0.));
}
float nextFacet(vec3 p,vec3 l,out vec3 n){
  float dist=FAR_T;n=vec3(0,1,0);
  for(int i=0;i<80;i++){
    if(i>=uPlaneCount)break;
    vec4 plane=uPlanes[i];
    float den=dot(plane.xyz,l);
    if(den>.0000001){
      float test=(plane.w-dot(p,plane.xyz))/den;
      if(test>uEps*.04&&test<dist){dist=test;n=plane.xyz;}
    }
  }
  return dist;
}
vec3 jewelLight(vec3 p,vec3 dir){
  vec3 w=toWorld(p),d=uRotation*dir;
  vec3 base=vec3(.036+.052*max(0.,d.y));
  // White cards, separated by black baffles, form a faceting dome. They reflect
  // the studio lights and are extinguished along with them. Parallax matters
  // for the return paths that pass back out of the large table facet.
  vec3 lens=normalize(d+w/(uSpan*1.22));
  float az=atan(lens.x,lens.z);
  float radial=length(lens.xz);
  float panels=smoothstep(-.13,.10,cos(az*7.0-.6));
  float outside=below(abs(radial-.58),.355,.035);
  float pane=below(abs(lens.x+.12*lens.z-.024),.255,.019);
  float windows=mix(.09,1.,panels)*outside*below(abs(radial-.56),.20,.038);
  float ceiling=(.22+1.16*pane)*below(radial,.38,.055);
  base+=vec3(1.,.98,.96)*(windows+ceiling)*smoothstep(-.09,.19,lens.y);
  for(int i=0;i<4;i++){
    float h=rectHit(uLamp[i],w,d,.007*uSpan);
    base+=h*uLamp[i].radiance*1.35;
  }
  base*=1.-.98*blackFlags(d,.018);
  vec3 floorPoint;
  float f=stageHit(w,d,floorPoint);
  return mix(base,vec3(.081,.078,.074),f)*lightColor()*1.76;
}
float traceBand(vec3 entry,vec3 v,vec3 n,int ch,float ior){
  vec3 p=entry-n*uEps,d=refract(-v,n,1./ior);
  float weight=1.-dielectric(dot(v,n),ior);
  float result=0.;
  int limit=uDetail>.5?10:5;
  bool clear=uId==1;
  bool blue=uId==9;
  float pump=(.0017*max(0.,1.-uUV-uDark)*exp2(-18.*uDark)+uUV*.66*exp2(-6.*uDark));
  for(int bounce=0;bounce<12;bounce++){
    if(bounce>=limit||weight<.0008)break;
    vec3 outward;
    float dist=nextFacet(p,d,outward);
    if(dist>uSpan*2.)break;
    auditRay(dist,outward);
    p+=d*dist;
    float axial=abs(d.y);
    float dichroism=mix(vec3(1.20,.93,1.15),vec3(.88,1.10,.82),axial)[ch];
    float sigma=clear?.0002:uRubySigma[ch]*dichroism;
    if(blue){
      // Effective absorption by Fe/Ti centres. The colourless host uses
      // the same corundum dispersion; optical depth follows the path length.
      vec3 iron=mix(vec3(.59,.294,.061),vec3(.54,.243,.064),axial*axial);
      sigma=.0002+iron[ch]*uBlueDepth;
    }
    float transmission=exp(-dist*sigma);
    if(!clear&&!blue&&ch==0)result+=pump*weight*(1.-exp(-.32*dist));
    weight*=transmission;
    vec3 outD=refract(d,-outward,ior);
    float R=dielectric(dot(d,outward),1./ior);
    if(uDiag==5)return (bounce==0&&outward.y<-.1&&R<1.)?uWhite:0.;
    if(R<1.&&dot(outD,outD)>.1)result+=weight*(1.-R)*jewelLight(p,outD)[ch];
    weight*=R;
    d=reflect(d,outward);p-=uEps*outward;
  }
  return result;
}
vec3 crystal(vec3 p,vec3 v,vec3 n,float fp){
  vec3 w=toWorld(p);
  vec3 mirror=uRotation*reflect(-v,n);
  float f=dielectric(dot(v,n),uIor);
  vec3 color=reflectedFloor(w,mirror,.021,environment(w,mirror,.021))*f*1.65;
  if(uId==9){
    // Narrow white cards across the crown. The raw front reflection
    // never travels through colour centres, so it stays spectrally neutral.
    vec3 rd=normalize(mirror+w/(uSpan*1.94));
    float white=below(abs(rd.x+.25*rd.y+.37),.065,.009)*smoothstep(.12,.57,rd.y);
    white+=below(abs(rd.z+.26*rd.x-.46),.058,.011)*smoothstep(.56,.8,rd.y);
    color+=white*lightColor()*f*4.8;
  }
  // Sub-pixel polish at the edge only changes the first reflected ray, never
  // the halfspace intersection used to measure absorption or test the cut.
  vec3 adjacent=n;
  float nearest=FAR_T;
  for(int k=0;k<80;k++){
    if(k>=uPlaneCount)break;
    vec4 plane=uPlanes[k];
    float cosine=dot(n,plane.xyz);
    if(abs(cosine)<.999985){
      float distance=(plane.w-dot(p,plane.xyz))*inversesqrt(max(.000001,1.-cosine*cosine));
      if(distance<nearest){nearest=distance;adjacent=plane.xyz;}
    }
  }
  float polish=below(nearest,.010,fp)*min(1.,.019/fp);
  if(polish>.001){
    vec3 edgeN=normalize(n+.74*adjacent);
    vec3 ray=uRotation*reflect(-v,edgeN);
    color=mix(color,environment(w,ray,.058)*dielectric(dot(v,edgeN),uIor)*2.,polish);
  }
  if(uDiag==5)color=vec3(0.);
  for(int channel=0;channel<3;channel++){
    color[channel]+=traceBand(p,v,n,channel,uIndices[channel]);
  }
  if(uDiag==5)color.b=step(.999,n.y);
  return color;
}
void main(){
  vec3 V=normalize(toLocal(cameraPosition)-vP),N=normalize(vN);
  float fp=max(.0001,.59*length(fwidth(vP)));
  #ifdef SAPPHIRE
  emitColor(substrate(vP,V,N,fp));
  #else
  emitColor(crystal(vP,V,N,fp));
  #endif
}
