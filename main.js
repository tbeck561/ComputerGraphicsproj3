// main.js — Cow Rave at the Milk Bar.
//
//   Level 1  Blinn-Phong lighting (ambient + directional + 2 point + spot) and textures
//   Level 2  Full UI for lights, material and two-texture blending
//   Level 3  Six alternative fragment shaders, swapped with gl.useProgram
//   Level 4  The cow rave: a timed light show synced to live-synthesized music,
//            with clickable milk bottles that change the dancers' shader.
//
// Read top to bottom: settings & state, startup, GPU helpers, the two scenes
// (studio for Levels 1-3, club for Level 4), then the UI.

import { parseOBJ } from './obj-loader.js';
import {
  loadText, loadImage, showError, getWebGL2Context, resizeCanvasToDisplaySize,
  createProgram, createAttributeBuffer, createTexture, OrbitCamera,
} from './helpers.js';
import {
  expandMesh, bounds, makeBox, makePlane, makeQuad, makeLathe, makeSphere,
  BOTTLE_PROFILE, STOOL_PROFILE,
} from './geometry.js';
import { RaveAudio, BPM, sectionOfBeat } from './audio.js';
import * as ui from './ui.js';

const { mat3, mat4, vec3, vec4 } = glMatrix;
const rgb = ui.hexToRgb;

// =============================================================================
// Settings
// =============================================================================

const MODELS = {
  spot:   { obj: 'models/spot.obj',   texture: 'spot' },
  teapot: { obj: 'models/teapot.obj', texture: 'cowprint' }, // Level 1: swapped the bricks for cow print
};

const TEXTURES = {
  spot: 'models/spot_texture.png',
  cowprint: 'textures/cowprint.png',
  bricks: 'models/bricks.png',
  marble: 'textures/marble.png',
  wood: 'textures/wood.png',
  chocolate: 'textures/chocolate.png',
  galaxy: 'textures/galaxy.png',
  strawberry: 'textures/strawberry.png',
};
const TEXTURE_OPTIONS = [
  ['spot', 'Spot (original)'], ['cowprint', 'Cow print'], ['bricks', 'Bricks'], ['marble', 'Marble'],
  ['wood', 'Wood'], ['chocolate', 'Chocolate'], ['galaxy', 'Galaxy'], ['strawberry', 'Strawberry'],
];

const SHADERS = ['phong', 'toon', 'hologram', 'dissolve', 'split', 'blackcolor', 'wireframe', 'floor'];
const EFFECT_OPTIONS = [
  ['toon', 'Toon / cel shading'], ['hologram', 'Hologram (Fresnel glow)'], ['dissolve', 'Dissolve between textures'],
  ['split', 'Split personality (2 light groups)'], ['blackcolor', 'Paint the shadows'], ['wireframe', 'Neon wireframe'],
];

const ATTRIB = { position: 0, normal: 1, texCoord: 2, bary: 3, triId: 4 };
const FIELD_OF_VIEW = (45 * Math.PI) / 180;
const SECONDS_PER_BEAT = 60 / BPM;
const MILK_BEATS = 16;

// The four milks on the bar. Each one swaps the dancers to a different shader.
const MILKS = [
  { id: 'whole', name: 'Whole Milk', emoji: '🥛', color: [0.95, 0.95, 0.92], shader: 'hologram' },
  { id: 'choc', name: 'Chocolate Milk', emoji: '🍫', color: [0.42, 0.22, 0.1], shader: 'dissolve' },
  { id: 'straw', name: 'Strawberry Milk', emoji: '🍓', color: [1.0, 0.45, 0.65], shader: 'toon' },
  { id: 'mystery', name: 'Mystery Milk', emoji: '🌈', color: [0.5, 0.3, 1.0], shader: 'split' },
];

// Light color palettes for the club, by section or by milk.
const PALETTES = {
  warm: ['#ff8a3d', '#ff4fa3', '#ffd84f', '#ff3d6e'],
  build: ['#ff4fa3', '#8a4fff', '#3ff8ff', '#ffd84f'],
  drop: ['#ff2d6f', '#2de1ff', '#a6ff2d', '#ff2df2', '#ffd84f', '#4f6bff'],
  breakdown: ['#2d5bff', '#6f2dff', '#2de1ff', '#4f8aff'],
  whole: ['#e8f7ff', '#9fdcff', '#ffffff', '#b8c8ff'],
  choc: ['#ff9b3d', '#c8642d', '#ffd08a', '#ff7a1a'],
  straw: ['#ff4fa3', '#ff2df2', '#ff9ccf', '#ff2d6f'],
  mystery: ['#ff2d2d', '#ffd82d', '#2dff6f', '#2d9bff', '#b82dff'],
};

// =============================================================================
// State (everything the UI can change)
// =============================================================================

const state = {
  level: 1,
  model: 'spot',
  editLight: 'p0',  // which light the Level 2 panel is editing
  // Positions: az = angle around the model (degrees), y = height, r = distance from the center.
  lights: {
    ambient: { on: true, color: '#ffffff', intensity: 0.18 },
    dir: { on: true, color: '#fff1dc', intensity: 0.55, az: 35, y: 45 }, // y = elevation in degrees
    points: [
      { on: true, color: '#ff4fa3', intensity: 1.3, az: 49, y: 1.0, r: 2.1, orbit: true },
      { on: true, color: '#3fb8ff', intensity: 1.1, az: -65, y: 0.4, r: 1.9, orbit: false },
    ],
    spot: { on: true, color: '#ffffff', intensity: 2.2, az: 0, y: 2.6, r: 0.6, angle: 18, softness: 6 },
    atten: 0.25,
  },
  material: { ka: 1.0, kd: 0.9, ks: 0.6, shininess: 48 },
  surface: { texA: 'spot', texB: 'galaxy', blend: 0 },
  effect: 'toon',
  fx: {
    toon: { bands: 4, outline: 0.22, outlineColor: '#120018', tint: '#ffffff' },
    hologram: { color: '#3ff8ff', rimPower: 2.2, scanDensity: 12, flicker: 0.6 },
    dissolve: { threshold: 0.5, animate: true, edgeWidth: 0.04, edgeColor: '#ff7a1a', noiseScale: 3, texB: 'galaxy' },
    split: { mode: 1, ratio: 0.5, colorA: '#ff2d6f', colorB: '#2de1ff', azA: -70, azB: 70, scramble: 0 },
    blackcolor: { threshold: 0.28, color: '#39ff14', hueCycle: false, softness: 0.05 },
    wireframe: { width: 1.3, color: '#ff3cf2', fill: 0.3, pulse: true },
  },
  rave: { strobe: true, autoCam: true, autoDJ: true, labels: true, volume: 0.7, blacklight: false },
};

