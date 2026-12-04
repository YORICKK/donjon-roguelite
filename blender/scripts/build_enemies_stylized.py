# Ennemis stylisés (enemies.glb, dungeon_kit.blend) : même démarche que build_mage_stylized.py.
# Chaque membre garde son objet, son pivot et son nom (les animations de anim.js restent valides) ;
# seule la géométrie est refaite en formes organiques. Les armes, couronnes et autres accessoires
# sont repris tels quels (keep) quand ils sont déjà lisibles.
# Usage dans Blender : exec du fichier stylize_lib.py, puis de celui-ci ; build(<ids>) ou build_all().
import bpy, math, json
from mathutils import Vector

ENEMY = {}  # id -> fonction de construction


def enemy(fn):
    ENEMY[fn.__name__] = fn
    return fn


# ------------------------------------------------------------------ mesures d'origine (figées au 1er passage)
def bb(o):
    """Boîte englobante d'origine du membre (gardée en propriété pour pouvoir relancer le script)."""
    if 'orig_bb' not in o:
        vs = [v.co for v in o.data.vertices] or [Vector()]
        o['orig_bb'] = [min(v[i] for v in vs) for i in range(3)] + [max(v[i] for v in vs) for i in range(3)]
    b = o['orig_bb']
    return Vector(b[:3]), Vector(b[3:])


class Rig:
    def __init__(self, root):
        self.root = root
        self.o = {c.name.split('__')[-1]: c for c in bpy.data.objects[root].children_recursive}

    def __getitem__(self, k):
        return self.o[k]

    def has(self, k):
        return k in self.o

    def loc(self, k):
        return Vector(self.o[k].location)

    def bb(self, k):
        return bb(self.o[k])

    def ground(self, k):
        """Hauteur du sol dans le repère local du membre k."""
        o = self.o[k]
        z = 0.0
        while o.parent is not None:
            z += o.location.z
            o = o.parent
        return -z


def put(rig, k, m):
    bb(rig[k])
    m.apply(rig[k])


# ------------------------------------------------------------------ gabarit humanoïde
def torso_shape(m, rig, mt, skin, w=None, belly=0.0, chest=1.0, depth=0.62, neck=True, hunch=0.0, pecs=0.0):
    zh = rig.loc('head').z
    zs = rig.loc('arm_L').z
    w = w or abs(rig.loc('arm_L').x) * 0.98

    def rmod(th, t):
        c = math.cos(th)
        f = 1.0
        if belly and t > 0.45:
            f += belly * max(0, c) * math.sin(min(1, (t - 0.45) / 0.45) * math.pi)
        if pecs and t < 0.45:
            f += pecs * max(0, c) ** 2 * math.sin(min(1, t / 0.45) * math.pi)
        return f

    def zmod(th, t):
        return -hunch * max(0, -math.cos(th)) * (1 - t) * 0.0

    prof = [(w * 0.36, zh + 0.02), (w * 0.42, zh - 0.05), (w * 0.86 * chest, zs + 0.035), (w * 0.98 * chest, zs - 0.06),
            (w * 0.9 * chest, zs * 0.62), (w * 0.78, zs * 0.3), (w * 0.74, 0.02), (w * 0.62, -0.05)]
    m.lathe(prof, mt, segs=24, sy=depth, rmod=rmod, cap_top=True, cap_bot=True, center=(0, hunch * 0.3, 0))
    if neck:
        m.lathe([(w * 0.26, zh + 0.06), (w * 0.3, zh - 0.02), (w * 0.34, zh - 0.08)], skin, segs=14, sy=0.9, cap_top=True, center=(0, hunch * 0.5, 0))
    # épaules arrondies
    for s in (1, -1):
        a = rig.loc('arm_L' if s > 0 else 'arm_R')
        m.blob(mt, (a.x * 0.92, 0, a.z - 0.005), (w * 0.3 * chest, w * 0.3 * chest, w * 0.27 * chest), u=12, v=8)


def pelvis(m, rig, mt, w=None, h=0.11, depth=0.75):
    w = w or abs(rig.loc('leg_L').x) + 0.07 if rig.has('leg_L') else 0.18
    m.blob(mt, (0, 0, -0.01), (w, w * depth, h), u=18, v=10)


def belt(m, rig, mt, buckle=None, z=0.05, w=None, depth=0.75, r=0.022):
    w = w or (abs(rig.loc('leg_L').x) + 0.075)
    m.torus(mt, (0, 0, z), w, r, sy=depth, segs=28, minor=6)
    if buckle:
        m.slab(buckle, (0, -w * depth - r * 0.6, z), (0.07, 0.025, 0.06), bevel=0.5)


def flap(m, mt, w, z0, z1, y, front=True, wave=0.01, segs=10):
    """Pan de tissu (pagne, tabard) : bande courbe qui pend."""
    a0, a1 = (-0.5, 0.5) if front else (math.pi - 0.55, math.pi + 0.55)
    m.lathe([(abs(y) + 0.005, z0), (abs(y) + 0.02, (z0 + z1) / 2), (abs(y) + 0.035, z1)], mt, segs=segs, sy=1.0, arc=(a0, a1),
            zmod=lambda th, t: wave * math.sin(th * 9) * t, rmod=lambda th, t: 1 + 0.0 * t)
    # dos du pan (double face)
    m.lathe([(abs(y) + 0.035 - 0.012, z1), (abs(y) + 0.02 - 0.012, (z0 + z1) / 2), (abs(y) - 0.007, z0)], mt, segs=segs, sy=1.0, arc=(a0, a1),
            zmod=lambda th, t: wave * math.sin(th * 9) * (1 - t))


def thigh(m, rig, side, mt, r=None, bulk=1.0, limb=1.0):
    k = 'leg_' + side
    sh = rig.loc('shin_' + side)
    lo, hi = rig.bb(k)
    r = (r or (hi.x - lo.x) / 2 * 0.95) * limb
    ctrl = [(0, 0, 0.04, r * 1.0 * bulk), (0, -0.012, -0.02, r * 1.1 * bulk), (0, -0.012, sh.z * 0.45, r * 0.95 * bulk), (0, sh.y - 0.004, sh.z * 0.88, r * 0.68), (0, sh.y, sh.z - 0.02, r * 0.66)]
    m.curve(ctrl, mt, n=10, segs=12)


def shin(m, rig, side, mt, foot_mt, r=None, boot=None, foot_len=None, bare=False, claws=None, limb=1.0):
    k = 'shin_' + side
    g = rig.ground(k)
    lo, hi = rig.bb(k)
    r = (r or (hi.x - lo.x) / 2 * 0.85) * limb
    fl = foot_len or (abs(lo.y) * 0.95)
    ank = g + r * 1.1
    # mollet bombé à l'arrière, cheville fine
    m.curve([(0, 0, 0.03, r * 0.85), (0, 0.012, g * 0.3, r * 1.08), (0, 0.008, g * 0.62, r * 0.78), (0, 0.0, ank, r * 0.62)], mt if not boot else boot, n=12, segs=12)
    if boot:
        m.torus(boot, (0, 0.003, g * 0.38), r * 1.08, r * 0.2, segs=18, minor=6)
    # pied : goutte allongée vers l'avant
    fm = foot_mt if not boot else boot
    m.blob(fm, (0, -fl * 0.42, g + r * 0.55), (r * 1.0, fl * 0.62, r * 0.6), u=14, v=8,
           deform=lambda c: Vector((c.x * (1 + 0.25 * max(0, -c.y / fl)), c.y, c.z + (0.35 * r if c.y > fl * 0.2 else 0) * 0 + (max(0, c.z) * 0.6 if c.y > 0 else 0))))
    if claws:
        for i in (-1, 0, 1):
            m.cone(claws, (i * r * 0.55, -fl * 0.95, g + r * 0.35), (i * r * 0.7, -fl * 1.18, g + r * 0.12), r * 0.22, segs=6)


def upper_arm(m, rig, side, mt, r=None, bulk=1.0, sleeve=None, sleeve_len=0.5, limb=1.0):
    k = 'arm_' + side
    fa = rig.loc('forearm_' + side)
    lo, hi = rig.bb(k)
    r = (r or min(hi.x - lo.x, hi.y - lo.y) / 2 * 0.95) * limb
    m.curve([(0, 0, 0.02, r * 1.0), (fa.x * 0.3, fa.y * 0.3 - r * 0.15, fa.z * 0.38, r * 1.15 * bulk), (fa.x * 0.75, fa.y * 0.75, fa.z * 0.82, r * 0.78), (fa.x, fa.y, fa.z, r * 0.72)], mt, n=10, segs=12)
    if sleeve:
        m.lathe([(r * 1.2, 0.04), (r * 1.3, -0.02), (r * 1.25, fa.z * sleeve_len), (r * 1.35, fa.z * sleeve_len - 0.02)], sleeve, segs=14,
                zmod=lambda th, t: 0.012 * math.sin(th * 5) * t, cap_top=True)


def forearm(m, rig, side, mt, r=None, bulk=1.0, bracer=None, cuff=None, limb=1.0):
    k = 'forearm_' + side
    h = rig.loc('hand_' + side)
    lo, hi = rig.bb(k)
    r = (r or min(hi.x - lo.x, hi.y - lo.y) / 2 * 0.95) * limb
    m.curve([(0, 0, 0.02, r * 0.95), (h.x * 0.3, h.y * 0.3, h.z * 0.3, r * 1.08 * bulk), (h.x * 0.8, h.y * 0.8, h.z * 0.85, r * 0.75), (h.x, h.y, h.z + 0.01, r * 0.68)], mt, n=10, segs=12)
    if bracer:
        m.lathe([(r * 1.12, h.z * 0.35), (r * 1.18, h.z * 0.55), (r * 0.98, h.z * 0.92)], bracer, segs=14, center=(h.x * 0.6, h.y * 0.6, 0), cap_top=True)
    if cuff:
        m.torus(cuff, (h.x * 0.85, h.y * 0.85, h.z * 0.9), r * 0.9, r * 0.25, segs=16, minor=6)


def hand(m, rig, side, mt, size=1.0, claws=None, fingers=3, keep=()):
    k = 'hand_' + side
    s = 1 if side == 'L' else -1
    lo, hi = rig.bb(k)
    r = 0.045 * size
    m.blob(mt, (0, -0.005, -r * 1.2), (r * 0.85, r * 1.0, r * 1.25), u=12, v=8)
    # pouce
    m.curve([(s * r * 0.5, -r * 0.6, -r * 0.6, r * 0.38), (s * r * 0.75, -r * 1.05, -r * 1.25, r * 0.3), (s * r * 0.55, -r * 1.2, -r * 1.7, r * 0.26)], mt, n=6, segs=8)
    # doigts recourbés
    for i in range(fingers):
        x = (i - (fingers - 1) / 2) * r * 0.55
        m.curve([(x, -r * 0.45, -r * 2.0, r * 0.3), (x, -r * 0.85, -r * 2.55, r * 0.27), (x, -r * 1.2, -r * 2.3, r * 0.24)], mt, n=6, segs=8)
        if claws:
            m.cone(claws, (x, -r * 1.25, -r * 2.25), (x, -r * 1.65, -r * 2.0), r * 0.16, segs=6)
    if keep:
        m.keep_from(rig[k], keep)


