# Compagnons stylisés (companions.glb, dungeon_kit.blend) : même démarche que les ennemis.
# Chaque partie (body, head, leg_*, tail, wing_*) garde son objet, son pivot et son nom : les animations
# procédurales de anim.js restent valides. Face vers -Y, Z en haut.
# Usage dans Blender : exec de stylize_lib.py, de build_enemies_stylized.py (Rig, put, bb), puis de ce fichier ;
# build_pets() ou build_pets(['pet_chien']).
import bpy, bmesh, math, random
from mathutils import Vector, Matrix

PET = {}


def pet(fn):
    PET['pet_' + fn.__name__] = fn
    return fn


# ------------------------------------------------------------------ pièces communes
def peye(m, c, r, iris, look=(0, -1, 0), white=None, lid=None):
    """Œil rond et brillant (iris, pupille, reflet), éventuellement cerclé de blanc et surmonté d'une paupière."""
    c = Vector(c)
    L = Vector(look).normalized()
    if white:
        m.blob(white, c, (r * 1.05, r * 0.85, r * 1.05), u=12, v=8)
    m.blob(iris, c + L * r * (0.28 if white else 0.0), (r * (0.82 if white else 1.0), r * 0.72, r * (0.86 if white else 1.0)), u=12, v=8)
    m.blob('P_Pupil', c + L * r * (0.68 if white else 0.6), (r * 0.42, r * 0.3, r * 0.52), u=8, v=6)
    m.blob('P_Shine', c + L * r * 0.8 + Vector((r * 0.28, 0, r * 0.32)), (r * 0.2,) * 3, u=6, v=4)
    if lid:
        m.blob(lid, c + Vector((0, 0, r * 0.3)), (r * 1.2, r * 0.95, r * 0.65), u=10, v=6,
               deform=lambda q: Vector((q.x, q.y, max(q.z, -0.05 * r))))


def torso(m, rig, fur, belly=None, chest=0.25, tuck=0.35, arch=0.1, shrink=0.0, patch=None):
    """Corps continu : poitrail profond à l'avant, ventre qui remonte vers l'arrière, dos légèrement voûté."""
    lo, hi = rig.bb('body')
    W, L, H = (hi.x - lo.x) / 2 * (1 - shrink), (hi.y - lo.y) / 2 * (1 - shrink), (hi.z - lo.z) / 2 * (1 - shrink)
    cy, cz = (hi.y + lo.y) / 2, (hi.z + lo.z) / 2

    def deform(c):
        t = c.y / L  # -1 avant, +1 arrière
        x = c.x * (1 + 0.08 * (-t))
        z = c.z
        if c.z < 0:
            z = c.z * (1 + chest * max(0, -t) - tuck * max(0, t))
        z += H * arch * (1 - t * t) * (1 if c.z > 0 else 0.4)
        return Vector((x, c.y, z))
    m.blob(fur, (0, cy, cz), (W, L, H), u=24, v=14, deform=deform)
    if belly:
        m.blob(belly, (0, cy - L * 0.3, cz - H * 0.42), (W * 0.72, L * 0.55, H * 0.6), u=16, v=10)
    if patch:
        m.blob(patch, (0, cy + L * 0.08, cz), (W * 1.02, L * 0.62, H * 1.02), u=20, v=12,
               deform=lambda c: (lambda v: Vector((v.x, v.y, max(v.z, H * 0.35))))(deform(c)))
    return W, L, H, cy, cz


def neck(m, rig, fur, r0, r1, back=0.75, up=0.3):
    """Cou qui relie le poitrail au pivot de la tête."""
    lo, hi = rig.bb('body')
    L, H = (hi.y - lo.y) / 2, (hi.z - lo.z) / 2
    hp = rig.loc('head')
    a = Vector((0, lo.y * back, H * up))
    m.curve([(*a, r0), (*((a + hp) / 2 + Vector((0, 0, 0.02))), (r0 + r1) / 2), (*hp, r1)], fur, n=10, segs=14)


def leg(m, rig, k, fur, paw, r, claws=None, toes=3, hip=1.0, paw_mt=None, lift=0.0, straight=False):
    """Patte articulée : cuisse/épaule charnue, coude ou jarret, patte posée au sol avec doigts."""
    g = rig.ground(k)
    h = -g
    back = k[4] == 'B'
    if back:
        m.blob(fur, (0, 0.01 * h, -0.04 * h), (r * 1.25 * hip, r * 1.6 * hip, r * 1.9 * hip), u=14, v=10)
        ctrl = [(0, 0.0, -0.1 * h, r * 1.05), (0, -0.07 * h, -0.4 * h, r * 0.82), (0, 0.1 * h, -0.72 * h, r * 0.56), (0, 0.05 * h, -0.96 * h, r * 0.5)]
    else:
        m.blob(fur, (0, 0.0, -0.03 * h), (r * 1.1 * hip, r * 1.3 * hip, r * 1.7 * hip), u=14, v=10)
        ctrl = [(0, 0.0, -0.08 * h, r * 1.0), (0, 0.04 * h, -0.45 * h, r * 0.74), (0, 0.0, -0.8 * h, r * 0.56), (0, -0.03 * h, -0.96 * h, r * 0.52)]
    if straight:
        ctrl = [(0, 0, c[2], c[3]) for c in ctrl]
    m.curve(ctrl, fur, n=12, segs=12)
    py = ctrl[-1][1]
    pm = paw_mt or fur
    m.blob(pm, (0, py - r * 0.3, g + r * 0.45), (r * 0.82, r * 1.05, r * 0.48), u=12, v=8)
    for i in range(toes):
        x = (i - (toes - 1) / 2) * r * 0.5
        m.blob(pm, (x, py - r * 1.05, g + r * 0.3), (r * 0.27, r * 0.33, r * 0.28), u=8, v=6)
        if claws:
            m.cone(claws, (x, py - r * 1.25, g + r * 0.32), (x, py - r * 1.62, g + 0.002), r * 0.12, segs=5, bend=(0, -r * 0.05, r * 0.08))