// =============================================================================
// Globals
// =============================================================================
let gl, camera, canvas;
const programs = {};
const textures = {};
const meshes = {};
const modelInfo = {};      // per OBJ model: { mesh, bounds }
const audio = new RaveAudio();
const projection = mat4.create();
const view = mat4.create();
const cameraPos = vec3.create();
let startDismissed = false; // the "Start the party" overlay was answered
const CAMERA_HINT = 'Drag: orbit · Right-drag: pan · Wheel: zoom · <kbd>R</kbd> reset · <kbd>H</kbd> hide panel';
const LEVEL_HINTS = {
  1: `Turn lights on/off in the panel · ${CAMERA_HINT}`,
  2: `Pick a light to edit; change material and texture · ${CAMERA_HINT}`,
  3: `Pick a shader and play with its sliders · ${CAMERA_HINT}`,
  4: 'Click a milk bottle or press <kbd>1</kbd>–<kbd>4</kbd> · click a cow · <kbd>Space</kbd> moo drop · <kbd>B</kbd> blacklight · <kbd>C</kbd> auto camera',
};

main().catch(showError);

async function main() {
  canvas = document.getElementById('canvas');
  gl = getWebGL2Context(canvas);
  gl.enable(gl.DEPTH_TEST);

  // --- shaders: one vertex shader, many fragment shaders, all compiled up front ---
  const [vertSrc, lightingSrc, ...fragSrcs] = await Promise.all([
    loadText('shaders/main.vert'),
    loadText('shaders/lighting.glsl'),
    ...SHADERS.map((name) => loadText(`shaders/${name}.frag`)),
  ]);
  SHADERS.forEach((name, i) => {
    const fragSrc = fragSrcs[i].replace('//#include lighting', lightingSrc);
    programs[name] = makeProgramInfo(createProgram(gl, vertSrc, fragSrc));
  });

  // --- textures and models, loaded in parallel ---
  const texNames = Object.keys(TEXTURES);
  const [images, objTexts] = await Promise.all([
    Promise.all(texNames.map((n) => loadImage(TEXTURES[n]))),
    Promise.all(Object.values(MODELS).map((m) => loadText(m.obj))),
  ]);
  texNames.forEach((n, i) => { textures[n] = createTexture(gl, images[i]); });
  textures.neon = createTexture(gl, makeNeonSignCanvas());

  Object.keys(MODELS).forEach((name, i) => {
    const mesh = parseOBJ(objTexts[i]);
    modelInfo[name] = { bounds: bounds(mesh.positions), tris: mesh.indices.length / 3 };
    meshes[name] = uploadMesh(expandMesh(mesh, i + 1));
  });

  // --- procedural props ---
  meshes.box = uploadMesh(expandMesh(makeBox(1, 1, 1, 1)));
  meshes.counter = uploadMesh(expandMesh(makeBox(5.6, 1.0, 0.7, 0.5)));
  meshes.counterTop = uploadMesh(expandMesh(makeBox(6.0, 0.08, 0.95, 0.4)));
  meshes.wall = uploadMesh(expandMesh(makeBox(11, 4.5, 0.1, 0.25)));
  meshes.shelf = uploadMesh(expandMesh(makeBox(5.0, 0.06, 0.35, 0.5)));
  meshes.floor = uploadMesh(expandMesh(makePlane(10)));
  meshes.studioFloor = uploadMesh(expandMesh(makePlane(6)));
  meshes.sign = uploadMesh(expandMesh(makeQuad(3.2, 0.9)));
  meshes.bottle = uploadMesh(expandMesh(makeLathe(BOTTLE_PROFILE, 28)));
  meshes.stool = uploadMesh(expandMesh(makeLathe(STOOL_PROFILE, 24)));
  meshes.sphere = uploadMesh(expandMesh(makeSphere(1, 12, 18)));
  meshes.discoBall = uploadMesh(expandMesh(makeSphere(1, 14, 22)));

  camera = new OrbitCamera(canvas);
  const baseReset = camera.reset.bind(camera);
  camera.reset = () => { baseReset(); applyLevelView(); };

  setupScenePicking();
  setupKeys();
  setupTabs();
  setLevel(1);
  requestAnimationFrame(render);
}

// =============================================================================
// GPU helpers
// =============================================================================

/** Wrap a program with a setter for every active uniform (found automatically). */
function makeProgramInfo(program) {
  const setters = {};
  const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < count; i++) {
    const info = gl.getActiveUniform(program, i);
    const loc = gl.getUniformLocation(program, info.name);
    const name = info.name.replace(/\[0\]$/, '');
    setters[name] = makeSetter(info.type, loc);
  }
  return { program, setters };
}

function makeSetter(type, loc) {
  switch (type) {
    case gl.FLOAT: return (v) => gl.uniform1f(loc, v);
    case gl.FLOAT_VEC2: return (v) => gl.uniform2fv(loc, v);
    case gl.FLOAT_VEC3: return (v) => gl.uniform3fv(loc, v);
    case gl.FLOAT_VEC4: return (v) => gl.uniform4fv(loc, v);
    case gl.FLOAT_MAT3: return (v) => gl.uniformMatrix3fv(loc, false, v);
    case gl.FLOAT_MAT4: return (v) => gl.uniformMatrix4fv(loc, false, v);
    default: return (v) => gl.uniform1i(loc, typeof v === 'boolean' ? (v ? 1 : 0) : v); // int, bool, sampler
  }
}

function setUniforms(p, values) {
  for (const k in values) {
    const s = p.setters[k];
    if (s) s(values[k]);
  }
}

function uploadMesh(m) {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  createAttributeBuffer(gl, ATTRIB.position, m.positions, 3);
  createAttributeBuffer(gl, ATTRIB.normal, m.normals, 3);
  createAttributeBuffer(gl, ATTRIB.texCoord, m.uvs, 2);
  createAttributeBuffer(gl, ATTRIB.bary, m.bary, 3);
  createAttributeBuffer(gl, ATTRIB.triId, m.triIds, 1);
  gl.bindVertexArray(null);
  return { vao, count: m.vertexCount };
}

