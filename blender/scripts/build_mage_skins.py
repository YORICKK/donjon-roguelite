# Skins alternatifs du mage (heroes.glb, scène « Heroes » de mage_refonte.blend).
# Chaque skin est une copie de la hiérarchie hero_mage : racine `hero_mage_<id>` et nœuds
# `hero_mage_<id>__hips`, `__torso`, `__head`, `__arm_L/R`, `__forearm_L/R`, `__hand_L/R`
# (mêmes noms de membres, même échelle, même origine au sol, même orientation).
# Couleurs : comme le reste du kit, attribut de sommet `Color` blanc × couleur du matériau
# (kit.js « cuit » ensuite la couleur du matériau dans l'attribut `color`).
# Matériaux par skin : C_Mage_<id>_Robe, _RobeLight, _Accent, _Glow (émissif).
# À lancer avant build_mage_casts.py, qui anime aussi les skins.
import bpy, bmesh, math, random
from mathutils import Vector, Matrix

SCENE = 'Heroes'
BASE = 'hero_mage'
PARTS = ['__hips', '__torso', '__head', '__arm_L', '__forearm_L', '__hand_L', '__arm_R', '__forearm_R', '__hand_R']

SKINS = [  # id, robe, accents
    ('braise', '#9c2a1a', '#ff8a2a'),
    ('givre', '#cfe8f5', '#9fc9e6'),
    ('orage', '#3b3f4a', '#ffe14a'),
    ('arcane', '#5b2a86', '#ff5ad1'),
    ('ombre', '#1d1d22', '#5dff9a'),
    ('dore', '#f1ead8', '#ffd24a'),
]

ORB_C = Vector((0.0, -0.05, 0.87))  # centre de l'orbe du bâton (repère de hand_R)

def lin(hexs):
    h = hexs.lstrip('#')
    out = []
    for k in range(3):
        c = int(h[2 * k:2 * k + 2], 16) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return out

def mix_node(m):
    return next(n for n in m.node_tree.nodes if n.type == 'MIX')

def variant_mat(src, name, rgb, emit=None):
    m = bpy.data.materials.get(name)
    if m: bpy.data.materials.remove(m)
    m = bpy.data.materials[src].copy()
    m.name = name
    mix_node(m).inputs['B'].default_value = (*rgb, 1)
    p = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    if emit is not None:
        p.inputs['Emission Color'].default_value = (*emit, 1)
    m.diffuse_color = (*rgb, 1)
    return m

def make_mats(sid, robe, acc):
    r, a = lin(robe), lin(acc)
    light = [(r[k] * 0.75 + 0.25) * 0.72 + a[k] * 0.28 for k in range(3)]  # plastron : robe éclaircie, teintée d'accent
    return {
        'C_ClothBlue': variant_mat('C_ClothBlue', f'C_Mage_{sid}_Robe', r),
        'C_ClothBlueLight': variant_mat('C_ClothBlueLight', f'C_Mage_{sid}_RobeLight', light),
        'C_Gold': variant_mat('C_Gold', f'C_Mage_{sid}_Accent', a),
        'C_Orb': variant_mat('C_Orb', f'C_Mage_{sid}_Glow', a, emit=a),
    }

def clear_variants(sc):
    for o in list(sc.objects):
        if o.name.startswith(BASE + '_') and not o.name.startswith(BASE + '__'):
            me = o.data if o.type == 'MESH' else None
            bpy.data.objects.remove(o, do_unlink=True)
            if me and me.users == 0: bpy.data.meshes.remove(me)

def duplicate(sc, sid, offset):
    src_root = bpy.data.objects[BASE]
    root = src_root.copy()
    root.name = f'{BASE}_{sid}'
    root.animation_data_clear()
    sc.collection.objects.link(root)
    root.location = src_root.location + Vector(offset)
    new = {'': root}
    for part in PARTS:
        s = bpy.data.objects[BASE + part]
        o = s.copy()
        o.data = s.data.copy()
        o.name = f'{BASE}_{sid}{part}'
        o.data.name = o.name
        o.animation_data_clear()
        sc.collection.objects.link(o)
        new[part] = o
    for part in PARTS:
        sp = bpy.data.objects[BASE + part].parent
        ppart = sp.name[len(BASE):]
        new[part].parent = new[ppart]
        new[part].matrix_parent_inverse = bpy.data.objects[BASE + part].matrix_parent_inverse.copy()
    return new

