#version 300 es
// dissolve.frag — texture A burns away into texture B.
// A 3D noise value is computed from the OBJECT-space position (so the pattern
// sticks to the model while it moves). Where noise < threshold we show texture B,
// otherwise texture A; a thin band right at the threshold glows.
precision highp float;
//#include lighting

uniform float uThreshold;     // 0 = all A, 1 = all B
uniform float uEdgeWidth;
uniform vec3 uEdgeColor;
uniform float uNoiseScale;

float noise3(vec3 p) {        // smooth value noise
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float n = i.x + i.y * 57.0 + i.z * 113.0;
  return mix(mix(mix(hash11(n), hash11(n + 1.0), f.x),
                 mix(hash11(n + 57.0), hash11(n + 58.0), f.x), f.y),
             mix(mix(hash11(n + 113.0), hash11(n + 114.0), f.x),
                 mix(hash11(n + 170.0), hash11(n + 171.0), f.x), f.y), f.z);
}

void main() {
  vec3 p = vObjPos * uNoiseScale;
  float n = noise3(p) * 0.6 + noise3(p * 2.3) * 0.3 + noise3(p * 5.1) * 0.1;

  vec3 a = texture(uTexA, vTexCoord).rgb * uTint;
  vec3 b = texture(uTexB, vTexCoord).rgb;
  float t = step(n, uThreshold);                  // 1 where B has taken over
  vec3 base = mix(a, b, t);

  vec3 N = surfaceNormal();
  vec3 color = shadeBlinnPhong(base, N, vWorldPosition) + discoSpots(N, vWorldPosition) * base;

  float edge = 1.0 - smoothstep(0.0, uEdgeWidth, abs(n - uThreshold));
  if (uThreshold > 0.001 && uThreshold < 0.999) color += uEdgeColor * edge * 2.0;
  fragColor = vec4(applyFog(color, vWorldPosition), 1.0);
}
