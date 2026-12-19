in vec3 aGrain;
in float aZone;
out vec3 vP,vN,vT;
out vec2 vCoord;
flat out float vZone;
void main(){
  vP=position;vN=normal;vT=aGrain;vZone=aZone;vCoord=uv;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}
