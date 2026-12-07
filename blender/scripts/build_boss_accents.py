# Attributs de boss (enemies.glb) : on ajoute aux gardiens du mode crawler (liche, golem, chef gobelin, roi ogre)
# et aux boss du Maître du donjon (Reine-araignée, Béhémoth) ce qui les rend lisibles de loin
# (yeux lumineux, épaulières à pointes, bannière, phylactère, cristaux…) sans refaire leur géométrie.
# Les ajouts portent des matériaux « B_* » : relancer le script retire d'abord les anciens ajouts (idempotent).
# La géométrie existante et ses couleurs de sommets (ombrage) sont conservées telles quelles.
# Usage dans Blender (dungeon_kit.blend) : exec de stylize_lib.py, build_enemies_stylized.py, build_new_monsters.py,
# build_heart_bosses.py (si les boss du Cœur sont refaits), puis de ce fichier ; build_accents().
# Ordre complet de reconstruction : build_bosses(), build_dragons() (build_dragon_bosses.py), build_accents(), puis export
# de la collection CharEnemies en GLB (use_active_collection, export_apply, Y en haut, sans UV ni animation).
import bpy, bmesh, math
from mathutils import Vector

ACCENT = {}


def accent(fn):
    ACCENT[fn.__name__] = fn
    return fn


def accent_mats():
    ensure_mat('B_LichGlow', (0.35, 1.0, 0.55), 0.3, glow=3.0)
    ensure_mat('B_GolemGlow', (0.35, 0.85, 1.0), 0.3, glow=3.0)
    ensure_mat('B_Crystal', (0.55, 0.8, 0.95), 0.2)
    ensure_mat('B_Moss', (0.25, 0.4, 0.16), 0.9)
    ensure_mat('B_Iron', (0.2, 0.2, 0.23), 0.5, metal=0.4)
    ensure_mat('B_Banner', (0.62, 0.08, 0.06), 0.8)
    ensure_mat('B_Wood', (0.33, 0.2, 0.1), 0.8)
    ensure_mat('B_Bone', (0.86, 0.82, 0.7), 0.6)
    ensure_mat('B_Void', (0.02, 0.015, 0.02), 0.7)
    ensure_mat('B_QueenGlow', (0.75, 0.25, 1.0), 0.3, glow=3.0)
    ensure_mat('B_Lava', (1.0, 0.45, 0.06), 0.4, glow=3.0)
    ensure_mat('B_Gold', (0.95, 0.68, 0.18), 0.3, metal=0.6)
    ensure_mat('B_RockDark', (0.26, 0.25, 0.25), 0.9)


def add_to(obj, m):
    """Ajoute la géométrie de m à obj (en retirant les anciens ajouts B_*), sans toucher au reste."""
    me = obj.data
    names = [mm.name if mm else '' for mm in me.materials]
    bm = bmesh.new()
    bm.from_mesh(me)
    old = [f for f in bm.faces if names[f.material_index].startswith('B_')]
    bmesh.ops.delete(bm, geom=old, context='FACES')
    loose = [v for v in bm.verts if not v.link_faces]
    bmesh.ops.delete(bm, geom=loose, context='VERTS')
    bm.to_mesh(me)
    bm.free()
    # matériaux d'ajout absents : on les ajoute à la fin
    for n in m.mats:
        if n not in [mm.name for mm in me.materials]:
            me.materials.append(mat(n))
    names = [mm.name for mm in me.materials]
    # géométrie d'ajout -> maillage temporaire (couleur de sommet 'Col' incluse)
    tmp_me = bpy.data.meshes.new('__acc')
    tmp = bpy.data.objects.new('__acc', tmp_me)
    m.apply(tmp)
    remap = [names.index(mm.name) for mm in tmp_me.materials]
    bm = bmesh.new()
    bm.from_mesh(me)
    n0 = len(bm.faces)
    bm.from_mesh(tmp_me)
    bm.faces.ensure_lookup_table()
    for f in bm.faces[n0:]:
        f.material_index = remap[f.material_index]
    bm.to_mesh(me)
    bm.free()
    bpy.data.objects.remove(tmp)
    bpy.data.meshes.remove(tmp_me)
    me.update()


def part_obj(root, k):
    return bpy.data.objects[f'{root}__{k}']


def spiked_pauldron(m, s, c, r, plate, spike, n=3, tilt=1.0):
    """Épaulière bombée avec une rangée de pointes."""
    c = Vector(c)
    m.blob(plate, c, (r * 1.05, r * 0.95, r * 0.6), rot=roty(-s * 25 * tilt), u=12, v=8)
    m.blob(plate, c + Vector((s * r * 0.15, 0, -r * 0.35)), (r * 1.15, r * 1.05, r * 0.25), rot=roty(-s * 30 * tilt), u=12, v=6)
    for i in range(n):
        y = (i - (n - 1) / 2) * r * 0.6
        b = c + Vector((s * r * 0.25, y, r * 0.45))
        m.cone(spike, b, b + Vector((s * r * 0.45, y * 0.2, r * 1.1)), r * 0.2, segs=6)