def bushy(m, pts, rads, mt, tip=None, tip_from=0.75, segs=14, fluff=0.0, seed=0):
    """Queue touffue : chapelet de boules qui se chevauchent le long d'une spline."""
    ps, rs = spline([(*p, r) for p, r in zip(pts, rads)], 12)
    rng = random.Random(seed)
    for i, (p, r) in enumerate(zip(ps, rs)):
        t = i / (len(ps) - 1)
        mt_i = tip if (tip and t >= tip_from) else mt
        d = (ps[min(i + 1, len(ps) - 1)] - ps[max(i - 1, 0)]).normalized()
        q = d.to_track_quat('Z', 'Y').to_matrix()
        seg = (ps[min(i + 1, len(ps) - 1)] - ps[max(i - 1, 0)]).length * 0.75
        m.blob(mt_i, p, (r, r, max(r * 1.1, seg)), rot=q, u=segs, v=10, rough=0.06 * (1 + fluff), seed=rng.randint(0, 99))
    if tip:  # pinceau de poils au bout
        d = (ps[-1] - ps[-2]).normalized()
        m.cone(tip, ps[-1], ps[-1] + d * rs[-1] * 2.2, rs[-1] * 0.9, segs=8)


def ear(m, base, tip, w, mt, inner=None, bend=(0, 0, 0), flat=0.35):
    """Oreille pointue : cône aplati, avec intérieur coloré."""
    base, tip = Vector(base), Vector(tip)
    d = tip - base
    q = d.normalized().to_track_quat('Z', 'Y').to_matrix()
    L = d.length
    m.blob(mt, base + d / 2 + Vector(bend), (w, w, L / 2), rot=q, u=12, v=8, deform=lambda c: Vector((c.x * (1 - 0.9 * max(0.0, (c.z / (L / 2) + 1) / 2) ** 1.4), c.y * flat, c.z)))
    if inner:
        m.blob(inner, base + d * 0.46 + Vector(bend) + q @ Vector((0, -w * flat * 0.55, 0)), (w * 0.6, w * 0.6, L * 0.36), rot=q, u=10, v=6,
               deform=lambda c: Vector((c.x * (1 - 0.9 * max(0.0, (c.z / (L * 0.36) + 1) / 2) ** 1.4), c.y * flat * 0.6, c.z)))


# ------------------------------------------------------------------ chien
@pet
def chien():
    rig = Rig('pet_chien')
    m = Mesh()
    torso(m, rig, 'P_Dog', belly='P_DogBelly', patch='P_DogSaddle', chest=0.3, tuck=0.3)
    neck(m, rig, 'P_Dog', 0.1, 0.085)
    put(rig, 'body', m)
    # tête : crâne rond, museau court et franc, oreilles tombantes, langue, foulard rouge et médaille
    m = Mesh()
    m.blob('P_Dog', (0, 0.0, 0.04), (0.1, 0.11, 0.095), u=18, v=12)
    m.blob('P_DogBelly', (0, -0.13, -0.0), (0.06, 0.09, 0.055), u=16, v=10,
           deform=lambda c: Vector((c.x * (1 - 0.25 * max(0, -c.y / 0.09)), c.y, c.z)))
    m.blob('P_DogBelly', (0, -0.1, -0.06), (0.05, 0.07, 0.03), u=12, v=8)
    m.blob('P_Nose', (0, -0.215, 0.02), (0.028, 0.02, 0.022), u=10, v=8)
    m.blob('C_ClothRed', (0, -0.19, -0.065), (0.022, 0.035, 0.007), u=10, v=6, rot=rotx(-30))  # langue
    for s in (1, -1):
        peye(m, (s * 0.048, -0.085, 0.065), 0.024, 'P_DogEye', look=(s * 0.35, -0.9, 0.1), white='P_EyeWhite')
        m.blob('P_DogSaddle', (s * 0.105, 0.0, 0.0), (0.03, 0.055, 0.1), rot=roty(s * 18) @ rotx(-10), u=12, v=8,
               deform=lambda c: Vector((c.x, c.y * (1 + 0.4 * max(0, -c.z / 0.1)), c.z)))
    # tache sur l'œil gauche
    m.blob('P_DogSaddle', (0.05, -0.06, 0.085), (0.045, 0.04, 0.04), u=10, v=6)
    # foulard noué
    m.lathe([(0.088, 0.0), (0.1, -0.04), (0.098, -0.075)], 'C_ClothRed', segs=22, center=(0, 0.07, -0.08), sy=1.05)
    m.blob('C_ClothRed', (0, -0.04, -0.15), (0.06, 0.03, 0.06), rot=rotx(20), u=10, v=6,
           deform=lambda c: Vector((c.x * (1 - 0.8 * max(0, -c.z / 0.06)), c.y, c.z)))
    m.blob('C_Gold', (0, -0.025, -0.115), (0.02, 0.008, 0.02), u=10, v=6)
    put(rig, 'head', m)
    for k in ('leg_FL', 'leg_FR', 'leg_BL', 'leg_BR'):
        m = Mesh()
        leg(m, rig, k, 'P_Dog', 'P_DogBelly', 0.045, toes=3)
        put(rig, k, m)
    m = Mesh()
    bushy(m, [(0, 0, 0), (0, 0.07, 0.08), (0, 0.11, 0.18), (0, 0.06, 0.25)], [0.035, 0.03, 0.025, 0.02], 'P_Dog', tip='P_DogBelly', tip_from=0.8, segs=10)
    put(rig, 'tail', m)