def eye(m, center, r, iris, pupil='C_Void', look=(0, -1, 0), lid=None, lid_angle=0.0):
    c = Vector(center)
    m.blob(iris, c, (r, r * 0.8, r), u=10, v=8)
    m.blob(pupil, c + Vector(look) * r * 0.62, (r * 0.45, r * 0.3, r * 0.45), u=8, v=6)
    if lid:
        # paupière lourde : demi-coquille au-dessus de l'œil
        m.blob(lid, c + Vector((0, 0, r * 0.25)), (r * 1.25, r * 1.05, r * 0.7), rot=rotx(lid_angle), u=10, v=6,
               deform=lambda q: Vector((q.x, q.y, max(q.z, -0.1 * r))))


def humanoid(rig, cfg):
    """cfg : skin, top, pants, boots, feet, bulk, belly, chest, sleeve, bracer, keep_hand, hips_extra, claws…"""
    skin = cfg['skin']
    top = cfg.get('top') or skin
    pants = cfg.get('pants') or skin
    # torse
    m = Mesh()
    torso_shape(m, rig, top, cfg.get('neck_mt', skin), belly=cfg.get('belly', 0), chest=cfg.get('chest', 1), depth=cfg.get('depth', 0.62), pecs=cfg.get('pecs', 0))
    if cfg.get('torso_extra'):
        cfg['torso_extra'](m, rig)
    if cfg.get('keep_torso'):
        m.keep_from(rig['torso'], cfg['keep_torso'])
    put(rig, 'torso', m)
    # bassin
    m = Mesh()
    pelvis(m, rig, pants)
    if cfg.get('belt'):
        belt(m, rig, cfg['belt'], cfg.get('buckle'))
    if cfg.get('hips_extra'):
        cfg['hips_extra'](m, rig)
    if cfg.get('keep_hips'):
        m.keep_from(rig['hips'], cfg['keep_hips'])
    put(rig, 'hips', m)
    for s in ('L', 'R'):
        if rig.has('leg_' + s):
            m = Mesh(); thigh(m, rig, s, pants, bulk=cfg.get('bulk', 1), limb=cfg.get('limb', 1)); put(rig, 'leg_' + s, m)
            m = Mesh(); shin(m, rig, s, cfg.get('shin_mt', pants), cfg.get('feet', skin), boot=cfg.get('boots'), claws=cfg.get('toe_claws'), limb=cfg.get('limb', 1)); put(rig, 'shin_' + s, m)
        m = Mesh(); upper_arm(m, rig, s, cfg.get('arm_mt', skin), bulk=cfg.get('bulk', 1), sleeve=cfg.get('sleeve'), limb=cfg.get('arm_limb', cfg.get('limb', 1))); put(rig, 'arm_' + s, m)
        m = Mesh(); forearm(m, rig, s, cfg.get('forearm_mt', skin), bulk=cfg.get('bulk', 1), bracer=cfg.get('bracer'), cuff=cfg.get('cuff'), limb=cfg.get('arm_limb', cfg.get('limb', 1))); put(rig, 'forearm_' + s, m)
        m = Mesh(); hand(m, rig, s, cfg.get('hand_mt', skin), size=cfg.get('hand_size', 1), claws=cfg.get('claws'), keep=cfg.get('keep_hand_' + s, ())); put(rig, 'hand_' + s, m)
    m = Mesh()
    cfg['head'](m, rig)
    if cfg.get('head_off'):
        bmesh.ops.translate(m.bm, verts=list(m.bm.verts), vec=Vector(cfg['head_off']))
    if cfg.get('keep_head'):
        m.keep_from(rig['head'], cfg['keep_head'])
    put(rig, 'head', m)


# ------------------------------------------------------------------ têtes
def goblin_head(m, rig, skin='C_GoblinSkin', dark='C_GoblinSkinDark', eye_mt='C_EyeYellow', teeth='C_Bone', big=1.0):
    S = big
    # crâne en poire, mâchoire large
    m.blob(skin, (0, -0.005, 0.12 * S), (0.105 * S, 0.1 * S, 0.1 * S), u=18, v=12,
           deform=lambda c: Vector((c.x * (1 + 0.25 * max(0, -c.z / (0.1 * S))), c.y, c.z)))
    m.blob(skin, (0, -0.05 * S, 0.05 * S), (0.1 * S, 0.075 * S, 0.055 * S), u=16, v=10)  # mâchoire
    # long nez crochu
    m.curve([(0, -0.085 * S, 0.12 * S, 0.026 * S), (0, -0.13 * S, 0.1 * S, 0.022 * S), (0, -0.165 * S, 0.075 * S, 0.016 * S), (0, -0.172 * S, 0.055 * S, 0.01 * S)], skin, n=10, segs=10)
    # grandes oreilles pointues tombantes
    for s in (1, -1):
        m.curve([(s * 0.09 * S, 0.0, 0.13 * S, 0.035 * S), (s * 0.16 * S, 0.02 * S, 0.15 * S, 0.03 * S), (s * 0.23 * S, 0.04 * S, 0.16 * S, 0.016 * S), (s * 0.27 * S, 0.06 * S, 0.17 * S, 0.004)], skin, n=12, segs=10, flat=0.35)
        m.curve([(s * 0.1 * S, -0.004, 0.13 * S, 0.02 * S), (s * 0.17 * S, 0.012 * S, 0.148 * S, 0.016 * S), (s * 0.22 * S, 0.03 * S, 0.158 * S, 0.008 * S)], dark, n=8, segs=8, flat=0.3)
        eye(m, (s * 0.045 * S, -0.085 * S, 0.135 * S), 0.022 * S, eye_mt, lid=skin, lid_angle=-12)
        # sourcil épais
        m.curve([(s * 0.018 * S, -0.098 * S, 0.165 * S, 0.012 * S), (s * 0.05 * S, -0.1 * S, 0.172 * S, 0.014 * S), (s * 0.08 * S, -0.09 * S, 0.178 * S, 0.008 * S)], dark, n=8, segs=8)
    # sourire plein de dents
    m.curve([(-0.068 * S, -0.098 * S, 0.072 * S, 0.006 * S), (-0.035 * S, -0.116 * S, 0.056 * S, 0.011 * S), (0, -0.121 * S, 0.052 * S, 0.012 * S), (0.035 * S, -0.116 * S, 0.056 * S, 0.011 * S), (0.068 * S, -0.098 * S, 0.072 * S, 0.006 * S)], 'C_Void', n=14, segs=8, flat=0.3)
    for i in range(-2, 3):
        x = i * 0.026 * S
        if i in (-2, 2):  # crocs du bas qui dépassent
            m.cone(teeth, (x, -0.116 * S + 0.004, 0.05 * S), (x * 1.05, -0.12 * S + 0.004, 0.085 * S), 0.011 * S, segs=6)
        else:
            m.cone(teeth, (x, -0.123 * S, 0.062 * S), (x, -0.126 * S, 0.05 * S), 0.008 * S, segs=5)
    # verrues
    for p in [(0.06, -0.07, 0.2), (-0.075, -0.06, 0.08), (0.03, -0.155, 0.09)]:
        m.blob(dark, (p[0] * S, p[1] * S, p[2] * S), (0.01 * S,) * 3, u=8, v=6)


def goblin_hips_rags(m, rig, mt='C_Rags'):
    w = abs(rig.loc('leg_L').x) + 0.07
    flap(m, mt, w, 0.02, -0.17, w * 0.75, front=True, wave=0.02)
    flap(m, mt, w, 0.02, -0.15, w * 0.75, front=False, wave=0.02)


@enemy
def gobelin():
    rig = Rig('enemy_gobelin')

    def torso_x(m, rig):
        # haillons : bande en bandoulière + trous
        m.curve([(0.17, -0.09, 0.36, 0.022), (0.05, -0.12, 0.22, 0.024), (-0.12, -0.105, 0.06, 0.022)], 'C_Leather', n=10, segs=8, flat=0.45)

    humanoid(rig, dict(skin='C_GoblinSkin', top='C_Rags', pants='C_Rags', feet='C_GoblinSkinDark', shin_mt='C_GoblinSkin', belly=0.3, chest=0.85, limb=0.62, depth=0.7,
                       belt='C_Leather', buckle='C_SteelDark', hips_extra=goblin_hips_rags, torso_extra=torso_x, hand_size=0.9, claws='C_Bone',
                       keep_hand_R=('C_Wood',), toe_claws='C_Bone', head=lambda m, rig: goblin_head(m, rig)))


@enemy
def chef_gobelin():
    rig = Rig('enemy_chef_gobelin')

    def torso_x(m, rig):
        # cuirasse de cuir cloutée + col de fourrure
        zs = rig.loc('arm_L').z
        m.lathe([(0.17, zs + 0.035), (0.195, zs - 0.06), (0.185, zs * 0.45), (0.16, 0.04)], 'C_Leather', segs=24, sy=0.68, cap_top=False,
                rmod=lambda th, t: 1.04)
        m.torus('C_Fur', (0, 0, zs + 0.05), 0.13, 0.055, sy=0.8, segs=24, minor=8)
        for i in range(5):
            m.blob('C_SteelDark', (-0.1 + i * 0.05, -0.155, zs * 0.55), (0.014, 0.01, 0.014), u=8, v=6)

    humanoid(rig, dict(skin='C_GoblinSkinDark', top='C_Leather', pants='C_Rags', feet='C_LeatherDark', boots='C_LeatherDark', shin_mt='C_LeatherDark',
                       belly=0.22, chest=1.0, bulk=1.1, limb=0.75, depth=0.7, belt='C_LeatherDark', buckle='C_Gold', hips_extra=goblin_hips_rags, torso_extra=torso_x,
                       forearm_mt='C_GoblinSkinDark', bracer='C_LeatherDark', hand_size=1.05, claws='C_Bone', keep_torso=('C_Bone',),
                       keep_hand_R=('C_Steel', 'C_LeatherDark') and ('C_Steel',), keep_head=('C_Gold',),
                       head=lambda m, rig: goblin_head(m, rig, skin='C_GoblinSkinDark', dark='C_Leather', eye_mt='C_EyeRed', big=1.08)))


