#version 300 es
// main.vert — shared by EVERY fragment shader in the project.
// Transforms each vertex to clip space and hands the fragment shader the
// world-space position/normal it needs for lighting, plus two extra attributes
// that make the Level 3 effects possible:
//   aBary  — barycentric corner (1,0,0), (0,1,0) or (0,0,1) of this vertex in its triangle
//   aTriId — a random number in [0,1) shared by the 3 vertices of a triangle

layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aTexCoord;
layout(location = 3) in vec3 aBary;
layout(location = 4) in float aTriId;

uniform mat4 uModel;
uniform mat4 uView;
uniform mat4 uProjection;
uniform mat3 uNormalMatrix;
uniform float uTime;
uniform float uJiggle;   // > 0 makes the surface wobble along its normals (the "drop")

out vec2 vTexCoord;
out vec3 vWorldNormal;
out vec3 vWorldPosition;
out vec3 vObjPos;        // object-space position: stays glued to the model as it moves
out vec3 vBary;
out float vTriId;

void main() {
  vec3 p = aPosition;
  if (uJiggle > 0.0) {
    p += aNormal * uJiggle * sin(uTime * 14.0 + aPosition.y * 9.0 + aPosition.x * 5.0);
  }
  vec4 worldPosition = uModel * vec4(p, 1.0);

  vTexCoord = aTexCoord;
  vWorldNormal = uNormalMatrix * aNormal;
  vWorldPosition = worldPosition.xyz;
  vObjPos = aPosition;
  vBary = aBary;
  vTriId = aTriId;

  gl_Position = uProjection * uView * worldPosition;
}
