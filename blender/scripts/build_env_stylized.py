# Refonte stylisée des décors (kit du donjon + pièces des biomes), dans le même esprit que le mage et les ennemis :
# pierres bombées et irrégulières, bois gauchi, formes organiques, ombrage peint dans les couleurs de sommets.
# Chaque pièce garde son nom, son origine et à peu près sa boîte englobante (contraintes de kit.js / themes.js).
# Utilisation dans Blender (dungeon_kit.blend ouvert) :
#   D = ".../blender/scripts/"
#   exec(open(D + "stylize_lib.py", encoding="utf-8").read())
#   exec(open(D + "build_env_stylized.py", encoding="utf-8").read())
#   build_env()            # tout, ou build_env(['wall_0', 'pillar'])
import bpy, math, random
from mathutils import Vector, Matrix

ENV = {}


def piece(fn):
    ENV[fn.__name__.rstrip('_')] = fn
    return fn


def clamp(x, a=0.0, b=1.0):
    return max(a, min(b, x))


def foot_ao(z0=0.0, h=0.35, lo=0.55):
    """Assombrit le pied des pièces posées au sol."""
    return lambda co: lo + (1 - lo) * clamp((co.z - z0) / h) ** 0.8


def grey(v):
    return (v, v, v)


def warm(v, k=0.06):
    return (v * (1 + k), v, v * (1 - k))


def stone(M, m, c, size, rng, p=0.55, rough=0.12, tint=None, rot=None, u=12, v=8, jitter=2.5):
    """Pierre taillée bombée : superellipsoïde légèrement tournée, teinte un peu variable."""
    M.tint = tint or grey(rng.uniform(0.74, 1.0))
    r = rot or (rotz(rng.uniform(-jitter, jitter)) @ rotx(rng.uniform(-jitter, jitter)) @ roty(rng.uniform(-jitter, jitter)))
    M.blob(m, c, [s / 2 for s in size], rot=r, u=u, v=v, p=p, rough=rough, seed=rng.randint(0, 999))
    M.tint = (1, 1, 1)


def courses(rng, x0, x1, z0, z1, hmin, hmax, wmin, wmax):
    """Appareil de pierres en assises décalées : liste de (cx, cz, w, h)."""
    out = []
    z = z0
    while z < z1 - 0.02:
        h = rng.uniform(hmin, hmax)
        if z1 - (z + h) < hmin * 0.75:
            h = z1 - z
        x = x0
        first = True
        while x < x1 - 0.02:
            w = rng.uniform(wmin, wmax) * (rng.uniform(0.45, 0.9) if first else 1)
            first = False
            if x1 - (x + w) < wmin * 0.6:
                w = x1 - x
            out.append((x + w / 2, z + h / 2, w, h))
            x += w
        z += h
    return out


def plank(M, m, a, b, w, t, rng, tint=None, sag=0.0, up=(0, 0, 1)):
    """Planche/poutre de a à b, largeur w, épaisseur t, légèrement gauchie."""
    a, b = Vector(a), Vector(b)
    d = (b - a)
    L = d.length
    q = d.normalized().to_track_quat('X', 'Z').to_matrix()
    c = (a + b) / 2
    M.tint = tint or warm(rng.uniform(0.72, 1.0))
    bend = rng.uniform(-0.02, 0.02) + sag

    def deform(co):
        k = co.x / (L / 2)
        return Vector((co.x, co.y + bend * (1 - k * k) * 0.5, co.z - sag * (1 - k * k)))
    M.blob(m, c, (L / 2, w / 2, t / 2), rot=q, deform=deform, u=12, v=6, p=0.4, rough=0.05, seed=rng.randint(0, 999))
    M.tint = (1, 1, 1)


def log_(M, m, a, b, r, rng, tint=None, segs=8):
    """Bûche / poteau rond irrégulier."""
    a, b = Vector(a), Vector(b)
    n = 5
    pts, rad = [], []
    side = (b - a).orthogonal().normalized()
    for i in range(n):
        t = i / (n - 1)
        pts.append(a + (b - a) * t + side * math.sin(t * math.pi) * rng.uniform(-0.03, 0.03))
        rad.append(r * (1 + rng.uniform(-0.08, 0.08)) * (0.92 if i in (0, n - 1) else 1))
    M.tint = tint or warm(rng.uniform(0.7, 0.95))
    M.tube(pts, rad, m, segs=segs)
    M.tint = (1, 1, 1)


def sheet(M, m, nx, nz, fn, t, tint=None):
    """Tissu épais : grille (u, v) -> point 3D via fn(u, v), extrudée de t vers +Y, bords fermés."""
    bm = M.bm
    M.tint = tint or (1, 1, 1)
    front = [[bm.verts.new(fn(i / nx, j / nz)) for i in range(nx + 1)] for j in range(nz + 1)]
    back = [[bm.verts.new(Vector(v.co) + Vector((0, t, 0))) for v in row] for row in front]
    faces = []
    for j in range(nz):
        for i in range(nx):
            faces.append(bm.faces.new((front[j][i], front[j][i + 1], front[j + 1][i + 1], front[j + 1][i])))
            faces.append(bm.faces.new((back[j][i], back[j + 1][i], back[j + 1][i + 1], back[j][i + 1])))
    ring = [front[0][i] for i in range(nx + 1)] + [front[j][nx] for j in range(1, nz + 1)] + \
           [front[nz][i] for i in range(nx - 1, -1, -1)] + [front[j][0] for j in range(nz - 1, 0, -1)]
    ringb = [back[0][i] for i in range(nx + 1)] + [back[j][nx] for j in range(1, nz + 1)] + \
            [back[nz][i] for i in range(nx - 1, -1, -1)] + [back[j][0] for j in range(nz - 1, 0, -1)]
    for k in range(len(ring)):
        k2 = (k + 1) % len(ring)
        faces.append(bm.faces.new((ring[k], ringb[k], ringb[k2], ring[k2])))
    M._faces(faces, m)
    M.tint = (1, 1, 1)


def rock_pile(M, m, rng, n, area, rmin, rmax, z0=0.0, rough=0.3, tint=(0.7, 1.0), p=1.2):
    """Tas de cailloux arrondis, rugueux, posés sur z0."""
    for k in range(n):
        r = rng.uniform(rmin, rmax)
        x = rng.uniform(area[0], area[1])
        y = rng.uniform(area[2], area[3])
        M.tint = grey(rng.uniform(*tint))
        M.blob(m, (x, y, z0 + r * 0.45), (r * rng.uniform(0.9, 1.3), r * rng.uniform(0.8, 1.1), r * rng.uniform(0.55, 0.8)),
               rot=rotz(rng.uniform(0, 360)), u=10, v=7, p=p, rough=rough, seed=rng.randint(0, 999))
    M.tint = (1, 1, 1)


def finish(name, M, ao=None):
    M.apply(bpy.data.objects[name], ao=ao)


# ------------------------------------------------------------------ murs et sols du kit
def stone_wall(name, seed, mat='M_Stone', half=0.31, big=False, core_tint=0.34, p=0.6, rough=0.13, h=(0.42, 0.62), w=(0.55, 0.95)):
    rng = random.Random(seed)
    M = Mesh()
    M.tint = grey(core_tint)
    M.blob(mat, (0, 0, 2), (1.0, half - 0.06, 2.0), u=8, v=8, p=0.3)
    if big:
        h, w = (0.55, 0.85), (0.7, 1.2)
    for cx, cz, ww, hh in courses(rng, -1.0, 1.0, 0.0, 4.0, h[0], h[1], w[0], w[1]):
        g = 0.035
        stone(M, mat, (cx + rng.uniform(-0.01, 0.01), rng.uniform(-0.012, 0.012), cz), (ww - g, half * 2 * rng.uniform(0.94, 1.0), hh - g), rng,
              p=p, rough=rough, jitter=1.6)
    return M


@piece
def wall_0():
    finish('wall_0', stone_wall('wall_0', 11), ao=foot_ao(0, 0.9, 0.7))


@piece
def wall_1():
    rng = random.Random(12)
    M = stone_wall('wall_1', 12, big=True)
    # Socle plus large au pied du mur
    for k in range(3):
        stone(M, 'M_Stone', (-0.67 + k * 0.67, 0, 0.16), (0.64, 0.66, 0.34), rng, p=0.7, rough=0.15)
    finish('wall_1', M, ao=foot_ao(0, 0.9, 0.7))


def flagstones(name, seed, cells, mat='M_StoneFloor', depth=0.2, p=0.5, rough=0.07, tint=(0.72, 1.0), base=0.32, glow=None):
    rng = random.Random(seed)
    M = Mesh()
    M.tint = grey(base)
    M.blob(mat, (0, 0, -depth / 2 - 0.02), (1.0, 1.0, depth / 2), u=8, v=6, p=0.3)
    for (x0, y0, x1, y1) in cells:
        g = 0.03
        cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
        hgt = depth * rng.uniform(0.85, 1.0)
        M.tint = grey(rng.uniform(*tint))
        M.blob(mat, (cx, cy, -hgt / 2 + rng.uniform(-0.012, 0.008)), ((x1 - x0 - g) / 2, (y1 - y0 - g) / 2, hgt / 2),
               rot=rotx(rng.uniform(-1.2, 1.2)) @ roty(rng.uniform(-1.2, 1.2)) @ rotz(rng.uniform(-1.5, 1.5)),
               u=12, v=6, p=p, rough=rough, seed=rng.randint(0, 999))
    M.tint = (1, 1, 1)
    return M, rng