# ------------------------------------------------------------------ ogres
def ogre_head(m, rig, skin='C_OgreSkin', eye_mt='C_EyeYellow', tusk='C_Bone', S=1.0):
    # tête petite sur une mâchoire énorme (prognathe)
    m.blob(skin, (0, 0.0, 0.15 * S), (0.1 * S, 0.1 * S, 0.095 * S), u=18, v=12)
    m.blob(skin, (0, -0.04 * S, 0.06 * S), (0.15 * S, 0.12 * S, 0.075 * S), u=18, v=12,
           deform=lambda c: Vector((c.x, c.y, c.z - 0.25 * c.x * c.x / (0.15 * S))))
    m.blob(skin, (0, -0.098 * S, 0.155 * S), (0.085 * S, 0.035 * S, 0.022 * S), u=12, v=8)  # arcade sourcilière
    m.blob(skin, (0, -0.115 * S, 0.115 * S), (0.032 * S, 0.035 * S, 0.035 * S), u=12, v=8)  # nez épaté
    for s in (1, -1):
        m.blob(skin, (s * 0.022 * S, -0.13 * S, 0.104 * S), (0.018 * S, 0.016 * S, 0.016 * S), u=8, v=6)
        eye(m, (s * 0.042 * S, -0.087 * S, 0.138 * S), 0.015 * S, eye_mt, lid=skin, lid_angle=-20)
        m.blob(skin, (s * 0.105 * S, 0.0, 0.14 * S), (0.022 * S, 0.035 * S, 0.04 * S), u=10, v=8)  # oreille
        # défenses qui sortent de la lèvre inférieure
        m.cone(tusk, (s * 0.07 * S, -0.125 * S, 0.06 * S), (s * 0.085 * S, -0.135 * S, 0.14 * S), 0.016 * S, segs=8, bend=(s * 0.01, -0.01, 0))
    m.curve([(-0.09 * S, -0.125 * S, 0.075 * S, 0.008 * S), (0, -0.148 * S, 0.07 * S, 0.01 * S), (0.09 * S, -0.125 * S, 0.075 * S, 0.008 * S)], 'C_Void', n=10, segs=8, flat=0.3)


def ogre_loincloth(m, rig, mt='C_Fur'):
    w = abs(rig.loc('leg_L').x) + 0.1
    flap(m, mt, w, 0.03, -0.26, w * 0.78, front=True, wave=0.025)
    flap(m, mt, w, 0.03, -0.22, w * 0.78, front=False, wave=0.025)


@enemy
def ogre():
    rig = Rig('enemy_ogre')
    humanoid(rig, dict(skin='C_OgreSkin', top='C_OgreSkin', pants='C_Fur', feet='C_OgreSkin', shin_mt='C_OgreSkin', belly=0.35, chest=1.0, depth=0.78,
                       bulk=1.2, limb=0.92, pecs=0.12, belt='C_LeatherDark', buckle='C_Bone', hips_extra=ogre_loincloth, hand_size=1.6,
                       keep_hand_R=('C_Wood', 'C_SteelDark'), keep_hips=('C_Bone',),
                       torso_extra=lambda m, rig: m.curve([(0.3, -0.16, 0.62, 0.025), (0.0, -0.27, 0.38, 0.028), (-0.28, -0.18, 0.1, 0.025)], 'C_LeatherDark', n=10, segs=8, flat=0.4),
                       head=lambda m, rig: ogre_head(m, rig, S=1.4)))


@enemy
def roi_ogre():
    rig = Rig('enemy_roi_ogre')

    def mantle(m, rig):
        zs = rig.loc('arm_L').z
        m.torus('C_Fur', (0, 0.02, zs + 0.04), 0.2, 0.07, sy=0.8, segs=26, minor=8)
        # cape qui tombe dans le dos
        m.lathe([(0.24, zs + 0.03), (0.3, zs * 0.4), (0.36, -0.12)], 'C_Fur', segs=16, arc=(math.radians(110), math.radians(250)),
                zmod=lambda th, t: 0.02 * math.sin(th * 8) * t)
    humanoid(rig, dict(skin='C_OgreSkin', top='C_OgreSkin', pants='C_Leather', boots='C_LeatherDark', feet='C_LeatherDark', belly=0.45, chest=1.05, depth=0.82,
                       bulk=1.2, limb=0.9, pecs=0.1, belt='C_LeatherDark', torso_extra=mantle, hand_size=1.4, keep_hips=('C_Gold', 'C_RubyGem'),
                       keep_hand_R=('C_Wood', 'C_SteelDark', 'C_Rust'), keep_head=('C_Gold', 'C_RubyGem'), bracer='C_Gold',
                       head=lambda m, rig: ogre_head(m, rig, S=1.2)))


# ------------------------------------------------------------------ squelette
def bone(m, a, b, r, mt='C_Bone', knob=1.6):
    a, b = Vector(a), Vector(b)
    m.curve([(*a, r * 1.1), (*(a + (b - a) * 0.2), r * 0.8), (*(a + (b - a) * 0.8), r * 0.8), (*b, r * 1.05)], mt, n=8, segs=8)
    m.blob(mt, a, (r * knob,) * 3, u=8, v=6)
    m.blob(mt, b, (r * knob,) * 3, u=8, v=6)


def skull(m, S=1.0, bone_mt='C_Bone', glow='C_EyeRed', crack=True):
    m.blob(bone_mt, (0, 0.005, 0.14 * S), (0.085 * S, 0.095 * S, 0.09 * S), u=18, v=12)
    m.blob(bone_mt, (0, -0.05 * S, 0.085 * S), (0.065 * S, 0.06 * S, 0.06 * S), u=14, v=10)  # face
    for s in (1, -1):
        m.blob('C_Void', (s * 0.03 * S, -0.098 * S, 0.12 * S), (0.023 * S, 0.012 * S, 0.026 * S), u=10, v=8)
        m.blob(glow, (s * 0.03 * S, -0.103 * S, 0.12 * S), (0.009 * S, 0.006 * S, 0.009 * S), u=8, v=6)
        m.blob(bone_mt, (s * 0.058 * S, -0.075 * S, 0.095 * S), (0.018 * S, 0.02 * S, 0.016 * S), u=8, v=6)  # pommettes
    m.cone('C_Void', (0, -0.108 * S, 0.085 * S), (0, -0.11 * S, 0.105 * S), 0.012 * S, segs=3)  # nez
    # mâchoire et dents
    m.blob(bone_mt, (0, -0.055 * S, 0.035 * S), (0.055 * S, 0.05 * S, 0.025 * S), u=12, v=8)
    for i in range(-3, 4):
        m.slab(bone_mt, (i * 0.012 * S, -0.098 * S + abs(i) * 0.004, 0.058 * S), (0.009 * S, 0.008 * S, 0.016 * S), bevel=0.6)


@enemy
def squelette():
    rig = Rig('enemy_squelette')
    B = 'C_Bone'
    # bassin
    m = Mesh()
    m.blob(B, (0, 0, 0.0), (0.12, 0.06, 0.05), u=14, v=8, deform=lambda c: Vector((c.x, c.y, c.z - 0.6 * abs(c.x) * 0.3)))
    for s in (1, -1):
        m.blob(B, (s * 0.08, 0.01, 0.02), (0.05, 0.035, 0.06), u=10, v=8)
    m.keep_from(rig['hips'], ('C_Rust',))
    put(rig, 'hips', m)
    # colonne et cage thoracique
    m = Mesh()
    zh, zs = rig.loc('head').z, rig.loc('arm_L').z
    m.curve([(0, 0.06, -0.03, 0.022), (0, 0.075, zs * 0.4, 0.02), (0, 0.06, zs, 0.02), (0, 0.03, zh, 0.018)], 'C_BoneDark', n=12, segs=8)
    for i in range(5):
        z = zs * 0.95 - i * 0.065
        R = 0.13 - abs(i - 1.6) * 0.012
        m.torus(B, (0, 0.005, z), R, 0.012, sy=0.72, segs=22, minor=5, rot=rotx(12))
    m.blob(B, (0, -0.085, zs * 0.68), (0.015, 0.012, 0.12), u=8, v=8)  # sternum
    for s in (1, -1):
        m.curve([(0, -0.03, zs + 0.02, 0.014), (s * 0.1, -0.015, zs + 0.03, 0.013), (s * 0.19, 0.0, zs + 0.01, 0.014)], B, n=8, segs=6)  # clavicules
        m.blob(B, (s * 0.17, 0.03, zs - 0.03), (0.06, 0.03, 0.07), u=10, v=8)  # omoplates
    put(rig, 'torso', m)
    for s in ('L', 'R'):
        sh = rig.loc('shin_' + s)
        m = Mesh(); bone(m, (0, 0, 0), (0, sh.y, sh.z), 0.022); put(rig, 'leg_' + s, m)
        g = rig.ground('shin_' + s)
        m = Mesh(); bone(m, (0, 0, 0), (0, 0.0, g + 0.04), 0.019)
        m.blob(B, (0, -0.06, g + 0.025), (0.035, 0.075, 0.02), u=10, v=6)
        m.blob(B, (0, 0.012, g + 0.03), (0.025, 0.025, 0.025), u=8, v=6)
        put(rig, 'shin_' + s, m)
        fa = rig.loc('forearm_' + s)
        m = Mesh(); bone(m, (0, 0, 0), fa, 0.018); put(rig, 'arm_' + s, m)
        h = rig.loc('hand_' + s)
        m = Mesh(); bone(m, (0, 0, 0), h, 0.014); bone(m, (0.012 if s == 'L' else -0.012, 0.01, -0.01), h + Vector((0, 0.01, 0)), 0.009); put(rig, 'forearm_' + s, m)
        m = Mesh()
        m.blob(B, (0, 0, -0.025), (0.025, 0.018, 0.03), u=8, v=6)
        for i in range(4):
            x = (i - 1.5) * 0.012
            m.curve([(x, -0.005, -0.045, 0.006), (x, -0.012, -0.08, 0.005), (x, -0.025, -0.1, 0.004)], B, n=5, segs=6)
        m.keep_from(rig['hand_' + s], ('C_Wood', 'C_Rust', 'C_LeatherDark'))
        put(rig, 'hand_' + s, m)
    m = Mesh(); skull(m, S=1.0); put(rig, 'head', m)


# ------------------------------------------------------------------ chevaliers (armure de plates)
def plate_torso(m, rig, mt, trim, glow=None, S=1.0):
    zh, zs = rig.loc('head').z, rig.loc('arm_L').z
    w = abs(rig.loc('arm_L').x) * 0.98
    m.lathe([(w * 0.42, zh - 0.01), (w * 0.55, zh - 0.06), (w * 0.95, zs - 0.01), (w * 1.0, zs - 0.08), (w * 0.86, zs * 0.55), (w * 0.7, zs * 0.22), (w * 0.74, 0.02), (w * 0.6, -0.05)],
            mt, segs=26, sy=0.66, cap_top=True, cap_bot=True, rmod=lambda th, t: 1 + 0.1 * max(0, math.cos(th)) ** 2 * math.sin(min(1, t / 0.5) * math.pi))
    m.lathe([(w * 0.5, zh + 0.02), (w * 0.47, zh - 0.06)], trim, segs=20, sy=0.8, cap_top=True)  # gorgerin
    m.torus(trim, (0, 0, zs * 0.22), w * 0.71, 0.018, sy=0.68, segs=26, minor=6)
    m.curve([(0, -w * 0.67, zs * 0.25, 0.012), (0, -w * 0.72, zs * 0.62, 0.014), (0, -w * 0.62, zs, 0.012)], trim, n=8, segs=6)  # arête
    for s in (1, -1):
        a = rig.loc('arm_L')
        # spalière : coque bombée en couches
        for k in range(3):
            m.blob(mt if k % 2 == 0 else trim, (s * (a.x * 1.05 + k * 0.015), 0, a.z + 0.03 - k * 0.045), (w * 0.4 - k * 0.012, w * 0.38 - k * 0.01, w * 0.2), u=14, v=8,
                   rot=roty(s * (18 + k * 8)), deform=lambda c: Vector((c.x, c.y, max(c.z, -0.01))))
    if glow:
        m.blob(glow, (0, -w * 0.69, zs * 0.55), (0.03 * S, 0.012, 0.03 * S), u=10, v=8)


