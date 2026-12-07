"""Generates the procedural textures used by Cow Rave (run once: python3 tools/make_textures.py).

Every texture is made from math (value noise + sine patterns), so there are no
image-licensing questions. All outputs are 512x512 PNGs that tile (wrap) cleanly.
"""
import numpy as np
from PIL import Image
import os

N = 512
OUT = os.path.join(os.path.dirname(__file__), '..', 'textures')
rng = np.random.default_rng(7)


def tileable_noise(cells, seed):
    """Smooth value noise that wraps at the edges, values in [0,1]."""
    r = np.random.default_rng(seed)
    grid = r.random((cells, cells))
    t = np.arange(N) / N * cells
    i0 = np.floor(t).astype(int)
    f = t - i0
    f = f * f * (3 - 2 * f)
    i1 = (i0 + 1) % cells
    i0 %= cells
    a = grid[np.ix_(i0, i0)]
    b = grid[np.ix_(i0, i1)]
    c = grid[np.ix_(i1, i0)]
    d = grid[np.ix_(i1, i1)]
    fx = f[None, :]
    fy = f[:, None]
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy


def fbm(seed, octaves=5, base=4):
    total = np.zeros((N, N))
    amp, norm = 1.0, 0.0
    for o in range(octaves):
        total += amp * tileable_noise(base * 2 ** o, seed + o)
        norm += amp
        amp *= 0.5
    return total / norm


def save(name, rgb):
    img = np.clip(rgb * 255, 0, 255).astype(np.uint8)
    Image.fromarray(img, 'RGB').save(os.path.join(OUT, name))
    print('wrote', name)


def lerp(a, b, t):
    a, b = np.array(a, float), np.array(b, float)
    return a + (b - a) * t[..., None]


xs = np.arange(N) / N
X, Y = np.meshgrid(xs, xs)

# Holstein cow print: black blobs on white
n = fbm(11, 4, 3)
blobs = (n > 0.56).astype(float)
edge = np.clip((n - 0.54) / 0.04, 0, 1)
save('cowprint.png', lerp([0.96, 0.95, 0.92], [0.06, 0.05, 0.05], edge))

# Marble: white with grey veins
n = fbm(21, 6, 4)
veins = np.abs(np.sin((X * 2 + n * 3.0) * np.pi * 2))
veins = veins ** 0.25
save('marble.png', lerp([0.35, 0.36, 0.42], [0.95, 0.94, 0.92], veins))

# Dark wood planks for the bar
n = fbm(31, 5, 4)
plank = np.floor(Y * 4)
rings = np.sin((X * 18 + n * 6 + plank * 3.7) * np.pi) * 0.5 + 0.5
gap = (np.abs((Y * 4) % 1 - 0.0) < 0.02) | (np.abs((Y * 4) % 1) > 0.98)
wood = lerp([0.22, 0.11, 0.05], [0.45, 0.25, 0.12], rings ** 1.5)
wood[gap] *= 0.35
save('wood.png', wood)

# Chocolate swirl
n = fbm(41, 5, 3)
swirl = np.sin((X + Y + n * 2.2) * np.pi * 6) * 0.5 + 0.5
save('chocolate.png', lerp([0.17, 0.08, 0.03], [0.55, 0.32, 0.17], swirl ** 2))

# Galaxy: purple nebula + stars
n = fbm(51, 6, 3)
m = fbm(61, 5, 2)
neb = lerp([0.02, 0.0, 0.08], [0.55, 0.12, 0.65], np.clip(n * 1.6 - 0.4, 0, 1))
neb += lerp([0, 0, 0], [0.05, 0.35, 0.55], np.clip(m * 1.8 - 0.8, 0, 1))
stars = (rng.random((N, N)) > 0.9975).astype(float)
neb += stars[..., None] * 0.9
save('galaxy.png', neb)

# Strawberry milk swirl (pink + cream)
n = fbm(71, 5, 3)
s = np.sin((X * 3 - Y * 2 + n * 2.5) * np.pi * 4) * 0.5 + 0.5
save('strawberry.png', lerp([0.95, 0.45, 0.62], [1.0, 0.86, 0.9], s))