@piece
def floor_0():
    M, _ = flagstones('floor_0', 21, [(-1, -1, 0, 0), (0, -1, 1, 0), (-1, 0, 0, 1), (0, 0, 1, 1)], depth=0.19)
    finish('floor_0', M)


@piece
def floor_1():
    M, _ = flagstones('floor_1', 22, [(-1, -1, 0.15, -0.1), (0.15, -1, 1, 0.3), (-1, -0.1, -0.2, 1), (-0.2, -0.1, 0.15, 1), (0.15, 0.3, 1, 1)], depth=0.23)
    finish('floor_1', M)


@piece
def floor_2():
    # Pavés plus petits, irréguliers
    rng = random.Random(23)
    cells = []
    ys = [-1, -0.45, 0.1, 0.55, 1]
    for j in range(4):
        x = -1
        while x < 0.98:
            w = rng.uniform(0.4, 0.7)
            if 1 - (x + w) < 0.3:
                w = 1 - x
            cells.append((x, ys[j], x + w, ys[j + 1]))
            x += w
    M, _ = flagstones('floor_2', 23, cells, depth=0.2, p=0.6, rough=0.1)
    finish('floor_2', M)


@piece
def ceiling():
    rng = random.Random(31)
    M = Mesh()
    M.tint = grey(0.35)
    M.blob('M_Stone', (0, 0, 0.12), (1.3, 1.0, 0.17), u=8, v=6, p=0.3)
    for cx, cy, w, h in courses(rng, -1.3, 1.3, -1.0, 1.0, 0.45, 0.7, 0.6, 1.0):
        stone(M, 'M_Stone', (cx, cy, 0.05), (w - 0.04, h - 0.04, 0.24), rng, p=0.6, jitter=1.5)
    # Poutre de bois sous la voûte
    plank(M, 'M_Wood', (-1.3, 0, -0.3), (1.3, 0, -0.3), 0.36, 0.4, rng, sag=0.03)
    finish('ceiling', M)


@piece
def door_arch():
    rng = random.Random(41)
    M = Mesh()
    D = 0.88
    # Jambages : pierres empilées alternées
    for side in (-1, 1):
        z = 0.02
        k = 0
        while z < 2.45:
            hh = rng.uniform(0.42, 0.58)
            if 2.45 - (z + hh) < 0.3:
                hh = 2.45 - z
            w = 0.6 if k % 2 == 0 else 0.5
            cx = side * (1.5 + w / 2 + (0.0 if k % 2 == 0 else 0.02))
            stone(M, 'M_Stone', (cx, 0, z + hh / 2), (w, D * rng.uniform(0.94, 1.0), hh - 0.03), rng, p=0.65, rough=0.12, jitter=1.5)
            z += hh
            k += 1
    # Voussoirs en arc surbaissé, clé de voûte plus grosse
    n = 9
    ri, ro = 1.5, 2.05
    ki, ko = 1.15, 1.6
    zc = 2.45
    for i in range(n):
        a0 = math.pi * i / n
        a1 = math.pi * (i + 1) / n
        am = (a0 + a1) / 2
        key = i == n // 2
        inner = Vector((math.cos(am) * ri, 0, zc + math.sin(am) * ki))
        outer = Vector((math.cos(am) * ro, 0, zc + math.sin(am) * ko))
        c = (inner + outer) / 2
        rad = (outer - inner)
        L = rad.length * (1.12 if key else 1.0)
        tang = math.pi * ((ri + ro) / 2) / n * 0.97
        q = rad.normalized().to_track_quat('Z', 'Y').to_matrix()
        M.tint = grey(rng.uniform(0.8, 1.0) if not key else 1.0)
        M.blob('M_Stone', c + (rad.normalized() * 0.02 if key else Vector()), (tang / 2 * (1.25 if key else 1), (D if not key else D * 1.08) / 2, L / 2),
               rot=q, u=12, v=8, p=0.65, rough=0.1, seed=rng.randint(0, 999))
    M.tint = (1, 1, 1)
    finish('door_arch', M, ao=foot_ao(0, 0.8, 0.7))


@piece
def pillar():
    rng = random.Random(51)
    M = Mesh()
    nz = lambda th, t: 1 + 0.04 * math.sin(th * 3 + t * 7) + 0.03 * math.sin(th * 7 + 1.3)
    # Socle
    M.tint = grey(0.85)
    M.lathe([(0.46, 0.42), (0.55, 0.36), (0.6, 0.28), (0.6, 0.06), (0.56, 0.0)], 'M_Stone', segs=20, rmod=nz, cap_top=True, cap_bot=True)
    # Fût en tambours bombés
    z = 0.42
    k = 0
    while z < 3.45:
        h = rng.uniform(0.5, 0.66)
        if 3.45 - (z + h) < 0.35:
            h = 3.45 - z
        r = 0.4 - 0.025 * (z / 3.45)
        M.tint = grey(rng.uniform(0.75, 1.0))
        ph = rng.uniform(0, 6)
        mod = lambda th, t, ph=ph: 1 + 0.035 * math.sin(th * 2 + ph) + 0.02 * math.sin(th * 5 + ph * 2)
        M.lathe([(r * 0.9, z + h), (r * 0.99, z + h - 0.05), (r * 1.03, z + h / 2), (r * 0.99, z + 0.05), (r * 0.9, z)], 'M_Stone', segs=18,
                rmod=mod, cap_top=True, cap_bot=True)
        z += h
        k += 1
    # Chapiteau
    M.tint = grey(0.9)
    M.lathe([(0.5, 3.95), (0.6, 3.9), (0.6, 3.74), (0.5, 3.62), (0.4, 3.5), (0.36, 3.45)], 'M_Stone', segs=20, rmod=nz, cap_top=True, cap_bot=True)
    finish('pillar', M, ao=foot_ao(0, 1.2, 0.65))


# ------------------------------------------------------------------ accessoires du kit
def bone(M, a, b, r, m='M_Bone'):
    """Os long : tige légèrement cintrée et deux têtes articulaires doubles."""
    a, b = Vector(a), Vector(b)
    d = (b - a)
    side = d.cross(Vector((0, 0, 1)))
    side = side.normalized() if side.length > 1e-4 else Vector((1, 0, 0))
    M.curve([(*a, r * 0.9), (*(a + d * 0.5 + side * r * 0.4), r * 0.62), (*b, r * 0.9)], m, n=6, segs=7)
    for e, o in ((a, -1), (b, 1)):
        for s in (-1, 1):
            M.blob(m, e + side * s * r * 0.75 + d.normalized() * o * r * 0.3, (r * 1.15,) * 3, u=8, v=6)


def skull(M, c, s=1.0, rot=None, m='M_Bone', eye='C_Void'):
    c = Vector(c)
    R = rot or Matrix.Identity(3)
    M.blob(m, c + R @ Vector((0, 0.01, 0.02)) * s, (0.1 * s, 0.115 * s, 0.1 * s), rot=R, u=12, v=8)
    M.blob(m, c + R @ Vector((0, -0.06, -0.06)) * s, (0.065 * s, 0.05 * s, 0.045 * s), rot=R, u=10, v=6, p=1.4)
    if eye and bpy.data.materials.get(eye):
        for x in (-1, 1):
            M.blob(eye, c + R @ Vector((x * 0.04, -0.09, -0.005)) * s, (0.028 * s, 0.02 * s, 0.03 * s), rot=R, u=8, v=6)


@piece
def altar():
    rng = random.Random(61)
    M = Mesh()
    # Marche et socle évasé
    stone(M, 'M_Stone', (0, 0, 0.1), (1.8, 1.2, 0.22), rng, p=0.5, rough=0.06, tint=grey(0.82))
    M.tint = grey(0.95)
    M.blob('M_Stone', (0, 0, 0.62), (0.68, 0.43, 0.42), u=16, v=10, p=0.55, rough=0.05,
           deform=lambda co: Vector((co.x * (1 - 0.1 * (co.z / 0.42)), co.y * (1 - 0.12 * (co.z / 0.42)), co.z)))
    # Table en surplomb
    stone(M, 'M_Stone', (0, 0, 1.18), (1.7, 1.1, 0.24), rng, p=0.5, rough=0.05, tint=grey(1.0), jitter=0.6)
    # Liseré d'or tout autour de la table
    rect = [(-0.84, -0.54), (0.84, -0.54), (0.84, 0.54), (-0.84, 0.54), (-0.84, -0.54)]
    M.tube([(x, y, 1.1) for x, y in rect], [0.035] * 5, 'M_Gold', segs=6, cap=False)
    # Médaillon d'or sur la face avant
    M.torus('M_Gold', (0, -0.43, 0.66), 0.16, 0.03, rot=rotx(90), segs=20, minor=6)
    M.blob('M_Gold', (0, -0.44, 0.66), (0.09, 0.025, 0.09), u=12, v=6)
    # Cierges d'os aux coins, crâne au centre arrière
    for x in (-0.66, 0.66):
        M.lathe([(0.0, 1.5), (0.04, 1.49), (0.05, 1.44), (0.055, 1.31), (0.07, 1.3)], 'M_Bone', segs=10, cap_bot=True, center=(x, 0.36, 0))
    skull(M, (0.0, 0.36, 1.4), 0.9, rot=rotz(rng.uniform(-10, 10)), eye=None)
    bone(M, (-0.45, 0.25, 1.33), (-0.1, 0.4, 1.32), 0.025)
    finish('altar', M, ao=foot_ao(0, 0.5, 0.6))