def plate_limbs(rig, mt, trim, glove=None, keep_R=(), keep_L=(), knee=True):
    for s in ('L', 'R'):
        m = Mesh(); thigh(m, rig, s, mt, limb=0.95)
        sh = rig.loc('shin_' + s)
        m.blob(trim, (0, sh.y - 0.04, sh.z + 0.01), (0.055, 0.04, 0.05), u=10, v=8)  # genouillère
        put(rig, 'leg_' + s, m)
        m = Mesh(); shin(m, rig, s, mt, trim, boot=mt, limb=0.95)
        put(rig, 'shin_' + s, m)
        m = Mesh(); upper_arm(m, rig, s, mt, limb=0.95)
        put(rig, 'arm_' + s, m)
        m = Mesh(); forearm(m, rig, s, mt, limb=0.95, bracer=trim)
        put(rig, 'forearm_' + s, m)
        m = Mesh(); hand(m, rig, s, glove or trim, size=1.15, keep=keep_R if s == 'R' else keep_L); put(rig, 'hand_' + s, m)


def tassets(m, rig, mt, trim):
    w = abs(rig.loc('leg_L').x) + 0.08
    m.blob(mt, (0, 0, 0), (w, w * 0.75, 0.09), u=18, v=10)
    for a in (-0.5, 0.5, math.pi - 0.45, math.pi + 0.45):
        m.lathe([(w * 0.86, 0.03), (w * 0.95, -0.08), (w * 1.0, -0.17)], mt, segs=6, arc=(a - 0.42, a + 0.42), sy=0.8)
    m.torus(trim, (0, 0, 0.04), w * 0.93, 0.02, sy=0.78, segs=26, minor=6)


def great_helm(m, mt, trim, glow, S=1.0, horns=None, crest=None):
    m.blob(mt, (0, 0.0, 0.15 * S), (0.105 * S, 0.11 * S, 0.14 * S), u=20, v=14, deform=lambda c: Vector((c.x, c.y + 0.25 * max(0, -c.z) * 0, c.z)))
    m.blob(mt, (0, -0.03 * S, 0.08 * S), (0.1 * S, 0.1 * S, 0.075 * S), u=18, v=10)  # mentonnière
    m.curve([(0, -0.135 * S, 0.06 * S, 0.01 * S), (0, -0.142 * S, 0.14 * S, 0.012 * S), (0, -0.11 * S, 0.27 * S, 0.012 * S), (0, -0.02 * S, 0.3 * S, 0.01 * S)], trim, n=12, segs=6)
    # fente de visière lumineuse
    m.curve([(-0.08 * S, -0.1 * S, 0.155 * S, 0.012 * S), (0, -0.128 * S, 0.15 * S, 0.014 * S), (0.08 * S, -0.1 * S, 0.155 * S, 0.012 * S)], 'C_Void', n=10, segs=8, flat=0.5)
    for s in (1, -1):
        m.blob(glow, (s * 0.04 * S, -0.122 * S, 0.153 * S), (0.016 * S, 0.008 * S, 0.008 * S), u=8, v=6)
        if horns:
            m.cone(horns, (s * 0.09 * S, -0.01, 0.22 * S), (s * 0.2 * S, 0.02, 0.36 * S), 0.035 * S, segs=10, bend=(s * 0.05, 0, -0.03))
    if crest:
        for i in range(5):
            m.crystal(crest, (0, -0.04 * S + i * 0.04 * S, 0.27 * S - abs(i - 1) * 0.02 * S), (0, -0.02 * S + i * 0.05 * S, 0.38 * S - abs(i - 1.5) * 0.03 * S), 0.022 * S)


@enemy
def chevalier_mort():
    rig = Rig('enemy_chevalier_mort')
    m = Mesh(); plate_torso(m, rig, 'C_DeathSteel', 'C_LeatherDark', glow='C_DeathGlow')
    zs = rig.loc('arm_L').z
    m.lathe([(0.25, zs + 0.03), (0.3, zs * 0.3), (0.36, -0.5)], 'C_DeathCape', segs=18, arc=(math.radians(105), math.radians(255)),
            zmod=lambda th, t: 0.05 * abs(math.sin(th * 6)) * t)
    m.keep_from(rig['torso'], ('C_Bone',))
    put(rig, 'torso', m)
    m = Mesh(); tassets(m, rig, 'C_DeathSteel', 'C_LeatherDark'); m.keep_from(rig['hips'], ('C_DeathGlow',)); put(rig, 'hips', m)
    plate_limbs(rig, 'C_DeathSteel', 'C_LeatherDark', glove='C_DeathSteel', keep_R=('C_Steel', 'C_LeatherDark', 'C_DeathGlow'))
    m = Mesh(); great_helm(m, 'C_DeathSteel', 'C_LeatherDark', 'C_DeathGlow', S=1.0, horns='C_Bone'); put(rig, 'head', m)


@enemy
def chevalier_vide():
    rig = Rig('enemy_chevalier_vide')
    m = Mesh(); plate_torso(m, rig, 'C_VoidArmor', 'C_VoidArmorTrim', glow='C_VoidGlow'); put(rig, 'torso', m)
    m = Mesh(); tassets(m, rig, 'C_VoidArmor', 'C_VoidArmorTrim'); m.keep_from(rig['hips'], ('C_VoidGlow',)); put(rig, 'hips', m)
    plate_limbs(rig, 'C_VoidArmor', 'C_VoidArmorTrim', glove='C_VoidArmorTrim', keep_R=('C_VoidArmor', 'C_AstralCrystal'), keep_L=('C_VoidArmor', 'C_VoidGlow', 'C_Star'))
    m = Mesh(); great_helm(m, 'C_VoidArmor', 'C_VoidArmorTrim', 'C_AstralCrystal', S=0.92, crest='C_AstralCrystal'); put(rig, 'head', m)


# ------------------------------------------------------------------ créatures marines
def fish_head(m, S=1.0):
    F, B = 'C_FishScale', 'C_FishBelly'
    m.blob(F, (0, -0.02 * S, 0.15 * S), (0.14 * S, 0.17 * S, 0.13 * S), u=20, v=12,
           deform=lambda c: Vector((c.x * (1 - 0.3 * max(0, -c.y) / (0.17 * S)), c.y, c.z)))
    m.blob(B, (0, -0.07 * S, 0.08 * S), (0.11 * S, 0.12 * S, 0.06 * S), u=16, v=8)  # gorge
    m.curve([(-0.1 * S, -0.15 * S, 0.1 * S, 0.012 * S), (0, -0.19 * S, 0.095 * S, 0.016 * S), (0.1 * S, -0.15 * S, 0.1 * S, 0.012 * S)], 'C_Void', n=10, segs=8, flat=0.4)
    for s in (1, -1):
        eye(m, (s * 0.115 * S, -0.08 * S, 0.19 * S), 0.04 * S, 'C_EyeYellow', look=(s * 0.6, -0.8, 0))
        for k in range(3):  # ouïes
            m.curve([(s * 0.13 * S, 0.02 * S + k * 0.025 * S, 0.17 * S, 0.004), (s * 0.14 * S, 0.03 * S + k * 0.025 * S, 0.12 * S, 0.005), (s * 0.13 * S, 0.035 * S + k * 0.025 * S, 0.07 * S, 0.004)], 'C_Void', n=6, segs=5)
        m.lathe([(0.001, 0.0), (0.06 * S, -0.02), (0.07 * S, -0.06)], 'C_Fin', segs=8, arc=(-0.6, 0.6), center=(s * 0.14 * S, 0.06 * S, 0.12 * S),
                rmod=lambda th, t: 1 + 0.3 * math.sin(th * 6 + 1))
    # crête dorsale
    m.lathe([(0.001, 0.32 * S), (0.12 * S, 0.24 * S), (0.16 * S, 0.12 * S)], 'C_Fin', segs=10, arc=(math.pi * 0.55, math.pi * 1.45), sy=1.0,
            center=(0, 0.02, 0), zmod=lambda th, t: 0.025 * math.sin(th * 14) * t)


@enemy
def homme_poisson():
    rig = Rig('enemy_homme_poisson')

    def fin_back(m, rig):
        zs = rig.loc('arm_L').z
        m.lathe([(0.001, zs + 0.05), (0.09, zs * 0.6), (0.1, zs * 0.15)], 'C_Fin', segs=10, arc=(math.pi * 0.85, math.pi * 1.15),
                center=(0, 0.1, 0), zmod=lambda th, t: 0.02 * math.sin(th * 30) * t)
        m.blob('C_FishBelly', (0, -0.07, zs * 0.5), (0.14, 0.08, zs * 0.42), u=16, v=10)

    def kelp_skirt(m, rig):
        w = abs(rig.loc('leg_L').x) + 0.08
        for i in range(10):
            a = i / 10 * TAU
            x, y = math.sin(a) * w, -math.cos(a) * w * 0.8
            m.curve([(x, y, 0.04, 0.02), (x * 1.08, y * 1.08, -0.09, 0.016), (x * 1.12 + 0.01, y * 1.12, -0.2 - 0.03 * (i % 3), 0.006)], 'C_Kelp', n=8, segs=6, flat=0.35)
    humanoid(rig, dict(skin='C_FishScale', top='C_FishScale', pants='C_FishScale', feet='C_FishScale', belly=0.1, chest=1.0, limb=0.85, depth=0.72,
                       torso_extra=fin_back, hips_extra=kelp_skirt, keep_hips=('C_Pearl',), hand_size=1.05, claws='C_Fin', toe_claws='C_Fin',
                       keep_hand_R=('C_Gold',), head=lambda m, rig: fish_head(m, S=1.0)))


def drowned_head(m, S=1.0):
    K = 'C_DrownSkin'
    m.blob(K, (0, 0.0, 0.13 * S), (0.085 * S, 0.095 * S, 0.11 * S), u=18, v=12,
           deform=lambda c: Vector((c.x * (1 - 0.25 * max(0, -c.z) / (0.11 * S)), c.y, c.z)))  # visage émacié
    for s in (1, -1):
        m.blob('C_Void', (s * 0.032 * S, -0.075 * S, 0.14 * S), (0.024 * S, 0.012 * S, 0.02 * S), u=10, v=8)
        m.blob('C_SeaGlow', (s * 0.032 * S, -0.082 * S, 0.14 * S), (0.009 * S, 0.006 * S, 0.009 * S), u=8, v=6)
    m.blob(K, (0, -0.095 * S, 0.11 * S), (0.014 * S, 0.02 * S, 0.025 * S), u=8, v=6)
    m.curve([(-0.03 * S, -0.08 * S, 0.06 * S, 0.008 * S), (0, -0.088 * S, 0.055 * S, 0.012 * S), (0.03 * S, -0.08 * S, 0.06 * S, 0.008 * S)], 'C_Void', n=8, segs=6)
    # bonnet de marin + algues en guise de cheveux
    m.lathe([(0.0, 0.29 * S), (0.06 * S, 0.27 * S), (0.095 * S, 0.21 * S), (0.1 * S, 0.17 * S), (0.105 * S, 0.165 * S)], 'C_SailorPants', segs=20, sy=1.05, cap_bot=True)
    m.torus('C_SailorPants', (0, 0, 0.17 * S), 0.1 * S, 0.016 * S, sy=1.05, segs=20, minor=6)
    for i in range(9):
        a = math.pi * (0.35 + i * 0.16)
        x, y = math.sin(a) * 0.09 * S, -math.cos(a) * 0.1 * S
        m.curve([(x, y, 0.17 * S, 0.012 * S), (x * 1.15, y * 1.15, 0.08 * S, 0.01 * S), (x * 1.1, y * 1.1 + 0.01, -0.03 * S - 0.02 * (i % 2), 0.004)], 'C_Kelp', n=8, segs=6, flat=0.4)


