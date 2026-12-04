# Mage stylisé (heroes.glb, scène « Heroes » de mage_refonte.blend).
# Remplace la géométrie des membres de hero_mage par des formes plus organiques : grand chapeau courbé
# à bord ondulé, barbe en pointe, sourcils broussailleux, robe évasée à plis, mantelet festonné,
# col haut, manches cloche, mains en moufle, bâton noueux à griffes autour de l'orbe.
# Les membres (pivots, noms, matériaux) ne changent pas : les animations (anim.js, build_mage_casts.py)
# et les tenues (build_mage_skins.py) restent valides. Ordre : ce script, puis skins, puis casts, puis export.
# Repère : face vers -Y, Z en haut ; coordonnées locales à chaque membre.
import bpy, bmesh, math
from mathutils import Vector, Matrix

B = 'hero_mage'
MAT = {n: bpy.data.materials[n] for n in ['C_ClothBlue', 'C_ClothBlueLight', 'C_Gold', 'C_Orb', 'C_SkinPale', 'C_HairGrey', 'C_Eye', 'C_Wood', 'C_LeatherDark']}
TAU = 2 * math.pi


class Mesh:
    def __init__(self):
        self.bm = bmesh.new()
        self.mats = []

    def mi(self, name):
        if name not in self.mats:
            self.mats.append(name)
        return self.mats.index(name)

    def _faces(self, faces, mat, smooth=True):
        i = self.mi(mat)
        for f in faces:
            f.material_index = i
            f.smooth = smooth

    def lathe(self, profile, mat, segs=24, sy=1.0, rmod=None, zmod=None, cap_top=False, cap_bot=False, arc=None, center=(0, 0, 0)):
        """profile : [(r, z)] de haut en bas. rmod(theta, t) -> facteur de rayon ; zmod(theta, t) -> décalage en z.
        arc : (a0, a1) pour une révolution partielle (ex. col ouvert devant)."""
        bm = self.bm
        n = len(profile)
        rings = []
        full = arc is None
        cols = segs if full else segs + 1
        for k, (r, z) in enumerate(profile):
            t = k / max(1, n - 1)
            ring = []
            for j in range(cols):
                th = (TAU * j / segs) if full else arc[0] + (arc[1] - arc[0]) * j / segs
                rr = r * (rmod(th, t) if rmod else 1)
                zz = z + (zmod(th, t) if zmod else 0)
                # th = 0 devant (-Y)
                ring.append(bm.verts.new((center[0] + rr * math.sin(th), center[1] - rr * math.cos(th) * sy, center[2] + zz)))
            rings.append(ring)
        faces = []
        for k in range(n - 1):
            for j in range(segs):
                j2 = (j + 1) % cols if full else j + 1
                faces.append(bm.faces.new((rings[k][j], rings[k + 1][j], rings[k + 1][j2], rings[k][j2])))  # normales vers l'extérieur (profil de haut en bas)
        if cap_top and full:
            faces.append(bm.faces.new(rings[0]))
        if cap_bot and full:
            faces.append(bm.faces.new(list(reversed(rings[-1]))))
        self._faces(faces, mat)
        return rings

    def blob(self, mat, center, radii, rot=None, deform=None, u=16, v=10, smooth=True):
        g = bmesh.ops.create_uvsphere(self.bm, u_segments=u, v_segments=v, radius=1.0)
        vs = g['verts']
        for p in vs:
            co = Vector((p.co.x * radii[0], p.co.y * radii[1], p.co.z * radii[2]))
            if deform:
                co = deform(co)
            if rot:
                co = rot @ co
            p.co = co + Vector(center)
        self._faces({f for p in vs for f in p.link_faces}, mat, smooth)
        return vs

    def tube(self, pts, radii, mat, segs=12, flat=1.0, cap=True):
        """Tube le long d'une polyligne (Catmull-Rom déjà échantillonnée), rayon variable, section aplatie possible."""
        bm = self.bm
        pts = [Vector(p) for p in pts]
        rings = []
        up = Vector((0, 0, 1))
        prev_n = None
        for k, p in enumerate(pts):
            t = (pts[min(k + 1, len(pts) - 1)] - pts[max(k - 1, 0)]).normalized()
            ref = Vector((0, -1, 0)) if abs(t.dot(Vector((0, -1, 0)))) < 0.9 else Vector((1, 0, 0))
            nrm = (ref - t * ref.dot(t)).normalized() if prev_n is None else (prev_n - t * prev_n.dot(t)).normalized()
            prev_n = nrm
            bin_ = t.cross(nrm)
            r = radii[k]
            ring = [bm.verts.new(p + (nrm * math.cos(TAU * j / segs) * flat + bin_ * math.sin(TAU * j / segs)) * r) for j in range(segs)]
            rings.append(ring)
        faces = []
        for k in range(len(rings) - 1):
            for j in range(segs):
                faces.append(bm.faces.new((rings[k][j], rings[k][(j + 1) % segs], rings[k + 1][(j + 1) % segs], rings[k + 1][j])))
        if cap:
            faces.append(bm.faces.new(list(reversed(rings[0]))))
            faces.append(bm.faces.new(rings[-1]))
        self._faces(faces, mat)

    def torus(self, mat, center, R, r, sy=1.0, segs=28, minor=8):
        bm = self.bm
        rings = []
        for i in range(segs):
            a = TAU * i / segs
            ring = []
            for j in range(minor):
                b = TAU * j / minor
                rr = R + r * math.cos(b)
                ring.append(bm.verts.new((center[0] + rr * math.sin(a), center[1] - rr * math.cos(a) * sy, center[2] + r * math.sin(b))))
            rings.append(ring)
        faces = [bm.faces.new((rings[i][j], rings[(i + 1) % segs][j], rings[(i + 1) % segs][(j + 1) % minor], rings[i][(j + 1) % minor])) for i in range(segs) for j in range(minor)]
        self._faces(faces, mat)

    def apply(self, obj):
        me = obj.data
        me.clear_geometry()
        me.materials.clear()
        for n in self.mats:
            me.materials.append(MAT[n])
        self.bm.to_mesh(me)
        self.bm.free()
        for a in list(me.color_attributes):
            me.color_attributes.remove(a)
        col = me.color_attributes.new('Color', 'BYTE_COLOR', 'CORNER')
        for d in col.data:
            d.color = (1, 1, 1, 1)
        me.color_attributes.active_color = col
        me.update()


