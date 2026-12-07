// geometry.js — procedural meshes (box, lathe, sphere, plane) and the
// "expand" step that gives every triangle its own 3 vertices so we can attach
// per-triangle attributes (barycentric corners and a random triangle id).
//
// Every builder returns the same shape as parseOBJ():
//   { positions, normals, uvs, indices, hasUVs }

/** Give each triangle its own vertices + add aBary and aTriId attributes. */
export function expandMesh(mesh, seed = 1) {
  const triCount = mesh.indices.length / 3;
  const n = triCount * 3;
  const positions = new Float32Array(n * 3);
  const normals = new Float32Array(n * 3);
  const uvs = new Float32Array(n * 2);
  const bary = new Float32Array(n * 3);
  const triIds = new Float32Array(n);
  let s = seed * 9301 + 49297;
  const rand = () => { s = (s * 16807) % 2147483647; return (s % 100000) / 100000; };

  for (let t = 0; t < triCount; t++) {
    const id = rand();
    for (let c = 0; c < 3; c++) {
      const src = mesh.indices[t * 3 + c];
      const dst = t * 3 + c;
      for (let k = 0; k < 3; k++) {
        positions[dst * 3 + k] = mesh.positions[src * 3 + k];
        normals[dst * 3 + k] = mesh.normals[src * 3 + k];
      }
      uvs[dst * 2] = mesh.uvs[src * 2];
      uvs[dst * 2 + 1] = mesh.uvs[src * 2 + 1];
      bary[dst * 3 + c] = 1;
      triIds[dst] = id;
    }
  }
  return { positions, normals, uvs, bary, triIds, vertexCount: n, hasUVs: mesh.hasUVs };
}

/** Axis-aligned bounding box of a position array. */
export function bounds(positions) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k], positions[i + k]);
      max[k] = Math.max(max[k], positions[i + k]);
    }
  }
  return { min, max };
}

function finish(pos, nor, uv, idx) {
  return {
    positions: new Float32Array(pos),
    normals: new Float32Array(nor),
    uvs: new Float32Array(uv),
    indices: new Uint32Array(idx),
    hasUVs: true,
  };
}

/** Box centered at the origin. uvScale repeats the texture per world unit. */
export function makeBox(w, h, d, uvScale = 1) {
  const pos = [], nor = [], uv = [], idx = [];
  const hx = w / 2, hy = h / 2, hz = d / 2;
  // each face: normal, u axis, v axis, size along u, size along v
  const faces = [
    [[0, 0, 1], [1, 0, 0], [0, 1, 0], w, h, hz],
    [[0, 0, -1], [-1, 0, 0], [0, 1, 0], w, h, hz],
    [[1, 0, 0], [0, 0, -1], [0, 1, 0], d, h, hx],
    [[-1, 0, 0], [0, 0, 1], [0, 1, 0], d, h, hx],
    [[0, 1, 0], [1, 0, 0], [0, 0, -1], w, d, hy],
    [[0, -1, 0], [1, 0, 0], [0, 0, 1], w, d, hy],
  ];
  for (const [n, u, v, su, sv, off] of faces) {
    const base = pos.length / 3;
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      pos.push(
        n[0] * off + u[0] * a * su / 2 + v[0] * b * sv / 2,
        n[1] * off + u[1] * a * su / 2 + v[1] * b * sv / 2,
        n[2] * off + u[2] * a * su / 2 + v[2] * b * sv / 2);
      nor.push(...n);
      uv.push((a + 1) / 2 * su * uvScale, (b + 1) / 2 * sv * uvScale);
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  return finish(pos, nor, uv, idx);
}

/** Flat square on the xz plane, uv from 0..1 across the whole square. */
export function makePlane(size) {
  const h = size / 2;
  return finish(
    [-h, 0, h, h, 0, h, h, 0, -h, -h, 0, -h],
    [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0],
    [0, 0, 1, 0, 1, 1, 0, 1],
    [0, 1, 2, 0, 2, 3]);
}

/** Vertical quad facing +z (for the neon sign). */
export function makeQuad(w, h) {
  const x = w / 2, y = h / 2;
  return finish(
    [-x, -y, 0, x, -y, 0, x, y, 0, -x, y, 0],
    [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1],
    [0, 1, 1, 1, 1, 0, 0, 0], // v flipped: canvas images are stored top row first
    [0, 1, 2, 0, 2, 3]);
}

/**
 * Surface of revolution: spin a 2D profile [[radius, y], ...] around the y axis.
 * Used for milk bottles and bar stools. Normals come from the profile's slope.
 */
export function makeLathe(profile, segments = 32) {
  const pos = [], nor = [], uv = [], idx = [];
  const rings = profile.length;
  // profile normals (2D): perpendicular to the segment direction, averaged
  const pn = profile.map((p, i) => {
    const a = profile[Math.max(0, i - 1)];
    const b = profile[Math.min(rings - 1, i + 1)];
    const dr = b[0] - a[0], dy = b[1] - a[1];
    const len = Math.hypot(dr, dy) || 1;
    return [dy / len, -dr / len];
  });
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j <= segments; j++) {
      const t = (j / segments) * Math.PI * 2;
      const c = Math.cos(t), s = Math.sin(t);
      const [r, y] = profile[i];
      pos.push(r * c, y, r * s);
      nor.push(pn[i][0] * c, pn[i][1], pn[i][0] * s);
      uv.push(j / segments, i / (rings - 1));
    }
  }
  const row = segments + 1;
  for (let i = 0; i < rings - 1; i++) {
    for (let j = 0; j < segments; j++) {
      const a = i * row + j, b = a + row;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  return finish(pos, nor, uv, idx);
}

/** UV sphere. */
export function makeSphere(radius, latSegs = 16, lonSegs = 24) {
  const pos = [], nor = [], uv = [], idx = [];
  for (let i = 0; i <= latSegs; i++) {
    const phi = (i / latSegs) * Math.PI;
    for (let j = 0; j <= lonSegs; j++) {
      const th = (j / lonSegs) * Math.PI * 2;
      const n = [Math.sin(phi) * Math.cos(th), Math.cos(phi), Math.sin(phi) * Math.sin(th)];
      pos.push(n[0] * radius, n[1] * radius, n[2] * radius);
      nor.push(...n);
      uv.push(j / lonSegs, 1 - i / latSegs);
    }
  }
  const row = lonSegs + 1;
  for (let i = 0; i < latSegs; i++) {
    for (let j = 0; j < lonSegs; j++) {
      const a = i * row + j, b = a + row;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  return finish(pos, nor, uv, idx);
}

/** A classic milk bottle profile (radius, height), about 0.55 tall. */
export const BOTTLE_PROFILE = [
  [0.0, 0.0], [0.11, 0.0], [0.13, 0.02], [0.13, 0.28], [0.12, 0.33],
  [0.08, 0.40], [0.055, 0.44], [0.055, 0.50], [0.065, 0.51], [0.065, 0.55], [0.0, 0.55],
];

/** Bar stool: seat on a thin pole on a round foot. */
export const STOOL_PROFILE = [
  [0.0, 0.0], [0.22, 0.0], [0.22, 0.04], [0.05, 0.06], [0.04, 0.70],
  [0.2, 0.72], [0.22, 0.78], [0.18, 0.82], [0.0, 0.83],
];