@enemy
def noye():
    rig = Rig('enemy_noye')

    def growth(m, rig):
        zs = rig.loc('arm_L').z
        for p in [(0.1, -0.1, zs * 0.7), (-0.06, -0.12, zs * 0.35), (0.14, 0.05, zs * 0.9)]:
            for k in range(3):
                m.cone('C_Coral', p, (p[0] + 0.03 * (k - 1), p[1] - 0.03, p[2] + 0.05), 0.012, segs=6)
        for x in (-0.12, 0.08):
            m.curve([(x, -0.12, zs * 0.95, 0.012), (x + 0.02, -0.14, zs * 0.5, 0.01), (x - 0.01, -0.13, zs * 0.05, 0.005)], 'C_Kelp', n=8, segs=6, flat=0.4)
    humanoid(rig, dict(skin='C_DrownSkin', top='C_SailorShirt', pants='C_SailorPants', feet='C_DrownSkin', boots='C_LeatherDark', belly=0.0, chest=0.9,
                       limb=0.8, depth=0.65, belt='C_LeatherDark', buckle='C_Rust', torso_extra=growth, sleeve='C_SailorShirt', hand_size=0.95,
                       claws='C_Bone', keep_hand_R=('C_Rust',), head=lambda m, rig: drowned_head(m)))


# ------------------------------------------------------------------ horreur astrale
def horror_head(m, S=1.0):
    K, D = 'C_HorrorSkin', 'C_HorrorSkinDark'
    m.blob(K, (0, 0.02 * S, 0.05 * S), (0.13 * S, 0.14 * S, 0.15 * S), u=22, v=14,
           deform=lambda c: Vector((c.x, c.y + 0.3 * max(0, c.z), c.z)))  # crâne bulbeux rejeté en arrière
    for x, z, r in [(0, 0.1, 0.035), (-0.06, 0.07, 0.026), (0.06, 0.07, 0.026), (-0.035, 0.14, 0.02), (0.04, 0.15, 0.018), (0, 0.02, 0.02)]:
        c = (x * S, -0.12 * S + abs(x) * 0.4 * S, z * S)
        m.blob('C_HorrorEye', c, (r * S, r * 0.8 * S, r * S), u=10, v=8)
        m.blob('P_Pupil', (c[0], c[1] - r * 0.6 * S, c[2]), (r * 0.25 * S, r * 0.25 * S, r * 0.6 * S), u=8, v=6)
    # tentacules de la bouche
    for i in range(6):
        a = (i - 2.5) * 0.35
        x = math.sin(a) * 0.07 * S
        m.curve([(x, -0.09 * S, -0.03 * S, 0.022 * S), (x * 1.3, -0.12 * S, -0.12 * S, 0.016 * S), (x * 1.1 + 0.02 * math.sin(i), -0.1 * S, -0.22 * S, 0.01 * S),
                 (x * 0.8, -0.14 * S, -0.28 * S, 0.003)], K if i % 2 else D, n=12, segs=8)
    for i in range(5):  # veines lumineuses
        m.curve([(-0.08 * S + i * 0.04 * S, 0.0, 0.18 * S, 0.004), (-0.07 * S + i * 0.035 * S, 0.08 * S, 0.12 * S, 0.004), (-0.06 * S + i * 0.03 * S, 0.12 * S, 0.02 * S, 0.003)], 'C_VoidGlow', n=6, segs=5)


@enemy
def horreur_astrale():
    rig = Rig('enemy_horreur_astrale')

    def veins(m, rig):
        zs = rig.loc('arm_L').z
        for i in range(6):
            x = -0.15 + i * 0.06
            m.curve([(x, -0.17, zs * 0.9, 0.006), (x * 1.2, -0.2, zs * 0.5, 0.007), (x, -0.16, zs * 0.1, 0.005)], 'C_VoidGlow', n=8, segs=5)
        for i in range(5):  # excroissances dorsales
            m.cone('C_HorrorSkinDark', (0, 0.13, zs * (0.2 + i * 0.17)), (0, 0.25, zs * (0.28 + i * 0.17)), 0.03, segs=8)
    humanoid(rig, dict(skin='C_HorrorSkin', top='C_HorrorSkin', pants='C_HorrorSkinDark', feet='C_HorrorSkinDark', belly=0.0, chest=1.1, pecs=0.1,
                       limb=0.78, arm_limb=0.7, depth=0.7, torso_extra=veins, hand_size=1.3, claws='C_Bone', toe_claws='C_Bone',
                       head_off=(0, -0.04, 0.12), head=lambda m, rig: horror_head(m, S=1.2)))


# ------------------------------------------------------------------ silhouettes en robe (sans jambes)
def robe_hips(m, rig, mt, trim=None, flare=1.5, tatter=0.0, w=None, float_=0.0, folds=7):
    g = rig.ground('hips') + float_
    w = w or abs(rig.loc('arm_L').x) * 0.8 if rig.has('arm_L') else 0.2
    n = 9
    prof = []
    for k in range(n):
        t = k / (n - 1)
        prof.append((w * (0.95 + (flare - 0.95) * t ** 1.6), 0.08 + (g - 0.08) * t))

    def rmod(th, t):
        return 1 + 0.07 * math.sin(th * folds) * t

    def zmod(th, t):
        if tatter:
            return t ** 3 * tatter * (abs(math.sin(th * 5)) + 0.5 * abs(math.sin(th * 13 + 1)))
        return 0.02 * math.sin(th * folds) * t ** 4

    m.lathe(prof, mt, segs=40, sy=0.85, rmod=rmod, zmod=zmod, cap_top=True)
    # intérieur sombre (on ne voit pas à travers la robe par en dessous)
    m.lathe([(p[0] * 0.96, p[1]) for p in reversed(prof)], mt, segs=40, sy=0.85, rmod=rmod, zmod=lambda th, t: zmod(th, 1 - t))
    if trim and not tatter:
        m.torus(trim, (0, 0, g + 0.03), w * flare * 0.98, 0.022, sy=0.85, segs=40, minor=6)
    if trim:
        m.torus(trim, (0, 0, 0.05), w * 0.97, 0.025, sy=0.8, segs=30, minor=6)


def bell_sleeve(m, rig, side, mt, trim=None, bell=1.8, tatter=0.0):
    h = rig.loc('hand_' + side)
    lo, hi = rig.bb('forearm_' + side)
    r = 0.045
    prof = [(r * 1.0, 0.03), (r * 1.05, h.z * 0.3), (r * 1.4, h.z * 0.7), (r * bell, h.z * 1.0 + 0.02)]
    zm = (lambda th, t: tatter * t ** 2 * abs(math.sin(th * 4))) if tatter else (lambda th, t: 0.012 * math.sin(th * 4) * t)
    m.lathe(prof, mt, segs=18, center=(h.x * 0.5, h.y * 0.5, 0), zmod=zm, cap_top=True)
    m.lathe([(p[0] * 0.9, p[1]) for p in reversed(prof)], mt, segs=18, center=(h.x * 0.5, h.y * 0.5, 0), zmod=lambda th, t: zm(th, 1 - t))
    if trim:
        m.torus(trim, (h.x * 0.5, h.y * 0.5, h.z + 0.025), r * bell, 0.01, segs=18, minor=6)


def robed(rig, cfg):
    mt = cfg['robe']
    m = Mesh()
    robe_hips(m, rig, mt, cfg.get('trim'), flare=cfg.get('flare', 1.5), tatter=cfg.get('tatter', 0), float_=cfg.get('float', 0))
    if cfg.get('hips_extra'):
        cfg['hips_extra'](m, rig)
    if cfg.get('keep_hips'):
        m.keep_from(rig['hips'], cfg['keep_hips'])
    put(rig, 'hips', m)
    m = Mesh()
    torso_shape(m, rig, cfg.get('top', mt), cfg.get('neck_mt', mt), chest=cfg.get('chest', 0.95), depth=0.65, neck=cfg.get('neck', True))
    if cfg.get('torso_extra'):
        cfg['torso_extra'](m, rig)
    if cfg.get('keep_torso'):
        m.keep_from(rig['torso'], cfg['keep_torso'])
    put(rig, 'torso', m)
    for s in ('L', 'R'):
        m = Mesh(); upper_arm(m, rig, s, cfg.get('sleeve', mt), limb=1.15); put(rig, 'arm_' + s, m)
        m = Mesh(); bell_sleeve(m, rig, s, cfg.get('sleeve', mt), cfg.get('trim'), bell=cfg.get('bell', 1.8), tatter=cfg.get('tatter_sleeve', 0)); put(rig, 'forearm_' + s, m)
        if rig.has('hand_' + s):
            m = Mesh()
            if cfg.get('hand_fn'):
                cfg['hand_fn'](m, rig, s)
            else:
                hand(m, rig, s, cfg['hand_mt'], size=cfg.get('hand_size', 0.9), claws=cfg.get('claws'), fingers=4 if cfg.get('bony') else 3)
            if cfg.get('keep_hand_' + s):
                m.keep_from(rig['hand_' + s], cfg['keep_hand_' + s])
            put(rig, 'hand_' + s, m)
    m = Mesh()
    cfg['head'](m, rig)
    if cfg.get('keep_head'):
        m.keep_from(rig['head'], cfg['keep_head'])
    put(rig, 'head', m)


def bony_hand(m, rig, s, mt='C_Bone', glow=None):
    m.blob(mt, (0, 0, -0.03), (0.028, 0.018, 0.032), u=10, v=8)
    for i in range(4):
        x = (i - 1.5) * 0.013
        m.curve([(x, -0.004, -0.055, 0.0065), (x, -0.014, -0.1, 0.0055), (x, -0.032, -0.125, 0.004)], mt, n=6, segs=6)
        m.cone(mt, (x, -0.032, -0.125), (x, -0.05, -0.135), 0.004, segs=5)
    m.curve([(0.02 if s == 'L' else -0.02, -0.01, -0.04, 0.007), (0.03 if s == 'L' else -0.03, -0.03, -0.07, 0.005)], mt, n=5, segs=6)
    if glow:
        m.blob(glow, (0, -0.04, -0.09), (0.03, 0.03, 0.03), u=10, v=8)


