#version 300 es
// toon.frag — cel shading. The diffuse light is snapped into a few flat bands,
// the specular highlight becomes a hard-edged spot, and fragments whose normal is
// nearly perpendicular to the view direction (the silhouette) are drawn as ink.
precision highp float;
//#include lighting

uniform float uBands;         // number of light bands (2..8)
uniform float uOutline;       // silhouette thickness (0 = none)
uniform vec3 uOutlineColor;
uniform vec3 uToonTint;       // extra color multiplied in (strawberry milk = pink)

void main() {
  vec3 N = surfaceNormal();
  vec3 P = vWorldPosition;
  vec3 V = normalize(uCameraPos - P);
  vec3 base = baseColor() * uToonTint;

  LightSum s = computeLights(N, P);
  float lum = max(dot(s.diffuse, vec3(0.299, 0.587, 0.114)), 1e-4);
  float banded = floor(lum * uBands + 0.5) / uBands;          // quantize the brightness
  vec3 diffuse = s.diffuse / lum * banded;                    // keep the lights' color
  float specLum = dot(s.specular, vec3(0.333));
  vec3 spec = step(0.5, specLum) * normalize(s.specular + 1e-4) * 0.9;

  vec3 color = uKa * uAmbientColor * base + uKd * diffuse * base + uKs * spec;
  color += discoSpots(N, P) * base;

  float rim = dot(N, V);
  if (rim < uOutline) color = uOutlineColor;
  fragColor = vec4(applyFog(color, P), 1.0);
}