// Per-frame values (camera, lights...) are sent to each program the first time
// it is used in a frame. Per-object values are reset on every draw so one
// object's settings never leak into the next.
let frameUniforms = {};
const programsReady = new Set();
let currentProgram = null;

function useProgram(name) {
  const p = programs[name];
  if (currentProgram !== p) { gl.useProgram(p.program); currentProgram = p; }
  if (!programsReady.has(name)) { setUniforms(p, frameUniforms); programsReady.add(name); }
  return p;
}

function objectDefaults() {
  const m = state.material;
  return {
    uUnlit: false, uFlat: false, uEmissive: [0, 0, 0], uAlpha: 1, uTint: [1, 1, 1],
    uUseTexture: true, uBaseColor: [1, 1, 1], uTexBlend: 0, uJiggle: 0,
    uKa: m.ka, uKd: m.kd, uKs: m.ks, uShininess: m.shininess,
  };
}

function bindTextures(a, b) {
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, textures[a]);
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, textures[b || a]);
}

const normalMatrix = mat3.create();
function draw(programName, mesh, model, uniforms = {}, texA = 'spot', texB = null) {
  const p = useProgram(programName);
  mat3.normalFromMat4(normalMatrix, model);
  setUniforms(p, objectDefaults());
  setUniforms(p, { uModel: model, uNormalMatrix: normalMatrix, ...uniforms });
  bindTextures(texA, texB);
  gl.bindVertexArray(mesh.vao);
  gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
}

function beginFrame(values) {
  frameUniforms = {
    uView: view, uProjection: projection, uCameraPos: cameraPos, uTexA: 0, uTexB: 1,
    uDiscoIntensity: 0, uFogDensity: 0, uFogColor: [0, 0, 0], uDiscoPos: [0, 0, 0], uDiscoAngle: 0,
    ...values,
  };
  programsReady.clear();
  currentProgram = null;
}

/** Pack light descriptions into the uniform arrays the shaders expect. */
function lightUniforms({ ambient, dirOn, dirToLight, dirColor, points, spot, atten }) {
  const pos = new Float32Array(12), col = new Float32Array(12);
  points.slice(0, 4).forEach((p, i) => { pos.set(p.pos, i * 3); col.set(p.color, i * 3); });
  return {
    uAmbientColor: ambient, uDirOn: dirOn, uDirToLight: dirToLight, uDirColor: dirColor,
    uNumPoint: Math.min(points.length, 4), uPointPos: pos, uPointColor: col, uPointAtten: atten,
    uSpotOn: !!spot, uSpotPos: spot ? spot.pos : [0, 0, 0], uSpotDir: spot ? spot.dir : [0, -1, 0],
    uSpotColor: spot ? spot.color : [0, 0, 0],
    uSpotCosInner: spot ? spot.cosInner : 1, uSpotCosOuter: spot ? spot.cosOuter : 1,
  };
}

const scaleColor = (hex, k) => rgb(hex).map((c) => c * k);
const dirFromAngles = (azDeg, elDeg) => {
  const az = azDeg * Math.PI / 180, el = elDeg * Math.PI / 180;
  return [Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)];
};

// =============================================================================
// Render loop
// =============================================================================
let lastTime = 0;

function render(ms) {
  const t = ms / 1000;
  const dt = Math.min(0.1, t - lastTime);
  lastTime = t;

  resizeCanvasToDisplaySize(gl.canvas);
  gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
  const aspect = gl.canvas.width / gl.canvas.height;
  mat4.perspective(projection, FIELD_OF_VIEW, aspect, 0.05, 100);

  if (state.level === 4) renderClub(t, dt);
  else renderStudio(t);

  requestAnimationFrame(render);
}

// =============================================================================
// Studio scene (Levels 1-3): one model, the lights you control
// =============================================================================

function studioLights(t) {
  const L = state.lights;
  const points = [];
  const markers = [];
  const place = (l, extraDeg = 0) => {
    const a = (l.az + extraDeg) * Math.PI / 180;
    return [l.r * Math.sin(a), l.y, l.r * Math.cos(a)];
  };
  for (const p of L.points) {
    if (!p.on) continue;
    const [x, y, z] = place(p, p.orbit ? t * 45 : 0);   // orbiting lights circle at 45°/s
    points.push({ pos: [x, y, z], color: scaleColor(p.color, p.intensity) });
    markers.push({ pos: [x, y, z], color: rgb(p.color) });
  }
  let spot = null;
  if (L.spot.on) {
    const pos = place(L.spot);
    const dir = vec3.normalize([], vec3.negate([], pos)); // aim at the model's center
    const outer = L.spot.angle * Math.PI / 180;
    const inner = Math.max(0.001, outer - L.spot.softness * Math.PI / 180);
    spot = { pos, dir, color: scaleColor(L.spot.color, L.spot.intensity), cosInner: Math.cos(inner), cosOuter: Math.cos(outer) };
    markers.push({ pos, color: rgb(L.spot.color) });
  }
  return {
    lights: lightUniforms({
      ambient: L.ambient.on ? scaleColor(L.ambient.color, L.ambient.intensity) : [0, 0, 0],
      dirOn: L.dir.on, dirToLight: dirFromAngles(L.dir.az, L.dir.y),
      dirColor: scaleColor(L.dir.color, L.dir.intensity), points, spot, atten: L.atten,
    }),
    markers,
  };
}

function effectUniforms(t) {
  const f = state.fx;
  switch (state.effect) {
    case 'toon': return { uBands: f.toon.bands, uOutline: f.toon.outline, uOutlineColor: rgb(f.toon.outlineColor), uToonTint: rgb(f.toon.tint) };
    case 'hologram': return { uHoloColor: rgb(f.hologram.color), uRimPower: f.hologram.rimPower, uScanDensity: f.hologram.scanDensity, uFlicker: f.hologram.flicker };
    case 'dissolve': {
      const th = f.dissolve.animate ? 0.5 + 0.5 * Math.sin(t * 0.8) : f.dissolve.threshold;
      return { uThreshold: th, uEdgeWidth: f.dissolve.edgeWidth, uEdgeColor: rgb(f.dissolve.edgeColor), uNoiseScale: f.dissolve.noiseScale };
    }
    case 'split': {
      const s = f.split;
      return { uSplitMode: s.mode, uSplitRatio: s.ratio, uColorA: rgb(s.colorA), uColorB: rgb(s.colorB),
               uLightDirA: dirFromAngles(s.azA, 30), uLightDirB: dirFromAngles(s.azB, 30), uScramble: s.scramble };
    }
    case 'blackcolor': return { uDarkThreshold: f.blackcolor.threshold, uReplaceColor: rgb(f.blackcolor.color), uHueCycle: f.blackcolor.hueCycle, uSoftness: f.blackcolor.softness };
    case 'wireframe': return { uLineWidth: f.wireframe.width, uLineColor: rgb(f.wireframe.color), uFillAmount: f.wireframe.fill, uPulse: f.wireframe.pulse };
  }
  return {};
}

