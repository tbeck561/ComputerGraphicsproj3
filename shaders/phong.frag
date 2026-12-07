#version 300 es
// phong.frag — Levels 1, 2 and the base look of Level 4.
// Texture (or blend of two textures) lit by Blinn-Phong with ambient, directional,
// point and spot lights. Also handles unlit objects (light markers, neon sign).
precision highp float;
//#include lighting

uniform bool uUnlit;      // true: skip lighting (light markers, neon sign)
uniform bool uFlat;       // true: faceted normals (disco ball)
uniform vec3 uEmissive;   // glow added on top (bottles pulsing, etc.)
uniform float uAlpha;

void main() {
  vec3 base = baseColor();
  vec3 color;
  if (uUnlit) {
    color = base;
  } else {
    vec3 N = uFlat ? facetNormal() : surfaceNormal();
    color = shadeBlinnPhong(base, N, vWorldPosition) + discoSpots(N, vWorldPosition) * base;
  }
  color += uEmissive;
  fragColor = vec4(applyFog(color, vWorldPosition), uAlpha);
}