def spline(ctrl, n=24):
    """Catmull-Rom à travers les points de contrôle [(x, y, z, r)]."""
    P = [Vector(c[:3]) for c in ctrl]
    R = [c[3] for c in ctrl]
    out, rad = [], []
    P2 = [P[0]] + P + [P[-1]]
    R2 = [R[0]] + R + [R[-1]]
    segs = len(P) - 1
    for i in range(n + 1):
        u = i / n * segs
        k = min(int(u), segs - 1)
        t = u - k
        p0, p1, p2, p3 = P2[k], P2[k + 1], P2[k + 2], P2[k + 3]
        t2, t3 = t * t, t * t * t
        out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3))
        rad.append(R2[k + 1] + (R2[k + 2] - R2[k + 1]) * t)
    return out, rad


def rotz(deg):
    return Matrix.Rotation(math.radians(deg), 3, 'Z')


def roty(deg):
    return Matrix.Rotation(math.radians(deg), 3, 'Y')


# ------------------------------------------------------------------ tête
def build_head():
    m = Mesh()
    # crâne un peu en œuf, joues pleines
    m.blob('C_SkinPale', (0, 0, 0.12), (0.118, 0.112, 0.128), u=20, v=14)
    for sx in (-1, 1):
        m.blob('C_SkinPale', (0.118 * sx, 0.0, 0.12), (0.022, 0.03, 0.04), u=10, v=6)  # oreilles
        m.blob('C_SkinPale', (0.06 * sx, -0.088, 0.085), (0.045, 0.035, 0.035), u=12, v=8)  # joues
    # gros nez rond qui tombe un peu
    m.blob('C_SkinPale', (0, -0.128, 0.095), (0.034, 0.042, 0.046), deform=lambda c: Vector((c.x, c.y - max(0, -c.z) * 0.25, c.z)), u=14, v=10)
    # yeux (amande sombre) et sourcils broussailleux
    for sx in (-1, 1):
        m.blob('C_Eye', (0.047 * sx, -0.107, 0.142), (0.017, 0.01, 0.024), rot=rotz(-12 * sx), u=10, v=6)
        m.blob('C_HairGrey', (0.052 * sx, -0.108, 0.178), (0.05, 0.022, 0.018), rot=rotz(14 * sx) @ roty(-12 * sx), u=12, v=6)
    # cheveux sur la nuque et les côtés
    m.blob('C_HairGrey', (0, 0.035, 0.1), (0.128, 0.105, 0.11), deform=lambda c: Vector((c.x * (1 + max(0, -c.z) * 2.2), c.y, c.z)), u=18, v=10)

    # barbe en goutte : large aux joues, pointe recourbée vers l'avant
    def beard(c):
        t = max(0.0, -c.z / 0.17)
        x = c.x * (1 - 0.72 * t ** 1.4)
        z = c.z if c.z > 0 else c.z * 1.9
        y = c.y - 0.06 * t * t
        wave = 1 + 0.07 * math.sin(c.x * 60) * min(1, t * 2)
        return Vector((x * wave, y, z))
    m.blob('C_HairGrey', (0, -0.07, 0.03), (0.11, 0.07, 0.17), deform=beard, u=20, v=14)
    # moustache tombante
    for sx in (-1, 1):
        pts, rad = spline([(0.0, -0.138, 0.07, 0.016), (0.04 * sx, -0.135, 0.062, 0.02), (0.085 * sx, -0.115, 0.03, 0.014), (0.1 * sx, -0.1, -0.01, 0.004)], 10)
        m.tube(pts, rad, 'C_HairGrey', segs=8)

    # chapeau : bord ondulé qui tombe devant (z <= 0.232 : compatible avec les tenues)
    def brim_z(th, t):
        return -0.035 * t * (0.6 + 0.4 * math.cos(th)) + 0.008 * t * math.sin(5 * th)
    m.lathe([(0.12, 0.226), (0.2, 0.222), (0.28, 0.214), (0.335, 0.2), (0.33, 0.19), (0.27, 0.2), (0.18, 0.208), (0.12, 0.212)], 'C_ClothBlue', segs=36,
            rmod=lambda th, t: 1 + 0.035 * math.sin(5 * th) * min(1, t * 3),
            zmod=lambda th, t: brim_z(th, 1 - abs(2 * t - 1) if t > 0.5 else min(1, t * 1.6)))
    # cône courbé vers l'arrière, pointe qui retombe
    pts, rad = spline([(0, 0.0, 0.215, 0.152), (0, 0.005, 0.32, 0.12), (0, 0.025, 0.43, 0.085), (0, 0.07, 0.53, 0.055), (0, 0.15, 0.6, 0.032), (0, 0.24, 0.6, 0.016), (0, 0.29, 0.555, 0.004)], 26)
    m.tube(pts, rad, 'C_ClothBlue', segs=18)
    # bande dorée et petite étoile
    m.torus('C_Gold', (0, 0.0, 0.245), 0.146, 0.017, segs=32)
    m.blob('C_Gold', (0, -0.125, 0.33), (0.028, 0.012, 0.028), rot=Matrix.Rotation(math.radians(-15), 3, 'X'), u=5, v=4, smooth=False)
    m.apply(bpy.data.objects[B + '__head'])