function renderStudio(t) {
  gl.clearColor(0.06, 0.05, 0.09, 1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  camera.getViewMatrix(view);
  camera.getPosition(cameraPos);

  const { lights, markers } = studioLights(t);
  beginFrame({ ...lights, uTime: t % 1000 });

  const s = state.surface;
  const surface = { uTexBlend: state.level === 2 ? s.blend : 0 };

  const shader = state.level === 3 ? state.effect : 'phong';
  const texB = shader === 'dissolve' ? state.fx.dissolve.texB : s.texB;
  draw(shader, meshes[state.model], mat4.create(), { ...surface, ...effectUniforms(t) }, s.texA, texB);

  const minY = modelInfo[state.model].bounds.min[1];
  draw('phong', meshes.studioFloor, mat4.fromTranslation([], [0, minY - 0.001, 0]),
    { uUseTexture: false, uBaseColor: [0.32, 0.3, 0.36], uKs: 0.3, uShininess: 24 });
  for (const mk of markers) {             // small glowing balls show where the lights are
    const M = mat4.fromTranslation([], mk.pos);
    mat4.scale(M, M, [0.05, 0.05, 0.05]);
    draw('phong', meshes.sphere, M, { uUnlit: true, uUseTexture: false, uBaseColor: mk.color });
  }
}

// =============================================================================
// Club scene (Level 4): the cow rave
// =============================================================================

const COW_SCALE = 0.62;
const COW_YAW = Math.PI; // Spot's nose points along -z in the file; turn her to face the camera
const DANCER_SPOTS = [
  [-2.7, 0.3], [-1.35, 1.25], [0, 0.2], [1.35, 1.25], [2.7, 0.3], [-1.1, -1.4], [1.1, -1.4],
];
const BAR_Z = -3.4;
const BOTTLE_SCALE = 1.25;
const BOTTLE_Y = 1.08;
const DISCO_POS = [0, 3.4, -0.3];

const club = {
  beat: 0,               // latest beat number from the music (song position)
  tick: 0,               // beats counted since the page opened (never resets)
  beatTime: 0,           // performance time (s) when it started
  energy: 0,
  section: 0,
  milk: null,            // { milk, startBeat }
  lastMilkEndTick: 0,
  mooDropUntil: -1,      // time (s) when the MOO DROP wireframe flash ends
  flash: 0,
  hover: -1,
  lastUserCam: -100,
  cows: DANCER_SPOTS.map(([x, z], i) => ({
    x, z, phase: i % 2, yawOffset: (Math.random() - 0.5) * 0.6,
    jumpStart: -10, jumpDur: 0.4, jumpHeight: 0, flipStart: -10, spinStart: -10, hue: i / 7,
  })),
  bottles: MILKS.map((milk, i) => ({ milk, x: -1.95 + i * 1.3, z: BAR_Z + 0.05, grabTime: -10 })),
};

function now() { return performance.now() / 1000; }

function onBeat(beat) {
  const t = now();
  club.beat = beat;
  club.tick++;
  const tick = club.tick;
  club.beatTime = t;
  club.section = sectionOfBeat(beat);

  // milk wears off after MILK_BEATS beats
  if (club.milk && tick - club.milk.startTick >= MILK_BEATS) {
    club.milk = null;
    club.lastMilkEndTick = tick;
  }
  // the bartender serves something if nobody has ordered for a while
  if (state.rave.autoDJ && !club.milk && tick - club.lastMilkEndTick >= 16 && club.section !== 3) {
    serveMilk(Math.floor(Math.random() * MILKS.length), true);
  }

  const sec = club.section;
  const dur = SECONDS_PER_BEAT * 0.85;
  club.cows.forEach((cow, i) => {
    let h = 0;
    if (sec === 0 && (beat + cow.phase) % 2 === 0) h = 0.22;
    if (sec === 1) h = 0.25 + 0.05 * (beat % 16) * 0.5;   // jumps grow during the build
    if (sec === 2) h = 0.55 + Math.random() * 0.2;
    if (club.milk) h = Math.max(h, 0.3) * 1.15;
    if (t < club.mooDropUntil) h = 1.1;
    if (h > 0) { cow.jumpStart = t; cow.jumpDur = dur; cow.jumpHeight = h; }
    if (sec === 2 && beat % 4 === 0 && Math.random() < 0.35) cow.spinStart = t;
    if (sec === 2) cow.hue = Math.random();
  });
  if (sec === 2 && state.rave.strobe && beat % 2 === 0) club.flash = 1;
}

function serveMilk(index, auto = false) {
  const milk = MILKS[index];
  club.milk = { milk, startTick: club.tick };
  club.bottles[index].grabTime = now();
}

function mooDrop() {
  const t = now();
  club.mooDropUntil = t + SECONDS_PER_BEAT * 3;
  club.flash = 1;
  club.cows.forEach((cow, i) => {
    cow.jumpStart = t; cow.jumpDur = SECONDS_PER_BEAT * 1.6; cow.jumpHeight = 1.3;
    if (i % 2 === 0) cow.flipStart = t;
  });
}

function cowMatrix(cow, t, i) {
  const ta = t - cow.jumpStart;
  let y = 0, sy = 1;
  if (ta < cow.jumpDur) {
    const p = ta / cow.jumpDur;
    y = cow.jumpHeight * 4 * p * (1 - p);
    sy = 1 + 0.18 * cow.jumpHeight * (1 - Math.abs(2 * p - 1));     // stretch in the air
  } else {
    sy = 1 - 0.22 * Math.max(0, 1 - (ta - cow.jumpDur) / 0.14);    // squash on landing
  }
  const sxz = 1 / Math.sqrt(sy);                                     // keep the volume
  let yaw = COW_YAW + cow.yawOffset + Math.sin(t * 1.3 + i) * 0.25;
  let roll = 0;
  if (club.section === 3) roll = Math.sin(t * 2.2 + i) * 0.18;        // breakdown sway
  const ts = t - cow.spinStart;
  if (ts < 0.6) yaw += (ts / 0.6) * Math.PI * 2;
  let pitch = 0;
  const tf = t - cow.flipStart;
  if (tf < 0.8) { pitch = -(tf / 0.8) * Math.PI * 2; y += Math.sin(Math.PI * tf / 0.8) * 0.9; }

  const b = modelInfo.spot.bounds;
  const center = (b.max[1] - b.min[1]) / 2;
  const M = mat4.fromTranslation([], [cow.x, y, cow.z]);
  mat4.rotateY(M, M, yaw);
  mat4.rotateZ(M, M, roll);
  if (pitch) {                               // flip around the cow's middle, not her feet
    mat4.translate(M, M, [0, center * COW_SCALE, 0]);
    mat4.rotateX(M, M, pitch);
    mat4.translate(M, M, [0, -center * COW_SCALE, 0]);
  }
  mat4.scale(M, M, [sxz * COW_SCALE, sy * COW_SCALE, sxz * COW_SCALE]);
  mat4.translate(M, M, [0, -b.min[1], 0]);  // feet on the floor
  return M;
}

function clubLights(t, beatPhase) {
  const sec = club.section;
  const milkId = club.milk ? club.milk.milk.id : null;
  const paletteName = milkId || ['warm', 'build', 'drop', 'breakdown'][sec];
  const palette = PALETTES[paletteName];
  const energy = club.energy;
  const speed = [0.4, 0.8, 1.6, 0.25][sec] * (milkId === 'mystery' ? 2 : 1);
  const pulse = 0.55 + energy * 1.6;
  const breakdown = sec === 3 && !milkId;

  const points = [];
  for (let i = 0; i < 4; i++) {
    const a = t * speed + i * Math.PI / 2;
    const r = 3.2 + Math.sin(t * 0.7 + i) * 0.6;
    const color = palette[(i + club.beat) % palette.length];
    points.push({
      pos: [Math.cos(a) * r, 2.4 + Math.sin(t * 1.1 + i) * 0.5, 0.2 + Math.sin(a) * r * 0.8],
      color: scaleColor(color, (breakdown ? 0.25 : 1.6) * pulse),
    });
  }
  const target = [Math.sin(t * 0.9) * 2.6, 0, 0.2 + Math.cos(t * 0.63) * 1.6];
  const spotPos = [0, 5.2, 2.0];
  const spot = {
    pos: spotPos, dir: vec3.normalize([], vec3.sub([], target, spotPos)),
    color: scaleColor(breakdown ? '#d8e6ff' : palette[club.beat % palette.length], breakdown ? 6 : 3.5),
    cosInner: Math.cos(0.12), cosOuter: Math.cos(0.2),
  };
  const flash = state.rave.strobe ? club.flash : 0;
  const ambientBase = state.rave.blacklight ? [0.05, 0.0, 0.12] : (breakdown ? [0.04, 0.05, 0.12] : [0.12, 0.09, 0.14]);
  return lightUniforms({
    ambient: ambientBase.map((c) => c + flash * 0.9),
    dirOn: !state.rave.blacklight, dirToLight: dirFromAngles(20, 60),
    dirColor: breakdown ? [0.08, 0.1, 0.2] : [0.15, 0.13, 0.2],
    points: state.rave.blacklight ? points.map((p) => ({ ...p, color: p.color.map((c) => c * 0.25) })) : points,
    spot, atten: 0.12,
  });
}

/** The dancers' shader and its parameters right now. */
function dancerLook(t, beatPhase) {
  const beatF = club.tick + beatPhase;
  if (now() < club.mooDropUntil) {
    return { shader: 'wireframe', u: { uLineWidth: 1.6, uLineColor: [0.4, 1, 0.95], uFillAmount: 0.15, uPulse: true } };
  }
  if (state.rave.blacklight) {
    return { shader: 'blackcolor', u: { uDarkThreshold: 0.1, uReplaceColor: [0.6, 0.2, 1], uHueCycle: true, uSoftness: 0.06 } };
  }
  if (!club.milk) return { shader: 'phong', u: {} };
  const k = beatF - club.milk.startTick;
  switch (club.milk.milk.id) {
    case 'whole':
      return { shader: 'hologram', u: { uHoloColor: [0.75, 0.92, 1.0], uRimPower: 1.6, uScanDensity: 9, uFlicker: 0.4 } };
    case 'choc': {
      const th = Math.min(1, k / 4) * Math.min(1, (MILK_BEATS - k) / 3);
      return { shader: 'dissolve', u: { uThreshold: Math.max(0, th), uEdgeWidth: 0.05, uEdgeColor: [1, 0.55, 0.15], uNoiseScale: 3.5 }, texB: 'chocolate' };
    }
    case 'straw':
      return { shader: 'toon', u: { uBands: 3, uOutline: 0.28, uOutlineColor: [0.25, 0, 0.15], uToonTint: [1, 0.62, 0.78] } };
    case 'mystery':
      return { shader: 'split', u: { uSplitMode: 1, uSplitRatio: 0.5, uColorA: [1, 0, 0], uColorB: [0, 0, 1], uLightDirA: [-1, 0.5, 0.5], uLightDirB: [1, 0.5, 0.5], uScramble: 4, uJiggle: 0.025 } };
  }
  return { shader: 'phong', u: {} };
}

function renderClub(t, dt) {
  audio.pollBeats(onBeat);
  club.energy = club.energy * 0.6 + audio.getEnergy() * 0.4;
  const wall = now();
  const beatPhase = Math.min(1, (wall - club.beatTime) / SECONDS_PER_BEAT);
  club.flash *= Math.exp(-dt * 18);

  // auto camera: a slow swing, closer during the drop; pauses while you drag
  if (state.rave.autoCam && wall - club.lastUserCam > 6) {
    const targetDist = club.section === 2 ? 7.2 : 8.8;
    camera.azimuth = Math.sin(t * 0.12) * 0.55;
    camera.elevation += (0.3 + Math.sin(t * 0.21) * 0.08 - camera.elevation) * 0.02;
    camera.distance += (targetDist - camera.distance) * 0.01;
    camera.target[1] += (0.9 - camera.target[1]) * 0.02;
  }

  const bg = state.rave.blacklight ? [0.02, 0, 0.05] : [0.04, 0.02, 0.07];
  const f = state.rave.strobe ? club.flash * 0.35 : 0;
  gl.clearColor(bg[0] + f, bg[1] + f, bg[2] + f, 1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  camera.getViewMatrix(view);
  camera.getPosition(cameraPos);

  const discoOn = [0.25, 0.6, 1.0, 0.9][club.section] * (state.rave.blacklight ? 1.3 : 1);
  beginFrame({
    ...clubLights(t, beatPhase), uTime: t % 1000,
    uDiscoIntensity: discoOn, uDiscoPos: DISCO_POS, uDiscoAngle: t * 0.5,
    uFogColor: bg, uFogDensity: 0.055,
  });

  // --- floor ---
  const pattern = state.rave.blacklight ? 3 : [0, 1, 2, 3][club.section];
  draw('floor', meshes.floor, mat4.fromTranslation([], [0, 0, 0.3]), {
    uTileCount: 10, uBeatPhase: beatPhase, uBeatCount: club.beat, uFloorPattern: pattern, uEnergy: club.energy,
    uKs: 0.9, uShininess: 90, uKd: 0.6,
  });

  // --- the bar ---
  draw('phong', meshes.wall, mat4.fromTranslation([], [0, 2.2, -4.9]), { uKs: 0.1, uTint: [0.55, 0.5, 0.7] }, 'galaxy');
  draw('phong', meshes.counter, mat4.fromTranslation([], [0, 0.5, BAR_Z]), { uKs: 0.35, uShininess: 30 }, 'wood');
  draw('phong', meshes.counterTop, mat4.fromTranslation([], [0, 1.04, BAR_Z + 0.05]), { uKs: 1.0, uShininess: 120 }, 'marble');
  draw('phong', meshes.shelf, mat4.fromTranslation([], [0, 1.85, -4.65]), { uKs: 0.4 }, 'wood');
  const signFlicker = Math.random() < 0.02 ? 0.3 : 1;
  draw('phong', meshes.sign, mat4.fromTranslation([], [0, 2.85, -4.83]), { uUnlit: true, uTint: [signFlicker, signFlicker, signFlicker] }, 'neon');
  for (const x of [-3.2, 3.2]) {
    draw('phong', meshes.stool, mat4.fromTranslation([], [x, 0, BAR_Z + 0.75]), { uUseTexture: false, uBaseColor: [0.85, 0.1, 0.35], uKs: 1, uShininess: 80 });
  }
  // little decorative bottles on the shelf
  for (let i = 0; i < 9; i++) {
    const M = mat4.fromTranslation([], [-2.2 + i * 0.55, 1.88, -4.65]);
    mat4.scale(M, M, [0.6, 0.6, 0.6]);
    const c = MILKS[i % 4].color;
    draw('phong', meshes.bottle, M, { uUseTexture: false, uBaseColor: c, uKs: 1, uShininess: 100 });
  }

  // --- milk bottles you can click ---
  club.bottles.forEach((b, i) => {
    const tg = wall - b.grabTime;
    let y = BOTTLE_Y, spin = t * 0.6 + i, scale = BOTTLE_SCALE;
    if (tg < 1.0) { y += Math.sin(Math.PI * tg) * 0.9; spin += tg * 12; }
    else if (tg < 1.6) { scale *= (tg - 1.0) / 0.6; }                 // a fresh bottle pops back in
    const M = mat4.fromTranslation([], [b.x, y, b.z]);
    mat4.rotateY(M, M, spin);
    mat4.scale(M, M, [scale, scale, scale]);
    const invite = 0.12 + 0.18 * Math.exp(-beatPhase * 4);
    const glow = (club.hover === i ? 0.45 : invite);
    const active = club.milk && club.milk.milk === b.milk;
    let color = b.milk.color;
    if (b.milk.id === 'mystery') color = hsvToRgb((t * 0.3) % 1, 0.7, 1);
    draw('phong', meshes.bottle, M, {
      uUseTexture: false, uBaseColor: color, uKs: 1.2, uShininess: 140,
      uEmissive: color.map((c) => c * (active ? 0.6 : glow)),
    });
  });

  // --- bartender cow (always classic Spot) ---
  {
    const b = modelInfo.spot.bounds;
    const M = mat4.fromTranslation([], [0, 0.2 + Math.abs(Math.sin(t * Math.PI * BPM / 60)) * 0.05, -4.2]);
    mat4.rotateY(M, M, COW_YAW + Math.sin(t * 0.8) * 0.4);
    mat4.rotateX(M, M, -Math.exp(-beatPhase * 6) * 0.15);  // nods on the beat
    mat4.scale(M, M, [0.62, 0.62, 0.62]);
    mat4.translate(M, M, [0, -b.min[1], 0]);
    draw('phong', meshes.spot, M, {}, 'spot');
  }

  // --- disco ball ---
  {
    const M = mat4.fromTranslation([], DISCO_POS);
    mat4.rotateY(M, M, t * 0.5);
    mat4.scale(M, M, [0.42, 0.42, 0.42]);
    draw('phong', meshes.discoBall, M, {
      uFlat: true, uUseTexture: false, uBaseColor: [0.75, 0.75, 0.8], uKs: 2.0, uShininess: 60,
      uEmissive: [0.05 + discoOn * 0.05, 0.05, 0.08],
    });
    const S = mat4.fromTranslation([], [DISCO_POS[0], DISCO_POS[1] + 1.5, DISCO_POS[2]]);
    mat4.scale(S, S, [0.015, 2.6, 0.015]);
    draw('phong', meshes.box, S, { uUseTexture: false, uBaseColor: [0.2, 0.2, 0.2] });
  }

  // --- dancers ---
  const look = dancerLook(t, beatPhase);
  club.cows.forEach((cow, i) => {
    let tint = [1, 1, 1];
    if (club.section === 2 && look.shader === 'phong') tint = hsvToRgb(cow.hue, 0.35, 1.1);
    draw(look.shader, meshes.spot, cowMatrix(cow, t, i), {
      uTint: tint, uJiggle: club.section === 2 ? 0.012 : 0, ...look.u,
    }, 'spot', look.texB || 'spot');
  });

}

function hsvToRgb(h, s, v) {
  const f = (n) => { const k = (n + h * 6) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
  return [f(5), f(3), f(1)];
}

/** "MILK BAR" in neon, drawn on a 2D canvas and used as a texture. */
function makeNeonSignCanvas() {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 288;
  const g = c.getContext('2d');
  g.fillStyle = '#07040c';
  g.fillRect(0, 0, c.width, c.height);
  g.font = 'bold 170px "Arial Black", Impact, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const [blur, color] of [[60, '#ff2d95'], [30, '#ff4fa3'], [10, '#ffc2e0']]) {
    g.shadowBlur = blur; g.shadowColor = color; g.fillStyle = color;
    g.fillText('MILK BAR', c.width / 2, c.height / 2 + 6);
  }
  g.shadowBlur = 0; g.fillStyle = '#fff4fa';
  g.fillText('MILK BAR', c.width / 2, c.height / 2 + 6);
  g.strokeStyle = '#3ff8ff'; g.lineWidth = 8; g.shadowBlur = 25; g.shadowColor = '#3ff8ff';
  g.strokeRect(14, 14, c.width - 28, c.height - 28);
  return c;
}

// =============================================================================
// Clicking things in the club: ray from the camera through the mouse,
// tested against a bounding sphere around each bottle and each dancer.
// =============================================================================

function mouseRay(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  const x = ((clientX - rect.left) / rect.width) * 2 - 1;
  const y = 1 - ((clientY - rect.top) / rect.height) * 2;
  const inv = mat4.invert([], mat4.multiply([], projection, view));
  const near = vec4.transformMat4([], [x, y, -1, 1], inv);
  const far = vec4.transformMat4([], [x, y, 1, 1], inv);
  const o = [near[0] / near[3], near[1] / near[3], near[2] / near[3]];
  const f = [far[0] / far[3], far[1] / far[3], far[2] / far[3]];
  return { origin: o, dir: vec3.normalize([], vec3.sub([], f, o)) };
}

function raySphere(ray, center, r) {
  const oc = vec3.sub([], ray.origin, center);
  const b = vec3.dot(oc, ray.dir);
  const c = vec3.dot(oc, oc) - r * r;
  const disc = b * b - c;
  if (disc < 0) return Infinity;
  const tHit = -b - Math.sqrt(disc);
  return tHit > 0 ? tHit : Infinity;
}

function pick(clientX, clientY) {
  const ray = mouseRay(clientX, clientY);
  let best = { kind: null, index: -1, t: Infinity };
  club.bottles.forEach((b, i) => {
    const d = raySphere(ray, [b.x, BOTTLE_Y + 0.3 * BOTTLE_SCALE, b.z], 0.26 * BOTTLE_SCALE);
    if (d < best.t) best = { kind: 'bottle', index: i, t: d };
  });
  club.cows.forEach((cow, i) => {
    const d = raySphere(ray, [cow.x, 0.45, cow.z], 0.55);
    if (d < best.t) best = { kind: 'cow', index: i, t: d };
  });
  return best;
}

function setupScenePicking() {
  let downX = 0, downY = 0;
  canvas.addEventListener('pointerdown', (e) => {
    downX = e.clientX; downY = e.clientY;
    club.lastUserCam = now();
  });
  canvas.addEventListener('pointerup', (e) => {
    if (state.level !== 4) return;
    if (Math.hypot(e.clientX - downX, e.clientY - downY) > 5) return; // that was a drag
    const hit = pick(e.clientX, e.clientY);
    if (hit.kind === 'bottle') serveMilk(hit.index);
    if (hit.kind === 'cow') {
      const cow = club.cows[hit.index];
      cow.flipStart = now();
    }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (state.level !== 4 || e.buttons) return;
    const hit = pick(e.clientX, e.clientY);
    club.hover = hit.kind === 'bottle' ? hit.index : -1;
    canvas.style.cursor = hit.kind ? 'pointer' : 'grab';
  });
}

// =============================================================================
// Levels, tabs, keys
// =============================================================================

function applyLevelView() {
  if (state.level === 4) {
    camera.target = vec3.fromValues(0, 0.9, -0.8);
    camera.azimuth = 0;
    camera.elevation = 0.3;
    camera.distance = 8.8;
  }
}

function setLevel(level) {
  state.level = level;
  if (level === 4) club.lastMilkEndTick = club.tick; // give the guests a chance to order first
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('active', +b.dataset.level === level));
  canvas.style.cursor = level === 4 ? 'grab' : 'default';
  document.getElementById('hint').innerHTML = LEVEL_HINTS[level];
  const overlay = document.getElementById('start-overlay');
  overlay.style.display = level === 4 && audio.mode === 'silent' && !startDismissed ? 'flex' : 'none';
  camera.reset();
  buildPanel();
}

function setupTabs() {
  document.querySelectorAll('#tabs button').forEach((b) => b.addEventListener('click', () => setLevel(+b.dataset.level)));
  const info = document.getElementById('info');
  document.getElementById('info-btn').addEventListener('click', () => info.classList.add('show'));
  document.getElementById('info-close').addEventListener('click', () => info.classList.remove('show'));
  info.addEventListener('click', (e) => { if (e.target === info) info.classList.remove('show'); });
  document.getElementById('start-party').addEventListener('click', () => {
    audio.startSynth(); audio.setVolume(state.rave.volume);
    startDismissed = true;
    document.getElementById('start-overlay').style.display = 'none';
    buildPanel();
  });
  document.getElementById('toggle-panel').addEventListener('click', togglePanel);
}

function togglePanel() {
  const p = document.getElementById('panel');
  p.classList.toggle('hidden');
  document.getElementById('toggle-panel').style.display = p.classList.contains('hidden') ? 'block' : 'none';
}

function setupKeys() {
  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
    const k = e.key.toLowerCase();
    if (k === 'h') togglePanel();
    if (state.level !== 4) return;
    if (['1', '2', '3', '4'].includes(k)) serveMilk(+k - 1);
    if (k === ' ') { e.preventDefault(); mooDrop(); }
    if (k === 'b') { state.rave.blacklight = !state.rave.blacklight; buildPanel(); }
    if (k === 'c') { state.rave.autoCam = !state.rave.autoCam; buildPanel(); }
  });
}