def hood(m, mt, inner='C_Void', S=1.0, peak=0.09, drape=True, face=None):
    """Capuche : coque pointue vers l'arrière, ouverture sombre devant ; face(m) remplit l'ouverture."""
    def dfm(c):
        up = max(0.0, c.z) / (0.15 * S)
        return Vector((c.x * (1 - 0.15 * up), c.y + peak * S * up ** 2 * 0.9, c.z + peak * S * up ** 3 * 0.4))
    m.blob(mt, (0, 0.012 * S, 0.15 * S), (0.13 * S, 0.14 * S, 0.15 * S), u=22, v=14, deform=dfm)
    # bord de l'ouverture (bourrelet) et fond sombre
    m.torus(mt, (0, -0.125 * S, 0.13 * S), 0.085 * S, 0.022 * S, sy=1.0, segs=22, minor=8, rot=rotx(84))
    if inner:
        m.blob(inner, (0, -0.105 * S, 0.13 * S), (0.08 * S, 0.03 * S, 0.1 * S), u=14, v=10)
    if face:
        face(m)
    if drape:  # pèlerine sur les épaules
        m.lathe([(0.11 * S, 0.06 * S), (0.17 * S, -0.02 * S), (0.24 * S, -0.1 * S)], mt, segs=26, sy=0.8, zmod=lambda th, t: 0.015 * math.sin(th * 7) * t)


def glow_eyes(m, glow, S=1.0, y=-0.14, z=0.14, gap=0.035, r=0.016):
    for s in (1, -1):
        m.blob(glow, (s * gap * S, y * S, z * S), (r * S, r * 0.6 * S, r * 0.8 * S), u=10, v=8)


@enemy
def spectre():
    rig = Rig('enemy_spectre')
    robed(rig, dict(robe='C_Ghost', flare=1.7, tatter=0.18, tatter_sleeve=0.05, bell=2.0, hand_fn=lambda m, rig, s: bony_hand(m, rig, s),
                    neck=False, head=lambda m, rig: hood(m, 'C_Ghost', S=1.05, face=lambda m: glow_eyes(m, 'C_GhostEye', S=1.05))))


@enemy
def ombre_astrale():
    rig = Rig('enemy_ombre_astrale')

    def stars(m, rig):
        g = rig.ground('hips')
        for i in range(14):
            a = i * 2.39
            t = 0.25 + (i % 5) * 0.15
            r = 0.3 + 0.2 * t
            m.blob('C_Star', (math.sin(a) * r * 0.98, -math.cos(a) * r * 0.85, g * t), (0.012,) * 3, u=6, v=4)
    robed(rig, dict(robe='C_AstralGhost', trim='C_VoidRobe', flare=1.8, tatter=0.22, tatter_sleeve=0.06, bell=2.1, hips_extra=stars,
                    hand_fn=lambda m, rig, s: bony_hand(m, rig, s, mt='C_Star'), neck=False,
                    head=lambda m, rig: hood(m, 'C_VoidRobe', S=1.1, peak=0.14, face=lambda m: glow_eyes(m, 'C_VoidGlow', S=1.1))))


@enemy
def liche():
    rig = Rig('enemy_liche')

    def face(m):
        m.blob('C_Bone', (0, -0.07, 0.13), (0.07, 0.07, 0.085), u=16, v=12)
        for s in (1, -1):
            m.blob('C_Void', (s * 0.027, -0.128, 0.145), (0.02, 0.012, 0.022), u=10, v=8)
            m.blob('C_EyeRed', (s * 0.027, -0.135, 0.145), (0.008, 0.006, 0.008), u=8, v=6)
        m.cone('C_Void', (0, -0.138, 0.11), (0, -0.14, 0.128), 0.01, segs=3)
        for i in range(-3, 4):
            m.slab('C_Bone', (i * 0.011, -0.128 + abs(i) * 0.004, 0.08), (0.008, 0.007, 0.014), bevel=0.6)

    def gem(m, rig):
        zs = rig.loc('arm_L').z
        m.torus('C_Gold', (0, -0.005, zs + 0.03), 0.13, 0.012, sy=0.75, segs=24, minor=6)
        m.blob('C_SoulGem', (0, -0.115, zs * 0.85), (0.03, 0.02, 0.035), u=10, v=8)
    robed(rig, dict(robe='C_RobePurple', trim='C_Gold', flare=1.6, bell=2.0, torso_extra=gem, keep_hips=('C_SoulGem',),
                    hand_fn=lambda m, rig, s: bony_hand(m, rig, s), keep_hand_R=('C_BoneDark', 'C_SoulGem'),
                    head=lambda m, rig: hood(m, 'C_RobePurpleDark', inner=None, S=1.1, peak=0.12, face=face), keep_head=('C_Gold',)))


@enemy
def vorath():
    rig = Rig('enemy_vorath')

    def cosmos(m, rig):
        g = rig.ground('hips')
        for i in range(18):
            a = i * 2.39
            t = 0.2 + (i % 6) * 0.13
            r = (0.36 + 0.3 * t)
            m.blob('C_Star', (math.sin(a) * r, -math.cos(a) * r * 0.85, g * t), (0.014,) * 3, u=6, v=4)

    def collar(m, rig):
        zs = rig.loc('arm_L').z
        for i in range(9):  # col en pointes
            a = math.pi * (0.55 + i * 0.112)
            x, y = math.sin(a) * 0.22, -math.cos(a) * 0.2
            m.cone('C_VoidRobeDark', (x, y, zs + 0.02), (x * 1.5, y * 1.5, zs + 0.3 - abs(i - 4) * 0.03), 0.05, segs=6)
        m.blob('C_VoidGlow', (0, -0.13, zs * 0.6), (0.05, 0.02, 0.06), u=10, v=8)
    robed(rig, dict(robe='C_VoidRobe', trim='C_VoidGlow', flare=1.65, bell=2.2, hips_extra=cosmos, torso_extra=collar, chest=1.1,
                    hand_fn=lambda m, rig, s: bony_hand(m, rig, s, mt='C_VoidGlow'), keep_hand_R=('C_VoidRobeDark', 'C_Star'),
                    head=lambda m, rig: hood(m, 'C_VoidRobeDark', S=1.15, peak=0.2, face=lambda m: glow_eyes(m, 'C_VoidGlow', S=1.15, r=0.018)),
                    keep_head=('C_Star',)))


@enemy
def marchand():
    rig = Rig('npc_marchand')

    def face(m, rig):
        K = 'C_SkinPale'
        m.blob(K, (0, -0.01, 0.12), (0.09, 0.095, 0.1), u=18, v=12)
        m.curve([(0, -0.09, 0.15, 0.02), (0, -0.12, 0.12, 0.024), (0, -0.125, 0.1, 0.02)], K, n=8, segs=10)  # gros nez
        for s in (1, -1):
            eye(m, (s * 0.035, -0.083, 0.15), 0.013, 'C_Eye', lid=K, lid_angle=-25)
            m.blob(K, (s * 0.088, 0.0, 0.13), (0.02, 0.03, 0.035), u=8, v=6)
        # barbe touffue et turban
        m.blob('C_HairGrey', (0, -0.06, 0.04), (0.085, 0.07, 0.085), u=16, v=10, deform=lambda c: Vector((c.x, c.y, c.z - 0.6 * max(0, -c.z) * (1 - abs(c.x) / 0.085))))
        m.lathe([(0.0, 0.33), (0.07, 0.31), (0.11, 0.27), (0.115, 0.21), (0.1, 0.17)], 'C_MerchantRobe', segs=22, cap_bot=True,
                rmod=lambda th, t: 1 + 0.06 * math.sin(th * 6 + t * 6))
        m.torus('C_MerchantTrim', (0, 0, 0.185), 0.103, 0.022, segs=22, minor=6)
        m.blob('C_Gold', (0, -0.118, 0.215), (0.02, 0.012, 0.025), u=8, v=6)
    robed(rig, dict(robe='C_MerchantRobe', trim='C_MerchantTrim', flare=1.35, bell=1.6, chest=1.05, hand_mt='C_SkinPale', hand_size=0.95,
                    keep_hand_L=('C_SteelDark', 'C_Flame'), keep_hand_R=('C_Wood', 'C_Gold'), keep_hips=('C_Gold',),
                    keep_torso=('C_Leather', 'C_LeatherDark', 'C_SteelDark'), head=face))


# ------------------------------------------------------------------ colosses de pierre
def rock(m, mt, center, size, seed, rot=None, rough=0.3):
    m.slab(mt, center, size, bevel=1.0, rough=rough, seed=seed, rot=rot)


def stone_body(rig, S, dark, light, glow, crystals=None, seed=1):
    """Golem : blocs de pierre arrondis et irréguliers, fissures lumineuses, cristaux optionnels."""
    zh, zs = rig.loc('head').z, rig.loc('arm_L').z
    w = abs(rig.loc('arm_L').x)
    m = Mesh()
    rock(m, light, (0, 0, zs * 0.55), (w * 1.75, w * 1.1, zs * 1.05), seed)
    rock(m, dark, (0, -0.02, zs * 0.08), (w * 1.2, w * 0.95, zs * 0.4), seed + 1)
    for s in (1, -1):
        rock(m, dark, (s * w * 0.9, 0.02, zs + 0.05), (w * 0.75, w * 0.8, w * 0.6), seed + 2 + s, rot=roty(s * 15))
    for i in range(4):
        m.curve([(-0.12 + i * 0.08, -w * 0.56, zs * (0.3 + 0.12 * i), 0.012), (-0.1 + i * 0.07, -w * 0.58, zs * (0.5 + 0.1 * i), 0.014), (-0.13 + i * 0.09, -w * 0.55, zs * (0.75 + 0.05 * i), 0.01)], glow, n=6, segs=5)
    if crystals:
        for i, (x, y) in enumerate([(0.18, 0.15), (-0.2, 0.18), (0.0, 0.25), (0.3, 0.05), (-0.32, 0.08)]):
            base = (x * S, y * S, zs + 0.02 - abs(x) * 0.2)
            m.crystal(crystals, base, (base[0] * 1.6, base[1] * 1.3 + 0.05, base[2] + (0.32 - 0.08 * (i % 3)) * S), 0.05 * S)
    put(rig, 'torso', m)
    m = Mesh(); rock(m, dark, (0, 0, 0), (w * 1.2, w * 0.85, 0.28 * S), seed + 5); put(rig, 'hips', m)
    for k, s in enumerate(('L', 'R')):
        sh = rig.loc('shin_' + s)
        m = Mesh(); rock(m, light, (0, 0, sh.z * 0.5), (0.27 * S, 0.27 * S, abs(sh.z) * 1.05), seed + 10 + k); put(rig, 'leg_' + s, m)
        g = rig.ground('shin_' + s)
        m = Mesh()
        rock(m, dark, (0, 0, g * 0.45), (0.25 * S, 0.25 * S, abs(g) * 0.75), seed + 12 + k)
        rock(m, light, (0, -0.05 * S, g + 0.08 * S), (0.3 * S, 0.42 * S, 0.17 * S), seed + 14 + k)
        put(rig, 'shin_' + s, m)
        fa = rig.loc('forearm_' + s)
        m = Mesh(); rock(m, dark, (fa.x * 0.5, 0, fa.z * 0.5), (0.24 * S, 0.24 * S, abs(fa.z) * 1.1), seed + 20 + k); put(rig, 'arm_' + s, m)
        h = rig.loc('hand_' + s)
        m = Mesh(); rock(m, light, (h.x * 0.5, 0, h.z * 0.5), (0.27 * S, 0.27 * S, abs(h.z) * 1.15), seed + 22 + k)
        if crystals:
            m.crystal(crystals, (0, 0.06 * S, h.z * 0.4), (0, 0.2 * S, h.z * 0.3 + 0.12 * S), 0.035 * S)
        put(rig, 'forearm_' + s, m)
        m = Mesh(); rock(m, dark, (0, -0.02, -0.11 * S), (0.3 * S, 0.3 * S, 0.24 * S), seed + 24 + k)
        for i in range(3):
            rock(m, light, ((i - 1) * 0.08 * S, -0.1 * S, -0.22 * S), (0.08 * S, 0.1 * S, 0.1 * S), seed + 30 + i + k * 3, rough=0.15)
        put(rig, 'hand_' + s, m)
    m = Mesh()
    rock(m, light, (0, -0.03, 0.12 * S), (0.3 * S, 0.3 * S, 0.24 * S), seed + 40)
    rock(m, dark, (0, -0.1 * S, 0.17 * S), (0.3 * S, 0.12 * S, 0.06 * S), seed + 41, rough=0.1)  # front proéminent
    glow_eyes(m, glow, S=S, y=-0.145, z=0.12, gap=0.06, r=0.022)
    if crystals:
        for i in range(3):
            m.crystal(crystals, ((i - 1) * 0.06 * S, 0.0, 0.22 * S), ((i - 1) * 0.12 * S, 0.05 * S, (0.42 - 0.08 * abs(i - 1)) * S), 0.035 * S)
    put(rig, 'head', m)