def skull(m, c, r, bone='B_Bone', void='B_Void'):
    c = Vector(c)
    m.blob(bone, c, (r, r * 0.95, r * 0.9), u=12, v=8)
    m.blob(bone, c + Vector((0, -r * 0.4, -r * 0.65)), (r * 0.62, r * 0.5, r * 0.35), u=10, v=6)
    for s in (1, -1):
        m.blob(void, c + Vector((s * r * 0.38, -r * 0.8, -r * 0.05)), (r * 0.26, r * 0.15, r * 0.24), u=8, v=4)
    m.blob(void, c + Vector((0, -r * 0.88, -r * 0.4)), (r * 0.1, r * 0.08, r * 0.12), u=6, v=4)


# ------------------------------------------------------------------ Liche : regard vert, phylactère, épaulières d'os
@accent
def liche():
    R = 'enemy_liche'
    m = Mesh()
    for s in (1, -1):
        m.blob('B_LichGlow', (s * 0.026, -0.142, 0.145), (0.02, 0.01, 0.017), u=8, v=6)
    m.crystal('B_LichGlow', (0, -0.15, 0.27), (0, -0.165, 0.33), 0.022, sides=6)  # joyau de la couronne
    add_to(part_obj(R, 'head'), m)
    m = Mesh()
    m.blob('B_LichGlow', (0, -0.15, 0.39), (0.042, 0.03, 0.055), u=10, v=8)  # phylactère
    m.torus('B_Gold', (0, -0.15, 0.39), 0.048, 0.008, sy=0.7, segs=14, minor=4, rot=rotx(90))
    m.torus('B_Gold', (0, -0.15, 0.39), 0.048, 0.008, sy=0.7, segs=14, minor=4, rot=rotx(90) @ roty(90))
    for s in (1, -1):
        skull(m, (s * 0.25, -0.01, 0.6), 0.075)
        for i in range(3):
            y = (i - 1) * 0.06
            b = Vector((s * 0.28, y + 0.02, 0.63))
            m.cone('B_Bone', b, b + Vector((s * 0.06, y * 0.3, 0.13 - abs(i - 1) * 0.04)), 0.017, segs=5)
    add_to(part_obj(R, 'torso'), m)


# ------------------------------------------------------------------ Golem : yeux et cœur de runes, cristaux et mousse
@accent
def golem():
    R = 'enemy_golem'
    m = Mesh()
    m.slab('B_RockDark', (0, -0.16, 0.165), (0.3, 0.07, 0.06), bevel=0.4, rough=0.2, seed=3)  # arcade
    for s in (1, -1):
        m.blob('B_GolemGlow', (s * 0.065, -0.175, 0.12), (0.035, 0.014, 0.022), rot=roty(-s * 12), u=8, v=6)
    m.blob('B_Moss', (0.02, 0.0, 0.25), (0.13, 0.12, 0.035), u=12, v=6, rough=0.3, seed=2)
    add_to(part_obj(R, 'head'), m)
    m = Mesh()
    for s in (1, -1):
        base = Vector((s * 0.45, 0.02, 0.8))
        for k, (dx, dy, h) in enumerate([(0, 0, 0.32), (s * 0.08, 0.07, 0.22), (-s * 0.06, -0.06, 0.2), (s * 0.03, -0.1, 0.16)]):
            b = base + Vector((dx, dy, 0))
            m.crystal('B_Crystal', b, b + Vector((s * 0.06 + dx * 0.6, dy * 0.6, h)), 0.06 - k * 0.008, sides=5)
        m.blob('B_Moss', base + Vector((-s * 0.05, 0.08, -0.02)), (0.16, 0.13, 0.04), u=10, v=6, rough=0.3, seed=4)
    m.blob('B_GolemGlow', (0, -0.255, 0.43), (0.06, 0.02, 0.06), u=10, v=6)  # cœur
    add_to(part_obj(R, 'torso'), m)


# ------------------------------------------------------------------ Chef gobelin : épaulières à pointes, crâne, bannière de guerre
@accent
def chef_gobelin():
    R = 'enemy_chef_gobelin'
    m = Mesh()
    for s in (1, -1):
        spiked_pauldron(m, s, (s * 0.23, 0.0, 0.47), 0.1, 'B_Iron', 'B_Bone')
    skull(m, (0, -0.18, 0.3), 0.055)
    # bannière dans le dos : hampe, traverse, étendard rouge frangé et crâne au sommet
    m.curve([(0.12, 0.2, 0.0, 0.018), (0.12, 0.2, 0.7, 0.016), (0.12, 0.2, 1.25, 0.014)], 'B_Wood', n=6, segs=6)
    m.curve([(0.12 - 0.17, 0.2, 1.12, 0.012), (0.12 + 0.17, 0.2, 1.12, 0.012)], 'B_Wood', n=4, segs=6)
    m.slab('B_Banner', (0.12, 0.215, 0.88), (0.32, 0.02, 0.46), bevel=0.6)
    for i in range(4):  # franges en pointe
        x = 0.12 - 0.12 + i * 0.08
        m.cone('B_Banner', (x, 0.215, 0.67), (x, 0.215, 0.59), 0.035, segs=4)
    skull(m, (0.12, 0.2, 1.3), 0.05)
    m.cone('B_Bone', (0.12 - 0.04, 0.2, 1.32), (0.12 - 0.1, 0.2, 1.4), 0.012, segs=5)
    m.cone('B_Bone', (0.12 + 0.04, 0.2, 1.32), (0.12 + 0.1, 0.2, 1.4), 0.012, segs=5)
    add_to(part_obj(R, 'torso'), m)