@piece
def banner():
    M = Mesh()
    # Hampe de bois horizontale, embouts dorés
    M.tint = warm(0.85)
    M.curve([(-0.47, 0.085, -0.02, 0.028), (0, 0.085, -0.01, 0.03), (0.47, 0.085, -0.02, 0.028)], 'M_Wood', n=8, segs=8)
    M.tint = (1, 1, 1)
    for x in (-0.48, 0.48):
        M.blob('M_Gold', (x, 0.085, -0.02), (0.035, 0.035, 0.035), u=10, v=6)

    # Étoffe ondulée, pointe en bas
    def fn(u, v):
        x = (u - 0.5) * 0.86
        z = -0.06 - v * 1.6
        if v > 0.85:
            k = (v - 0.85) / 0.15
            z -= k * 0.16 * (1 - abs(u - 0.5) * 2)
        y = 0.07 - 0.012 * math.sin(u * math.pi * 3 + v * 2) * (0.3 + v)
        return Vector((x, y, z))
    sheet(M, 'M_Cloth', 8, 10, fn, 0.022)
    # Blason doré
    M.torus('M_Gold', (0, 0.05, -0.7), 0.17, 0.022, rot=rotx(90), segs=20, minor=6)
    M.blob('M_Gold', (0, 0.05, -0.69), (0.07, 0.012, 0.13), rot=Matrix.Identity(3), u=8, v=6, p=0.55)
    finish('banner', M)


@piece
def barrel():
    M = Mesh()
    staves = lambda th, t: 1 - 0.035 * max(0, math.cos(th * 18)) ** 12
    prof = [(0.32, 0.9), (0.355, 0.8), (0.385, 0.62), (0.395, 0.45), (0.385, 0.28), (0.355, 0.1), (0.32, 0.0)]
    M.tint = warm(0.92)
    M.lathe(prof, 'M_Wood', segs=36, rmod=staves, cap_bot=True)
    # Couvercle enfoncé
    M.tint = warm(0.62)
    M.lathe([(0.0, 0.86), (0.3, 0.86), (0.32, 0.9)], 'M_Wood', segs=36)
    M.tint = (1, 1, 1)
    for z, r in ((0.13, 0.365), (0.3, 0.392), (0.6, 0.392), (0.77, 0.365)):
        M.torus('M_Metal', (0, 0, z), r + 0.008, 0.018, segs=32, minor=5)
    finish('barrel', M, ao=foot_ao(0, 0.3, 0.6))


@piece
def bones():
    M = Mesh()
    def rag(u, v):
        return Vector((-0.3 + u * 0.55, -0.45 + v * 0.55, 0.004 + 0.02 * (0.5 + 0.5 * math.sin(u * 7) * math.sin(v * 5))))
    sheet(M, 'M_Cloth', 6, 6, rag, 0.0001)
    skull(M, (0.18, -0.12, 0.1), 0.95, rot=rotz(-25) @ rotx(-10), eye=None)
    bone(M, (-0.32, -0.3, 0.05), (0.1, -0.5, 0.04), 0.03)
    bone(M, (-0.2, 0.35, 0.05), (0.38, 0.15, 0.06), 0.032)
    bone(M, (-0.3, 0.05, 0.09), (0.05, 0.25, 0.12), 0.026)
    for k in range(3):
        y = 0.0 + k * 0.08
        M.curve([(-0.15, y, 0.04, 0.014), (-0.05, y - 0.04, 0.12, 0.016), (0.08, y - 0.02, 0.13, 0.016), (0.15, y + 0.03, 0.05, 0.013)], 'M_Bone', n=8, segs=6)
    finish('bones', M, ao=foot_ao(0, 0.15, 0.6))


@piece
def campfire():
    rng = random.Random(91)
    M = Mesh()
    n = 10
    for k in range(n):
        a = TAU * k / n + rng.uniform(-0.1, 0.1)
        r = rng.uniform(0.13, 0.17)
        M.tint = grey(rng.uniform(0.7, 1.0))
        M.blob('M_Stone', (math.cos(a) * 0.62, math.sin(a) * 0.62, r * 0.35), (r * 1.2, r, r * 0.75), rot=rotz(math.degrees(a)),
               u=10, v=7, p=1.3, rough=0.25, seed=k)
    M.tint = (1, 1, 1)
    M.blob('M_Ember', (0, 0, 0.0), (0.42, 0.42, 0.06), u=14, v=6, rough=0.25, seed=3)
    for k in range(6):
        a = rng.uniform(0, TAU)
        d = rng.uniform(0.05, 0.3)
        M.blob('M_Ember', (math.cos(a) * d, math.sin(a) * d, 0.05), (0.06, 0.05, 0.04), u=8, v=5, rough=0.3, seed=k)
    for k in range(5):
        a = TAU * k / 5 + 0.3
        base = (math.cos(a) * 0.44, math.sin(a) * 0.44, 0.04)
        top = (math.cos(a + 0.4) * 0.05, math.sin(a + 0.4) * 0.05, 0.42)
        log_(M, 'M_Wood', base, top, 0.055, rng)
        M.blob('M_Ember', tuple(Vector(top) + (Vector(base) - Vector(top)) * 0.15), (0.05, 0.05, 0.035), u=8, v=5)
    log_(M, 'M_Wood', (-0.3, -0.42, 0.06), (0.28, -0.36, 0.06), 0.06, rng)
    finish('campfire', M, ao=foot_ao(-0.06, 0.25, 0.6))


@piece
def chest_body():
    rng = random.Random(101)
    M = Mesh()
    for k, (z, h) in enumerate(((0.12, 0.24), (0.36, 0.24), (0.59, 0.22))):
        M.tint = warm(rng.uniform(0.75, 0.95))
        M.blob('M_Wood', (0, 0, z), (0.62, 0.43, h / 2 + 0.005), u=16, v=6, p=0.45, rough=0.03, seed=k)
    M.tint = warm(0.55)
    M.blob('M_Wood', (0, 0, 0.69), (0.6, 0.41, 0.03), u=12, v=4, p=0.4)
    M.tint = (1, 1, 1)
    for x in (-0.62, 0.62):
        for y in (-0.43, 0.43):
            M.blob('M_Metal', (x, y, 0.36), (0.055, 0.055, 0.37), u=8, v=6, p=0.5)
    for x in (-0.36, 0.36):
        M.blob('M_Metal', (x, 0, 0.36), (0.045, 0.45, 0.37), u=8, v=6, p=0.35)
    M.blob('M_Gold', (0, -0.45, 0.58), (0.09, 0.03, 0.11), u=10, v=6, p=0.6)
    M.tint = grey(0.2)
    M.blob('M_Metal', (0, -0.475, 0.57), (0.018, 0.012, 0.035), u=6, v=4)
    M.tint = (1, 1, 1)
    finish('chest_body', M, ao=foot_ao(0, 0.3, 0.6))


@piece
def chest_lid():
    M = Mesh()
    cy = -0.43
    flat = lambda co: Vector((co.x, co.y, max(co.z, 0.0)))
    M.tint = warm(0.9)
    M.blob('M_Wood', (0, cy, 0), (0.645, 0.45, 0.42), u=20, v=12, p=1.1, deform=flat, rough=0.02)
    M.tint = (1, 1, 1)
    for x in (-0.6, -0.36, 0.36, 0.6):
        pts = [(x, cy - math.cos(a) * 0.455, math.sin(a) * 0.425 + 0.005) for a in [math.pi * i / 10 for i in range(11)]]
        M.tube(pts, [0.03] * len(pts), 'M_Metal', segs=6, flat=0.6)
    M.blob('M_Metal', (0, -0.9, 0.05), (0.07, 0.025, 0.09), u=8, v=6, p=0.6)
    finish('chest_lid', M)


@piece
def crate():
    rng = random.Random(111)
    M = Mesh()
    M.tint = warm(0.6)
    M.blob('M_Wood', (0, 0, 0.4), (0.39, 0.4, 0.38), u=10, v=8, p=0.3)
    W, Dp, H = 0.43, 0.44, 0.8
    for x in (-W + 0.05, W - 0.05):
        for y in (-Dp + 0.05, Dp - 0.05):
            plank(M, 'M_Wood', (x, y, 0.0), (x, y, H), 0.1, 0.1, rng)
    for face in range(4):
        R = rotz(90 * face)
        ext = Dp if face % 2 == 0 else W
        span = W if face % 2 == 0 else Dp
        P = lambda x, z, R=R, ext=ext: tuple(R @ Vector((x, -ext + 0.02, z)))
        plank(M, 'M_Wood', P(-span + 0.08, 0.06), P(span - 0.08, 0.06), 0.1, 0.05, rng)
        plank(M, 'M_Wood', P(-span + 0.08, H - 0.06), P(span - 0.08, H - 0.06), 0.1, 0.05, rng)
        plank(M, 'M_Wood', P(-span + 0.1, 0.12), P(span - 0.1, H - 0.12), 0.1, 0.045, rng)
    for k in range(3):
        y = -0.28 + k * 0.28
        plank(M, 'M_Wood', (-W + 0.02, y, H - 0.02), (W - 0.02, y, H - 0.02), 0.26, 0.05, rng)
    finish('crate', M, ao=foot_ao(0, 0.3, 0.6))