@enemy
def golem():
    stone_body(Rig('enemy_golem'), 1.0, 'C_RockDark', 'C_Rock', 'C_Rune', seed=3)


@enemy
def colosse_astral():
    stone_body(Rig('enemy_colosse_astral'), 1.05, 'C_AstralStoneDark', 'C_AstralStone', 'C_AstralCrystal', crystals='C_AstralCrystal', seed=7)


@enemy
def gardien_cristal():
    stone_body(Rig('enemy_gardien_cristal'), 0.92, 'C_AstralStoneDark', 'C_AstralStone', 'C_AstralCrystal', crystals='C_AstralCrystal', seed=11)


# ------------------------------------------------------------------ sirène (Thalassa) et méduse
@enemy
def thalassa():
    rig = Rig('enemy_thalassa')
    T = 'C_SirenTail'
    g = rig.ground('hips')
    # queue de poisson : part du bassin, descend puis s'enroule vers l'avant sur le sol
    m = Mesh()
    m.curve([(0, 0.0, 0.05, 0.16), (0, 0.04, -0.3, 0.15), (0, 0.06, -0.65, 0.11), (0, -0.05, g + 0.12, 0.08), (0, -0.35, g + 0.07, 0.055), (0, -0.55, g + 0.1, 0.035)], T, n=24, segs=16, flat=0.85)
    m.lathe([(0.01, 0.0), (0.16, -0.06), (0.2, -0.14)], 'C_Fin', segs=10, arc=(-0.9, 0.9), center=(0, -0.6, g + 0.1),
            rmod=lambda th, t: 1 + 0.25 * math.cos(th * 3), zmod=lambda th, t: 0.03 * math.sin(th * 9) * t)
    for k in range(5):  # nageoires sur la queue
        z = -0.2 - k * 0.15
        m.lathe([(0.12, z), (0.2, z - 0.06)], 'C_Fin', segs=6, arc=(math.pi * 0.8, math.pi * 1.2), zmod=lambda th, t: 0.02 * math.sin(th * 12) * t)
    m.torus('C_Pearl', (0, 0, 0.03), 0.15, 0.015, sy=0.8, segs=24, minor=6)
    put(rig, 'hips', m)
    m = Mesh()
    torso_shape(m, rig, 'C_SirenSkin', 'C_SirenSkin', chest=0.85, depth=0.62)
    zs = rig.loc('arm_L').z
    for s in (1, -1):
        m.blob('C_Coral', (s * 0.065, -0.085, zs * 0.68), (0.06, 0.045, 0.055), u=12, v=8, deform=lambda c: Vector((c.x, c.y, c.z)))
    for i in range(11):
        a = math.pi * (-0.42 + i * 0.084)
        m.blob('C_Pearl', (math.sin(a) * 0.12, -math.cos(a) * 0.09, zs + 0.06 - math.cos(a) * 0.03), (0.011,) * 3, u=8, v=6)
    put(rig, 'torso', m)
    for s in ('L', 'R'):
        m = Mesh(); upper_arm(m, rig, s, 'C_SirenSkin', limb=0.7); put(rig, 'arm_' + s, m)
        m = Mesh(); forearm(m, rig, s, 'C_SirenSkin', limb=0.7, cuff='C_Gold'); put(rig, 'forearm_' + s, m)
        m = Mesh(); hand(m, rig, s, 'C_SirenSkin', size=0.75, keep=('C_Coral', 'C_Pearl', 'C_Gold') if s == 'R' else ()); put(rig, 'hand_' + s, m)
    m = Mesh()
    K = 'C_SirenSkin'
    m.blob(K, (0, -0.01, 0.13), (0.075, 0.085, 0.095), u=18, v=12, deform=lambda c: Vector((c.x * (1 - 0.3 * max(0, -c.z) / 0.095), c.y, c.z)))
    for s in (1, -1):
        eye(m, (s * 0.03, -0.075, 0.14), 0.014, 'C_SeaGlow', lid=K, lid_angle=-5)
    m.blob(K, (0, -0.088, 0.115), (0.01, 0.012, 0.016), u=8, v=6)
    m.curve([(-0.018, -0.078, 0.08, 0.005), (0, -0.083, 0.078, 0.007), (0.018, -0.078, 0.08, 0.005)], 'C_Coral', n=6, segs=6)
    # longue chevelure ondulante jusque dans le dos
    for i in range(13):
        a = math.pi * (0.28 + i * 0.112)
        x, y = math.sin(a) * 0.085, -math.cos(a) * 0.09
        wv = 0.03 * math.sin(i * 1.7)
        m.curve([(x * 0.6, y * 0.6, 0.23, 0.03), (x * 1.1, y * 1.1, 0.17, 0.028), (x * 1.35 + wv, y * 1.25 + 0.03, 0.0, 0.024), (x * 1.3 - wv, y * 1.2 + 0.06, -0.2, 0.018), (x * 1.2, y * 1.1 + 0.08, -0.38, 0.004)],
                'C_SirenHair', n=14, segs=8)
    m.blob('C_SirenHair', (0, 0.01, 0.175), (0.085, 0.092, 0.07), u=16, v=10)
    m.keep_from(rig['head'], ('C_Coral', 'C_Pearl'))
    put(rig, 'head', m)


@enemy
def meduse():
    rig = Rig('enemy_meduse')
    J, C, G = 'C_Jelly', 'C_JellyCore', 'C_SeaGlow'
    # cloche (tête) : dôme bombé à bord festonné
    m = Mesh()
    m.lathe([(0.0, 0.32), (0.16, 0.29), (0.28, 0.2), (0.35, 0.05), (0.36, -0.06), (0.33, -0.12), (0.3, -0.08), (0.2, -0.04)], J, segs=40, sy=1.0,
            zmod=lambda th, t: -0.05 * abs(math.sin(th * 6)) * max(0, t - 0.6) * 2.5)
    for i in range(12):
        a = i / 12 * TAU
        m.blob(G, (math.sin(a) * 0.3, -math.cos(a) * 0.3, 0.12), (0.022,) * 3, u=8, v=6)
    m.blob(C, (0, 0, 0.08), (0.17, 0.17, 0.14), u=16, v=10)
    put(rig, 'head', m)
    m = Mesh()
    m.blob(C, (0, 0, 0.25), (0.14, 0.14, 0.2), u=16, v=10)
    for i in range(8):  # bras buccaux en volants
        a = i / 8 * TAU
        m.curve([(math.sin(a) * 0.1, -math.cos(a) * 0.1, 0.15, 0.04), (math.sin(a) * 0.16, -math.cos(a) * 0.16, 0.0, 0.035), (math.sin(a + 0.3) * 0.14, -math.cos(a + 0.3) * 0.14, -0.15, 0.025)], J, n=10, segs=8, flat=0.45, twist=4)
    put(rig, 'torso', m)
    m = Mesh()
    for i in range(14):
        a = i / 14 * TAU
        r = 0.2 + 0.05 * (i % 2)
        x, y = math.sin(a) * r, -math.cos(a) * r
        L = 0.75 + 0.15 * (i % 3)
        m.curve([(x, y, 0.05, 0.016), (x * 1.1 + 0.03 * math.sin(i), y * 1.1, -L * 0.35, 0.013), (x * 0.95 - 0.03 * math.cos(i), y, -L * 0.7, 0.01), (x * 1.05, y * 1.05, -L, 0.003)], J, n=14, segs=6)
    put(rig, 'hips', m)
    for s in ('L', 'R'):
        sx = 1 if s == 'L' else -1
        fa = rig.loc('forearm_' + s)
        m = Mesh(); m.curve([(0, 0, 0.02, 0.03), (fa.x * 0.6 + sx * 0.03, -0.02, fa.z * 0.5, 0.028), (fa.x, fa.y, fa.z, 0.024)], J, n=10, segs=8); put(rig, 'arm_' + s, m)
        m = Mesh(); m.curve([(0, 0, 0.0, 0.024), (sx * 0.04, -0.05, -0.18, 0.018), (sx * 0.02, -0.08, -0.32, 0.012), (sx * 0.05, -0.06, -0.43, 0.003)], J, n=12, segs=8)
        put(rig, 'forearm_' + s, m)