# ------------------------------------------------------------------ loup
@pet
def loup():
    rig = Rig('pet_loup')
    m = Mesh()
    W, L, H, cy, cz = torso(m, rig, 'P_Wolf', belly='P_WolfBelly', patch='P_WolfDark', chest=0.35, tuck=0.45, arch=0.06)
    neck(m, rig, 'P_Wolf', 0.13, 0.1)
    # collerette de poils sur le poitrail et l'échine
    rng = random.Random(3)
    for i in range(9):
        a = math.pi * (-0.5 + i / 8)
        m.cone('P_WolfBelly', (math.sin(a) * W * 0.75, cy - L * 0.75, cz + math.cos(a) * H * 0.35 - 0.04), (math.sin(a) * W * 0.95, cy - L * 0.92, cz + math.cos(a) * H * 0.2 - 0.11), 0.045, segs=6)
    for i in range(6):
        y = cy - L * 0.4 + i * L * 0.18
        m.cone('P_WolfDark', (0, y, cz + H * 1.02), (0, y + 0.07, cz + H * 1.22 - i * 0.01), 0.045, segs=6)
    put(rig, 'body', m)
    # tête : museau long, joues en pointes, oreilles dressées, regard jaune
    m = Mesh()
    m.blob('P_Wolf', (0, 0.0, 0.05), (0.11, 0.12, 0.1), u=18, v=12)
    m.blob('P_Wolf', (0, -0.17, 0.0), (0.055, 0.13, 0.05), u=16, v=10,
           deform=lambda c: Vector((c.x * (1 - 0.35 * max(0, -c.y / 0.13)), c.y, c.z - 0.02 * max(0, -c.y / 0.13))))
    m.blob('P_WolfBelly', (0, -0.16, -0.04), (0.05, 0.12, 0.03), u=14, v=8)
    m.blob('P_Nose', (0, -0.3, 0.0), (0.024, 0.02, 0.02), u=10, v=8)
    for s in (1, -1):
        peye(m, (s * 0.05, -0.095, 0.075), 0.02, 'P_WolfEye', look=(s * 0.35, -0.9, 0.05), lid='P_WolfDark')
        ear(m, (s * 0.06, 0.03, 0.12), (s * 0.085, 0.06, 0.23), 0.05, 'P_Wolf', inner='P_WolfEarIn')
        for j in range(3):  # joues ébouriffées
            m.cone('P_WolfBelly', (s * 0.07, -0.02 + j * 0.03, -0.02 - j * 0.02), (s * 0.125, 0.01 + j * 0.035, -0.05 - j * 0.025), 0.03, segs=6)
    for s in (1, -1):  # crocs
        m.cone('P_Tooth' if bpy.data.materials.get('P_Tooth') else 'C_Bone', (s * 0.025, -0.26, -0.025), (s * 0.025, -0.262, -0.055), 0.009, segs=5)
    put(rig, 'head', m)
    for k in ('leg_FL', 'leg_FR', 'leg_BL', 'leg_BR'):
        m = Mesh()
        leg(m, rig, k, 'P_Wolf', 'P_WolfDark', 0.05, claws='P_Claw', toes=3)
        put(rig, k, m)
    m = Mesh()
    bushy(m, [(0, 0, 0), (0, 0.12, -0.08), (0, 0.24, -0.22), (0, 0.27, -0.32)], [0.045, 0.06, 0.055, 0.03], 'P_Wolf', tip='P_WolfDark', tip_from=0.78, fluff=0.15, seed=4)
    put(rig, 'tail', m)


# ------------------------------------------------------------------ ours
@pet
def ours():
    rig = Rig('pet_ours')
    m = Mesh()
    W, L, H, cy, cz = torso(m, rig, 'P_Bear', chest=0.15, tuck=0.15, arch=0.05, shrink=0.04)
    # bosse d'épaules
    m.blob('P_Bear', (0, cy - L * 0.35, cz + H * 0.55), (W * 0.75, L * 0.45, H * 0.5), u=16, v=10, rough=0.04)
    m.blob('P_BearDark', (0, cy - L * 0.3, cz - H * 0.5), (W * 0.7, L * 0.6, H * 0.45), u=16, v=10)
    neck(m, rig, 'P_Bear', 0.25, 0.2, up=0.15)
    put(rig, 'body', m)
    m = Mesh()
    m.blob('P_Bear', (0, -0.06, 0.06), (0.2, 0.19, 0.18), u=20, v=14, deform=lambda c: Vector((c.x * (1 + 0.1 * max(0, -c.z / 0.18)), c.y, c.z)))
    m.blob('P_BearMuzzle', (0, -0.25, -0.02), (0.1, 0.1, 0.075), u=16, v=10)
    m.blob('P_Nose', (0, -0.345, 0.02), (0.045, 0.03, 0.03), u=12, v=8)
    m.blob('P_BearDark', (0, -0.33, -0.04), (0.03, 0.012, 0.012), u=8, v=4)
    for s in (1, -1):
        peye(m, (s * 0.085, -0.215, 0.1), 0.032, 'P_BearDark', look=(s * 0.3, -0.9, 0.05))
        m.blob('P_Bear', (s * 0.14, -0.06, 0.2), (0.06, 0.035, 0.06), u=12, v=8)
        m.blob('P_BearMuzzle', (s * 0.14, -0.078, 0.2), (0.038, 0.02, 0.038), u=10, v=6)
    put(rig, 'head', m)
    for k in ('leg_FL', 'leg_FR', 'leg_BL', 'leg_BR'):
        m = Mesh()
        leg(m, rig, k, 'P_Bear', 'P_BearDark', 0.11, claws='C_Bone', toes=4, hip=1.0, straight=True)
        put(rig, k, m)
    m = Mesh()
    m.blob('P_Bear', (0, 0.03, 0.0), (0.05, 0.045, 0.045), u=10, v=8, rough=0.15)
    put(rig, 'tail', m)


# ------------------------------------------------------------------ chat noir
@pet
def chat():
    rig = Rig('pet_chat')
    m = Mesh()
    W, L, H, cy, cz = torso(m, rig, 'P_Cat', chest=0.15, tuck=0.25, arch=0.18, shrink=0.05)
    neck(m, rig, 'P_Cat', 0.065, 0.06, up=0.4)
    # collier et lune d'argent
    hp = rig.loc('head')
    m.torus('P_CatCollar', (0, hp.y + 0.02, hp.z - 0.035), 0.062, 0.012, rot=rotx(-35), segs=20, minor=6)
    m.blob('P_CatMoon', (0, hp.y - 0.045, hp.z - 0.08), (0.022, 0.008, 0.022), u=10, v=6)
    put(rig, 'body', m)
    m = Mesh()
    m.blob('P_Cat', (0, -0.055, 0.075), (0.105, 0.09, 0.085), u=20, v=14, deform=lambda c: Vector((c.x * (1 + 0.15 * max(0, -c.z / 0.085)), c.y, c.z)))
    m.blob('P_CatDark', (0, -0.13, 0.04), (0.04, 0.03, 0.028), u=12, v=8)
    m.blob('P_CatEarIn', (0, -0.152, 0.055), (0.012, 0.008, 0.009), u=8, v=6)
    for s in (1, -1):
        peye(m, (s * 0.044, -0.112, 0.095), 0.032, 'P_CatEye', look=(s * 0.3, -0.9, 0.05))
        ear(m, (s * 0.06, -0.04, 0.135), (s * 0.085, -0.03, 0.2), 0.04, 'P_Cat', inner='P_CatEarIn')
        for j in range(3):  # moustaches
            m.curve([(s * 0.03, -0.145, 0.035 - j * 0.008, 0.0025), (s * 0.11, -0.15, 0.04 - j * 0.015, 0.002), (s * 0.172, -0.13, 0.03 - j * 0.03, 0.0012)], 'P_CatEarIn', n=6, segs=4)
    put(rig, 'head', m)
    for k in ('leg_FL', 'leg_FR', 'leg_BL', 'leg_BR'):
        m = Mesh()
        leg(m, rig, k, 'P_Cat', 'P_CatDark', 0.034, toes=3, hip=1.1)
        put(rig, k, m)
    m = Mesh()
    m.curve([(0, 0, 0, 0.022), (0.01, 0.1, 0.06, 0.02), (0.02, 0.12, 0.2, 0.018), (0.07, 0.08, 0.31, 0.016), (0.1, 0.03, 0.34, 0.012)], 'P_Cat', n=20, segs=10)
    put(rig, 'tail', m)