def mat_index(me, m):
    for i, x in enumerate(me.materials):
        if x == m: return i
    me.materials.append(m)
    return len(me.materials) - 1

def faces_with(bm, me, names):
    idx = {i for i, m in enumerate(me.materials) if m and m.name in names}
    return [f for f in bm.faces if f.material_index in idx]

# ---------------- primitives ajoutées dans un bmesh existant
def add_geom(bm, verts, mi):
    for f in {f for v in verts for f in v.link_faces}:
        f.material_index = mi
        f.smooth = True

def add_sphere(bm, mi, center, r, scale=(1, 1, 1), sub=2):
    g = bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=r)
    bmesh.ops.scale(bm, verts=g['verts'], vec=scale)
    bmesh.ops.translate(bm, verts=g['verts'], vec=center)
    add_geom(bm, g['verts'], mi)
    return g['verts']

def add_cone(bm, mi, base, r1, r2, h, segs=8, axis=None):
    g = bmesh.ops.create_cone(bm, cap_ends=True, segments=segs, radius1=r1, radius2=r2, depth=h)
    bmesh.ops.translate(bm, verts=g['verts'], vec=(0, 0, h / 2))
    if axis is not None:
        bmesh.ops.rotate(bm, verts=g['verts'], cent=(0, 0, 0), matrix=axis)
    bmesh.ops.translate(bm, verts=g['verts'], vec=base)
    add_geom(bm, g['verts'], mi)
    for f in {f for v in g['verts'] for f in v.link_faces}: f.smooth = False
    return g['verts']

def add_torus(bm, mi, center, R, r, plane='XY', segs=24, minor=6):
    rings = []
    for i in range(segs):
        a = 2 * math.pi * i / segs
        ring = []
        for j in range(minor):
            b = 2 * math.pi * j / minor
            rr = R + r * math.cos(b)
            p = Vector((rr * math.cos(a), rr * math.sin(a), r * math.sin(b)))
            if plane == 'XZ': p = Vector((p.x, p.z, p.y))
            ring.append(bm.verts.new(p + Vector(center)))
        rings.append(ring)
    for i in range(segs):
        for j in range(minor):
            f = bm.faces.new((rings[i][j], rings[(i + 1) % segs][j],
                              rings[(i + 1) % segs][(j + 1) % minor], rings[i][(j + 1) % minor]))
            f.material_index = mi; f.smooth = True

def add_crystal(bm, mi, center, up, down, w):
    c = Vector(center)
    top, bot = bm.verts.new(c + Vector((0, 0, up))), bm.verts.new(c - Vector((0, 0, down)))
    ring = [bm.verts.new(c + Vector((w * math.cos(a), w * math.sin(a), 0)))
            for a in (2 * math.pi * k / 6 for k in range(6))]
    for k in range(6):
        for f in (bm.faces.new((top, ring[k], ring[(k + 1) % 6])), bm.faces.new((bot, ring[(k + 1) % 6], ring[k]))):
            f.material_index = mi; f.smooth = False

