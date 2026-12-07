#version 300 es
// split.frag — "split personality". Every triangle belongs to group A or group B,
// and each group is lit by ITS OWN light (own direction, own color).
// Group membership comes from a vertex attribute (aTriId -> vTriId), or from the
// object-space position, depending on uSplitMode.
precision highp float;
//#include lighting

uniform int uSplitMode;        // 0 = left/right halves, 1 = random triangles, 2 = moving stripes
uniform float uSplitRatio;     // how much of the model belongs to group A
uniform vec3 uColorA;
uniform vec3 uColorB;
uniform vec3 uLightDirA;       // toward the light
uniform vec3 uLightDirB;
uniform float uScramble;       // > 0 re-deals the triangles this many times per second

void main() {
  float id = vTriId;
  if (uScramble > 0.0) id = fract(id + floor(uTime * uScramble) * 0.6180339);

  bool groupA;
  if (uSplitMode == 0)      groupA = vObjPos.x < mix(-1.0, 1.0, uSplitRatio);
  else if (uSplitMode == 1) groupA = id < uSplitRatio;
  else                      groupA = fract(vObjPos.y * 3.0 - uTime * 0.5) < uSplitRatio;

  vec3 N = surfaceNormal();
  vec3 V = normalize(uCameraPos - vWorldPosition);
  vec3 L = normalize(groupA ? uLightDirA : uLightDirB);
  vec3 lightColor = groupA ? uColorA : uColorB;
  if (uScramble > 0.0) lightColor = hsv2rgb(vec3(fract(id * 3.0 + uTime * 0.2), 0.8, 1.0));

  vec3 base = baseColor();
  float nDotL = max(dot(N, L), 0.0);
  float spec = nDotL > 0.0 ? pow(max(dot(N, normalize(L + V)), 0.0), uShininess) : 0.0;
  vec3 color = uKa * uAmbientColor * base
             + uKd * lightColor * nDotL * base * 1.4
             + uKs * lightColor * spec
             + lightColor * base * 0.12;             // a little self-glow so dark sides keep the group color
  color += discoSpots(N, vWorldPosition) * base;
  fragColor = vec4(applyFog(color, vWorldPosition), 1.0);
}