# ------------------------------------------------------------------ buste
def build_torso():
    m = Mesh()
    m.lathe([(0.07, 0.47), (0.15, 0.44), (0.2, 0.38), (0.195, 0.28), (0.175, 0.15), (0.165, 0.02), (0.165, -0.04)], 'C_ClothBlue', segs=24, sy=0.72, cap_top=True)
    # mantelet festonné sur les épaules
    m.lathe([(0.09, 0.49), (0.17, 0.46), (0.25, 0.4), (0.285, 0.31), (0.29, 0.24), (0.27, 0.235), (0.24, 0.3), (0.2, 0.4)], 'C_ClothBlueLight', segs=32, sy=0.8,
            zmod=lambda th, t: (0.035 * abs(math.sin(4 * th)) - 0.02) * min(1, max(0, (t - 0.45) * 3)))
    # col haut évasé, ouvert devant
    m.lathe([(0.15, 0.63), (0.135, 0.55), (0.12, 0.46), (0.11, 0.46), (0.124, 0.55), (0.139, 0.622)], 'C_ClothBlue', segs=16, sy=0.85,
            arc=(math.radians(70), math.radians(290)), rmod=lambda th, t: 1 + 0.2 * (1 - min(t, 1 - t) * 2))
    # cou et fermoir
    m.lathe([(0.045, 0.54), (0.048, 0.46)], 'C_SkinPale', segs=12)
    m.blob('C_Gold', (0, -0.15, 0.4), (0.04, 0.02, 0.04), u=12, v=8)
    m.blob('C_Orb', (0, -0.168, 0.4), (0.018, 0.01, 0.018), u=8, v=6)
    m.apply(bpy.data.objects[B + '__torso'])