# ------------------------------------------------------------------ dragonnet
def frame(d, side=(1, 0, 0)):
    """Repère dont l'axe Z suit d et l'axe X reste au plus près de side (pour orienter lames et plaques)."""
    z = Vector(d).normalized()
    x = Vector(side)
    x = (x - z * x.dot(z)).normalized()
    return Matrix((x, z.cross(x), z)).transposed()


def blade(m, base, tip, w, th, mt, side=(1, 0, 0), sweep=0.0, u=10, v=8):
    """Lame pointue et plate (piquant de crête, frange) : fine selon side, large de w, courbée vers l'arrière par sweep."""
    base, tip = Vector(base), Vector(tip)
    d = tip - base
    L = d.length

    def deform(c):
        t = min(1.0, max(0.0, (c.z / (L / 2) + 1) / 2))  # 0 base, 1 pointe
        k = (1 - t) ** 0.9
        return Vector((c.x * k, c.y * k + sweep * L * t * t, c.z))
    m.blob(mt, base + d / 2, (th, w, L / 2), rot=frame(d, side), u=u, v=v, deform=deform)


def scale_strip(m, pts, rads, mt, nrm, w=0.6, gap=1, th=0.3):
    """Plaques transversales (gorge, ventre de la queue) posées sous une spline, côté nrm(i)."""
    for i in range(1, len(pts) - 1, gap):
        d = (pts[i + 1] - pts[i - 1]).normalized()
        n = nrm(d)
        r = rads[i]
        rot = Matrix((d.cross(n), d, n)).transposed()
        seg = (pts[i + 1] - pts[i - 1]).length * 0.42
        m.blob(mt, pts[i] + n * r * 0.76, (r * w, seg, r * th), rot=rot, u=10, v=6,
               deform=lambda c, r=r: Vector((c.x, c.y, c.z + 1.6 * c.x * c.x / r)))


def dragon_eye(m, c, r, look, brow):
    """Œil de reptile : iris doré lumineux, pupille fendue, reflet, arcade sourcilière qui le recouvre en partie."""
    c = Vector(c)
    L = Vector(look).normalized()
    m.blob('P_DragonEye', c, (r, r * 0.8, r * 0.9), u=12, v=8)
    m.blob('P_Pupil', c + L * r * 0.66, (r * 0.16, r * 0.24, r * 0.7), u=8, v=6, )
    m.blob('P_Shine', c + L * r * 0.82 + Vector((r * 0.25, 0, r * 0.35)), (r * 0.18,) * 3, u=6, v=4)
    s = 1 if c.x > 0 else -1
    m.blob(brow, c + Vector((s * r * 0.05, -r * 0.1, r * 0.62)), (r * 1.3, r * 1.15, r * 0.55), rot=roty(-s * 14) @ rotx(-8), u=12, v=6,
           deform=lambda q: Vector((q.x, q.y, max(q.z, -0.1 * r))))


def dragon_leg(m, rig, k):
    """Patte de dragon : épaule ou cuisse musclée, patte arrière digitigrade, pied sombre à 3 doigts griffus + ergot."""
    g = rig.ground(k)
    back = k[4] == 'B'
    S, D, C = 'P_Dragon', 'P_DragonDark', 'P_DragonHorn'
    if back:
        m.blob(S, (0, 0.012, -0.045), (0.062, 0.088, 0.1), u=16, v=10)  # cuisse
        ctrl = [(0, 0.0, -0.06, 0.05), (0, -0.045, -0.17, 0.042), (0, 0.055, g * 0.74, 0.031), (0, 0.02, g + 0.04, 0.028)]
        knee = Vector((0, -0.05, -0.17))
    else:
        m.blob(S, (0, 0.0, -0.05), (0.046, 0.056, 0.09), u=16, v=10)  # épaule
        ctrl = [(0, 0.0, -0.05, 0.044), (0, 0.035, -0.17, 0.037), (0, -0.005, g * 0.75, 0.029), (0, -0.015, g + 0.04, 0.028)]
        knee = Vector((0, 0.04, -0.17))
    m.curve(ctrl, S, n=14, segs=12)
    # écailles sombres sur le devant du membre, ergot au coude
    if back:
        hock = Vector(ctrl[2][:3])
        m.cone(C, hock + Vector((0, 0.022, 0)), hock + Vector((0, 0.06, 0.015)), 0.011, segs=5)
    else:
        m.cone(C, knee + Vector((0, 0.025, 0)), knee + Vector((0, 0.07, 0.02)), 0.012, segs=5)
    fy = ctrl[-1][1]
    m.blob(D, (0, fy - 0.025, g + 0.022), (0.036, 0.05, 0.024), u=12, v=8)
    for i, a in enumerate((-24, 0, 24)):
        dx = math.sin(math.radians(a))
        dy = -math.cos(math.radians(a))
        b = Vector((dx * 0.025, fy - 0.03 + dy * 0.035, g + 0.016))
        m.blob(D, b, (0.014, 0.024, 0.014), rot=rotz(a), u=8, v=6)
        tipb = b + Vector((dx * 0.022, dy * 0.022, 0.002))
        m.cone(C, tipb, tipb + Vector((dx * 0.03, dy * 0.03, -0.014)), 0.008, segs=5, bend=(0, 0, 0.005))
    m.cone(C, (0, fy + 0.02, g + 0.022), (0, fy + 0.05, g + 0.004), 0.007, segs=5)  # ergot