@piece
def gem():
    M = Mesh()
    M.crystal('M_Gem', (0, 0, -0.05), (0, 0, 0.45), 0.2, sides=6)
    M.crystal('M_Gem', (0, 0, 0.05), (0, 0, -0.45), 0.2, sides=6)
    finish('gem', M)


@piece
def rubble():
    rng = random.Random(121)
    M = Mesh()
    rock_pile(M, 'M_Stone', rng, 5, (-0.45, 0.35, -0.35, 0.4), 0.14, 0.24, z0=-0.06, rough=0.22, p=0.9)
    rock_pile(M, 'M_Stone', rng, 8, (-0.6, 0.5, -0.45, 0.5), 0.05, 0.1, z0=-0.06, rough=0.3)
    stone(M, 'M_Stone', (0.15, 0.05, 0.12), (0.42, 0.3, 0.26), rng, p=0.6, rough=0.15, rot=rotz(25) @ roty(12))
    finish('rubble', M, ao=foot_ao(-0.08, 0.2, 0.6))


@piece
def torch():
    rng = random.Random(131)
    M = Mesh()
    # Platine murale et bras forgé
    M.blob('M_Metal', (0, 0.02, 0.0), (0.085, 0.02, 0.14), u=10, v=6, p=0.6)
    M.curve([(0, 0.02, -0.08, 0.018), (0, 0.18, -0.06, 0.02), (0, 0.33, 0.04, 0.018)], 'M_Metal', n=8, segs=6)
    M.torus('M_Metal', (0, 0.36, 0.08), 0.048, 0.014, segs=14, minor=5)
    M.torus('M_Metal', (0, 0.36, 0.3), 0.044, 0.012, segs=14, minor=5)
    # Manche de bois légèrement noueux
    M.tint = warm(0.85)
    M.curve([(0, 0.365, -0.02, 0.026), (0.004, 0.36, 0.2, 0.032), (-0.004, 0.36, 0.44, 0.036)], 'M_Wood', n=8, segs=8)
    # Tête de chiffon enroulé
    M.tint = (1, 1, 1)
    for k, z in enumerate((0.45, 0.5, 0.54)):
        M.blob('M_Cloth', (0, 0.36, z), (0.058 - k * 0.006, 0.058 - k * 0.006, 0.035), rot=rotx(rng.uniform(-8, 8)), u=10, v=6, rough=0.15, seed=k)
    finish('torch', M)


# ------------------------------------------------------------------ pièces des biomes (themes.glb)
def candle(M, x, y, h, r, rng, wax='M_Wax', flame='M_CandleFlame', z0=0.0):
    """Bougie aux coulures irrégulières, mèche et flamme en goutte."""
    ph = rng.uniform(0, 6)
    drip = lambda th, t: 1 + (0.12 * max(0, math.sin(th * 3 + ph)) ** 6) * t
    zm = lambda th, t: (-0.012 * max(0, math.sin(th * 4 + ph))) if t < 0.2 else 0
    M.tint = warm(rng.uniform(0.85, 1.0), 0.03)
    M.lathe([(0.0, z0 + h), (r * 0.8, z0 + h - 0.004), (r, z0 + h - 0.02), (r * 1.02, z0 + h * 0.5), (r * 1.08, z0 + 0.02), (r * 1.25, z0)],
            wax, segs=14, rmod=drip, zmod=zm, center=(x, y, 0), cap_bot=True)
    M.tint = (1, 1, 1)
    M.lathe([(0.0, z0 + h + 0.07), (r * 0.25, z0 + h + 0.045), (r * 0.42, z0 + h + 0.02), (r * 0.25, z0 + h + 0.004), (0.0, z0 + h)],
            flame, segs=10, center=(x, y, 0))


@piece
def bedroll():
    rng = random.Random(201)
    M = Mesh()
    # Couverture étalée, bords qui ondulent
    def mat_(u, v):
        x = -0.33 + u * 0.68
        y = -0.6 + v * 1.4
        z = 0.03 + 0.02 * math.sin(u * 6 + v * 3) + 0.06 * math.exp(-((u - 0.5) ** 2) * 9) * (1 - v)
        return Vector((x, y, z))
    M.tint = (1, 1, 1)
    M.blob('M_Fabric', (0.01, 0.1, 0.035), (0.34, 0.72, 0.04), u=14, v=6, p=0.6, rough=0.05)
    sheet(M, 'M_Cloth', 8, 10, lambda u, v: mat_(u, v) + Vector((0, 0, 0.03)), 0.001)
    # Rouleau au pied, oreiller à la tête
    M.tint = warm(0.9)
    M.tube([(-0.32, -0.74, 0.12), (0.0, -0.75, 0.125), (0.35, -0.74, 0.12)], [0.11, 0.12, 0.11], 'M_Fabric', segs=14)
    M.torus('M_Cloth', (-0.2, -0.745, 0.12), 0.115, 0.018, rot=roty(90), segs=16, minor=5)
    M.torus('M_Cloth', (0.22, -0.745, 0.12), 0.115, 0.018, rot=roty(90), segs=16, minor=5)
    M.tint = (1, 1, 1)
    M.blob('M_Cloth', (0.02, 0.68, 0.09), (0.26, 0.15, 0.07), u=14, v=8, p=1.2, rough=0.08)
    finish('bedroll', M, ao=foot_ao(0, 0.12, 0.65))


@piece
def bookshelf():
    rng = random.Random(211)
    M = Mesh()
    W, H = 0.8, 2.34
    # Montants et dos
    M.tint = warm(0.5)
    M.blob('M_Wood', (0, 0.2, H / 2), (0.76, 0.035, H / 2 - 0.02), u=8, v=6, p=0.3)
    for x in (-W + 0.05, W - 0.05):
        plank(M, 'M_Wood', (x, 0.02, 0.0), (x, 0.02, H), 0.42, 0.1, rng)
    plank(M, 'M_Wood', (-W, 0.02, H - 0.04), (W, 0.02, H - 0.04), 0.46, 0.09, rng)
    shelves = [0.06, 0.62, 1.18, 1.74]
    for z in shelves:
        plank(M, 'M_Wood', (-W + 0.08, 0.02, z), (W - 0.08, 0.02, z), 0.4, 0.06, rng, sag=0.012)
    # Livres : hauteurs, épaisseurs et teintes variées, quelques-uns penchés ou couchés
    books = ['M_Book1', 'M_Book2', 'M_Book3', 'M_Book4']
    for k, z in enumerate(shelves):
        x = -W + 0.12
        while x < W - 0.16:
            if rng.random() < 0.12:
                x += rng.uniform(0.06, 0.14)
                continue
            t = rng.uniform(0.05, 0.09)
            h = rng.uniform(0.3, 0.46)
            m = rng.choice(books)
            M.tint = grey(rng.uniform(0.75, 1.05))
            if rng.random() < 0.08 and x < W - 0.5:  # pile couchée
                for j in range(3):
                    M.blob(m, (x + 0.16, -0.01, z + 0.06 + j * 0.06 + 0.03), (0.16 - j * 0.01, 0.15, 0.028), rot=rotz(rng.uniform(-8, 8)), u=8, v=4, p=0.35)
                x += 0.36
                continue
            tilt = rng.uniform(-14, 0) if rng.random() < 0.15 else rng.uniform(-1.5, 1.5)
            M.blob(m, (x + t / 2, -0.01, z + 0.03 + h / 2), (t / 2, rng.uniform(0.14, 0.17), h / 2), rot=roty(tilt), u=8, v=4, p=0.35)
            x += t + 0.004 + (abs(tilt) * 0.006 if abs(tilt) > 3 else 0)
    M.tint = (1, 1, 1)
    finish('bookshelf', M, ao=foot_ao(0, 0.4, 0.6))