def add_hood(bm, mi, center, radii, open_y, open_z, tip=None):
    """Capuche : coque d'ellipsoïde à double paroi, ouverte devant le visage et en dessous."""
    for k, s in enumerate((1.0, 0.92)):
        g = bmesh.ops.create_uvsphere(bm, u_segments=20, v_segments=12, radius=1.0)
        vs = g['verts']
        bmesh.ops.scale(bm, verts=vs, vec=[r * s for r in radii])
        bmesh.ops.translate(bm, verts=vs, vec=center)
        bottom = center[2] - radii[2] * 0.75
        cut = [v for v in vs if (v.co.y < open_y and v.co.z < open_z) or v.co.z < bottom]
        bmesh.ops.delete(bm, geom=cut, context='VERTS')
        vs = [v for v in vs if v.is_valid]
        if tip:  # pointe vers l'arrière et le haut
            for v in vs:
                t = max(0.0, (v.co.z - center[2]) / radii[2]) * max(0.0, (v.co.y - center[1]) / radii[1])
                v.co += Vector(tip) * t
        faces = {f for v in vs for f in v.link_faces}
        for f in faces:
            f.material_index = mi; f.smooth = True
        if k == 1:
            bmesh.ops.reverse_faces(bm, faces=list(faces))

# ---------------- retouches de forme
def hat_faces(bm, me, base_mats):
    return faces_with(bm, me, base_mats)

def edit_head(o, sid, mats):
    me = o.data
    bm = bmesh.new(); bm.from_mesh(me)
    robe_i = mat_index(me, mats['C_ClothBlue'])
    acc_i = mat_index(me, mats['C_Gold'])
    glow_i = mat_index(me, mats['C_Orb'])
    hat = faces_with(bm, me, {mats['C_ClothBlue'].name, mats['C_Gold'].name})
    hat_v = {v for f in hat for v in f.verts}
    def radial(v): return math.hypot(v.co.x, v.co.y)
    if sid == 'braise':  # bord du chapeau effiloché et brûlé
        rnd = random.Random(5)
        for v in hat_v:
            r = radial(v)
            if v.co.z <= 0.232 and r > 0.2:
                a = math.atan2(v.co.y, v.co.x)
                f = 0.8 + 0.2 * abs(math.sin(a * 5.5)) + rnd.uniform(-0.05, 0.03)
                v.co.x *= f; v.co.y *= f
                v.co.z -= 0.025 * (1 - f) / 0.2 + rnd.uniform(0, 0.01)
        # pointe affaissée
        for v in hat_v:
            if v.co.z > 0.45:
                t = (v.co.z - 0.45) / 0.17
                v.co.y += 0.06 * t * t; v.co.z -= 0.03 * t * t
    elif sid == 'orage':  # chapeau plus haut
        for v in hat_v:
            if v.co.z > 0.27:
                v.co.z = 0.27 + (v.co.z - 0.27) * 1.45
    elif sid == 'arcane':  # bord large
        for v in hat_v:
            r = radial(v)
            if v.co.z <= 0.232 and r > 0.14:
                k = (0.14 + (r - 0.14) * 1.55) / r
                v.co.x *= k; v.co.y *= k
    elif sid in ('givre', 'ombre'):  # capuche à la place du chapeau
        bmesh.ops.delete(bm, geom=hat, context='FACES')
        if sid == 'givre':
            add_hood(bm, robe_i, (0, 0.012, 0.14), (0.125, 0.135, 0.15), open_y=-0.035, open_z=0.235)
        else:  # capuche profonde, avancée sur le visage, pointe en arrière
            add_hood(bm, robe_i, (0, -0.005, 0.15), (0.14, 0.165, 0.17), open_y=-0.085, open_z=0.205, tip=(0, 0.07, 0.04))
    elif sid == 'dore':  # couronne et halo
        bmesh.ops.delete(bm, geom=hat, context='FACES')
        for k, s in enumerate((1.0, 0.9)):
            g = bmesh.ops.create_cone(bm, cap_ends=False, segments=16, radius1=0.1 * s, radius2=0.105 * s, depth=0.055)
            bmesh.ops.translate(bm, verts=g['verts'], vec=(0, 0.005, 0.215))
            fs = list({f for v in g['verts'] for f in v.link_faces})
            for f in fs: f.material_index = acc_i; f.smooth = False
            if k == 1: bmesh.ops.reverse_faces(bm, faces=fs)
        for i in range(8):
            a = 2 * math.pi * i / 8
            p = Vector((0.1 * math.cos(a), 0.005 + 0.1 * math.sin(a), 0.24))
            add_cone(bm, acc_i, p, 0.022, 0.0, 0.06, segs=4)
            add_sphere(bm, glow_i, p + Vector((0, 0, 0.065)), 0.01, sub=1)
        add_torus(bm, glow_i, (0, 0.14, 0.2), 0.17, 0.012, plane='XZ', segs=32)
    bm.to_mesh(me); bm.free()