def dragon_wing(m, s, bone='P_Dragon', skin='P_DragonWing', claw='P_DragonHorn', S=1.0, attach=(0.02, 0.34, -0.1)):
    """Aile : bras osseux, pouce griffu, 4 doigts ; membrane en panneaux festonnés et un peu gonflés, veinée près des os."""
    V = lambda x, y, z: Vector((s * x * S, y * S, z * S))
    sh = V(0, 0, 0)
    elbow = V(0.2, 0.06, 0.2)
    wrist = V(0.41, 0.1, 0.28)
    tips = [V(0.74, 0.16, 0.25), V(0.72, 0.34, 0.11), V(0.6, 0.5, -0.02), V(0.38, 0.55, -0.09)]
    body = V(*attach)
    m.curve([(*sh, 0.032 * S), (*((sh + elbow) / 2 + V(0, 0, 0.015)), 0.028 * S), (*elbow, 0.022 * S), (*wrist, 0.017 * S)], bone, n=12, segs=8)
    m.blob(bone, wrist, (0.022 * S,) * 3, u=8, v=6)
    m.cone(claw, wrist + V(0, -0.005, 0.01), wrist + V(0.035, -0.05, 0.06), 0.012 * S, segs=5, bend=(0, -0.01 * S, 0.01 * S))  # pouce
    fingers = []
    for t in tips:
        mid = (wrist + t) / 2 + V(0, -0.015, 0.035)
        fingers.append([wrist, mid, t])
        m.curve([(*wrist, 0.013 * S), (*mid, 0.009 * S), (*t, 0.004 * S)], bone, n=10, segs=6)
    # bord du dernier panneau : poignet -> coude -> épaule -> flanc
    rest = [wrist, elbow, sh, body]

    def along(poly, t):
        seg = [(poly[i + 1] - poly[i]).length for i in range(len(poly) - 1)]
        tot = sum(seg)
        d = t * tot
        for i, sl in enumerate(seg):
            if d <= sl or i == len(seg) - 1:
                return poly[i].lerp(poly[i + 1], min(1.0, d / sl if sl else 0))
            d -= sl

    def finger_pt(f, t):
        a, b, c = f
        return a * (1 - t) ** 2 + b * 2 * t * (1 - t) + c * t * t

    edges = [lambda t, f=f: finger_pt(f, t) for f in fingers] + [lambda t: along(rest, t)]
    bmv = m.bm
    NU, NT = 6, 8
    faces = []
    for p in range(len(edges) - 1):
        A, B = edges[p], edges[p + 1]
        n = (A(1) - wrist).cross(B(1) - wrist).normalized()
        if n.z < 0:
            n = -n
        bow = 0.035 * S if p < len(edges) - 2 else 0.025 * S
        for side_off, flip in ((0.0025 * S, False), (-0.0025 * S, True)):
            grid = []
            for j in range(NT + 1):
                t = j / NT
                row = []
                if j == 0:
                    m.tint = (1, 1, 1)
                    v0 = bmv.verts.new(wrist + n * side_off)
                    m._tag()
                    grid.append([v0] * (NU + 1))
                    continue
                for i in range(NU + 1):
                    u = i / NU
                    tt = t * (1 - 0.28 * math.sin(math.pi * u))  # feston du bord de fuite
                    q = A(tt).lerp(B(tt), u)
                    q = q - n * bow * math.sin(math.pi * u) * math.sin(math.pi * min(1, tt * 1.15)) + n * side_off
                    m.tint = (lambda k: (k, k, k))(0.78 + 0.22 * math.sin(math.pi * u) ** 0.6)
                    row.append(bmv.verts.new(q))
                    m._tag()
                grid.append(row)
            for j in range(NT):
                for i in range(NU):
                    quad = (grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i])
                    try:
                        faces.append(bmv.faces.new(tuple(reversed(quad)) if flip ^ (s < 0) else quad))
                    except ValueError:  # quad dégénéré au poignet (t = 0) : on garde le triangle
                        tri = tuple(dict.fromkeys(quad))
                        if len(tri) == 3:
                            faces.append(bmv.faces.new(tuple(reversed(tri)) if flip ^ (s < 0) else tri))
    m.tint = (1, 1, 1)
    m._faces(faces, skin, smooth=True)


