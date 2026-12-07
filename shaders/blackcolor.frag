#version 300 es
// blackcolor.frag — "paint the shadows". Shade normally with Blinn-Phong, then any
// fragment darker than a threshold is replaced by a color the user picks
// (or a hue that cycles over time). Dark spots on Spot + shadowed sides light up.
precision highp float;
//#include lighting

uniform float uDarkThreshold;  // luminance below this gets replaced
uniform vec3 uReplaceColor;
uniform bool uHueCycle;
uniform float uSoftness;

void main() {
  vec3 N = surfaceNormal();
  vec3 base = baseColor();
  vec3 color = shadeBlinnPhong(base, N, vWorldPosition) + discoSpots(N, vWorldPosition) * base;

  float lum = dot(color, vec3(0.299, 0.587, 0.114));
  vec3 replacement = uHueCycle
    ? hsv2rgb(vec3(fract(uTime * 0.15 + vObjPos.y * 0.3), 0.9, 1.0))
    : uReplaceColor;
  float amount = 1.0 - smoothstep(uDarkThreshold - uSoftness, uDarkThreshold, lum);
  color = mix(color, replacement, amount);
  fragColor = vec4(applyFog(color, vWorldPosition), 1.0);
}