def edit_staff(o, sid, mats):
    me = o.data
    bm = bmesh.new(); bm.from_mesh(me)
    glow_i = mat_index(me, mats['C_Orb'])
    acc_i = mat_index(me, mats['C_Gold'])
    orb = faces_with(bm, me, {mats['C_Orb'].name})
    orb_v = {v for f in orb for v in f.verts}
    c = ORB_C
    if sid == 'braise':  # petite flamme au bout du bâton
        for v in orb_v:
            d = v.co - c
            t = max(0.0, d.z / 0.07)
            sx = 1 - 0.65 * t
            v.co = c + Vector((d.x * sx, d.y * sx, d.z * (1 + 1.7 * t) + 0.01))
    elif sid == 'arcane':  # orbe flottant au-dessus du bâton
        for v in orb_v:
            v.co = c + (v.co - c) * 1.1 + Vector((0, 0, 0.14))
        add_torus(bm, acc_i, c + Vector((0, 0, 0.14)), 0.105, 0.007, plane='XY', segs=24)
    else:
        bmesh.ops.delete(bm, geom=orb, context='FACES')
        if sid == 'givre':  # cristal de glace pointu
            add_crystal(bm, glow_i, c + Vector((0, 0, 0.0)), 0.2, 0.06, 0.045)
        elif sid == 'orage':  # paratonnerre : tige et anneaux
            add_cone(bm, acc_i, c + Vector((0, 0, -0.07)), 0.012, 0.006, 0.36, segs=8)
            add_torus(bm, glow_i, c + Vector((0, 0, 0.08)), 0.05, 0.009)
            add_torus(bm, glow_i, c + Vector((0, 0, 0.16)), 0.036, 0.008)
            add_sphere(bm, glow_i, c + Vector((0, 0, 0.3)), 0.022, sub=1)
        elif sid == 'ombre':  # petit crâne
            bone = mat_index(me, bpy.data.materials['C_Bone'])
            add_sphere(bm, bone, c + Vector((0, 0.005, 0.01)), 0.06, scale=(0.95, 1.05, 0.95))
            add_sphere(bm, bone, c + Vector((0, -0.03, -0.045)), 0.035, scale=(1.1, 1.0, 0.7), sub=1)
            for sx in (-1, 1):
                add_sphere(bm, glow_i, c + Vector((0.022 * sx, -0.052, 0.012)), 0.014, sub=1)
        elif sid == 'dore':  # orbe d'or (même forme)
            add_sphere(bm, glow_i, c, 0.07)
    bm.to_mesh(me); bm.free()

def whiten(me):
    for attr in me.color_attributes:
        for d in attr.data:
            d.color = (1.0, 1.0, 1.0, 1.0)

def build():
    sc = bpy.data.scenes[SCENE]
    clear_variants(sc)
    for k, (sid, robe, acc) in enumerate(SKINS):
        mats = make_mats(sid, robe, acc)
        objs = duplicate(sc, sid, (-3.0 + 1.0 * k, -3.0, 0.0))
        for part, o in objs.items():
            if o.type != 'MESH': continue
            me = o.data
            for i, m in enumerate(me.materials):
                if m and m.name in mats:
                    me.materials[i] = mats[m.name]
        edit_head(objs['__head'], sid, {k2: v for k2, v in mats.items()})
        edit_staff(objs['__hand_R'], sid, mats)
        for o in objs.values():
            if o.type == 'MESH':
                whiten(o.data)
                o.data.update()
    print('skins ok', [s[0] for s in SKINS])

build()
