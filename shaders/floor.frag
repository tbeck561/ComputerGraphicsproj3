#version 300 es
// floor.frag — the light-up dance floor (Level 4).
// Tiles come from the texture coordinates (floor(uv * tileCount)); each tile gets
// a random hue and lights up according to the current pattern and the beat. The
// glossy tile surface also reflects the club lights with Blinn-Phong specular.
precision highp float;
//#include lighting

uniform float uTileCount;
uniform float uBeatPhase;     // 0 at each beat, rising to 1 just before the next
uniform float uBeatCount;     // whole beats since the party started
uniform int uFloorPattern;    // 0 checker, 1 ripple, 2 random, 3 dim
uniform float uEnergy;        // 0..1 loudness of the bass

void main() {
  vec2 g = vTexCoord * uTileCount;
  vec2 tile = floor(g);
  vec2 f = fract(g);
  float h = hash21(tile + floor(uBeatCount / 4.0) * 7.0);

  float on;
  if (uFloorPattern == 0) {
    on = mod(tile.x + tile.y + uBeatCount, 2.0);
  } else if (uFloorPattern == 1) {
    float r = length(tile - uTileCount * 0.5 + 0.5);
    on = smoothstep(1.2, 0.0, abs(r - mod(uBeatCount + uBeatPhase, 8.0) * 1.2));
  } else if (uFloorPattern == 2) {
    on = step(0.55, hash21(tile + uBeatCount * 3.1));
  } else {
    on = 0.15 + 0.15 * sin(uTime + h * 6.0);
  }
  float flash = 1.0 - uBeatPhase * 0.7;                       // decays between beats
  vec3 tileColor = hsv2rgb(vec3(fract(h + uBeatCount * 0.0625), 0.85, 1.0));

  float grout = step(0.06, f.x) * step(0.06, f.y) * step(f.x, 0.94) * step(f.y, 0.94);
  vec3 N = surfaceNormal();
  vec3 base = vec3(0.04, 0.04, 0.06);
  vec3 color = shadeBlinnPhong(base, N, vWorldPosition);
  color += tileColor * on * flash * (0.55 + 0.6 * uEnergy) * grout;
  color += discoSpots(N, vWorldPosition) * 0.35;
  fragColor = vec4(applyFog(color, vWorldPosition), 1.0);
}
