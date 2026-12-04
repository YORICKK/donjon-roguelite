# Nouveaux monstres (Maître du donjon + biomes du mode normal), même style organique que build_enemies_stylized.py.
# Chaque monstre part d'un squelette existant cloné (mêmes articulations, donc mêmes animations de anim.js),
# dont on ajuste les pivots, puis la géométrie est construite comme pour les autres ennemis.
# Usage dans Blender : exec de stylize_lib.py, build_enemies_stylized.py, puis de ce fichier ; build_new().
import bpy, bmesh, math
from mathutils import Vector, Matrix

NEW = {}  # id -> fonction de construction


def newmon(fn):
    NEW[fn.__name__] = fn
    return fn


# ------------------------------------------------------------------ matériaux
def ensure_mat(name, color, rough=0.6, metal=0.0, glow=0.0):
    m = bpy.data.materials.get(name)
    if m is None:
        m = bpy.data.materials.new(name)
        m.use_nodes = True
    b = next(x for x in m.node_tree.nodes if x.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    b.inputs['Emission Color'].default_value = (*color, 1) if glow else (1, 1, 1, 1)
    b.inputs['Emission Strength'].default_value = glow
    m.diffuse_color = (*color, 1)
    return m


def mats():
    ensure_mat('C_Spider', (0.075, 0.06, 0.085), 0.55)
    ensure_mat('C_SpiderHair', (0.13, 0.09, 0.13), 0.85)
    ensure_mat('C_SpiderMark', (0.75, 0.12, 0.08), 0.5)
    ensure_mat('C_MimicFlesh', (0.55, 0.16, 0.22), 0.45)
    ensure_mat('C_MimicTongue', (0.85, 0.3, 0.38), 0.35)
    ensure_mat('C_MushCap', (0.68, 0.14, 0.09), 0.55)
    ensure_mat('C_MushSpot', (0.95, 0.9, 0.8), 0.7)
    ensure_mat('C_MushStem', (0.66, 0.54, 0.38), 0.8)
    ensure_mat('C_MushGill', (0.62, 0.5, 0.42), 0.8)
    ensure_mat('C_GargStone', (0.42, 0.45, 0.5), 0.85)
    ensure_mat('C_GargStoneDark', (0.26, 0.28, 0.32), 0.9)
    ensure_mat('C_GargMoss', (0.3, 0.42, 0.2), 0.9)
    ensure_mat('C_ImpSkin', (0.72, 0.13, 0.08), 0.5)
    ensure_mat('C_ImpDark', (0.32, 0.06, 0.05), 0.55)
    ensure_mat('C_ImpHorn', (0.16, 0.12, 0.1), 0.4)
    ensure_mat('C_EyeBall', (0.92, 0.86, 0.95), 0.25)
    ensure_mat('C_VoidIris', (0.55, 0.2, 1.0), 0.2, glow=2.5)
    ensure_mat('C_VoidFlesh', (0.24, 0.12, 0.36), 0.5)
    ensure_mat('C_VoidFleshDark', (0.12, 0.05, 0.2), 0.55)


# ------------------------------------------------------------------ clonage d'un squelette existant
def clone_rig(src, new, x, S=1.0, over=None):
    """Copie la hiérarchie de src (objets et maillages) sous le nom new ; over : {articulation: (x, y, z)}."""
    over = over or {}
    if new in bpy.data.objects:
        root = bpy.data.objects[new]
    else:
        s = bpy.data.objects[src]
        root = bpy.data.objects.new(new, None)
        root.empty_display_size = s.empty_display_size
        for c in s.users_collection:
            c.objects.link(root)
        mp = {s: root}
        todo = list(s.children)
        while todo:
            c = todo.pop(0)
            j = c.name.split('__')[-1]
            o = c.copy()
            o.data = c.data.copy()
            o.name = f'{new}__{j}'
            for col in o.users_collection:
                col.objects.unlink(o)
            for col in c.users_collection:
                col.objects.link(o)
            o.parent = mp[c.parent]
            o.matrix_parent_inverse = c.matrix_parent_inverse.copy()
            if 'orig_bb' in c:
                o['orig_bb'] = [v * S for v in c['orig_bb']]
            o.location = c.location * S
            mp[c] = o
            todo += list(c.children)
    root.location = (x, -30.0, 0.0)
    for c in root.children_recursive:
        j = c.name.split('__')[-1]
        if j in over:
            c.location = over[j]
    return Rig(new)


def wing(m, s, mt, bone_mt, span=0.5, up=0.3, back=0.12, claw=None, base=(0, 0, 0)):
    """Aile de chauve-souris : bras osseux, trois doigts, membrane double face."""
    sh = Vector(base)
    elbow = sh + Vector((s * span * 0.42, back * 0.6, up * 0.55))
    wrist = sh + Vector((s * span * 0.78, back, up))
    tips = [sh + Vector((s * span * 1.08, back * 1.4, up * 0.72)), sh + Vector((s * span * 0.98, back * 2.2, up * 0.1)), sh + Vector((s * span * 0.62, back * 2.6, -up * 0.35))]
    m.curve([(*sh, span * 0.06), (*elbow, span * 0.045), (*wrist, span * 0.03)], bone_mt, n=10, segs=8)
    if claw:
        m.cone(claw, wrist, wrist + Vector((s * 0.02, -0.03, span * 0.1)), span * 0.025, segs=5)
    for t in tips:
        m.curve([(*wrist, span * 0.024), (*((wrist + t) / 2 + Vector((0, 0, span * 0.04))), span * 0.016), (*t, span * 0.006)], bone_mt, n=8, segs=6)
    rim = [elbow, wrist, tips[0], (tips[0] + tips[1]) / 2 + Vector((0, back * 0.25, -up * 0.12)), tips[1], (tips[1] + tips[2]) / 2 + Vector((0, back * 0.35, -up * 0.12)), tips[2], sh + Vector((0, back * 1.2, -up * 0.3))]
    mid = (sh + wrist) / 2 + Vector((0, back * 0.9, -up * 0.05))
    bmv = m.bm
    th = span * 0.012
    faces = []
    for off, flip in ((0.0, False), (-th, True)):
        o = Vector((0, off, 0))
        cen = bmv.verts.new(mid + o)
        top = [bmv.verts.new(v + o) for v in [sh] + rim]
        for i in range(len(top) - 1):
            faces.append(bmv.faces.new((cen, top[i + 1], top[i]) if flip else (cen, top[i], top[i + 1])))
    m._faces(faces, mt, smooth=True)


def fiend_head(m, skin, dark, eye_mt, horn, S=1.0, snout=0.6, grin=True, ears=True, horn_len=1.0, brow=None):
    """Tête de démon / gargouille : crâne rond, museau court, cornes recourbées vers l'arrière, oreilles pointues."""
    m.blob(skin, (0, 0.0, 0.11 * S), (0.1 * S, 0.1 * S, 0.095 * S), u=18, v=12)
    m.blob(skin, (0, -0.07 * S, 0.06 * S), (0.075 * S, 0.06 * S * (0.6 + snout * 0.6), 0.055 * S), u=16, v=10)
    m.blob(dark, (0, -0.07 * S - 0.06 * S * (0.6 + snout * 0.6) * 0.85, 0.075 * S), (0.022 * S, 0.014 * S, 0.016 * S), u=10, v=6)
    for s in (1, -1):
        m.blob('C_Void', (s * 0.012 * S, -0.07 * S - 0.06 * S * (0.6 + snout * 0.6) * 0.95, 0.077 * S), (0.005 * S, 0.004 * S, 0.004 * S), u=6, v=4)
        eye(m, (s * 0.045 * S, -0.08 * S, 0.135 * S), 0.02 * S, eye_mt, look=(s * 0.25, -0.95, 0), lid=brow or skin, lid_angle=-22)
        L = horn_len
        m.cone(horn, (s * 0.06 * S, -0.02 * S, 0.18 * S), (s * 0.12 * S, 0.1 * S * L, 0.26 * S * L), 0.03 * S, segs=8, bend=(s * 0.03 * S, -0.03 * S, 0.06 * S))
        if ears:
            m.curve([(s * 0.09 * S, 0.0, 0.12 * S, 0.028 * S), (s * 0.15 * S, 0.02 * S, 0.15 * S, 0.018 * S), (s * 0.2 * S, 0.04 * S, 0.18 * S, 0.003)], skin, n=10, segs=8, flat=0.35)
    if grin:
        m.curve([(-0.05 * S, -0.098 * S, 0.045 * S, 0.005 * S), (-0.025 * S, -0.114 * S, 0.032 * S, 0.009 * S), (0, -0.118 * S, 0.028 * S, 0.01 * S), (0.025 * S, -0.114 * S, 0.032 * S, 0.009 * S), (0.05 * S, -0.098 * S, 0.045 * S, 0.005 * S)], 'C_Void', n=14, segs=8, flat=0.3)
        for s in (1, -1):
            m.cone('C_Bone', (s * 0.03 * S, -0.115 * S, 0.035 * S), (s * 0.03 * S, -0.118 * S, 0.012 * S), 0.008 * S, segs=5)


def fiend_tail(m, mt, tip_mt, L=0.45, z0=0.0, r=0.03):
    ctrl = [(0, 0.08, z0, r), (0.02, 0.2 * L / 0.45, z0 - 0.12 * L / 0.45, r * 0.8), (0.08, 0.34 * L / 0.45, z0 - 0.2 * L / 0.45, r * 0.55), (0.14, 0.42 * L / 0.45, z0 - 0.1 * L / 0.45, r * 0.35), (0.16, 0.46 * L / 0.45, z0 + 0.02, r * 0.25)]
    m.curve(ctrl, mt, n=20, segs=10)
    t = Vector(ctrl[-1][:3])
    m.blob(tip_mt, t + Vector((0.005, 0.015, 0.035)), (r * 1.4, r * 0.35, r * 1.6), u=10, v=6, p=1.2,
           deform=lambda c: Vector((c.x * (1 - max(0, c.z / (r * 1.6)) * 0.9), c.y, c.z)))


# ------------------------------------------------------------------ araignée des cryptes
@newmon
def araignee():
    S = 1.1
    rig = clone_rig('enemy_rat_geant', 'enemy_araignee', 58.0, S, over={
        'body': (0, 0.0, 0.3), 'head': (0, -0.13, 0.0), 'tail': (0, 0.1, 0.03),
        'leg_FL': (0.08, -0.05, -0.01), 'leg_FR': (-0.08, -0.05, -0.01), 'leg_BL': (0.08, 0.05, -0.01), 'leg_BR': (-0.08, 0.05, -0.01)})
    B, H, R = 'C_Spider', 'C_SpiderHair', 'C_SpiderMark'
    m = Mesh()  # céphalothorax
    m.blob(B, (0, 0, 0.0), (0.12, 0.15, 0.09), u=18, v=12)
    m.blob(H, (0, 0.0, 0.06), (0.08, 0.1, 0.04), u=14, v=8, rough=0.35, seed=1)
    put(rig, 'body', m)
    m = Mesh()  # tête : yeux en grappe, chélicères et crochets
    m.blob(B, (0, -0.02, 0.0), (0.085, 0.07, 0.065), u=16, v=10)
    for s in (1, -1):
        for (x, y, z, r) in [(0.025, -0.075, 0.035, 0.019), (0.055, -0.06, 0.03, 0.013), (0.015, -0.07, 0.065, 0.011), (0.045, -0.05, 0.06, 0.01)]:
            m.blob('C_EyeRed', (s * x, y, z), (r, r * 0.8, r), u=10, v=6)
        m.curve([(s * 0.025, -0.07, -0.02, 0.026), (s * 0.03, -0.11, -0.04, 0.022), (s * 0.026, -0.12, -0.07, 0.016)], B, n=8, segs=10)
        m.cone('C_Bone', (s * 0.024, -0.125, -0.07), (s * 0.006, -0.11, -0.115), 0.011, segs=6, bend=(0, -0.012, 0))
        m.curve([(s * 0.05, -0.06, -0.03, 0.012), (s * 0.08, -0.12, -0.05, 0.01), (s * 0.07, -0.15, -0.08, 0.007)], B, n=8, segs=6)  # pédipalpes
    put(rig, 'head', m)
    for k in ('leg_FL', 'leg_FR', 'leg_BL', 'leg_BR'):
        s = 1 if k.endswith('L') else -1
        front = k.startswith('leg_F')
        g = rig.ground(k)
        m = Mesh()
        for ang in ((-0.7, -0.25) if front else (0.25, 0.75)):
            dx, dy = math.cos(ang) * s, math.sin(ang) * 1.0
            hip = Vector((0, 0, 0))
            knee = Vector((dx * 0.2, dy * 0.2, 0.2))
            ank = Vector((dx * 0.4, dy * 0.4, 0.06))
            foot = Vector((dx * 0.47, dy * 0.47, g + 0.01))
            m.curve([(*hip, 0.026), (*(hip + knee) / 2 + Vector((0, 0, 0.03)), 0.028), (*knee, 0.022)], B, n=8, segs=10)
            m.curve([(*knee, 0.02), (*((knee + ank) / 2 + Vector((0, 0, 0.03))), 0.018), (*ank, 0.014)], B, n=8, segs=8)
            m.curve([(*ank, 0.013), (*((ank + foot) / 2), 0.01), (*foot, 0.004)], B, n=6, segs=8)
            m.blob(R, knee, (0.03, 0.03, 0.028), u=10, v=6)
            m.blob(H, ank, (0.02, 0.02, 0.02), u=8, v=6, rough=0.3, seed=3)
        put(rig, k, m)
    m = Mesh()  # abdomen bombé, marque rouge en forme de crâne
    m.blob(B, (0, 0.2, 0.08), (0.2, 0.25, 0.18), u=22, v=14, deform=lambda c: Vector((c.x, c.y, c.z + 0.04 * (c.y / 0.25))))
    m.blob(H, (0, 0.18, 0.18), (0.13, 0.17, 0.08), u=14, v=8, rough=0.4, seed=2)
    m.blob(R, (0, 0.2, 0.255), (0.06, 0.06, 0.02), u=12, v=6)
    m.blob(R, (0, 0.28, 0.24), (0.045, 0.03, 0.02), u=10, v=6)
    for s in (1, -1):
        m.blob('C_Void', (s * 0.022, 0.19, 0.27), (0.015, 0.016, 0.01), u=8, v=4)
    m.cone(B, (0, 0.43, 0.06), (0, 0.48, 0.03), 0.03, segs=8)  # filière
    put(rig, 'tail', m)


# ------------------------------------------------------------------ mimique (coffre vivant)
@newmon
def mimique():
    rig = clone_rig('enemy_rat_geant', 'enemy_mimique', 61.0, 1.0, over={
        'body': (0, 0.0, 0.3), 'head': (0, 0.2, 0.15), 'tail': (0, -0.1, 0.16),
        'leg_FL': (0.24, -0.13, -0.14), 'leg_FR': (-0.24, -0.13, -0.14), 'leg_BL': (0.24, 0.13, -0.14), 'leg_BR': (-0.24, 0.13, -0.14)})
    W, D = 'C_Wood', 'C_SteelDark'
    m = Mesh()  # caisse
    m.slab(W, (0, 0, 0), (0.6, 0.4, 0.3), bevel=0.35)
    for x in (-0.22, 0.22):
        m.slab(D, (x, 0, 0), (0.05, 0.43, 0.32), bevel=0.4)
    m.slab(D, (0, 0, -0.12), (0.63, 0.43, 0.05), bevel=0.4)
    m.slab('C_Void', (0, 0, 0.145), (0.5, 0.3, 0.03), bevel=0.4)  # gueule
    m.slab('C_MimicFlesh', (0, 0, 0.13), (0.54, 0.34, 0.03), bevel=0.4)
    for i in range(7):  # dents du bas
        x = -0.24 + i * 0.08
        m.cone('C_Bone', (x, -0.17, 0.15), (x, -0.172, 0.2), 0.016, segs=5)
    for y in (-0.08, 0.06):
        for s in (1, -1):
            m.cone('C_Bone', (s * 0.27, y, 0.15), (s * 0.27, y, 0.19), 0.014, segs=5)
    m.slab('C_Gold', (0, -0.205, 0.1), (0.07, 0.02, 0.07), bevel=0.5)  # serrure
    m.blob('C_Void', (0, -0.215, 0.1), (0.009, 0.004, 0.018), u=8, v=4)
    put(rig, 'body', m)
    m = Mesh()  # couvercle (charnière à l'arrière), dents et yeux dessous
    m.slab(W, (0, -0.2, 0.0), (0.62, 0.42, 0.06), bevel=0.4)
    m.blob(W, (0, -0.2, 0.02), (0.3, 0.21, 0.11), u=24, v=12, p=1.3, deform=lambda c: Vector((c.x, c.y, max(c.z, -0.01))))
    for x in (-0.22, 0.22):
        m.slab(D, (x, -0.2, 0.0), (0.05, 0.44, 0.08), bevel=0.4)
        m.blob(D, (x, -0.2, 0.025), (0.028, 0.222, 0.115), u=12, v=10, p=1.3, deform=lambda c: Vector((c.x, c.y, max(c.z, -0.01))))
    m.slab('C_MimicFlesh', (0, -0.2, -0.035), (0.54, 0.34, 0.025), bevel=0.4)
    for i in range(7):
        x = -0.24 + i * 0.08
        m.cone('C_Bone', (x, -0.38, -0.03), (x, -0.382, -0.085), 0.016, segs=5)
    for s in (1, -1):
        m.cone('C_Bone', (s * 0.27, -0.25, -0.03), (s * 0.27, -0.25, -0.075), 0.014, segs=5)
        eye(m, (s * 0.12, -0.35, -0.06), 0.035, 'C_EyeYellow', look=(s * 0.2, -0.9, -0.3), lid='C_MimicFlesh', lid_angle=10)
    bmesh.ops.rotate(m.bm, verts=list(m.bm.verts), cent=(0, 0, 0), matrix=rotx(-24))  # gueule entrouverte
    put(rig, 'head', m)
    for k in ('leg_FL', 'leg_FR', 'leg_BL', 'leg_BR'):  # pattes charnues griffues
        s = 1 if k.endswith('L') else -1
        f = -1 if k.startswith('leg_F') else 1
        g = rig.ground(k)
        m = Mesh()
        m.curve([(0, 0, 0.04, 0.05), (s * 0.06, f * 0.02, -0.02, 0.045), (s * 0.1, f * 0.04, g * 0.6, 0.035), (s * 0.11, f * 0.02, g + 0.03, 0.03)], 'C_MimicFlesh', n=10, segs=10)
        for i in (-1, 0, 1):
            m.cone('C_Bone', (s * 0.11 + i * 0.018, f * 0.02 - 0.02, g + 0.025), (s * 0.12 + i * 0.03, f * 0.02 - 0.065, g + 0.005), 0.009, segs=5)
        put(rig, k, m)
    m = Mesh()  # langue pendante
    m.curve([(0, 0.05, -0.02, 0.05), (0, -0.08, 0.0, 0.05), (0.02, -0.17, 0.0, 0.045), (0.04, -0.25, -0.1, 0.035), (0.04, -0.26, -0.24, 0.026), (0.02, -0.23, -0.3, 0.018)], 'C_MimicTongue', n=20, segs=12, flat=0.45)
    put(rig, 'tail', m)


# ------------------------------------------------------------------ myconide (homme-champignon)
@newmon
def myconide():
    rig = clone_rig('enemy_gobelin', 'enemy_myconide', 64.0, 0.95)

    def head(m, rig):
        St, C = 'C_MushStem', 'C_MushCap'
        m.blob(St, (0, -0.01, 0.07), (0.085, 0.08, 0.1), u=16, v=10)
        for s in (1, -1):
            m.blob('C_Void', (s * 0.035, -0.075, 0.1), (0.016, 0.01, 0.022), u=10, v=6)
            m.blob('C_MushSpot', (s * 0.03, -0.083, 0.108), (0.005, 0.003, 0.006), u=6, v=4)
        m.curve([(-0.025, -0.08, 0.04, 0.005), (0, -0.088, 0.035, 0.007), (0.025, -0.08, 0.04, 0.005)], 'C_Void', n=8, segs=6, flat=0.4)
        # chapeau : dôme large, lamelles dessous, taches
        m.torus('C_MushGill', (0, -0.005, 0.0), 0.075, 0.022, sy=0.95, segs=20, minor=6)  # anneau
        m.lathe([(0.0, 0.35), (0.12, 0.34), (0.22, 0.29), (0.28, 0.21), (0.29, 0.155), (0.26, 0.13)], C, segs=28, sy=0.95, cap_top=True,
                rmod=lambda th, t: 1 + 0.04 * math.sin(th * 5) * t)
        m.lathe([(0.26, 0.13), (0.16, 0.145), (0.05, 0.16)], 'C_MushGill', segs=28, sy=0.95,
                zmod=lambda th, t: 0.006 * math.sin(th * 28))
        for i, (a, z, r) in enumerate([(0.3, 0.3, 0.035), (1.4, 0.26, 0.04), (2.6, 0.27, 0.03), (3.7, 0.25, 0.04), (4.9, 0.28, 0.035), (5.7, 0.22, 0.03), (0.0, 0.33, 0.04), (2.0, 0.2, 0.028), (4.3, 0.2, 0.03)]):
            rr = 0.29 * math.sqrt(max(0.0, 1 - ((z - 0.16) / 0.2) ** 2)) if z > 0.16 else 0.29
            rr = min(rr, 0.285)
            m.blob('C_MushSpot', (math.sin(a) * rr * 0.97, -math.cos(a) * rr * 0.92, z + 0.005), (r, r, r * 0.35), u=10, v=6,
                   rot=Matrix.Rotation(math.atan2(rr, max(0.01, (z - 0.12))) * 0.9, 3, Vector((math.cos(a), math.sin(a), 0))))

    def torso_x(m, rig):
        zs = rig.loc('arm_L').z
        for (x, y, z, S) in [(0.12, 0.05, zs + 0.06, 0.5), (-0.1, 0.07, zs * 0.5, 0.4), (0.05, 0.1, zs * 0.8, 0.35)]:
            m.lathe([(0.0, 0.06 * S), (0.05 * S, 0.055 * S), (0.07 * S, 0.035 * S), (0.065 * S, 0.025 * S)], 'C_MushCap', segs=14, cap_top=True, center=(x, y, z))
            m.blob('C_MushStem', (x, y, z), (0.02 * S, 0.02 * S, 0.035 * S), u=8, v=6)
        for i in range(7):  # taches de moisissure
            a = 0.6 + i * 0.83
            m.blob('C_MushGill', (math.sin(a) * 0.15, -math.cos(a) * 0.12, 0.05 + (i % 4) * 0.07), (0.035, 0.035, 0.03), u=10, v=6, rough=0.3, seed=i)

    humanoid(rig, dict(skin='C_MushStem', top='C_MushStem', pants='C_MushStem', feet='C_MushGill', shin_mt='C_MushStem', belly=0.55, chest=1.05, bulk=1.3, limb=1.05, depth=0.85,
                       torso_extra=torso_x, hand_size=0.85, head=head))


# ------------------------------------------------------------------ gargouille
@newmon
def gargouille():
    rig = clone_rig('enemy_gobelin', 'enemy_gargouille', 67.0, 1.3)
    St, Dk = 'C_GargStone', 'C_GargStoneDark'

    def torso_x(m, rig):
        zs = rig.loc('arm_L').z
        for s in (1, -1):
            wing(m, s, Dk, St, span=0.55, up=0.32, back=0.14, claw='C_GargStoneDark', base=(s * 0.08, 0.1, zs - 0.02))
        for i in range(4):  # mousse et fissures
            m.blob('C_GargMoss', ((-0.08 + i * 0.05), -0.04 + (i % 2) * 0.12, zs + 0.03 - i * 0.03), (0.04, 0.03, 0.015), u=10, v=6, rough=0.4, seed=i)

    def hips_x(m, rig):
        fiend_tail(m, St, Dk, L=0.5, z0=0.0, r=0.035)

    humanoid(rig, dict(skin=St, top=St, pants=Dk, feet=Dk, shin_mt=St, belly=0.1, chest=1.1, bulk=1.15, limb=0.85, depth=0.72, pecs=0.15,
                       torso_extra=torso_x, hips_extra=hips_x, hand_size=1.1, claws='C_GargStoneDark', toe_claws='C_GargStoneDark',
                       head=lambda m, rig: fiend_head(m, St, Dk, 'C_EyeYellow', Dk, S=1.05, snout=0.9, horn_len=1.15, brow=Dk)))


# ------------------------------------------------------------------ diablotin
@newmon
def diablotin():
    rig = clone_rig('enemy_gobelin', 'enemy_diablotin', 70.0, 0.85)
    Sk, Dk = 'C_ImpSkin', 'C_ImpDark'

    def torso_x(m, rig):
        zs = rig.loc('arm_L').z
        for s in (1, -1):
            wing(m, s, Dk, Dk, span=0.3, up=0.22, back=0.1, base=(s * 0.06, 0.08, zs))

    def hips_x(m, rig):
        fiend_tail(m, Sk, Dk, L=0.42, z0=0.0, r=0.022)

    humanoid(rig, dict(skin=Sk, top=Sk, pants=Dk, feet=Dk, shin_mt=Sk, belly=0.35, chest=0.8, limb=0.6, depth=0.72,
                       torso_extra=torso_x, hips_extra=hips_x, hand_size=0.85, claws='C_ImpHorn', toe_claws='C_ImpHorn',
                       head=lambda m, rig: fiend_head(m, Sk, Dk, 'C_EyeYellow', 'C_ImpHorn', S=1.25, snout=0.4, horn_len=0.85)))
    # boule de feu dans la main droite
    m = Mesh()
    hand(m, rig, 'R', Sk, size=0.85, claws='C_ImpHorn')
    m.blob('C_Flame', (0, -0.06, -0.13), (0.05, 0.05, 0.06), u=12, v=8, rough=0.3, seed=4)
    put(rig, 'hand_R', m)


# ------------------------------------------------------------------ œil du néant (flotte, tentacules)
@newmon
def oeil_neant():
    rig = clone_rig('enemy_spectre', 'enemy_oeil_neant', 73.0, 0.85, over={'arm_L': (0.19, 0.06, 0.1), 'arm_R': (-0.19, 0.06, 0.1)})
    F, Fd = 'C_VoidFlesh', 'C_VoidFleshDark'
    m = Mesh()  # bassin : faisceau de tentacules sous l'œil
    for i in range(6):
        a = i * math.tau / 6 + 0.3
        x, y = math.sin(a) * 0.1, -math.cos(a) * 0.1
        m.curve([(x, y, 0.1, 0.045), (x * 1.6, y * 1.6, -0.12, 0.035), (x * 1.2 + 0.03 * math.cos(a * 3), y * 1.2, -0.32, 0.022), (x * 0.6, y * 0.6, -0.45, 0.006)], F, n=14, segs=10)
    put(rig, 'hips', m)
    m = Mesh()  # torse : le grand œil
    c = Vector((0, 0, 0.24))
    m.blob(F, c + Vector((0, 0.03, 0)), (0.27, 0.26, 0.27), u=24, v=16)
    m.blob('C_EyeBall', c + Vector((0, -0.06, 0.01)), (0.22, 0.2, 0.22), u=24, v=16)
    m.blob('C_VoidIris', c + Vector((0, -0.245, 0.01)), (0.11, 0.035, 0.11), u=20, v=10)
    m.blob('C_Void', c + Vector((0, -0.272, 0.01)), (0.025, 0.012, 0.085), u=12, v=8)
    m.blob('C_Star', c + Vector((0.04, -0.278, 0.06)), (0.014, 0.006, 0.014), u=8, v=4)
    for s in (1, -1):  # paupières épaisses
        m.blob(F, c + Vector((0, -0.04, s * 0.13)), (0.25, 0.2, 0.1), rot=rotx(s * -18), u=20, v=10,
               deform=lambda q, s=s: Vector((q.x, q.y, q.z if s * q.z > 0 else q.z * 0.3)))
    for i in range(9):  # épines dorsales
        a = -1.2 + i * 0.3
        d = Vector((math.sin(a) * 0.6, 0.75, math.cos(a))).normalized()
        m.cone(Fd, c + d * 0.24, c + d * 0.36, 0.035, segs=6)
    put(rig, 'torso', m)
    m = Mesh()  # tête : couronne de pédoncules oculaires
    for i in range(5):
        a = -0.9 + i * 0.45
        base = Vector((math.sin(a) * 0.12, 0.05, -0.12))
        tip = Vector((math.sin(a) * 0.26, -0.02 + 0.03 * abs(i - 2), 0.12 + 0.05 * (2 - abs(i - 2))))
        m.curve([(*base, 0.03), (*((base + tip) / 2 + Vector((0, 0.04, 0))), 0.02), (*tip, 0.016)], F, n=10, segs=8)
        m.blob('C_EyeBall', tip, (0.035, 0.035, 0.035), u=12, v=8)
        m.blob('C_VoidIris', tip + Vector((0, -0.03, 0)), (0.018, 0.008, 0.018), u=10, v=6)
    put(rig, 'head', m)
    for s, sd in ((1, 'L'), (-1, 'R')):  # bras -> tentacules préhensiles
        for part, nxt in (('arm_', 'forearm_'), ('forearm_', 'hand_')):
            e = rig.loc(nxt + sd)
            m = Mesh()
            r0 = 0.05 if part == 'arm_' else 0.038
            m.curve([(0, 0, 0.02, r0), (e.x * 0.5 + s * 0.03, e.y * 0.5, e.z * 0.5, r0 * 0.9), (*e, r0 * 0.78)], F, n=10, segs=10)
            for q in range(3):
                t = 0.25 + q * 0.25
                m.blob(Fd, (e.x * t, e.y * t - r0 * 0.7, e.z * t), (r0 * 0.35, r0 * 0.25, r0 * 0.35), u=8, v=4)
            put(rig, part + sd, m)
        m = Mesh()
        m.curve([(0, 0, 0.02, 0.03), (s * 0.04, -0.03, -0.1, 0.022), (s * 0.02, -0.08, -0.17, 0.012), (s * -0.03, -0.09, -0.15, 0.004)], F, n=12, segs=8)
        put(rig, 'hand_' + sd, m)


def build_new(ids=None):
    mats()
    for i in ids or list(NEW):
        NEW[i]()
        print('nouveau monstre :', i)