# ------------------------------------------------------------------ quadrupèdes
def rat_body(rig, fur, skin, eye_mt='C_EyeRed', S=1.0, cape=None, ermine=None, keep_head=(), keep_tail=()):
    lo, hi = rig.bb('body')
    L = (hi.y - lo.y) / 2
    W = (hi.x - lo.x) / 2
    H = (hi.z - lo.z) / 2
    m = Mesh()
    # corps en poire, dos voûté, croupe large
    m.blob(fur, (0, 0.04, 0.0), (W * 0.95, L * 0.98, H * 0.92), u=22, v=14,
           deform=lambda c: Vector((c.x * (0.82 + 0.3 * max(0, c.y / L)), c.y, c.z + 0.18 * H * (1 - (c.y / L) ** 2) * (1 if c.z > 0 else 0.3))))
    for i in range(7):  # touffes de poils sur l'échine
        y = -L * 0.5 + i * L * 0.17
        m.cone(fur, (0, y, H * 1.05 - abs(y) * 0.15), (0, y + 0.06, H * 1.3 - abs(y) * 0.15), 0.045 * S, segs=6)
    if cape:
        m.lathe([(W * 0.75, H * 1.05), (W * 1.05, H * 0.4), (W * 1.12, -H * 0.5)], cape, segs=24, sy=1.3, arc=(math.radians(60), math.radians(300)),
                center=(0, 0.08, 0), zmod=lambda th, t: 0.02 * math.sin(th * 8) * t)
    if ermine:
        m.torus(ermine, (0, -L * 0.55, H * 0.35), W * 0.62, 0.05, sy=0.9, segs=22, minor=8, rot=rotx(70))
        for i in range(5):
            a = math.pi * (-0.4 + i * 0.2)
            m.blob('C_Void', (math.sin(a) * W * 0.62, -L * 0.6 - abs(math.cos(a)) * 0.0, H * 0.35 + math.cos(a) * W * 0.6 * 0.33), (0.012,) * 3, u=6, v=4)
    put(rig, 'body', m)
    # tête : museau effilé
    m = Mesh()
    hs = S
    m.blob(fur, (0, -0.06 * hs, 0.04 * hs), (0.12 * hs, 0.14 * hs, 0.11 * hs), u=18, v=12,
           deform=lambda c: Vector((c.x * (1 - 0.55 * max(0, -c.y) / (0.14 * hs)), c.y * 1.25 - 0.02, c.z - 0.25 * max(0, -c.y) * (1 if c.z > 0 else 0.2))))
    m.blob(skin, (0, -0.245 * hs, 0.02 * hs), (0.025 * hs, 0.02 * hs, 0.02 * hs), u=10, v=8)  # truffe
    for s in (1, -1):
        eye(m, (s * 0.055 * hs, -0.13 * hs, 0.085 * hs), 0.02 * hs, eye_mt, look=(s * 0.5, -0.85, 0))
        # oreilles rondes
        m.blob(fur, (s * 0.085 * hs, -0.02 * hs, 0.14 * hs), (0.055 * hs, 0.018 * hs, 0.06 * hs), u=12, v=8, rot=rotz(s * 25))
        m.blob(skin, (s * 0.085 * hs + s * 0.002, -0.03 * hs, 0.14 * hs), (0.042 * hs, 0.01 * hs, 0.046 * hs), u=12, v=8, rot=rotz(s * 25))
        for k in range(3):  # moustaches
            m.curve([(s * 0.02 * hs, -0.22 * hs, 0.03 * hs - k * 0.012, 0.002), (s * 0.12 * hs, -0.2 * hs, 0.04 * hs - k * 0.02, 0.0015), (s * 0.19 * hs, -0.17 * hs, 0.03 * hs - k * 0.035, 0.001)], 'C_Bone', n=6, segs=4)
    for s in (1, -1):  # incisives
        m.slab('C_Bone', (s * 0.008 * hs, -0.225 * hs, -0.025 * hs), (0.014 * hs, 0.008 * hs, 0.035 * hs), bevel=0.6)
    if keep_head:
        m.keep_from(rig['head'], keep_head)
    put(rig, 'head', m)
    for k in ('leg_FL', 'leg_FR', 'leg_BL', 'leg_BR'):
        m = Mesh()
        g = rig.ground(k)
        back = k[4] == 'B'
        r = 0.05 * S * (1.25 if back else 1.0)
        if back:  # cuisse arrière puissante
            m.blob(fur, (0, 0.02, -0.02), (r * 1.1, r * 1.5, r * 1.6), u=12, v=8)
        m.curve([(0, 0.0, 0.0, r), (0, 0.02 if back else -0.01, g * 0.5, r * 0.6), (0, -0.01, g + 0.03, r * 0.42)], fur if back else fur, n=8, segs=10)
        m.blob(skin, (0, -0.04 * S, g + 0.015), (r * 0.6, r * 1.1, r * 0.3), u=10, v=6)
        for i in (-1, 0, 1):
            m.cone('C_Bone', (i * r * 0.35, -0.04 * S - r * 0.9, g + 0.015), (i * r * 0.4, -0.04 * S - r * 1.4, g + 0.004), r * 0.12, segs=5)
        put(rig, k, m)
    m = Mesh()
    lo, hi = rig.bb('tail')
    pts = [(0, 0.0, 0.0, 0.035 * S), (0.05, 0.25, -0.12, 0.025 * S), (0.22, 0.55, -0.15, 0.017 * S), (hi.x * 0.95, hi.y * 0.97, -0.08, 0.004)]
    m.curve(pts, skin, n=24, segs=8)
    if keep_tail:
        m.keep_from(rig['tail'], keep_tail)
    put(rig, 'tail', m)


@enemy
def rat_geant():
    rat_body(Rig('enemy_rat_geant'), 'C_RatFur', 'C_RatSkin', S=1.0)


@enemy
def reine_rats():
    rat_body(Rig('enemy_reine_rats'), 'C_QueenFur', 'C_RatSkin', S=1.15, cape='C_QueenCape', ermine='C_Ermine', keep_head=('C_Gold', 'C_RubyGem'), keep_tail=('C_Gold',))


@enemy
def crabe_abyssal():
    rig = Rig('enemy_crabe_abyssal')
    SH, D, TIP = 'C_CrabShell', 'C_CrabDark', 'C_CrabTip'
    m = Mesh()
    # carapace bombée à bord dentelé
    m.blob(SH, (0, 0, 0.04), (0.46, 0.32, 0.17), u=26, v=14, deform=lambda c: Vector((c.x, c.y, c.z * (1 if c.z > 0 else 0.55))))
    for i in range(9):
        a = math.pi * (-0.85 + i * 0.212)
        x, y = math.sin(a) * 0.45, -math.cos(a) * 0.31
        m.cone(SH, (x * 0.92, y * 0.92, 0.04), (x * 1.08, y * 1.08, 0.06), 0.035, segs=6)
    for p in [(0.15, 0.05), (-0.18, 0.1), (0.0, -0.05), (0.25, -0.12), (-0.1, -0.15)]:
        m.blob(D, (p[0], p[1], 0.17 - abs(p[0]) * 0.2), (0.035, 0.03, 0.02), u=8, v=6)
    m.keep_from(rig['body'], ('C_Kelp', 'C_Coral'))
    put(rig, 'body', m)
    m = Mesh()
    for s in (1, -1):  # yeux pédonculés
        m.curve([(s * 0.04, 0, 0.0, 0.014), (s * 0.05, -0.02, 0.08, 0.012), (s * 0.055, -0.02, 0.14, 0.01)], D, n=8, segs=8)
        m.blob('C_SeaGlow', (s * 0.055, -0.025, 0.16), (0.026,) * 3, u=10, v=8)
        m.blob('C_Void', (s * 0.055, -0.048, 0.162), (0.01, 0.006, 0.01), u=8, v=6)
    m.blob(D, (0, -0.01, -0.02), (0.1, 0.04, 0.05), u=12, v=8)  # bouche
    put(rig, 'head', m)
    for k in ('leg_BL', 'leg_BR'):
        s = 1 if k.endswith('L') else -1
        g = rig.ground(k)
        m = Mesh()
        for j, dy in enumerate((-0.12, 0.0, 0.12)):
            m.curve([(0, dy, 0.0, 0.035), (s * 0.18, dy * 1.3, 0.12, 0.03), (s * 0.3, dy * 1.5, 0.0, 0.022), (s * 0.34, dy * 1.6, g + 0.01, 0.006)], SH if j % 2 else D, n=12, segs=8)
        put(rig, k, m)
    for k in ('leg_FL', 'leg_FR'):
        s = 1 if k.endswith('L') else -1
        m = Mesh()
        m.curve([(0, 0, 0, 0.045), (s * 0.15, -0.15, 0.08, 0.05), (s * 0.2, -0.38, 0.06, 0.055)], SH, n=10, segs=10)
        # grosse pince : paume bombée + deux doigts
        m.blob(SH, (s * 0.21, -0.52, 0.06), (0.1, 0.15, 0.08), u=16, v=10)
        m.curve([(s * 0.25, -0.62, 0.09, 0.045), (s * 0.27, -0.74, 0.1, 0.03), (s * 0.22, -0.82, 0.08, 0.008)], TIP, n=10, segs=8)
        m.curve([(s * 0.17, -0.62, 0.03, 0.035), (s * 0.16, -0.72, 0.01, 0.022), (s * 0.2, -0.78, 0.04, 0.006)], TIP, n=10, segs=8)
        put(rig, k, m)
    m = Mesh(); m.blob(D, (0, 0.04, -0.01), (0.14, 0.08, 0.05), u=12, v=8); put(rig, 'tail', m)


@enemy
def kraken():
    rig = Rig('enemy_kraken')
    K, B = 'C_Kraken', 'C_KrakenBelly'
    m = Mesh()
    # manteau : grand sac conique, légèrement penché vers l'arrière
    m.lathe([(0.0, 0.95), (0.3, 0.88), (0.55, 0.6), (0.7, 0.2), (0.72, -0.2), (0.62, -0.6), (0.4, -0.95), (0.0, -1.0)], K, segs=32, sy=0.92,
            rmod=lambda th, t: 1 + 0.05 * math.sin(th * 5) * t)
    for i in range(16):  # taches
        a = i * 2.39
        z = 0.6 - (i % 6) * 0.22
        r = 0.72 * math.sqrt(max(0.05, 1 - (z / 1.0) ** 2))
        m.blob(B, (math.sin(a) * r, -math.cos(a) * r * 0.92, z), (0.06, 0.06, 0.05), u=8, v=6)
    put(rig, 'body', m)
    m = Mesh()
    m.blob(B, (0, -0.1, 0.05), (0.36, 0.2, 0.28), u=20, v=12)
    for s in (1, -1):
        eye(m, (s * 0.2, -0.27, 0.12), 0.08, 'C_KrakenEye', look=(s * 0.3, -0.95, 0), lid=K, lid_angle=-15)
    m.blob('C_Void', (0, -0.28, -0.08), (0.08, 0.04, 0.06), u=12, v=8)
    m.cone('C_CrabTip', (0, -0.3, -0.06), (0, -0.36, -0.14), 0.04, segs=8)
    put(rig, 'head', m)
    for k in ('leg_FL', 'leg_FR', 'leg_BL', 'leg_BR'):
        s = 1 if k.endswith('L') else -1
        lo, hi = rig.bb(k)
        g = rig.ground(k)
        m = Mesh()
        for j in range(2):  # deux tentacules par membre
            ex = lo.x if s < 0 else hi.x
            ey = (lo.y if j == 0 else hi.y) * 0.9
            ctrl = [(0, 0, 0, 0.16), (s * 0.25 + 0.0, ey * 0.25, g + 0.2, 0.13), (s * abs(ex) * 0.6, ey * 0.6, g + 0.06, 0.09), (s * abs(ex) * 0.95, ey * 0.95, g + 0.12, 0.05), (s * abs(ex) * 0.8, ey * 1.05, g + 0.3, 0.01)]
            m.curve(ctrl, K, n=20, segs=12)
            pts, rad = spline(ctrl, 20)
            for q in range(3, 19, 2):  # ventouses
                p = pts[q]
                m.blob(B, (p.x, p.y, p.z - rad[q] * 0.85), (rad[q] * 0.4, rad[q] * 0.4, rad[q] * 0.2), u=8, v=4)
        put(rig, k, m)
    m = Mesh()
    for s in (1, -1):  # nageoires du manteau
        m.lathe([(0.01, 0.5), (0.25, 0.3), (0.3, 0.05)], K, segs=8, arc=(s * 0.9 - 0.5, s * 0.9 + 0.5), center=(0, 0, -0.1))
    put(rig, 'tail', m)


def build(ids):
    for i in ids:
        ENEMY[i]()
        print('stylisé :', i)


def build_all():
    build(list(ENEMY))