@pet
def dragon():
    rig = Rig('pet_dragon')
    S, B, D, C, Wg = 'P_Dragon', 'P_DragonBelly', 'P_DragonDark', 'P_DragonHorn', 'P_DragonWing'
    m = Mesh()
    # corps : poitrail profond, dos foncé (deux tons), épaules qui portent les ailes, cuisses arrière
    chest, tuck, arch = 0.4, 0.2, 0.12
    W, L, H, cy, cz = torso(m, rig, S, chest=chest, tuck=tuck, arch=arch)

    torso_v = [v.co.copy() for v in m.bm.verts]

    def under(y):  # bas du ventre, mesuré sur le maillage du torse
        return min((c.z for c in torso_v if abs(c.x) < 0.03 and abs(c.y - y) < 0.03), default=cz - H)

    def over(y):
        t = (y - cy) / L
        return cz + H + H * arch * (1 - t * t)
    for s in (1, -1):
        m.blob(S, (s * 0.07, -0.13, 0.07), (0.06, 0.085, 0.06), u=14, v=10)  # épaule
        m.blob(S, (s * 0.095, 0.17, 0.0), (0.06, 0.1, 0.105), u=14, v=10)  # hanche
    # plaques ventrales : bandes transversales qui épousent le ventre
    for i in range(8):
        y = -0.23 + i * 0.062
        t = (y - cy) / L
        w = W * 0.62 * (1 - 0.35 * max(0, t))
        m.blob(B, (0, y, under(y) + 0.014), (w, 0.034, 0.02), u=12, v=6,
               deform=lambda c, w=w: Vector((c.x, c.y, c.z + 0.055 * (c.x / w) ** 2)))
    # crête dorsale : lames qui grandissent vers le milieu du dos
    for i in range(7):
        y = -0.24 + i * 0.078
        t = (y - cy) / L
        h = 0.045 + 0.035 * (1 - t * t)
        z = over(y) - 0.012
        blade(m, (0, y, z), (0, y + 0.03, z + h), 0.026, 0.011, C, sweep=0.25)
    put(rig, 'body', m)

    # tête + cou (le cou fait partie de la tête dans ce rig)
    m = Mesh()
    neck = [(0, 0.27, -0.23, 0.098), (0, 0.17, -0.14, 0.084), (0, 0.08, -0.06, 0.072), (0, 0.015, 0.0, 0.068)]
    m.curve(neck, S, n=14, segs=16)
    pts, rad = spline(neck, 7)
    scale_strip(m, pts, rad, B, lambda d: Vector((0, -d.z, d.y)) if d.y < 0 else Vector((0, d.z, -d.y)))
    for i in range(1, len(pts) - 2):
        d = (pts[i + 1] - pts[i - 1]).normalized()
        up = Vector((0, d.z, -d.y)) if d.y < 0 else Vector((0, -d.z, d.y))
        b = pts[i] + up * rad[i] * 0.86
        blade(m, b, b + up * (0.032 + 0.006 * i) + Vector((0, 0.02, 0)), 0.02, 0.009, C, sweep=0.2)
    # crâne, museau allongé, mâchoire, menton clair
    m.blob(S, (0, -0.035, 0.045), (0.09, 0.095, 0.08), u=20, v=12)
    m.blob(S, (0, -0.165, 0.025), (0.063, 0.11, 0.048), u=18, v=10,
           deform=lambda c: Vector((c.x * (1 - 0.28 * max(0, -c.y / 0.11)), c.y, c.z + 0.012 * max(0, -c.y / 0.11) * (c.z > 0))))
    m.blob(S, (0, -0.13, -0.03), (0.06, 0.105, 0.03), u=16, v=8,
           deform=lambda c: Vector((c.x * (1 - 0.3 * max(0, -c.y / 0.105)), c.y, c.z)))  # mâchoire
    m.blob(B, (0, -0.12, -0.046), (0.046, 0.088, 0.017), u=14, v=8)  # menton
    for i in range(3):
        y = -0.06 - i * 0.05
        m.blob(B, (0, y + 0.03, -0.05 + i * 0.004), (0.036 - i * 0.004, 0.02, 0.012), u=8, v=4)
    for s in (1, -1):
        m.blob(S, (s * 0.022, -0.252, 0.05), (0.018, 0.02, 0.014), u=8, v=6)  # naseaux
        m.blob(D, (s * 0.026, -0.268, 0.052), (0.008, 0.006, 0.006), u=6, v=4)
        dragon_eye(m, (s * 0.056, -0.088, 0.076), 0.028, (s * 0.45, -0.85, 0.05), S)
        # grandes cornes annelées qui balaient vers l'arrière, cornes secondaires plus basses
        horn = [(s * 0.045, 0.0, 0.098, 0.026), (s * 0.068, 0.07, 0.14, 0.02), (s * 0.084, 0.15, 0.152, 0.012), (s * 0.088, 0.22, 0.125, 0.003)]
        m.curve(horn, C, n=14, segs=10)
        hp, hr = spline(horn, 6)
        for j in (1, 2, 3):
            q = (hp[j + 1] - hp[j - 1]).normalized()
            m.torus(D, hp[j], hr[j] * 0.98, hr[j] * 0.14, segs=12, minor=4, rot=frame(q, (1, 0, 0)))
        m.cone(C, (s * 0.075, 0.02, 0.045), (s * 0.125, 0.11, 0.055), 0.016, segs=6, bend=(s * 0.01, 0, 0.01))
        # frange des joues : piquants reliés par une petite membrane
        jaw = Vector((s * 0.07, -0.03, -0.005))
        ends = [Vector((s * 0.135, 0.04, 0.045)), Vector((s * 0.14, 0.05, -0.01)), Vector((s * 0.115, 0.04, -0.06))]
        for e in ends:
            m.cone(C, jaw, e, 0.011, segs=5)
        bm_ = m.bm
        vs = [bm_.verts.new(v) for v in (jaw, *ends)]
        vs2 = [bm_.verts.new(v.co + Vector((s * -0.003, 0, 0))) for v in vs]
        fr = [bm_.faces.new((vs[0], vs[i], vs[i + 1]) if s > 0 else (vs[0], vs[i + 1], vs[i])) for i in (1, 2)]
        fr += [bm_.faces.new((vs2[0], vs2[i + 1], vs2[i]) if s > 0 else (vs2[0], vs2[i], vs2[i + 1])) for i in (1, 2)]
        m._faces(fr, Wg, smooth=False)
        # crocs
        m.cone('P_Tooth', (s * 0.034, -0.215, -0.012), (s * 0.034, -0.212, -0.04), 0.0075, segs=5)
        m.cone('P_Tooth', (s * 0.045, -0.165, -0.01), (s * 0.046, -0.163, -0.03), 0.006, segs=5)
    # petite crête sur le crâne
    for i in range(2):
        b = Vector((0, -0.04 + i * 0.05, 0.115 - i * 0.005))
        blade(m, b, b + Vector((0, 0.02, 0.03)), 0.016, 0.008, C, sweep=0.2)
    put(rig, 'head', m)

    for k in ('leg_FL', 'leg_FR', 'leg_BL', 'leg_BR'):
        m = Mesh()
        dragon_leg(m, rig, k)
        put(rig, k, m)

    # queue épaisse à la base, effilée, ventre clair, crête de lames, fer de lance au bout
    m = Mesh()
    ctrl = [(0, -0.05, 0.01, 0.088), (0.0, 0.13, -0.06, 0.068), (0.06, 0.33, -0.15, 0.047), (0.15, 0.5, -0.2, 0.03), (0.22, 0.63, -0.2, 0.017), (0.25, 0.7, -0.18, 0.009)]
    m.curve(ctrl, S, n=28, segs=12)
    pts, rad = spline(ctrl, 12)
    scale_strip(m, pts[1:], rad[1:], B, lambda d: (lambda v: v if v.z < 0 else -v)(d.cross(Vector((1, 0, 0))).normalized()), w=0.55)
    for i in range(1, len(pts) - 1):
        d = (pts[i + 1] - pts[i - 1]).normalized()
        up = (lambda v: v if v.z > 0 else -v)(d.cross(Vector((1, 0, 0))).normalized())
        b = pts[i] + up * rad[i] * 0.8
        blade(m, b, b + up * (rad[i] * 0.55 + 0.016) + d * 0.02, rad[i] * 0.32 + 0.006, rad[i] * 0.14 + 0.003, C, sweep=0.2, u=8, v=6)
    tip = pts[-1]
    d = (pts[-1] - pts[-2]).normalized()
    side = Vector((0, 0, 1))
    side = (side - d * side.dot(d)).normalized()

    def spade(c):
        t = min(1.0, max(0.0, (c.y / 0.1 + 1) / 2))  # 0 arrière, 1 pointe
        k = 1.9 * (1 - t) ** 0.85 * t ** 0.45
        return Vector((c.x * k, c.y, c.z * (0.4 + 0.6 * k)))
    m.blob(D, tip + d * 0.06, (0.065, 0.1, 0.014), rot=Matrix((d.cross(side).normalized(), d, side)).transposed(), u=16, v=8, deform=spade)
    put(rig, 'tail', m)

    for side_ in ('wing_L', 'wing_R'):
        m = Mesh()
        dragon_wing(m, 1 if side_.endswith('L') else -1)
        put(rig, side_, m)