@piece
def brazier():
    rng = random.Random(221)
    M = Mesh()
    wob = lambda th, t: 1 + 0.03 * math.sin(th * 5 + 1)
    M.tint = grey(0.9)
    M.lathe([(0.12, 0.95), (0.1, 0.85), (0.11, 0.55), (0.16, 0.32), (0.24, 0.2), (0.3, 0.14), (0.3, 0.04), (0.27, 0.0)], 'M_Darkstone', segs=16,
            rmod=wob, cap_bot=True)
    # Coupe de métal martelé avec lèvre et griffes
    M.tint = (1, 1, 1)
    M.lathe([(0.24, 1.2), (0.3, 1.18), (0.33, 1.14), (0.31, 1.06), (0.22, 0.98), (0.12, 0.94), (0.0, 0.93)], 'M_Metal', segs=20,
            rmod=lambda th, t: 1 + 0.025 * math.sin(th * 8))
    for k in range(4):
        a = TAU * k / 4 + 0.4
        M.cone('M_Metal', (math.sin(a) * 0.3, -math.cos(a) * 0.3, 1.14), (math.sin(a) * 0.36, -math.cos(a) * 0.36, 1.3), 0.03, segs=6,
               bend=(0, 0, 0.02))
    # Braises et flammes violettes
    for k in range(7):
        a = rng.uniform(0, TAU)
        d = rng.uniform(0, 0.15)
        M.blob('M_PurpleFlame', (math.sin(a) * d, math.cos(a) * d, 1.16), (0.08, 0.07, 0.05), u=8, v=5, rough=0.3, seed=k)
    for k, (x, y, h) in enumerate(((0, 0, 0.22), (0.08, -0.06, 0.15), (-0.09, 0.04, 0.14))):
        M.lathe([(0.0, 1.16 + h), (0.03, 1.16 + h * 0.75), (0.07, 1.16 + h * 0.35), (0.06, 1.17), (0.0, 1.16)], 'M_PurpleFlame', segs=8,
                center=(x, y, 0), rmod=lambda th, t: 1 + 0.15 * math.sin(th * 3))
    finish('brazier', M, ao=foot_ao(0, 0.3, 0.6))


@piece
def candles():
    rng = random.Random(231)
    M = Mesh()
    # Flaque de cire fondue
    M.tint = warm(0.9, 0.03)
    M.blob('M_Wax', (-0.03, 0.09, 0.008), (0.25, 0.15, 0.012), u=16, v=4, rough=0.25, seed=2)
    for (x, y, h, r) in ((-0.03, 0.12, 0.36, 0.045), (0.1, 0.06, 0.24, 0.04), (-0.17, 0.05, 0.2, 0.038), (0.14, 0.18, 0.14, 0.035), (-0.2, 0.18, 0.11, 0.03)):
        candle(M, x, y, h, r, rng)
    finish('candles', M)


@piece
def coffin():
    rng = random.Random(241)
    M = Mesh()
    # Silhouette hexagonale (large aux épaules) obtenue en déformant un bloc arrondi
    def taper(co):
        y = co.y
        k = 1.0 if y > 0.45 else (0.82 + 0.18 * (y + 0.95) / 1.4)
        if y > 0.45:
            k = 1.0 - 0.3 * (y - 0.45) / 0.5
        return Vector((co.x * k, co.y, co.z))
    M.tint = warm(0.8)
    M.blob('M_Wood', (0.05, 0, 0.28), (0.4, 0.94, 0.27), u=16, v=8, p=0.45, rough=0.02, deform=taper)
    M.tint = warm(1.0)
    M.blob('M_Wood', (0.05, 0, 0.6), (0.43, 0.95, 0.05), u=16, v=4, p=0.4, deform=taper)
    # Croix et clous
    M.tint = (1, 1, 1)
    M.blob('M_Metal', (0.05, 0.05, 0.655), (0.035, 0.45, 0.012), u=8, v=4, p=0.4)
    M.blob('M_Metal', (0.05, 0.25, 0.655), (0.2, 0.035, 0.012), u=8, v=4, p=0.4)
    for y in (-0.8, 0.8):
        for x in (-0.25, 0.35):
            M.blob('M_Metal', (x, y * 0.95, 0.655), (0.02, 0.02, 0.012), u=6, v=4)
    finish('coffin', M, ao=foot_ao(0, 0.25, 0.6))


def coral_branch(M, rng, base, d, L, r, depth, m):
    base = Vector(base)
    d = Vector(d).normalized()
    side = d.orthogonal().normalized()
    mid = base + d * L * 0.5 + side * rng.uniform(-0.06, 0.06)
    tip = base + d * L
    M.curve([(*base, r), (*mid, r * 0.85), (*tip, r * 0.6)], m, n=6, segs=7)
    M.blob(m, tip, (r * 0.75,) * 3, u=8, v=5)
    if depth > 0:
        for s in (-1, 1):
            nd = (d + side * s * rng.uniform(0.4, 0.8) + Vector((0, 0, 0.3))).normalized()
            nd = Matrix.Rotation(rng.uniform(-0.6, 0.6), 3, d) @ nd
            coral_branch(M, rng, base + d * L * rng.uniform(0.6, 0.85), nd, L * 0.7, r * 0.72, depth - 1, m)


@piece
def coral():
    rng = random.Random(251)
    M = Mesh()
    rock_pile(M, 'M_MineRock', rng, 4, (-0.35, 0.3, -0.2, 0.3), 0.14, 0.22, z0=-0.05, rough=0.3)
    M.tint = (1, 1, 1)
    coral_branch(M, rng, (0.05, 0.1, 0.12), (0.05, 0.05, 1), 0.55, 0.06, 2, 'M_Coral')
    coral_branch(M, rng, (-0.25, 0.15, 0.08), (-0.3, 0.1, 1), 0.4, 0.045, 2, 'M_Coral')
    # Corail cerveau rose et éventail
    M.blob('M_CoralPink', (0.3, -0.12, 0.1), (0.2, 0.17, 0.14), u=16, v=10, rough=0.08, seed=4,
           deform=lambda co: co * (1 + 0.06 * math.sin(co.x * 60) * math.sin(co.y * 60)))
    coral_branch(M, rng, (0.32, 0.25, 0.08), (0.4, 0.2, 1), 0.3, 0.035, 2, 'M_CoralPink')
    finish('coral', M, ao=foot_ao(-0.05, 0.3, 0.6))


def crypt_wall(name, seed, niches):
    rng = random.Random(seed)
    M = stone_wall(name, seed, half=0.3, h=(0.38, 0.55), w=(0.5, 0.85))
    for (x, z) in niches:
        # Niche creusée : cadre de pierre, fond sombre, crâne et bougie
        M.tint = grey(0.18)
        M.blob('M_Stone', (x, -0.27, z + 0.25), (0.3, 0.06, 0.28), u=12, v=8, p=0.7)
        stone(M, 'M_Stone', (x, -0.3, z - 0.04), (0.74, 0.16, 0.1), rng, p=0.5, rough=0.05, tint=grey(0.95))
        skull(M, (x - 0.1, -0.29, z + 0.12), 0.85, rot=rotz(rng.uniform(-15, 15)), eye=None)
        bone(M, (x - 0.05, -0.33, z + 0.035), (x + 0.24, -0.3, z + 0.03), 0.02)
        candle(M, x + 0.15, -0.3, 0.16, 0.03, rng, z0=z + 0.01)
    return M


@piece
def crypt_wall_0():
    finish('crypt_wall_0', crypt_wall('crypt_wall_0', 261, [(-0.4, 1.4), (0.45, 2.5)]), ao=foot_ao(0, 0.9, 0.7))


@piece
def crypt_wall_1():
    finish('crypt_wall_1', crypt_wall('crypt_wall_1', 262, [(0.1, 1.8)]), ao=foot_ao(0, 0.9, 0.7))


def crystals(name, seed, rock, gem, height):
    rng = random.Random(seed)
    M = Mesh()
    rock_pile(M, rock, rng, 4, (-0.25, 0.2, -0.15, 0.15), 0.12, 0.2, z0=-0.07, rough=0.3)
    M.tint = (1, 1, 1)
    spikes = [(0, 0, 0, 0, height, 0.13), (-0.12, 0.02, -28, 10, height * 0.62, 0.09), (0.14, -0.04, 30, -12, height * 0.55, 0.085),
              (0.02, 0.12, 8, 35, height * 0.45, 0.07), (-0.05, -0.12, -12, -30, height * 0.38, 0.06)]
    for x, y, ay, ax, h, r in spikes:
        R = roty(ay) @ rotx(ax)
        tip = Vector((x, y, 0.0)) + R @ Vector((0, 0, h))
        M.crystal(gem, (x, y, -0.04), tuple(tip), r, sides=6)
    return M


@piece
def crystal_blue():
    finish('crystal_blue', crystals('crystal_blue', 271, 'M_MineRock', 'M_CrystalBlue', 1.08))


@piece
def crystal_purple():
    finish('crystal_purple', crystals('crystal_purple', 272, 'M_Darkstone', 'M_CrystalPurple', 1.24))


@piece
def giant_clam():
    rng = random.Random(281)
    M = Mesh()
    rock_pile(M, 'M_MineRock', rng, 3, (-0.35, 0.35, -0.25, 0.25), 0.12, 0.18, z0=-0.03, rough=0.3)
    ribs = lambda th, t: 1 + 0.06 * abs(math.sin(th * 7))
    # Valve inférieure (coupe nervurée)
    M.tint = (1, 1, 1)
    M.blob('M_Shell', (0, 0, 0.2), (0.52, 0.4, 0.2), u=28, v=8,
           deform=lambda co: Vector((co.x * (1 + 0.05 * abs(math.sin(math.atan2(co.y, co.x) * 7))), co.y, min(co.z, 0.05))))
    # Valve supérieure entrouverte, inclinée vers l'arrière
    M.blob('M_Shell', (0, 0.12, 0.42), (0.5, 0.38, 0.16), u=28, v=8, rot=rotx(-38),
           deform=lambda co: Vector((co.x * (1 + 0.05 * abs(math.sin(math.atan2(co.y, co.x) * 7))), co.y, max(co.z, -0.03))))
    M.tint = warm(0.75)
    M.blob('M_Shell', (0, -0.02, 0.26), (0.4, 0.3, 0.04), u=16, v=6)
    M.tint = (1, 1, 1)
    M.blob('M_Pearl', (0, -0.04, 0.34), (0.11, 0.11, 0.11), u=16, v=10)
    finish('giant_clam', M, ao=foot_ao(-0.03, 0.25, 0.6))