// =============================================================================
// Control panel (rebuilt when the level changes)
// =============================================================================

function buildPanel() {
  const panel = document.getElementById('panel');
  panel.innerHTML = '';
  ({ 1: panelLevel1, 2: panelLevel2, 3: panelLevel3, 4: panelLevel4 })[state.level](panel);
}

function modelSelect(parent) {
  ui.select(parent, 'Model', state, 'model', [['spot', 'Spot the cow'], ['teapot', 'Utah teapot']], () => {
    state.surface.texA = MODELS[state.model].texture;
    camera.reset();
    buildPanel();
  });
}

function panelLevel1(panel) {
  panel.append(ui.el('h2', {}, 'Light + Texture'));
  modelSelect(panel);
  ui.select(panel, 'Texture', state.surface, 'texA', TEXTURE_OPTIONS);
  const g = ui.group(panel, 'Lights');
  ui.check(g, 'Ambient', state.lights.ambient, 'on');
  ui.check(g, 'Directional (warm sun)', state.lights.dir, 'on');
  ui.check(g, 'Point light (pink, orbiting)', state.lights.points[0], 'on');
  ui.check(g, 'Point light (blue)', state.lights.points[1], 'on');
  ui.check(g, 'Spotlight (white, from above)', state.lights.spot, 'on');
}