# ------------------------------------------------------------------ écureuil (assis, une noisette dans les pattes)
@pet
def ecureuil():
    rig = Rig('pet_ecureuil')
    m = Mesh()
    lo, hi = rig.bb('body')
    m.blob('P_Squirrel', (0, 0.0, -0.01), (0.075, 0.07, 0.09), u=18, v=12,
           deform=lambda c: Vector((c.x * (1 + 0.25 * max(0, -c.z / 0.09)), c.y * (1 + 0.15 * max(0, -c.z / 0.09)), c.z)))
    m.blob('P_SquirrelBelly', (0, -0.035, -0.015), (0.05, 0.045, 0.07), u=14, v=10)
    hp = rig.loc('head')
    m.blob('P_Squirrel', ((hp.x) / 2, (hp.y - 0.01) / 2, (hp.z + 0.04) / 2), (0.055, 0.052, (hp.z - 0.02) / 2 + 0.02), u=16, v=10)
    put(rig, 'body', m)
    m = Mesh()
    m.blob('P_Squirrel', (0, -0.015, 0.03), (0.058, 0.06, 0.055), u=18, v=12)
    m.blob('P_SquirrelBelly', (0, -0.055, 0.0), (0.04, 0.035, 0.032), u=14, v=10)  # joues
    m.blob('P_Nose', (0, -0.088, 0.015), (0.011, 0.008, 0.008), u=8, v=6)
    for s in (1, -1):
        peye(m, (s * 0.03, -0.06, 0.045), 0.016, 'P_Pupil', look=(s * 0.45, -0.85, 0.05))
        ear(m, (s * 0.035, 0.0, 0.07), (s * 0.045, 0.01, 0.1), 0.016, 'P_Squirrel', inner='P_SquirrelBelly')
        m.cone('P_SquirrelDark', (s * 0.045, 0.012, 0.095), (s * 0.05, 0.02, 0.113), 0.008, segs=5)
    m.blob('C_Bone' if bpy.data.materials.get('C_Bone') else 'P_SquirrelBelly', (0, -0.08, -0.008), (0.009, 0.004, 0.008), u=6, v=4)
    put(rig, 'head', m)
    for k in ('leg_BL', 'leg_BR'):  # cuisses assises et grands pieds posés devant
        s = 1 if k.endswith('L') else -1
        m = Mesh()
        g = rig.ground(k)
        m.blob('P_Squirrel', (s * 0.005, 0.0, g + 0.035), (0.03, 0.045, 0.035), u=12, v=8)
        m.blob('P_SquirrelDark', (0, -0.055, g + 0.008), (0.016, 0.035, 0.01), u=10, v=6)
        put(rig, k, m)
    for k in ('leg_FL', 'leg_FR'):  # petits bras repliés qui tiennent la noisette
        s = 1 if k.endswith('L') else -1
        m = Mesh()
        m.curve([(0, 0, 0, 0.014), (-s * 0.01, -0.04, -0.03, 0.011), (-s * 0.03, -0.06, -0.02, 0.009)], 'P_Squirrel', n=8, segs=8)
        m.blob('P_SquirrelDark', (-s * 0.033, -0.064, -0.018), (0.011, 0.01, 0.01), u=8, v=6)
        if k == 'leg_FL':
            m.blob('P_Nut', (-0.04, -0.075, -0.035), (0.02, 0.018, 0.022), u=12, v=8)
            m.lathe([(0.0, -0.01), (0.018, -0.016), (0.021, -0.026), (0.0, -0.028)], 'P_SquirrelDark', segs=12, center=(-0.04, -0.075, 0))
        put(rig, k, m)
    m = Mesh()
    pts = [(0, 0, 0), (0, 0.06, 0.04), (0, 0.11, 0.14), (0, 0.09, 0.26), (0, 0.02, 0.33), (0, -0.04, 0.32)]
    bushy(m, pts, [0.03, 0.045, 0.06, 0.065, 0.055, 0.035], 'P_Squirrel', tip='P_SquirrelDark', tip_from=0.85, fluff=0.1, seed=7)
    put(rig, 'tail', m)


# ------------------------------------------------------------------ golem de poche (bras longs, jambes courtes)
@pet
def golem():
    rig = Rig('pet_golem')
    rng = random.Random(11)
    m = Mesh()
    m.blob('P_GolemRock', (0, -0.02, 0.12), (0.26, 0.22, 0.27), u=16, v=12, p=1.4, rough=0.18, seed=2,
           deform=lambda c: Vector((c.x * (1 + 0.2 * max(0, c.z / 0.27)), c.y, c.z)))
    m.blob('P_GolemRockDark', (0, -0.08, -0.05), (0.18, 0.16, 0.12), u=12, v=8, p=1.4, rough=0.2, seed=3)
    m.blob('P_GolemRune', (0, -0.235, 0.14), (0.05, 0.012, 0.05), rot=roty(45), u=8, v=4, p=0.6)
    for i in range(4):  # cristaux sur le dos
        x = rng.uniform(-0.12, 0.12)
        y = rng.uniform(0.0, 0.12)
        m.crystal('P_GolemCrystal', (x, y, 0.3), (x * 1.6, y + 0.05, 0.42 + rng.uniform(0, 0.06)), 0.045, sides=6)
    for i in range(3):
        m.blob('P_GolemMoss', (rng.uniform(-0.2, 0.2), rng.uniform(-0.15, 0.1), 0.33), (0.07, 0.06, 0.02), u=8, v=5, rough=0.3, seed=i)
    put(rig, 'body', m)
    m = Mesh()
    m.blob('P_GolemRock', (0, -0.08, 0.06), (0.1, 0.085, 0.09), u=14, v=10, p=1.3, rough=0.15, seed=5)
    m.blob('P_GolemRockDark', (0, -0.14, 0.09), (0.09, 0.03, 0.025), u=10, v=6, p=1.2)  # arcade
    for s in (1, -1):
        m.blob('P_GolemRune', (s * 0.035, -0.162, 0.06), (0.018, 0.008, 0.014), u=8, v=6)
    m.blob('P_GolemMoss', (0.02, -0.06, 0.15), (0.06, 0.05, 0.02), u=8, v=5, rough=0.3)
    put(rig, 'head', m)
    for k in ('leg_FL', 'leg_FR'):  # bras : rochers empilés jusqu'au sol, gros poing
        s = 1 if k.endswith('L') else -1
        g = rig.ground(k)
        m = Mesh()
        m.blob('P_GolemRock', (s * 0.03, 0, -0.02), (0.08, 0.08, 0.09), u=12, v=8, p=1.3, rough=0.2, seed=6)
        m.blob('P_GolemRockDark', (s * 0.04, -0.02, g * 0.45), (0.06, 0.065, 0.1), u=12, v=8, p=1.3, rough=0.2, seed=7)
        m.blob('P_GolemRock', (s * 0.035, -0.06, g + 0.07), (0.09, 0.1, 0.075), u=12, v=8, p=1.2, rough=0.2, seed=8)
        put(rig, k, m)
    for k in ('leg_BL', 'leg_BR'):
        g = rig.ground(k)
        m = Mesh()
        m.blob('P_GolemRockDark', (0, 0, g * 0.5), (0.06, 0.065, 0.08), u=12, v=8, p=1.3, rough=0.2, seed=9)
        m.blob('P_GolemRock', (0, -0.04, g + 0.035), (0.07, 0.085, 0.04), u=12, v=8, p=1.2, rough=0.15, seed=10)
        put(rig, k, m)
    m = Mesh()
    m.blob('P_GolemRock', (0, 0.07, -0.03), (0.045, 0.07, 0.05), u=10, v=8, p=1.3, rough=0.25, seed=12)
    put(rig, 'tail', m)


