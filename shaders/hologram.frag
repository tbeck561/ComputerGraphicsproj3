#version 300 es
// hologram.frag — a glowing projection. Brightness comes from the Fresnel term
// (1 - N.V)^power, so edges glow and the middle stays dark, plus scrolling
// scanlines and a random flicker. Lights are ignored on purpose: it emits light.
precision highp float;
//#include lighting

uniform vec3 uHoloColor;
uniform float uRimPower;       // higher = thinner glowing edge
uniform float uScanDensity;    // scanlines per world unit
uniform float uFlicker;        // 0..1

void main() {
  vec3 N = surfaceNormal();
  vec3 V = normalize(uCameraPos - vWorldPosition);
  float fresnel = pow(1.0 - max(dot(N, V), 0.0), uRimPower);

  float scan = 0.5 + 0.5 * sin((vWorldPosition.y - uTime * 0.6) * uScanDensity * 6.2831);
  scan = smoothstep(0.3, 0.9, scan);

  float flick = 1.0 - uFlicker * step(0.93, hash21(vec2(floor(uTime * 20.0), 1.0)));
  float texLum = dot(baseColor(), vec3(0.333));        // a ghost of the texture shows through

  vec3 color = uHoloColor * (fresnel * 1.6 + scan * 0.25 + texLum * 0.15) * flick;
  color += discoSpots(N, vWorldPosition) * 0.3;
  fragColor = vec4(applyFog(color, vWorldPosition), 1.0);
}