# ------------------------------------------------------------------ robe (hanches)
def build_hips():
    m = Mesh()
    m.torus('C_Gold', (0, 0, 0.035), 0.168, 0.026, sy=0.76, segs=28)
    m.blob('C_Gold', (0, -0.135, 0.035), (0.04, 0.02, 0.035), u=10, v=6)

    def folds(th, t):
        return 1 + 0.07 * t * math.sin(7 * th) + 0.08 * t * max(0, math.cos(th + math.pi)) * 0.6

    def hem(th, t):
        return 0.03 * t ** 3 * math.sin(7 * th + 1.2)
    prof = [(0.166, 0.06), (0.175, -0.05), (0.2, -0.25), (0.24, -0.45), (0.29, -0.65), (0.34, -0.83), (0.37, -0.92), (0.34, -0.935), (0.29, -0.9)]
    m.lathe(prof, 'C_ClothBlue', segs=42, sy=0.84, rmod=folds, zmod=hem, cap_bot=True)
    # écharpe qui pend de la ceinture
    pts, rad = spline([(0.07, -0.142, 0.03, 0.03), (0.085, -0.17, -0.15, 0.03), (0.075, -0.205, -0.36, 0.027), (0.09, -0.225, -0.5, 0.022)], 14)
    m.tube(pts, rad, 'C_ClothBlueLight', segs=10, flat=0.35)
    # bouts de bottes sous l'ourlet
    for sx in (-1, 1):
        m.blob('C_LeatherDark', (0.095 * sx, -0.25, -0.925), (0.065, 0.11, 0.045), deform=lambda c: Vector((c.x, c.y, max(c.z, -0.03))), u=12, v=8)
    m.apply(bpy.data.objects[B + '__hips'])


# ------------------------------------------------------------------ bras
def build_arm(side):
    sx = 1 if side == 'L' else -1
    m = Mesh()
    m.lathe([(0.0, 0.07), (0.06, 0.055), (0.075, 0.0), (0.07, -0.15), (0.072, -0.3), (0.06, -0.33)], 'C_ClothBlue', segs=16, cap_bot=True)
    m.apply(bpy.data.objects[f'{B}__arm_{side}'])

    m = Mesh()
    # manche cloche festonnée, doublée
    wave = lambda th, t: 0.022 * t ** 2 * math.sin(5 * th) - 0.03 * t ** 2 * math.cos(th)  # plus longue derrière
    m.lathe([(0.064, 0.03), (0.074, -0.05), (0.095, -0.13), (0.13, -0.2), (0.15, -0.235)], 'C_ClothBlue', segs=22, zmod=wave, center=(0.008 * sx, -0.01, 0))
    m.lathe([(0.143, -0.233), (0.12, -0.2), (0.085, -0.14), (0.06, -0.06)], 'C_ClothBlueLight', segs=22, zmod=lambda th, t: wave(th, 1 - t), center=(0.008 * sx, -0.01, 0))
    m.torus('C_Gold', (0.008 * sx, -0.01, -0.226), 0.145, 0.012, segs=28)
    m.lathe([(0.036, -0.12), (0.038, -0.25)], 'C_SkinPale', segs=10)
    m.apply(bpy.data.objects[f'{B}__forearm_{side}'])


def build_hand(side):
    sx = 1 if side == 'L' else -1
    m = Mesh()
    # main en moufle, pouce vers l'avant
    m.blob('C_SkinPale', (0, -0.012, -0.06), (0.04, 0.05, 0.062), u=14, v=10)
    m.blob('C_SkinPale', (-0.028 * sx, -0.05, -0.035), (0.017, 0.028, 0.02), rot=Matrix.Rotation(math.radians(-30), 3, 'X'), u=10, v=6)
    if side == 'R':
        # bâton noueux légèrement tordu
        ctrl = []
        for k in range(9):
            z = -0.95 + k * 0.215
            ctrl.append((0.012 * math.sin(k * 1.7), -0.05 + 0.01 * math.cos(k * 1.3), z, 0.026 - 0.004 * (k / 8)))
        pts, rad = spline(ctrl, 40)
        m.tube(pts, rad, 'C_Wood', segs=10)
        for z in (-0.55, -0.1, 0.35):
            m.blob('C_Wood', (0.012, -0.05, z), (0.034, 0.03, 0.04), u=10, v=6)
        # trois griffes de bois qui enserrent l'orbe
        for a in (0, 120, 240):
            ar = math.radians(a)
            dx, dy = math.sin(ar), -math.cos(ar)
            c = (0, -0.05)
            pts, rad = spline([(c[0], c[1], 0.76, 0.02), (c[0] + dx * 0.06, c[1] + dy * 0.06, 0.8, 0.016), (c[0] + dx * 0.085, c[1] + dy * 0.085, 0.88, 0.012),
                               (c[0] + dx * 0.05, c[1] + dy * 0.05, 0.96, 0.006)], 14)
            m.tube(pts, rad, 'C_Wood', segs=8)
        m.blob('C_Orb', (0, -0.05, 0.87), (0.066, 0.066, 0.066), u=16, v=12)
    m.apply(bpy.data.objects[f'{B}__hand_{side}'])


build_head()
build_torso()
build_hips()
for s in ('L', 'R'):
    build_arm(s)
    build_hand(s)
print('mage stylisé ok', {p: len(bpy.data.objects[B + p].data.vertices) for p in ['__head', '__torso', '__hips', '__forearm_L', '__hand_R']})