@piece
def kelp():
    rng = random.Random(291)
    M = Mesh()
    rock_pile(M, 'M_MineRock', rng, 3, (-0.2, 0.2, -0.1, 0.1), 0.1, 0.16, z0=-0.03, rough=0.3)
    M.tint = (1, 1, 1)
    for k, (x, y, H) in enumerate(((0, 0, 2.2), (-0.15, 0.05, 1.7), (0.18, -0.04, 1.45), (0.05, 0.08, 1.1))):
        ph = rng.uniform(0, 6)
        ctrl = []
        for i in range(7):
            t = i / 6
            ctrl.append((x + 0.09 * math.sin(t * 5 + ph) * t, y + 0.05 * math.cos(t * 4 + ph), 0.05 + t * H, 0.03 * (1 - t * 0.6)))
        M.curve(ctrl, 'M_Kelp', n=16, segs=6)
        pts, _ = spline(ctrl, 16)
        for i in range(3, 16, 3):
            p = pts[i]
            s = 1 if (i // 3) % 2 else -1
            M.tint = grey(rng.uniform(0.8, 1.05))
            M.blob('M_Kelp', p + Vector((s * 0.09, 0, 0.03)), (0.1, 0.015, 0.035), rot=roty(s * -35), u=8, v=4, rough=0.1, seed=i)
        M.tint = (1, 1, 1)
    finish('kelp', M)


def mine_floor(name, seed):
    rng = random.Random(seed)
    M = Mesh()
    M.tint = grey(0.85)
    M.blob('M_Dirt', (0, 0, -0.06), (1.0, 1.0, 0.06), u=16, v=6, p=0.3, rough=0.0,
           deform=lambda co: Vector((co.x, co.y, co.z + (0.015 * math.sin(co.x * 4.0 + seed) * math.sin(co.y * 3.0) if co.z > 0 else 0))))
    rock_pile(M, 'M_MineRock', rng, 7, (-0.85, 0.85, -0.85, 0.85), 0.07, 0.16, z0=-0.1, rough=0.35, tint=(0.65, 1.0))
    rock_pile(M, 'M_MineRock', rng, 10, (-0.9, 0.9, -0.9, 0.9), 0.03, 0.06, z0=-0.03, rough=0.3)
    return M


@piece
def mine_floor_0():
    finish('mine_floor_0', mine_floor('mine_floor_0', 301))


@piece
def mine_floor_1():
    finish('mine_floor_1', mine_floor('mine_floor_1', 302))


@piece
def mine_support():
    rng = random.Random(311)
    M = Mesh()
    for s in (-1, 1):
        log_(M, 'M_Wood', (s * 1.02, -0.06, 0.0), (s * 0.96, -0.06, 3.5), 0.15, rng, segs=10)
    log_(M, 'M_Wood', (-1.2, -0.06, 3.52), (1.2, -0.06, 3.55), 0.17, rng, segs=10)
    # Contrefiches
    for s in (-1, 1):
        log_(M, 'M_Wood', (s * 0.95, -0.06, 2.85), (s * 0.45, -0.06, 3.42), 0.07, rng)
    # Ferrures
    M.tint = (1, 1, 1)
    for s in (-1, 1):
        M.blob('M_Metal', (s * 0.98, -0.06, 3.46), (0.2, 0.19, 0.06), u=10, v=5, p=0.6)
    # Lanterne suspendue
    M.tube([(0.3, -0.06, 3.38), (0.3, -0.1, 3.15)], [0.008, 0.008], 'M_Metal', segs=4)
    M.lathe([(0.0, 3.17), (0.05, 3.15), (0.06, 3.1), (0.06, 2.95), (0.05, 2.93), (0.0, 2.92)], 'M_Metal', segs=10, center=(0.3, -0.1, 0),
            cap_top=False)
    M.blob('M_Ember', (0.3, -0.1, 3.02), (0.065, 0.065, 0.075), u=10, v=6)
    finish('mine_support', M, ao=foot_ao(0, 0.6, 0.7))


def mine_wall(name, seed, xr, zr):
    rng = random.Random(seed)
    M = Mesh()
    M.tint = grey(0.45)
    M.blob('M_MineRock', (0, 0.0, 2.0), (1.15, 0.26, 2.0), u=10, v=8, p=0.5, rough=0.1, seed=seed)
    cells = [(xr[0] + 0.32 + (i + (0.5 if j % 2 else 0)) * 0.52, zr[0] + 0.3 + j * 0.56) for j in range(7) for i in range(4)]
    for (x0, z0) in cells:
        r = rng.uniform(0.32, 0.45)
        x = min(xr[1] - r * 0.8, x0 + rng.uniform(-0.1, 0.1))
        z = min(zr[1] - r * 0.7, z0 + rng.uniform(-0.08, 0.08))
        M.tint = grey(rng.uniform(0.65, 1.0))
        M.blob('M_MineRock', (x, rng.uniform(-0.12, 0.0), z), (r, r * 0.55, r * rng.uniform(0.7, 1.0)), rot=roty(rng.uniform(0, 180)),
               u=10, v=7, p=1.3, rough=0.3, seed=rng.randint(0, 999))
    M.tint = (1, 1, 1)
    return M


@piece
def mine_wall_0():
    finish('mine_wall_0', mine_wall('mine_wall_0', 321, (-1.27, 1.22), (0.0, 4.0)), ao=foot_ao(0, 1.0, 0.7))


@piece
def mine_wall_1():
    finish('mine_wall_1', mine_wall('mine_wall_1', 322, (-1.17, 1.17), (-0.1, 4.17)), ao=foot_ao(0, 1.0, 0.7))


@piece
def minecart():
    rng = random.Random(331)
    M = Mesh()
    # Caisse évasée en tôle rivetée
    flare = lambda co: Vector((co.x * (1 + 0.18 * (co.z + 0.32) / 0.64), co.y * (1 + 0.12 * (co.z + 0.32) / 0.64), co.z))
    M.tint = grey(0.95)
    M.blob('M_Metal', (0, 0, 0.62), (0.44, 0.66, 0.32), u=16, v=8, p=0.4, deform=flare)
    M.tint = grey(0.7)
    M.tube([(-0.53, -0.76, 0.93), (0.53, -0.76, 0.93), (0.53, 0.76, 0.93), (-0.53, 0.76, 0.93), (-0.53, -0.76, 0.93)], [0.03] * 5, 'M_Metal', segs=6, cap=False)
    # Roues
    for x in (-0.47, 0.47):
        for y in (-0.42, 0.42):
            M.tint = grey(0.6)
            M.torus('M_Metal', (x, y, 0.22), 0.15, 0.04, rot=roty(90), segs=18, minor=6)
            M.tint = grey(0.85)
            M.blob('M_Metal', (x, y, 0.22), (0.04, 0.06, 0.06), u=8, v=6)
    # Chargement : minerai et cristaux
    M.tint = (1, 1, 1)
    rock_pile(M, 'M_MineRock', rng, 9, (-0.3, 0.3, -0.5, 0.5), 0.12, 0.18, z0=0.88, rough=0.3)
    for x, y, h in ((0.05, 0.1, 0.32), (-0.15, -0.25, 0.24), (0.2, -0.35, 0.2)):
        M.crystal('M_CrystalBlue', (x, y, 0.88), (x + 0.04, y - 0.03, 0.9 + h), 0.07, sides=6)
    finish('minecart', M, ao=foot_ao(0.05, 0.3, 0.65))


@piece
def obelisk():
    rng = random.Random(341)
    M = Mesh()
    stone(M, 'M_Darkstone', (0, 0, 0.1), (0.8, 0.8, 0.2), rng, p=0.5, rough=0.05, tint=grey(0.8))
    stone(M, 'M_Darkstone', (0, 0, 0.27), (0.64, 0.64, 0.16), rng, p=0.5, rough=0.05, tint=grey(0.9))
    taper = lambda co: Vector((co.x * (1 - 0.32 * (co.z + 1.3) / 2.6), co.y * (1 - 0.32 * (co.z + 1.3) / 2.6), co.z))
    M.tint = grey(1.0)
    M.blob('M_Darkstone', (0, 0, 1.65), (0.24, 0.24, 1.3), u=12, v=10, p=0.45, rough=0.03, deform=taper)
    M.cone('M_Darkstone', (0, 0, 2.9), (0, 0, 3.24), 0.2, segs=4)
    # Runes lumineuses gravées sur les quatre faces
    M.tint = (1, 1, 1)
    for f in range(4):
        R = rotz(90 * f)
        for k, z in enumerate((0.7, 1.15, 1.6, 2.05, 2.45)):
            w = 0.215 * (1 - 0.32 * (z - 0.35) / 2.6)
            g = R @ Vector((rng.uniform(-0.04, 0.04), -w - 0.004, z))
            M.blob('M_RuneGlow', g, (0.05, 0.012, 0.09 if k % 2 else 0.05), rot=R @ roty(rng.choice((0, 45, -30))), u=6, v=4, p=0.5)
    finish('obelisk', M, ao=foot_ao(0, 0.6, 0.6))


@piece
def ore_pile():
    rng = random.Random(351)
    M = Mesh()
    rock_pile(M, 'M_MineRock', rng, 8, (-0.45, 0.4, -0.35, 0.3), 0.12, 0.22, z0=-0.08, rough=0.3)
    M.tint = (1, 1, 1)
    for k in range(6):
        M.blob('M_Gold', (rng.uniform(-0.35, 0.35), rng.uniform(-0.35, 0.2), rng.uniform(0.05, 0.2)), (0.06, 0.05, 0.045), u=8, v=6, rough=0.35, seed=k)
    # Pioche plantée
    log_(M, 'M_Wood', (0.45, 0.2, -0.05), (0.3, -0.05, 0.38), 0.025, rng, segs=6)
    M.tint = (1, 1, 1)
    M.curve([(0.18, -0.2, 0.33, 0.02), (0.31, -0.06, 0.39, 0.035), (0.46, 0.0, 0.34, 0.02)], 'M_Metal', n=8, segs=6)
    finish('ore_pile', M, ao=foot_ao(-0.1, 0.25, 0.6))


@piece
def rails():
    rng = random.Random(361)
    M = Mesh()
    for k in range(5):
        y = -0.8 + k * 0.4 + rng.uniform(-0.03, 0.03)
        plank(M, 'M_Wood', (-0.52, y, 0.04), (0.52, y, 0.04), 0.16, 0.08, rng, tint=warm(rng.uniform(0.6, 0.85)))
    M.tint = (1, 1, 1)
    for x in (-0.36, 0.36):
        M.blob('M_Metal', (x, 0, 0.1), (0.03, 1.0, 0.03), u=8, v=4, p=0.35)
    finish('rails', M)


@piece
def rune_stone():
    M = Mesh()
    M.tint = grey(0.95)
    M.blob('M_Darkstone', (0, 0, 0), (0.26, 0.15, 0.23), u=14, v=10, p=1.3, rough=0.12, seed=5)
    # Glyphe lumineux sur la face avant
    M.tint = (1, 1, 1)
    M.curve([(-0.1, -0.145, -0.1, 0.014), (0.0, -0.15, 0.12, 0.016), (0.1, -0.145, -0.1, 0.014)], 'M_RuneGlow', n=8, segs=5, flat=0.5)
    M.curve([(-0.08, -0.15, 0.0, 0.012), (0.08, -0.15, 0.0, 0.012)], 'M_RuneGlow', n=4, segs=5, flat=0.5)
    M.torus('M_RuneGlow', (0, -0.14, 0.0), 0.16, 0.01, rot=rotx(90), segs=20, minor=4)
    finish('rune_stone', M)


def sanctum_floor(name, seed, glow):
    M, rng = flagstones(name, seed, [(-1, -1, 0, 0), (0, -1, 1, 0), (-1, 0, 0, 1), (0, 0, 1, 1)], mat='M_Darkstone', depth=0.18,
                        p=0.4, rough=0.02, tint=(0.8, 1.0), base=0.3)
    if glow:
        M.torus('M_RuneGlow', (0, 0, 0.0), 0.62, 0.025, sy=1.0, segs=36, minor=5)
        for k in range(4):
            a = TAU * k / 4 + math.pi / 4
            M.blob('M_RuneGlow', (math.cos(a) * 0.62, math.sin(a) * 0.62, 0.0), (0.06, 0.06, 0.02), rot=rotz(45), u=6, v=4, p=0.4)
    return M


@piece
def sanctum_floor_0():
    finish('sanctum_floor_0', sanctum_floor('sanctum_floor_0', 371, True))


@piece
def sanctum_floor_1():
    finish('sanctum_floor_1', sanctum_floor('sanctum_floor_1', 372, False))


def sanctum_wall(name, seed, glow):
    rng = random.Random(seed)
    M = stone_wall(name, seed, mat='M_Darkstone', half=0.3, p=0.42, rough=0.03, h=(0.48, 0.52), w=(0.9, 1.1), core_tint=0.3)
    # Corniche et socle moulurés
    stone(M, 'M_Darkstone', (0, -0.01, 0.12), (2.0, 0.64, 0.24), rng, p=0.5, rough=0.02, tint=grey(0.85), jitter=0.3)
    stone(M, 'M_Darkstone', (0, -0.01, 3.88), (2.0, 0.64, 0.24), rng, p=0.5, rough=0.02, tint=grey(0.85), jitter=0.3)
    if glow:
        M.tint = (1, 1, 1)
        M.torus('M_RuneGlow', (0, -0.31, 2.1), 0.36, 0.025, rot=rotx(90), segs=28, minor=5)
        M.crystal('M_RuneGlow', (0, -0.31, 1.86), (0, -0.31, 2.36), 0.1, sides=4)
        for z in (0.6, 1.0, 3.2):
            M.blob('M_RuneGlow', (0, -0.305, z), (0.05, 0.012, 0.08), u=6, v=4, p=0.5)
    return M


@piece
def sanctum_wall_0():
    finish('sanctum_wall_0', sanctum_wall('sanctum_wall_0', 381, True), ao=foot_ao(0, 0.9, 0.7))


@piece
def sanctum_wall_1():
    finish('sanctum_wall_1', sanctum_wall('sanctum_wall_1', 382, False), ao=foot_ao(0, 0.9, 0.7))


@piece
def sarcophagus():
    rng = random.Random(391)
    M = Mesh()
    stone(M, 'M_Stone', (0, 0, 0.08), (1.1, 2.2, 0.16), rng, p=0.5, rough=0.05, tint=grey(0.8))
    M.tint = grey(0.95)
    M.blob('M_Stone', (0, 0, 0.45), (0.5, 1.02, 0.3), u=14, v=8, p=0.5, rough=0.04,
           deform=lambda co: Vector((co.x * (1 - 0.06 * (co.z / 0.3)), co.y, co.z)))
    stone(M, 'M_Stone', (0, 0, 0.8), (1.08, 2.16, 0.14), rng, p=0.5, rough=0.04, tint=grey(1.0), jitter=0.4)
    # Gisant : corps drapé, mains jointes, tête sur coussin
    M.tint = grey(0.9)
    M.blob('M_Stone', (0, 0.05, 0.92), (0.3, 0.8, 0.12), u=14, v=8, rough=0.05,
           deform=lambda co: Vector((co.x * (0.65 + 0.35 * clamp((co.y + 0.6) / 0.9)), co.y, co.z)))
    M.blob('M_Stone', (0, -0.82, 0.92), (0.2, 0.15, 0.06), u=10, v=6, p=0.7)
    M.blob('M_Stone', (0, -0.82, 1.0), (0.12, 0.13, 0.1), u=12, v=8)
    M.blob('M_Stone', (0, -0.25, 1.04), (0.07, 0.08, 0.05), u=8, v=6)
    finish('sarcophagus', M, ao=foot_ao(0, 0.4, 0.6))


@piece
def stalagmite():
    rng = random.Random(401)
    M = Mesh()
    for (x, y, h, r) in ((0.0, 0.0, 0.84, 0.3), (0.22, 0.2, 0.45, 0.15), (-0.18, 0.18, 0.3, 0.12)):
        ph = rng.uniform(0, 6)
        mod = lambda th, t, ph=ph: 1 + 0.12 * math.sin(th * 3 + ph + t * 4) + 0.06 * math.sin(th * 7 + t * 9)
        M.tint = grey(rng.uniform(0.8, 1.0))
        M.lathe([(0.0, h), (r * 0.12, h * 0.94), (r * 0.3, h * 0.75), (r * 0.5, h * 0.5), (r * 0.75, h * 0.25), (r, h * 0.05), (r * 1.05, 0.0)],
                'M_MineRock', segs=12, rmod=mod, center=(x, y, 0), cap_bot=True)
    finish('stalagmite', M, ao=foot_ao(0, 0.3, 0.6))


@piece
def statue():
    rng = random.Random(411)
    M = Mesh()
    stone(M, 'M_Stone', (0.04, -0.02, 0.18), (0.86, 0.82, 0.36), rng, p=0.55, rough=0.08, tint=grey(0.85))
    # Silhouette encapuchonnée : robe à plis, épaules, tête baissée, mains jointes sur une épée
    folds = lambda th, t: 1 + 0.05 * math.sin(th * 9) * t
    M.tint = grey(1.0)
    M.lathe([(0.0, 1.95), (0.1, 1.94), (0.15, 1.85), (0.16, 1.7), (0.27, 1.6), (0.28, 1.4), (0.24, 1.1), (0.27, 0.7), (0.33, 0.38)],
            'M_Stone', segs=18, rmod=folds, center=(0.04, 0, 0), sy=0.8)
    M.blob('M_Stone', (0.04, -0.05, 1.73), (0.11, 0.11, 0.13), u=12, v=8)
    M.blob('M_Stone', (0.04, -0.22, 1.2), (0.09, 0.07, 0.08), u=10, v=6)
    M.cone('M_Stone', (0.04, -0.26, 1.25), (0.04, -0.27, 0.4), 0.035, segs=6)
    M.blob('M_Stone', (0.04, -0.25, 1.35), (0.04, 0.035, 0.1), u=8, v=6)
    # Mousse sur le socle et les épaules
    for k in range(6):
        p = rng.choice([(rng.uniform(-0.3, 0.4), rng.uniform(-0.35, 0.35), 0.36), (rng.uniform(-0.15, 0.25), rng.uniform(-0.1, 0.1), 1.62)])
        M.tint = grey(rng.uniform(0.8, 1.05))
        M.blob('M_Moss', p, (rng.uniform(0.08, 0.15), rng.uniform(0.06, 0.12), 0.03), u=8, v=5, rough=0.3, seed=k)
    finish('statue', M, ao=foot_ao(0, 0.5, 0.6))


@piece
def table_set():
    rng = random.Random(421)
    M = Mesh()
    for k in range(3):
        y = -0.26 + k * 0.26
        plank(M, 'M_Wood', (-1.08, y, 0.86), (1.08, y, 0.86), 0.255, 0.08, rng)
    for x in (-0.9, 0.9):
        for y in (-0.28, 0.28):
            log_(M, 'M_Wood', (x * 1.02, y * 1.05, 0.0), (x, y, 0.82), 0.05, rng, segs=6)
        log_(M, 'M_Wood', (x, -0.28, 0.25), (x, 0.28, 0.25), 0.035, rng, segs=6)
    M.tint = (1, 1, 1)
    # Chope, assiette, livre ouvert
    M.lathe([(0.055, 1.05), (0.06, 1.0), (0.058, 0.9), (0.0, 0.9)], 'M_Metal', segs=12, center=(-0.6, -0.1, 0))
    M.torus('M_Metal', (-0.53, -0.1, 0.98), 0.035, 0.01, rot=rotx(90), segs=10, minor=4)
    M.lathe([(0.0, 0.915), (0.13, 0.915), (0.15, 0.93), (0.16, 0.92), (0.12, 0.9), (0.0, 0.9)], 'M_Metal', segs=16, center=(-0.25, 0.05, 0))
    for s in (-1, 1):
        M.blob('M_Book4', (0.4 + s * 0.12, 0.0, 0.915), (0.12, 0.16, 0.02), rot=roty(s * 6), u=8, v=4, p=0.4)
    finish('table_set', M, ao=foot_ao(0, 0.4, 0.65))


@piece
def tombstone():
    rng = random.Random(431)
    M = Mesh()
    arch = lambda co: Vector((co.x, co.y, co.z if co.z < 0.2 else 0.2 + (co.z - 0.2) * (1 - 0.6 * (co.x / 0.3) ** 2)))
    M.tint = grey(0.95)
    M.blob('M_Stone', (0.04, -0.04, 0.52), (0.3, 0.11, 0.55), u=14, v=10, p=0.6, rough=0.08, seed=3, rot=roty(4) @ rotx(-4), deform=arch)
    # Croix gravée et motte de terre moussue
    M.tint = grey(0.55)
    M.blob('M_Stone', (0.06, -0.155, 0.72), (0.025, 0.01, 0.12), u=6, v=4, p=0.5, rot=roty(4))
    M.blob('M_Stone', (0.065, -0.155, 0.76), (0.08, 0.01, 0.025), u=6, v=4, p=0.5, rot=roty(4))
    for k in range(5):
        M.tint = grey(rng.uniform(0.8, 1.05))
        M.blob('M_Moss', (rng.uniform(-0.25, 0.32), rng.uniform(-0.16, 0.05), 0.03), (rng.uniform(0.06, 0.12), 0.06, 0.04), u=8, v=5, rough=0.3, seed=k)
    M.blob('M_Moss', (-0.2, -0.13, 0.95), (0.08, 0.04, 0.05), u=8, v=5, rough=0.3, seed=9)
    finish('tombstone', M, ao=foot_ao(0, 0.3, 0.6))


@piece
def urn():
    M = Mesh()
    M.tint = grey(0.95)
    M.lathe([(0.0, 0.6), (0.13, 0.62), (0.15, 0.6), (0.1, 0.54), (0.1, 0.48), (0.18, 0.4), (0.21, 0.28), (0.19, 0.14), (0.12, 0.06), (0.14, 0.02),
             (0.13, 0.0)], 'M_Stone', segs=20, rmod=lambda th, t: 1 + 0.015 * math.sin(th * 3), cap_bot=True)
    M.tint = grey(0.3)
    M.lathe([(0.0, 0.565), (0.1, 0.57), (0.13, 0.6)], 'M_Stone', segs=20)
    M.tint = grey(0.95)
    for s in (-1, 1):
        M.curve([(s * 0.1, 0, 0.5, 0.017), (s * 0.2, 0, 0.5, 0.019), (s * 0.19, 0, 0.36, 0.017)], 'M_Stone', n=8, segs=6)
    M.tint = grey(0.75)
    M.torus('M_Stone', (0, 0, 0.3), 0.205, 0.012, segs=24, minor=4)
    finish('urn', M, ao=foot_ao(0, 0.2, 0.65))


@piece
def weapon_rack():
    rng = random.Random(441)
    M = Mesh()
    for x in (-0.58, 0.58):
        log_(M, 'M_Wood', (x, 0.05, 0.0), (x, 0.05, 1.3), 0.045, rng, segs=6)
        plank(M, 'M_Wood', (x - 0.05, -0.12, 0.03), (x + 0.05, 0.12, 0.03), 0.1, 0.06, rng)
    plank(M, 'M_Wood', (-0.62, 0.05, 1.22), (0.62, 0.05, 1.22), 0.12, 0.08, rng)
    plank(M, 'M_Wood', (-0.62, 0.05, 0.28), (0.62, 0.05, 0.28), 0.1, 0.06, rng)
    M.tint = (1, 1, 1)
    # Épée : lame effilée, garde et pommeau dorés
    M.blob('M_Metal', (-0.3, -0.03, 0.75), (0.035, 0.008, 0.42), u=8, v=8, deform=lambda co: Vector((co.x * (1 - max(0, co.z / 0.42) ** 3), co.y, co.z)))
    M.blob('M_Gold', (-0.3, -0.03, 1.2), (0.12, 0.022, 0.022), u=8, v=4, p=0.6)
    M.curve([(-0.3, -0.03, 1.22, 0.018), (-0.3, -0.03, 1.38, 0.018)], 'M_Wood', n=3, segs=6)
    M.blob('M_Gold', (-0.3, -0.03, 1.41), (0.03, 0.03, 0.03), u=8, v=6)
    # Lance penchée
    log_(M, 'M_Wood', (0.05, -0.03, 0.02), (0.18, -0.03, 1.4), 0.02, rng, segs=6)
    M.tint = (1, 1, 1)
    M.cone('M_Metal', (0.18, -0.03, 1.38), (0.195, -0.03, 1.55), 0.04, segs=4)
    # Hache
    log_(M, 'M_Wood', (0.38, -0.03, 0.05), (0.4, -0.03, 1.15), 0.022, rng, segs=6)
    M.tint = (1, 1, 1)
    M.blob('M_Metal', (0.47, -0.03, 1.05), (0.09, 0.012, 0.11), u=10, v=6, deform=lambda co: Vector((co.x, co.y, co.z * (0.6 + 0.6 * (co.x + 0.09) / 0.18))))
    # Bouclier rond posé contre le montant
    M.tint = warm(0.85)
    M.blob('M_Wood', (0.78, -0.05, 0.42), (0.3, 0.04, 0.3), rot=rotx(-12) @ rotz(-20), u=20, v=6)
    M.tint = (1, 1, 1)
    M.torus('M_Metal', (0.78, -0.05, 0.42), 0.29, 0.02, rot=rotz(-20) @ rotx(78), segs=24, minor=5)
    M.blob('M_Gold', (0.765, -0.095, 0.42), (0.07, 0.03, 0.07), rot=rotz(-20), u=10, v=6)
    finish('weapon_rack', M, ao=foot_ao(0, 0.3, 0.65))


# ------------------------------------------------------------------ construction
def build_env(ids=None):
    ids = ids or list(ENV)
    done = []
    for n in ids:
        o = bpy.data.objects[n]
        if 'orig_bb' not in o:
            cs = [Vector(c) for c in o.bound_box]
            o['orig_bb'] = [min(c[i] for c in cs) for i in range(3)] + [max(c[i] for c in cs) for i in range(3)]
        ENV[n]()
        cs = [v.co for v in o.data.vertices]
        bb = [round(min(c[i] for c in cs), 2) for i in range(3)] + [round(max(c[i] for c in cs), 2) for i in range(3)]
        done.append(f"{n}: {len(o.data.polygons)} faces, bb {bb} (avant {[round(x, 2) for x in o['orig_bb']]})")
    return '\n'.join(done)
