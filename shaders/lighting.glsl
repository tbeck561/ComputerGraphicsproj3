// lighting.glsl — shared code pasted into every fragment shader where the line
// "//#include lighting" appears (see loadFragmentShader in main.js).
//
// Light model: Blinn-Phong.
//   color = ka * ambient * base                    (ambient term)
//         + kd * sum(lightColor * max(N.L, 0)) * base   (diffuse / Lambert)
//         + ks * sum(lightColor * max(N.H, 0)^shininess) (specular, H = half vector)
// Lights: 1 directional, up to 4 point lights (with distance attenuation), 1 spotlight.

#define MAX_POINT 4
#define PI 3.14159265

in vec2 vTexCoord;
in vec3 vWorldNormal;
in vec3 vWorldPosition;
in vec3 vObjPos;
in vec3 vBary;
in float vTriId;

out vec4 fragColor;

uniform float uTime;
uniform vec3 uCameraPos;

// --- lights ---
uniform vec3 uAmbientColor;          // already multiplied by intensity
uniform bool uDirOn;
uniform vec3 uDirToLight;            // unit vector pointing TOWARD the light
uniform vec3 uDirColor;
uniform int  uNumPoint;
uniform vec3 uPointPos[MAX_POINT];
uniform vec3 uPointColor[MAX_POINT];
uniform float uPointAtten;           // k in 1 / (1 + k d^2)
uniform bool uSpotOn;
uniform vec3 uSpotPos;
uniform vec3 uSpotDir;               // unit vector the spotlight points along
uniform vec3 uSpotColor;
uniform float uSpotCosInner;         // full brightness inside this cone
uniform float uSpotCosOuter;         // zero brightness outside this cone

// --- material ---
uniform float uKa;
uniform float uKd;
uniform float uKs;
uniform float uShininess;

// --- club extras (Level 4) ---
uniform float uDiscoIntensity;       // 0 = off
uniform vec3 uDiscoPos;
uniform float uDiscoAngle;
uniform vec3 uFogColor;
uniform float uFogDensity;

// --- surface color ---
uniform sampler2D uTexA;             // texture unit 0
uniform sampler2D uTexB;             // texture unit 1
uniform float uTexBlend;             // 0 = all A, 1 = all B
uniform bool uUseTexture;
uniform vec3 uBaseColor;             // used when uUseTexture is false
uniform vec3 uTint;                  // multiplies the base color (1,1,1 = no change)

vec3 baseColor() {
  vec3 c = uUseTexture
    ? mix(texture(uTexA, vTexCoord).rgb, texture(uTexB, vTexCoord).rgb, uTexBlend)
    : uBaseColor;
  return c * uTint;
}

struct LightSum { vec3 diffuse; vec3 specular; };

float hash11(float n) { return fract(sin(n * 127.1) * 43758.5453); }
float hash21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec3 hsv2rgb(vec3 c) {
  vec3 p = abs(fract(c.xxx + vec3(0.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - 3.0);
  return c.z * mix(vec3(1.0), clamp(p - 1.0, 0.0, 1.0), c.y);
}

// The unit normal, flipped toward the viewer so the inside of the teapot's
// openings is lit too (we draw both sides of every triangle).
vec3 surfaceNormal() {
  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(uCameraPos - vWorldPosition);
  return dot(N, V) < 0.0 ? -N : N;
}

// A flat (faceted) normal from screen-space derivatives — used for the disco ball.
vec3 facetNormal() {
  vec3 N = normalize(cross(dFdx(vWorldPosition), dFdy(vWorldPosition)));
  vec3 V = normalize(uCameraPos - vWorldPosition);
  return dot(N, V) < 0.0 ? -N : N;
}

void addLight(inout LightSum s, vec3 N, vec3 V, vec3 L, vec3 color) {
  float nDotL = max(dot(N, L), 0.0);
  vec3 H = normalize(L + V);                         // Blinn's half vector
  float spec = nDotL > 0.0 ? pow(max(dot(N, H), 0.0), uShininess) : 0.0;
  s.diffuse += color * nDotL;
  s.specular += color * spec;
}

LightSum computeLights(vec3 N, vec3 P) {
  LightSum s = LightSum(vec3(0.0), vec3(0.0));
  vec3 V = normalize(uCameraPos - P);
  if (uDirOn) addLight(s, N, V, normalize(uDirToLight), uDirColor);
  for (int i = 0; i < MAX_POINT; i++) {
    if (i >= uNumPoint) break;
    vec3 toLight = uPointPos[i] - P;
    float d = length(toLight);
    float atten = 1.0 / (1.0 + uPointAtten * d * d);
    addLight(s, N, V, toLight / d, uPointColor[i] * atten);
  }
  if (uSpotOn) {
    vec3 toLight = uSpotPos - P;
    float d = length(toLight);
    vec3 L = toLight / d;
    float cosAngle = dot(-L, normalize(uSpotDir));
    float cone = smoothstep(uSpotCosOuter, uSpotCosInner, cosAngle);
    float atten = 1.0 / (1.0 + uPointAtten * 0.25 * d * d);
    addLight(s, N, V, L, uSpotColor * cone * atten);
  }
  return s;
}

vec3 shadeBlinnPhong(vec3 base, vec3 N, vec3 P) {
  LightSum s = computeLights(N, P);
  return uKa * uAmbientColor * base + uKd * s.diffuse * base + uKs * s.specular;
}

// Mirror-ball light spots: shoot a ray from the ball to this fragment, rotate it
// with the ball, and look up which "mirror tile" it passes through. Some tiles
// throw a colored spot of light.
vec3 discoSpots(vec3 N, vec3 P) {
  if (uDiscoIntensity <= 0.0) return vec3(0.0);
  vec3 fromBall = P - uDiscoPos;
  float dist = length(fromBall);
  vec3 d = fromBall / dist;
  float facing = max(dot(N, -d), 0.0);
  float c = cos(uDiscoAngle), s = sin(uDiscoAngle);
  vec3 r = vec3(c * d.x - s * d.z, d.y, s * d.x + c * d.z);
  vec2 g = vec2(atan(r.z, r.x), acos(clamp(r.y, -1.0, 1.0))) * (14.0 / PI);
  vec2 cell = floor(g);
  vec2 f = fract(g) - 0.5;
  float h = hash21(cell);
  float spot = smoothstep(0.22, 0.10, length(f)) * step(0.55, h);
  vec3 col = hsv2rgb(vec3(fract(h * 5.0 + uTime * 0.05), 0.55, 1.0));
  return col * spot * facing * uDiscoIntensity * 3.0 / (1.0 + 0.04 * dist * dist);
}

vec3 applyFog(vec3 color, vec3 P) {
  if (uFogDensity <= 0.0) return color;
  float d = length(uCameraPos - P);
  float f = 1.0 - exp(-uFogDensity * uFogDensity * d * d);
  return mix(color, uFogColor, clamp(f, 0.0, 1.0));
}
