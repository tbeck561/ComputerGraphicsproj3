# COW RAVE at the Milk Bar

Project 3: Graphics-BLINK, a festival of light and art. A WebGL2 light, color and texture show
built from the course starter code. No three.js or other graphics frameworks: every effect is a
hand-written GLSL shader.

Spot the cow and her friends throw a rave at the milk bar. Order milk at the bar and the dancers
change their look.

## Running it

Browsers block pages opened as `file://` from loading other files, so serve the folder:

```sh
python3 -m http.server 8000      # then open http://localhost:8000
npm start                        # same thing with Node
```

**Hosting (GitHub Pages):** push this folder to a GitHub repo, then go to Settings → Pages →
"Deploy from a branch" → `main` / root. The site appears at `https://<user>.github.io/<repo>/`.

## The four levels (tabs at the top of the page)

| Level | What it shows |
|-------|---------------|
| 1 · Light + Texture | Blinn-Phong: ambient + directional + 2 point lights + spotlight. Turn each light on/off, swap model and texture (the teapot wears cow print instead of bricks). |
| 2 · Studio Controls | Pick a light and change its color, intensity, position (angle + height) or turn it off; spotlight cone; material specular + shininess with Matte/Plastic/Metal presets; two textures with a blend slider. |
| 3 · Weird Milk Lab | Six alternative fragment shaders, compiled at load and swapped with `gl.useProgram`: Toon, Hologram, Dissolve, Split Personality, Paint the Shadows, Neon Wireframe. Each has a couple of its own controls. |
| 4 · COW RAVE | A timed light show synced to live-synthesized music. Clickable milk bottles change the dancers' shader; clickable cows backflip. |

## Controls

| Input | Action |
|-------|--------|
| Left-drag / right-drag / wheel | Orbit / pan / zoom |
| `R` | Reset the camera |
| `H` | Hide / show the control panel |
| **Level 4:** click a milk bottle or press `1`–`4` | 🥛 Whole = hologram · 🍫 Chocolate = dissolve · 🍓 Strawberry = toon · 🌈 Mystery = split personality |
| Click a dancing cow | She backflips |
| `Space` | MOO DROP: everyone jumps, neon wireframe flash |
| `B` | Blacklight mode (dark spots glow) |
| `C` | Auto camera on/off |

## How it works (graphics concepts)

- **Pipeline:** one vertex shader (`shaders/main.vert`) does model → world → view → clip transforms
  (pinhole perspective camera via `mat4.perspective` + `lookAt`). Normals use the inverse-transpose
  normal matrix so squash-and-stretch scaling doesn't break the lighting.
- **Lighting:** `shaders/lighting.glsl` is shared by every fragment shader. It implements Blinn-Phong:
  ambient, Lambert diffuse `max(N·L, 0)`, and specular `max(N·H, 0)^shininess` with the half vector `H`.
  Point lights and the spotlight use `1/(1 + k·d²)` attenuation; the spotlight cone is a `smoothstep`
  between inner and outer cosines.
- **Extra vertex attributes:** `geometry.js → expandMesh()` gives every triangle its own 3 vertices
  and adds two attributes: barycentric corners `aBary` (used for the wireframe) and a random
  per-triangle id `aTriId` (used to split the model into two independently lit groups).
- **Textures:** two texture units, blended with `mix()`. Dissolve uses 3D value noise in object space.
  The "MILK BAR" sign is a 2D canvas uploaded as a texture.
- **Procedural geometry:** bar, wall and shelf are boxes; bottles and stools are surfaces of revolution
  (lathe); the disco ball uses faceted normals from `dFdx/dFdy`.
- **Disco ball light spots:** a ray from the ball to each fragment is rotated with the ball and mapped
  to a grid of "mirror tiles"; some tiles throw colored spots on everything.
- **Picking:** clicking casts a ray from the camera through the mouse (inverse view-projection) and
  tests it against bounding spheres around bottles and cows.
- **Music:** `audio.js` synthesizes kick, hats, claps, bass and pads with the Web Audio API on a
  look-ahead scheduler. The light show listens for beats and reads bass energy from an `AnalyserNode`.
  The song loops through Warm up → Build → Drop → Breakdown (16 bars), and the lights, floor
  patterns, disco ball and dance moves change with each section.

## Files

| File | What it does |
|------|--------------|
| `index.html` | Page, header, tabs, help dialog, styles |
| `main.js` | Startup, studio scene (Levels 1–3), club scene (Level 4), picking, UI panels |
| `ui.js` | Small helpers that build sliders/checkboxes bound to the state |
| `geometry.js` | Procedural meshes + `expandMesh` (barycentric + triangle id attributes) |
| `audio.js` | Synthesized music and beat clock |
| `shaders/` | `main.vert`, shared `lighting.glsl`, and 8 fragment shaders |
| `textures/` | Procedural textures (made by `tools/make_textures.py`) |
| `obj-loader.js`, `helpers.js`, `lib/` | From the course starter code |

## Credits

- **Spot** (`spot.obj`, `spot_texture.png`): Keenan Crane, public domain, from
  [Keenan's 3D Model Repository](https://www.cs.cmu.edu/~kmcrane/Projects/ModelRepository/).
- **Utah teapot** and **brick texture**: University of Utah CS 4600 materials (Cem Yuksel); Martin Newell's 1975 teapot.
- **Starter code**: course-provided (Project 3 starter).
- **gl-matrix**: Brandon Jones and Colin MacKenzie IV, MIT license.
- Cow-print, marble, wood, chocolate, galaxy and strawberry textures are procedurally generated.
  Music is synthesized live.

## AI use

<!-- EDIT: describe your AI use here, following the course AI guidelines. -->