const LIGHT_CHOICES = [['dir', 'Directional'], ['p0', 'Point light 1 (pink)'], ['p1', 'Point light 2 (blue)'], ['spot', 'Spotlight']];
const lightById = (id) => ({ dir: state.lights.dir, p0: state.lights.points[0], p1: state.lights.points[1], spot: state.lights.spot })[id];

function panelLevel2(panel) {
  panel.append(ui.el('h2', {}, 'Studio Controls'));
  modelSelect(panel);

  // Lights: pick one, then edit it (turning lights on/off changes how many there are)
  const lg = ui.group(panel, 'Lights');
  ui.slider(lg, 'Ambient', state.lights.ambient, 'intensity', 0, 1, 0.01);
  ui.select(lg, 'Edit light', state, 'editLight', LIGHT_CHOICES, () => buildPanel());
  const L = lightById(state.editLight);
  ui.check(lg, 'On', L, 'on');
  ui.color(lg, 'Color', L, 'color');
  ui.slider(lg, 'Intensity', L, 'intensity', 0, 4, 0.05);
  ui.slider(lg, 'Angle °', L, 'az', -180, 180, 1, () => { L.orbit = false; });
  if (state.editLight === 'dir') ui.slider(lg, 'Elevation °', L, 'y', -90, 90, 1);
  else ui.slider(lg, 'Height', L, 'y', -1, 4, 0.05);
  if (state.editLight === 'spot') ui.slider(lg, 'Cone °', L, 'angle', 3, 60, 1);

  // Material: how shiny vs. matte
  const m = ui.group(panel, 'Material');
  const rows = [
    ui.slider(m, 'Specular', state.material, 'ks', 0, 2, 0.01),
    ui.slider(m, 'Shininess', state.material, 'shininess', 1, 256, 1),
  ];
  const pr = ui.el('div');
  const presets = { Matte: [0.05, 4], Plastic: [0.6, 48], Metal: [1.4, 160] };
  for (const [name, [ks, sh]] of Object.entries(presets)) {
    ui.button(pr, name, () => { Object.assign(state.material, { ks, shininess: sh }); rows.forEach((r) => r.refresh()); });
  }
  m.append(pr);

  // Texture: swap and blend two textures
  const t = ui.group(panel, 'Texture');
  ui.select(t, 'Texture A', state.surface, 'texA', TEXTURE_OPTIONS);
  ui.select(t, 'Texture B', state.surface, 'texB', TEXTURE_OPTIONS);
  ui.slider(t, 'Blend A→B', state.surface, 'blend', 0, 1, 0.01);
}