# ------------------------------------------------------------------ phénix (oiseau dressé, aile de plumes, queue en éventail)
def feather(m, base, tip, w, mt, flat=0.18, normal=(0, 0, 1)):
    base, tip = Vector(base), Vector(tip)
    d = tip - base
    L = d.length
    z = d.normalized()
    y = Vector(normal) - z * Vector(normal).dot(z)
    y = y.normalized() if y.length > 1e-5 else z.orthogonal().normalized()
    x = y.cross(z)
    q = Matrix((x, y, z)).transposed()
    m.blob(mt, base + d / 2, (w, w * flat, L / 2), rot=q, u=10, v=6,
           deform=lambda c: Vector((c.x * (1 - 0.85 * max(0.0, (c.z / (L / 2) + 1) / 2) ** 2.2), c.y, c.z)))


@pet
def phenix():
    rig = Rig('pet_phenix')
    m = Mesh()
    m.blob('P_PhoenixRed', (0, -0.01, 0.06), (0.11, 0.15, 0.16), rot=rotx(-28), u=20, v=14,
           deform=lambda c: Vector((c.x * (1 - 0.25 * max(0, c.z / 0.16)), c.y, c.z)))
    m.blob('P_PhoenixGold', (0, -0.075, 0.03), (0.08, 0.08, 0.12), rot=rotx(-28), u=16, v=10)
    hp = rig.loc('head')
    m.curve([(0, -0.06, 0.15, 0.07), (*hp, 0.055)], 'P_PhoenixRed', n=6, segs=12)
    put(rig, 'body', m)
    m = Mesh()
    m.blob('P_PhoenixRed', (0, -0.04, 0.06), (0.06, 0.07, 0.065), u=18, v=12)
    m.blob('P_PhoenixBeak', (0, -0.115, 0.045), (0.022, 0.04, 0.02), u=12, v=8,
           deform=lambda c: Vector((c.x * (1 - 0.7 * max(0, -c.y / 0.04)), c.y, c.z - 0.6 * max(0, -c.y / 0.04) ** 2 * 0.02)))
    for s in (1, -1):
        peye(m, (s * 0.038, -0.07, 0.075), 0.017, 'P_PhoenixEye', look=(s * 0.55, -0.8, 0.05))
    for i, (y, z, l) in enumerate(((0.0, 0.11, 0.12), (0.04, 0.1, 0.16), (0.08, 0.09, 0.2), (0.11, 0.07, 0.16))):  # aigrette
        feather(m, (0, y - 0.02, z), (0, y + l * 0.6, z + l * 0.75), 0.026, ['P_PhoenixGold', 'P_PhoenixOrange'][i % 2], normal=(1, 0, 0))
    put(rig, 'head', m)
    for k in ('leg_BL', 'leg_BR'):
        g = rig.ground(k)
        m = Mesh()
        m.blob('P_PhoenixRed', (0, 0.0, -0.03), (0.04, 0.045, 0.05), u=12, v=8)
        m.curve([(0, 0.0, -0.06, 0.012), (0, 0.01, g * 0.6, 0.01), (0, -0.005, g + 0.01, 0.009)], 'P_PhoenixBeak', n=8, segs=6)
        for a in (-30, 0, 30):
            d = rotz(a) @ Vector((0, -0.05, 0))
            m.curve([(0, 0, g + 0.008, 0.007), (d.x, d.y - 0.0, g + 0.004, 0.005)], 'P_PhoenixBeak', n=4, segs=5)
        put(rig, k, m)
    for k in ('leg_FL', 'leg_FR'):
        if rig.has(k):
            put(rig, k, Mesh())
    # queue : longues plumes en éventail, de l'or vers l'orange
    m = Mesh()
    for i in range(7):
        a = math.radians(-36 + i * 12)
        L = 0.48 + 0.08 * (1 - abs(i - 3) / 3)
        tip = Vector((math.sin(a) * L * 0.4, math.cos(a) * L, -0.02 - 0.03 * (1 - abs(i - 3) / 3)))
        feather(m, (0, 0.0, 0.0), tip, 0.055, ['P_PhoenixGold', 'P_PhoenixOrange', 'P_PhoenixRed'][i % 3], flat=0.14)
    put(rig, 'tail', m)
    for side in ('wing_L', 'wing_R'):
        s = 1 if side.endswith('L') else -1
        m = Mesh()
        m.curve([(0, 0, 0.02, 0.035), (s * 0.18, 0.03, 0.07, 0.03), (s * 0.32, 0.06, 0.08, 0.02)], 'P_PhoenixRed', n=8, segs=10)
        for i in range(8):  # rémiges, des plus courtes (près du corps) aux plus longues (bout de l'aile)
            t = i / 7
            base = Vector((s * (0.06 + 0.26 * t), 0.03 + 0.03 * t, 0.06))
            tip = base + Vector((s * 0.05 * t * 3, 0.12 + 0.12 * t, -0.03 - 0.03 * t)) + Vector((s * 0.1 * t, 0, 0))
            feather(m, base, tip, 0.045, ['P_PhoenixOrange', 'P_PhoenixGold'][i % 2], flat=0.15)
        for i in range(5):  # couvertures
            t = i / 4
            base = Vector((s * (0.04 + 0.24 * t), 0.01, 0.07))
            feather(m, base, base + Vector((s * 0.03, 0.1, -0.01)), 0.045, 'P_PhoenixRed', flat=0.2)
        put(rig, side, m)


def build_pets(ids=None):
    for i in ids or list(PET):
        PET[i]()
        print('stylisé :', i)
