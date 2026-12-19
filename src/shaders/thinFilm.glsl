// s and p complex Airy amplitudes are integrated offline for 85 wavelengths.
// This replaces the substrate F, including its phase. Layer 0 TiO₂/Ti, 1 SiO₂/Si.
vec3 thinFilmStack(float c,float nm,bool onSilicon){
  float y=sat(nm/(onSilicon?480.:160.))*160.+.5+(onSilicon?161.:0.);
  return textureLod(uFilm,vec2((sat(c)*95.+.5)/96.,y/322.),0.).rgb;
}
