#version 300 es
// wireframe.frag — glowing triangle edges from barycentric coordinates.
// Each vertex of a triangle carries (1,0,0), (0,1,0) or (0,0,1). After
// interpolation, a fragment's smallest component is its distance to the nearest
// edge. fwidth() converts that to pixels so lines stay the same width on screen.
precision highp float;
//#include lighting

uniform float uLineWidth;     // in pixels
uniform vec3 uLineColor;
uniform float uFillAmount;    // 0 = only lines, 1 = full shaded model between lines
uniform bool uPulse;          // a wave of brightness travels up the model

void main() {
  vec3 d = fwidth(vBary);
  vec3 a = smoothstep(vec3(0.0), d * uLineWidth, vBary);
  float line = 1.0 - min(min(a.x, a.y), a.z);

  vec3 N = surfaceNormal();
  vec3 base = baseColor();
  vec3 fill = shadeBlinnPhong(base, N, vWorldPosition) * uFillAmount;

  vec3 lineColor = uLineColor;
  if (uPulse) {
    float wave = 0.5 + 0.5 * sin(vObjPos.y * 8.0 - uTime * 4.0);
    lineColor *= 0.4 + 1.4 * wave;
  }
  vec3 color = mix(fill, lineColor, line);
  fragColor = vec4(applyFog(color, vWorldPosition), 1.0);
}