# ------------------------------------------------------------------ Roi ogre : épaulières de fer à pointes, collier de crânes
@accent
def roi_ogre():
    R = 'enemy_roi_ogre'
    m = Mesh()
    for s in (1, -1):
        spiked_pauldron(m, s, (s * 0.31, -0.02, 0.5), 0.14, 'B_Iron', 'B_Bone')
    for i, x in enumerate((-0.14, 0.0, 0.14)):
        skull(m, (x, -0.25 + abs(x) * 0.25, 0.37 - abs(x) * 0.3), 0.05 if i != 1 else 0.06)
    m.curve([(-0.2, -0.2, 0.44, 0.01), (-0.1, -0.26, 0.38, 0.01), (0.0, -0.27, 0.36, 0.01), (0.1, -0.26, 0.38, 0.01), (0.2, -0.2, 0.44, 0.01)], 'B_Wood', n=12, segs=5)
    add_to(part_obj(R, 'torso'), m)


# ------------------------------------------------------------------ Reine-araignée (Maître du donjon) : haute couronne, crochets, abdomen hérissé
@accent
def reine_araignee():
    R = 'enemy_reine_araignee'
    m = Mesh()
    for i in range(5):  # grandes pointes d'or au-dessus de la couronne existante
        a = -1.0 + i * 0.5
        b = Vector((math.sin(a) * 0.06, -0.015 - math.cos(a) * 0.045, 0.13))
        m.cone('B_Gold', b, b + Vector((math.sin(a) * 0.03, 0.01, 0.11 + 0.05 * (1 - abs(i - 2) / 2))), 0.016, segs=5)
    m.crystal('B_QueenGlow', (0, -0.085, 0.14), (0, -0.1, 0.2), 0.02, sides=6)
    for s in (1, -1):  # crochets venimeux
        m.cone('B_Bone', (s * 0.032, -0.14, -0.07), (s * 0.012, -0.175, -0.17), 0.018, segs=6, bend=(s * 0.01, -0.02, 0))
    add_to(part_obj(R, 'head'), m)
    m = Mesh()
    for s in (1, -1):  # rangées de pointes d'os sur les flancs de l'abdomen
        for i in range(4):
            y = 0.06 + i * 0.1
            b = Vector((s * (0.17 - abs(i - 1.5) * 0.02), y, 0.15 - abs(i - 1.5) * 0.02))
            m.cone('B_Bone', b, b + Vector((s * 0.07, 0.03, 0.09)), 0.02, segs=5)
    m.blob('B_QueenGlow', (0, 0.2, 0.282), (0.05, 0.07, 0.01), u=10, v=4)  # sablier lumineux
    m.blob('B_QueenGlow', (0, 0.31, 0.25), (0.035, 0.04, 0.01), rot=rotx(-25), u=10, v=4)
    add_to(part_obj(R, 'tail'), m)


# ------------------------------------------------------------------ Béhémoth (Maître du donjon) : yeux de lave, corne de rhinocéros, fissures ardentes
@accent
def behemoth():
    R = 'enemy_behemoth'
    m = Mesh()
    for s in (1, -1):
        m.blob('B_Lava', (s * 0.122, -0.178, 0.072), (0.034, 0.018, 0.024), rot=roty(-s * 20), u=8, v=6)
        m.blob('B_Lava', (s * 0.16, -0.12, -0.02), (0.012, 0.06, 0.008), rot=rotz(s * 20), u=6, v=4)  # fissures des joues
    m.cone('B_Bone', (0, -0.3, 0.07), (0, -0.4, 0.3), 0.055, segs=8, bend=(0, 0.04, 0.02))  # corne frontale
    m.cone('B_Bone', (0, -0.18, 0.17), (0, -0.2, 0.27), 0.035, segs=6)
    add_to(part_obj(R, 'head'), m)
    m = Mesh()
    for s in (1, -1):  # fissures de lave sur les flancs
        m.curve([(s * 0.33, -0.3, 0.05, 0.012), (s * 0.34, -0.12, -0.04, 0.012), (s * 0.33, 0.06, 0.04, 0.011), (s * 0.31, 0.25, -0.05, 0.01), (s * 0.28, 0.42, 0.02, 0.008)], 'B_Lava', n=14, segs=5)
        m.curve([(s * 0.3, -0.1, 0.2, 0.009), (s * 0.31, 0.05, 0.14, 0.009), (s * 0.29, 0.2, 0.18, 0.007)], 'B_Lava', n=8, segs=5)
    add_to(part_obj(R, 'body'), m)


def build_accents(ids=None):
    mats()
    accent_mats()
    for i in ids or list(ACCENT):
        ACCENT[i]()
        print('accents :', i)