function panelLevel3(panel) {
  panel.append(ui.el('h2', {}, 'Weird Milk Lab'));
  modelSelect(panel);
  ui.select(panel, 'Shader', state, 'effect', EFFECT_OPTIONS, () => buildPanel());
  const f = state.fx;
  const g = ui.group(panel, 'Parameters');
  switch (state.effect) {
    case 'toon':
      ui.slider(g, 'Bands', f.toon, 'bands', 2, 8, 1);
      ui.slider(g, 'Outline', f.toon, 'outline', 0, 0.6, 0.01);
      break;
    case 'hologram':
      ui.color(g, 'Glow color', f.hologram, 'color');
      ui.slider(g, 'Rim power', f.hologram, 'rimPower', 0.5, 6, 0.1);
      break;
    case 'dissolve':
      ui.select(g, 'Burn into', f.dissolve, 'texB', TEXTURE_OPTIONS);
      ui.slider(g, 'Amount', f.dissolve, 'threshold', 0, 1, 0.01, () => { f.dissolve.animate = false; });
      ui.check(g, 'Animate', f.dissolve, 'animate');
      break;
    case 'split':
      ui.select(g, 'Groups by', f.split, 'mode', [[0, 'Left / right halves'], [1, 'Random triangles'], [2, 'Moving stripes']]);
      ui.color(g, 'Light A', f.split, 'colorA');
      ui.color(g, 'Light B', f.split, 'colorB');
      break;
    case 'blackcolor':
      ui.slider(g, 'Darkness', f.blackcolor, 'threshold', 0, 0.6, 0.01);
      ui.color(g, 'Paint color', f.blackcolor, 'color');
      break;
    case 'wireframe':
      ui.slider(g, 'Line width', f.wireframe, 'width', 0.3, 4, 0.1);
      ui.color(g, 'Line color', f.wireframe, 'color');
      break;
  }
}

