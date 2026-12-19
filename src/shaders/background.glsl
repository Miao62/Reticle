in vec3 vRay;
in vec2 vUv;
void main(){
  vec2 q=vUv-.5;
  float m=exp(-dot(q+vec2(.19,-.2),q+vec2(.19,-.2))*3.45);
  vec3 col=vec3(.74,.83,1.)*(.012+.021*m+.007*vUv.y);
  vec3 d=normalize(vRay);
  vec3 base=col*lightColor();
  vec3 plate=stageSample(cameraPosition,d,uPx*.70/max(.15,-d.y),base);
  float vignette=1.-.32*smoothstep(.23,.86,length(q*vec2(1.08,1.18)));
  vec3 c=plate*vignette;
  if(uDiag>0)c=vec3(0.);
  emitColor(c);
}