function panelLevel4(panel) {
  panel.append(ui.el('h2', {}, 'COW RAVE'));

  const m = ui.group(panel, 'Music');
  if (audio.mode === 'silent') {
    ui.button(m, '▶ Start the party (sound on)', () => { audio.startSynth(); audio.setVolume(state.rave.volume); buildPanel(); }, 'big');
  } else {
    ui.button(m, '■ Stop music', () => { audio.stop(); buildPanel(); });
  }
  ui.slider(m, 'Volume', state.rave, 'volume', 0, 1, 0.01, () => audio.setVolume(state.rave.volume));

  const milks = ui.group(panel, 'Order milk (or click a bottle)');
  const grid = ui.el('div', { class: 'milk-grid' });
  MILKS.forEach((milk, i) => ui.button(grid, `${i + 1} ${milk.emoji} ${milk.name.replace(' Milk', '')}`, () => serveMilk(i)));
  milks.append(grid);
  ui.button(milks, '💥 MOO DROP (Space)', mooDrop);

  const o = ui.group(panel, 'Options');
  ui.check(o, 'Blacklight (B)', state.rave, 'blacklight');
  ui.check(o, 'Strobe flashes', state.rave, 'strobe');
  ui.check(o, 'Auto camera (C)', state.rave, 'autoCam');
}
