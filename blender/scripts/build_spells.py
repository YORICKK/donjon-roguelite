# Effets de sorts du Mage (public/models/spells.glb).
# Un objet vide racine `spell_<id>` par sort, à l'origine, avec une action du même nom
# (action Blender à plusieurs « slots » : un par objet animé, exportée en une seule animation glTF).
# Repère Blender : X vers l'ennemi, Z en haut, Y en profondeur. Après export (Y en haut) :
# le mage est en x = 0, l'ennemi en x = 6, le torse à y = 1. 24 i/s, 0,8 à 1,6 s.
# Pas de particules : uniquement des maillages animés (position, rotation, échelle).
import bpy, bmesh, math, random
from mathutils import Matrix, Vector

SCENE = 'Spells'
FPS = 24
T = 1.0  # hauteur du torse
E = 6.0  # position de l'ennemi
Z0 = (0.0, 0.0, 0.0)

# ---------------------------------------------------------------- utilitaires
def get_scene():
    sc = bpy.data.scenes.get(SCENE) or bpy.data.scenes.new(SCENE)
    for o in list(sc.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    for a in list(bpy.data.actions):
        if a.name.startswith('spell_'):
            bpy.data.actions.remove(a)
    sc.render.fps = FPS
    return sc

SC = None
MATS = {}

def mat(name, color, strength=2.0, alpha=1.0, emit=True):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    p = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    p.inputs['Base Color'].default_value = (*color, 1)
    p.inputs['Roughness'].default_value = 0.4
    p.inputs['Metallic'].default_value = 0.0
    p.inputs['Emission Color'].default_value = (*color, 1)
    p.inputs['Emission Strength'].default_value = strength if emit else 0.0
    p.inputs['Alpha'].default_value = alpha
    if alpha < 1.0:
        try:
            m.surface_render_method = 'BLENDED'
        except Exception:
            m.blend_method = 'BLEND'
    m.diffuse_color = (*color, alpha)
    MATS[name] = m
    return m

def make_mats():
    mat('fx_fire_core', (1.0, 0.85, 0.35), 4.0)
    mat('fx_fire', (1.0, 0.38, 0.05), 3.0)
    mat('fx_fire_dark', (0.75, 0.12, 0.02), 2.0, alpha=0.75)
    mat('fx_rock', (0.22, 0.13, 0.1), 0.0, emit=False)
    mat('fx_ice', (0.6, 0.88, 1.0), 1.2, alpha=0.8)
    mat('fx_ice_core', (0.9, 0.98, 1.0), 2.5)
    mat('fx_frost', (0.75, 0.92, 1.0), 0.8, alpha=0.4)
    mat('fx_bolt', (0.85, 0.92, 1.0), 6.0)
    mat('fx_bolt_glow', (0.45, 0.6, 1.0), 3.0, alpha=0.5)
    mat('fx_cloud', (0.2, 0.22, 0.28), 0.0, alpha=0.9, emit=False)
    mat('fx_arcane', (0.62, 0.25, 1.0), 3.0)
    mat('fx_arcane_glow', (0.75, 0.45, 1.0), 2.0, alpha=0.45)
    mat('fx_void', (0.01, 0.0, 0.02), 0.0, emit=False)
    mat('fx_mana', (0.45, 0.7, 1.0), 1.5, alpha=0.3)

def M(name):
    return MATS[name]

def finish(bm, name, material, parent, loc=Z0, smooth=True):
    me = bpy.data.meshes.get(name)
    if me: bpy.data.meshes.remove(me)
    me = bpy.data.meshes.new(name)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me); bm.free()
    me.materials.append(material)
    for p in me.polygons: p.use_smooth = smooth
    ob = bpy.data.objects.new(name, me)
    SC.collection.objects.link(ob)
    ob.parent = parent
    ob.location = loc
    return ob

def empty(name, parent=None, loc=Z0):
    ob = bpy.data.objects.new(name, None)
    ob.empty_display_size = 0.3
    SC.collection.objects.link(ob)
    ob.parent = parent
    ob.location = loc
    return ob

def sphere(name, r, material, parent, loc=Z0, sub=2):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=r)
    return finish(bm, name, material, parent, loc)

def uvsphere(name, r, material, parent, loc=Z0, half=False):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=24, v_segments=12, radius=r)
    if half:
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < -1e-4], context='VERTS')
    return finish(bm, name, material, parent, loc)

def cone(name, r1, r2, depth, material, parent, loc=Z0, axis='X', base_origin=False, segs=12):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=segs, radius1=r1, radius2=r2, depth=depth)
    if base_origin:
        bmesh.ops.translate(bm, verts=bm.verts, vec=(0, 0, depth / 2))
    if axis == 'X':
        bmesh.ops.rotate(bm, verts=bm.verts, cent=Z0, matrix=Matrix.Rotation(math.pi / 2, 3, 'Y'))
    elif axis == '-X':
        bmesh.ops.rotate(bm, verts=bm.verts, cent=Z0, matrix=Matrix.Rotation(-math.pi / 2, 3, 'Y'))
    elif axis == '-Z':
        bmesh.ops.rotate(bm, verts=bm.verts, cent=Z0, matrix=Matrix.Rotation(math.pi, 3, 'X'))
    return finish(bm, name, material, parent, loc)

def box(name, sx, sy, sz, material, parent, loc=Z0, base_origin=False):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, verts=bm.verts, vec=(sx, sy, sz))
    if base_origin:
        bmesh.ops.translate(bm, verts=bm.verts, vec=(0, 0, sz / 2))
    return finish(bm, name, material, parent, loc, smooth=False)

def torus(name, R, r, material, parent, loc=Z0, plane='XY', segs=32, minor=8):
    bm = bmesh.new()
    rings = []
    for i in range(segs):
        a = 2 * math.pi * i / segs
        ring = []
        for j in range(minor):
            b = 2 * math.pi * j / minor
            rr = R + r * math.cos(b)
            ring.append(bm.verts.new((rr * math.cos(a), rr * math.sin(a), r * math.sin(b))))
        rings.append(ring)
    for i in range(segs):
        for j in range(minor):
            bm.faces.new((rings[i][j], rings[(i + 1) % segs][j],
                          rings[(i + 1) % segs][(j + 1) % minor], rings[i][(j + 1) % minor]))
    if plane == 'XZ':  # anneau vertical, face vers la caméra
        bmesh.ops.rotate(bm, verts=bm.verts, cent=Z0, matrix=Matrix.Rotation(math.pi / 2, 3, 'X'))
    elif plane == 'YZ':  # anneau vertical, axe X (dans la direction du sort)
        bmesh.ops.rotate(bm, verts=bm.verts, cent=Z0, matrix=Matrix.Rotation(math.pi / 2, 3, 'Y'))
    return finish(bm, name, material, parent, loc)

def crystal(name, length, width, material, parent, loc=Z0, axis='X'):
    """Éclat de glace : bipyramide hexagonale allongée."""
    bm = bmesh.new()
    tip = bm.verts.new((length * 0.65, 0, 0))
    tail = bm.verts.new((-length * 0.35, 0, 0))
    ring = [bm.verts.new((0, width * math.cos(a), width * math.sin(a)))
            for a in (2 * math.pi * k / 6 for k in range(6))]
    for k in range(6):
        bm.faces.new((tip, ring[k], ring[(k + 1) % 6]))
        bm.faces.new((tail, ring[(k + 1) % 6], ring[k]))
    if axis == 'Z':
        bmesh.ops.rotate(bm, verts=bm.verts, cent=Z0, matrix=Matrix.Rotation(-math.pi / 2, 3, 'Y'))
    return finish(bm, name, material, parent, loc, smooth=False)

def flake(name, r, material, parent, loc=Z0):
    """Flocon : trois branches croisées, plates."""
    bm = bmesh.new()
    for k in range(3):
        g = bmesh.ops.create_cube(bm, size=1.0)
        bmesh.ops.scale(bm, verts=g['verts'], vec=(2 * r, 0.02, r * 0.22))
        bmesh.ops.rotate(bm, verts=g['verts'], cent=Z0, matrix=Matrix.Rotation(k * math.pi / 3, 3, 'Y'))
    return finish(bm, name, material, parent, loc, smooth=False)

def bolt(name, pts, width, material, parent, loc=Z0):
    """Éclair : ruban en croix (visible sous tous les angles) le long d'une ligne brisée."""
    bm = bmesh.new()
    for a, b in zip(pts[:-1], pts[1:]):
        a, b = Vector(a), Vector(b)
        d = (b - a).normalized()
        side1 = d.cross(Vector((0, 1, 0)))
        if side1.length < 1e-3: side1 = d.cross(Vector((1, 0, 0)))
        side1.normalize()
        side2 = d.cross(side1).normalized()
        for s in (side1, side2):
            w = s * width / 2
            vs = [bm.verts.new(a - w), bm.verts.new(a + w), bm.verts.new(b + w), bm.verts.new(b - w)]
            bm.faces.new(vs)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    return finish(bm, name, material, parent, loc, smooth=False)

def zigzag(p0, p1, n, amp, seed, axis_perp=(0, 0, 1)):
    rnd = random.Random(seed)
    p0, p1 = Vector(p0), Vector(p1)
    perp = Vector(axis_perp)
    pts = [p0]
    for k in range(1, n):
        t = k / n
        off = perp * rnd.uniform(-amp, amp) + Vector((0, rnd.uniform(-amp, amp) * 0.5, 0))
        pts.append(p0.lerp(p1, t) + off)
    pts.append(p1)
    return [tuple(p) for p in pts]

def lump(name, r, material, parent, loc=Z0, seed=0):
    """Rocher irrégulier."""
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=2, radius=r)
    rnd = random.Random(seed)
    for v in bm.verts:
        v.co *= rnd.uniform(0.8, 1.15)
    return finish(bm, name, material, parent, loc, smooth=False)

# ---------------------------------------------------------------- animation
CURRENT = {'action': None}

def bind(ob):
    act = CURRENT['action']
    ob.animation_data_create()
    if ob.animation_data.action != act:
        ob.animation_data.action = act

def key(ob, f, loc=None, rot=None, scale=None):
    """Clé sur un objet ; scale peut être un nombre (uniforme)."""
    bind(ob)
    if loc is not None:
        ob.location = loc
        ob.keyframe_insert('location', frame=f)
    if rot is not None:
        ob.rotation_euler = [math.radians(a) for a in rot]
        ob.keyframe_insert('rotation_euler', frame=f)
    if scale is not None:
        ob.scale = (scale, scale, scale) if isinstance(scale, (int, float)) else scale
        ob.keyframe_insert('scale', frame=f)

def hide_until(ob, f_on, s_on=1.0, f_off=None, s_off=0.0, f_end=None):
    """Invisible (échelle 0) avant f_on, visible à s_on, puis disparaît à f_off (sur f_end)."""
    key(ob, 0, scale=0.0)
    if f_on > 0:
        key(ob, f_on - 1, scale=0.0)
    key(ob, f_on, scale=s_on)
    if f_off is not None:
        key(ob, f_off, scale=s_on)
        key(ob, f_end if f_end is not None else f_off + 1, scale=s_off)

def flicker(ob, frames, base=1.0, f_end=None):
    """Clignotement : visible aux images de `frames` (liste d'intervalles [a, b])."""
    key(ob, 0, scale=0.0)
    for a, b in frames:
        key(ob, a - 1 if a > 0 else 0, scale=0.0)
        key(ob, a, scale=base)
        key(ob, b, scale=base)
        key(ob, b + 1, scale=0.0)

def channelbag(ob):
    from bpy_extras import anim_utils
    return anim_utils.action_get_channelbag_for_slot(ob.animation_data.action, ob.animation_data.action_slot)

def set_interp(ob, mode='CONSTANT', path=None):
    cb = channelbag(ob)
    for fc in cb.fcurves:
        if path and fc.data_path != path: continue
        for kp in fc.keyframe_points:
            kp.interpolation = mode

def ease(ob, mode='LINEAR', path=None):
    set_interp(ob, mode, path)

def spell(name, end):
    """Crée la racine et l'action du sort."""
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    act.use_frame_range = True
    act.frame_start, act.frame_end = 0, end
    CURRENT['action'] = act
    # La racine n'est pas animée : le jeu peut la placer, la retourner ou la mettre à l'échelle.
    return empty(name)

def travel(ob, f0, f1, p0, p1, arc=0.0, steps=4):
    """Déplacement linéaire de p0 à p1, avec une éventuelle bosse en Z."""
    for k in range(steps + 1):
        t = k / steps
        f = f0 + (f1 - f0) * t
        x = p0[0] + (p1[0] - p0[0]) * t
        y = p0[1] + (p1[1] - p0[1]) * t
        z = p0[2] + (p1[2] - p0[2]) * t + arc * 4 * t * (1 - t)
        key(ob, round(f), loc=(x, y, z))

def burst(name, root, loc, f0, size, material='fx_fire', dur=8, core='fx_fire_core'):
    """Explosion : sphère qui gonfle puis s'efface, plus un cœur clair."""
    s = sphere(name + '_burst', 0.5, M(material), root, loc)
    key(s, 0, scale=0.0); key(s, f0 - 1, scale=0.0)
    key(s, f0, scale=size * 0.3); key(s, f0 + dur // 2, scale=size); key(s, f0 + dur, scale=0.0)
    c = sphere(name + '_flash', 0.35, M(core), root, loc, sub=1)
    key(c, 0, scale=0.0); key(c, f0 - 1, scale=0.0)
    key(c, f0, scale=size); key(c, f0 + dur // 2, scale=size * 0.5); key(c, f0 + dur - 2, scale=0.0)
    return s, c

def shards(name, root, loc, f0, n, material, spread=0.9, dur=8, seed=1, size=0.18):
    rnd = random.Random(seed)
    for k in range(n):
        a = 2 * math.pi * k / n + rnd.uniform(-0.3, 0.3)
        d = Vector((math.cos(a), rnd.uniform(-0.4, 0.4), math.sin(a))) * spread
        sh = crystal(f'{name}_shard{k}', size, size * 0.3, M(material), root, loc)
        sh.rotation_euler = (0, -a, 0)
        key(sh, 0, scale=0.0, loc=loc); key(sh, f0 - 1, scale=0.0, loc=loc)
        key(sh, f0, scale=1.0, loc=loc)
        key(sh, f0 + dur, scale=0.0, loc=tuple(Vector(loc) + d))
        key(sh, 0, rot=(0, -math.degrees(a), 0))

# ---------------------------------------------------------------- sorts : feu
def spell_etincelle():
    r = spell('spell_etincelle', 20)
    s = sphere('etincelle_core', 0.08, M('fx_fire_core'), r, (0, 0, T), sub=1)
    g = sphere('etincelle_glow', 0.15, M('fx_fire'), r, (0, 0, T), sub=1)
    for ob in (s, g):
        key(ob, 0, scale=0.3); key(ob, 2, scale=1.0)
        travel(ob, 0, 12, (0.3, 0, T), (E, 0, T), arc=0.35)
        key(ob, 12, scale=1.0); key(ob, 14, scale=2.2); key(ob, 18, scale=0.0)
    key(g, 0, rot=(0, 0, 0)); key(g, 12, rot=(0, 720, 0))
    burst('etincelle', r, (E, 0, T), 13, 0.6, dur=6)

def spell_feu():
    r = spell('spell_feu', 24)
    # Trait : cône couché, origine côté mage, qui s'allonge jusqu'à l'ennemi
    beam = cone('feu_beam', 0.12, 0.28, 1.0, M('fx_fire'), r, (0.3, 0, T), axis='X', base_origin=True)
    core = cone('feu_core', 0.05, 0.13, 1.0, M('fx_fire_core'), r, (0.3, 0, T), axis='X', base_origin=True)
    L = E - 0.3
    for ob, w in ((beam, 1.0), (core, 1.0)):
        key(ob, 0, scale=(0.0, 0.0, 0.0))
        key(ob, 1, scale=(0.4, w * 0.6, w * 0.6))
        key(ob, 7, scale=(L, w, w))
        key(ob, 10, scale=(L, w * 1.25, w * 1.25))
        key(ob, 13, scale=(L, w * 0.9, w * 0.9))
        key(ob, 16, scale=(L, w * 1.2, w * 1.2))
        key(ob, 22, scale=(L, 0.0, 0.0))
        key(ob, 0, rot=(0, 0, 0)); key(ob, 22, rot=(540, 0, 0))
    burst('feu', r, (E, 0, T), 7, 1.0, dur=12)

def spell_boule_feu():
    r = spell('spell_boule_feu', 32)
    ball = sphere('boule_feu_ball', 0.22, M('fx_fire_core'), r, (0.3, 0, T))
    shell = sphere('boule_feu_shell', 0.32, M('fx_fire'), r, (0.3, 0, T), sub=1)
    tail = cone('boule_feu_tail', 0.3, 0.0, 1.0, M('fx_fire_dark'), r, (0.3, 0, T), axis='-X', base_origin=True)
    for ob in (ball, shell, tail):
        travel(ob, 2, 15, (0.4, 0, T + 0.1), (E, 0, T), arc=0.4)
        key(ob, 0, scale=0.0); key(ob, 2, scale=0.6); key(ob, 6, scale=1.0)
        key(ob, 15, scale=1.0); key(ob, 16, scale=0.0)
    key(tail, 6, scale=(1.4, 1, 1)); key(tail, 15, scale=(1.4, 1, 1))
    key(shell, 0, rot=(0, 0, 0)); key(shell, 15, rot=(720, 360, 0))
    burst('boule_feu', r, (E, 0, T), 16, 2.6, dur=14)
    ring = torus('boule_feu_ring', 0.5, 0.06, M('fx_fire'), r, (E, 0, T), plane='XZ')
    key(ring, 0, scale=0.0); key(ring, 15, scale=0.0); key(ring, 16, scale=0.4)
    key(ring, 26, scale=3.0); key(ring, 30, scale=0.0)

def spell_meteore():
    r = spell('spell_meteore', 36)
    start, hit = (2.0, 0, 8.0), (E, 0, 0.35)
    rock = lump('meteore_rock', 0.45, M('fx_rock'), r, start, seed=3)
    glow = sphere('meteore_glow', 0.55, M('fx_fire'), r, start, sub=1)
    # Traînée orientée le long de la chute (direction start -> hit)
    d = Vector(hit) - Vector(start)
    ang = math.degrees(math.atan2(d.z, d.x))
    trail = cone('meteore_trail', 0.55, 0.0, 1.0, M('fx_fire_dark'), r, start, axis='-X', base_origin=True)
    for ob in (rock, glow, trail):
        key(ob, 0, scale=0.0, loc=start); key(ob, 3, scale=1.0)
        key(ob, 20, loc=hit); key(ob, 20, scale=1.0); key(ob, 21, scale=0.0)
        ease(ob, 'LINEAR', 'location')
    key(trail, 3, scale=(3.0, 1.0, 1.0)); key(trail, 20, scale=(3.0, 1.0, 1.0))
    key(trail, 0, rot=(0, -ang, 0))
    key(rock, 0, rot=(0, 0, 0)); key(rock, 20, rot=(400, 300, 0))
    burst('meteore', r, (E, 0, 0.6), 21, 3.2, dur=14)
    shock = torus('meteore_shock', 0.6, 0.08, M('fx_fire'), r, (E, 0, 0.05), plane='XY')
    key(shock, 0, scale=0.0); key(shock, 20, scale=0.0); key(shock, 21, scale=0.5)
    key(shock, 32, scale=(4.0, 4.0, 1.0)); key(shock, 35, scale=0.0)
    shards('meteore', r, (E, 0, 0.4), 21, 6, 'fx_rock', spread=1.4, dur=12, seed=7, size=0.3)

def spell_apocalypse():
    r = spell('spell_apocalypse', 38)
    sky = uvsphere('apocalypse_sky', 1.0, M('fx_fire_dark'), r, (E, 0, 5.5))
    key(sky, 0, scale=(0, 0, 0)); key(sky, 6, scale=(3.2, 1.2, 0.35))
    key(sky, 30, scale=(3.4, 1.3, 0.4)); key(sky, 37, scale=(0, 0, 0))
    rnd = random.Random(11)
    for k in range(9):
        x = 4.4 + 3.4 * k / 8 + rnd.uniform(-0.2, 0.2)
        y = rnd.uniform(-0.6, 0.6)
        f0 = 4 + k * 2 + rnd.randint(0, 2)
        f1 = f0 + 8
        p0, p1 = (x - 0.8, y, 5.2), (x, y, 0.2)
        b = sphere(f'apocalypse_drop{k}', 0.16, M('fx_fire_core'), r, p0, sub=1)
        tr = cone(f'apocalypse_trail{k}', 0.16, 0.0, 1.0, M('fx_fire'), r, p0, axis='-X', base_origin=True)
        d = Vector(p1) - Vector(p0)
        ang = math.degrees(math.atan2(d.z, d.x))
        for ob in (b, tr):
            key(ob, 0, scale=0.0, loc=p0); key(ob, f0 - 1, scale=0.0, loc=p0)
            key(ob, f0, scale=1.0, loc=p0); key(ob, f1, scale=1.0, loc=p1); key(ob, f1 + 1, scale=0.0)
        key(tr, f0, scale=(2.2, 1, 1)); key(tr, f1, scale=(2.2, 1, 1)); key(tr, 0, rot=(0, -ang, 0))
        burst(f'apocalypse{k}', r, (x, y, 0.3), f1 + 1, 1.0, dur=8)

# ---------------------------------------------------------------- sorts : givre
def spell_givre():
    r = spell('spell_givre', 24)
    sh = crystal('givre_shard', 0.7, 0.12, M('fx_ice'), r, (0.4, 0, T))
    core = crystal('givre_core', 0.45, 0.05, M('fx_ice_core'), r, (0.4, 0, T))
    for ob in (sh, core):
        key(ob, 0, scale=0.0); key(ob, 3, scale=1.0)
        travel(ob, 3, 13, (0.4, 0, T), (E, 0, T), steps=2)
        key(ob, 13, scale=1.0); key(ob, 14, scale=0.0)
        key(ob, 0, rot=(0, 0, 0)); key(ob, 13, rot=(720, 0, 0))
    frost = sphere('givre_mist', 0.5, M('fx_frost'), r, (E, 0, T), sub=1)
    key(frost, 0, scale=0.0); key(frost, 13, scale=0.0); key(frost, 14, scale=0.6)
    key(frost, 19, scale=1.5); key(frost, 23, scale=0.0)
    shards('givre', r, (E, 0, T), 14, 6, 'fx_ice', spread=1.0, dur=9, seed=4)

def spell_blizzard():
    r = spell('spell_blizzard', 38)
    vortex = empty('blizzard_vortex', r, (0.3, 0, 0))
    key(vortex, 0, loc=(0.3, 0, 0), scale=0.2)
    key(vortex, 10, loc=(E, 0, 0), scale=1.0)
    key(vortex, 32, loc=(E, 0, 0), scale=1.0)
    key(vortex, 38, loc=(E, 0, 0), scale=0.0)
    key(vortex, 0, rot=(0, 0, 0)); key(vortex, 38, rot=(0, 0, 1080))
    ease(vortex, 'LINEAR', 'rotation_euler')
    funnel = cone('blizzard_funnel', 0.35, 1.1, 2.6, M('fx_frost'), vortex, (0, 0, 0), axis='Z', base_origin=True, segs=16)
    key(funnel, 0, scale=0.0); key(funnel, 6, scale=1.0); key(funnel, 34, scale=1.0); key(funnel, 38, scale=0.0)
    for k in range(14):
        h = 0.15 + 2.4 * k / 13
        rad = 0.35 + 0.75 * h / 2.6
        a = k * 2.4
        fl = flake(f'blizzard_flake{k}', 0.11, M('fx_ice_core'), vortex,
                   (rad * math.cos(a), rad * math.sin(a), h))
        key(fl, 0, rot=(0, 0, 0)); key(fl, 38, rot=(0, 360 + k * 40, k * 30))
        key(fl, 0, scale=0.0); key(fl, 2 + k // 2, scale=1.0)

def spell_gel():
    r = spell('spell_gel', 36)
    # Rayon de froid bref, puis bloc de glace qui pousse du sol autour de l'ennemi
    ray = crystal('gel_ray', 0.5, 0.08, M('fx_ice_core'), r, (0.4, 0, T))
    key(ray, 0, scale=0.0); key(ray, 1, scale=1.0)
    travel(ray, 1, 7, (0.4, 0, T), (E, 0, T), steps=1)
    key(ray, 7, scale=1.0); key(ray, 8, scale=0.0)
    blk = box('gel_block', 1.3, 1.1, 2.1, M('fx_ice'), r, (E, 0, 0), base_origin=True)
    key(blk, 0, scale=(0, 0, 0)); key(blk, 7, scale=(0, 0, 0))
    key(blk, 8, scale=(1.1, 1.1, 0.1)); key(blk, 14, scale=(1.0, 1.0, 1.05)); key(blk, 16, scale=(1.0, 1.0, 1.0))
    key(blk, 28, scale=(1.0, 1.0, 1.0)); key(blk, 30, scale=(1.08, 1.08, 1.02)); key(blk, 31, scale=(0, 0, 0))
    for k, (x, y, h) in enumerate(((-0.6, 0.35, 1.0), (0.65, -0.3, 1.3), (0.2, 0.55, 0.8), (-0.4, -0.5, 1.2))):
        sp = crystal(f'gel_spike{k}', h, 0.14, M('fx_ice_core'), r, (E + x, y, 0), axis='Z')
        key(sp, 0, scale=0.0); key(sp, 8 + k, scale=0.0); key(sp, 13 + k, scale=1.0)
        key(sp, 29, scale=1.0); key(sp, 31, scale=0.0)
    mist = torus('gel_mist', 0.9, 0.12, M('fx_frost'), r, (E, 0, 0.08), plane='XY')
    key(mist, 0, scale=0.0); key(mist, 8, scale=0.3); key(mist, 18, scale=(1.4, 1.4, 1)); key(mist, 24, scale=0.0)
    shards('gel', r, (E, 0, 1.0), 31, 8, 'fx_ice', spread=1.5, dur=5, seed=9, size=0.3)

# ---------------------------------------------------------------- sorts : foudre
def bolt_with_glow(name, pts, root, w=0.08):
    b = bolt(name, pts, w, M('fx_bolt'), root)
    g = bolt(name + '_glow', pts, w * 3.5, M('fx_bolt_glow'), root)
    return b, g

def flick(objs, frames):
    for ob in objs:
        flicker(ob, frames)
        set_interp(ob, 'CONSTANT', 'scale')

def spell_eclair():
    r = spell('spell_eclair', 22)
    spark = sphere('eclair_spark', 0.12, M('fx_bolt'), r, (0.3, 0, T + 0.4), sub=1)
    key(spark, 0, scale=0.0); key(spark, 2, scale=1.4); key(spark, 5, scale=0.0)
    pts = zigzag((E + 0.3, 0, 7.0), (E, 0, 0.0), 9, 0.35, seed=21, axis_perp=(1, 0, 0))
    b = bolt_with_glow('eclair_bolt', pts, r)
    pts2 = zigzag((E - 0.2, 0, 7.0), (E + 0.1, 0, 0.0), 8, 0.4, seed=22, axis_perp=(1, 0, 0))
    b2 = bolt_with_glow('eclair_bolt2', pts2, r, w=0.05)
    flick(b, [(5, 7), (9, 12), (15, 16)])
    flick(b2, [(8, 9), (13, 14)])
    burst('eclair', r, (E, 0, 0.6), 6, 1.6, material='fx_bolt_glow', core='fx_bolt', dur=12)

def spell_chaine():
    r = spell('spell_chaine', 30)
    hops = [((0.4, 0, T + 0.2), (E, 0, T), 3), ((E, 0, T), (7.5, 0, T), 11), ((7.5, 0, T), (9.0, 0, T), 18)]
    for k, (a, b, f) in enumerate(hops):
        pts = zigzag(a, b, 7 if k == 0 else 4, 0.3, seed=30 + k)
        bb = bolt_with_glow(f'chaine_bolt{k}', pts, r, w=0.07)
        flick(bb, [(f, f + 3), (f + 5, f + 6)])
        burst(f'chaine{k}', r, b, f + 1, 1.0, material='fx_bolt_glow', core='fx_bolt', dur=8)

def spell_tempete():
    r = spell('spell_tempete', 38)
    cloud = empty('tempete_cloud', r, (6.6, 0, 4.6))
    key(cloud, 0, scale=0.0); key(cloud, 8, scale=1.0); key(cloud, 30, scale=1.0); key(cloud, 37, scale=0.0)
    key(cloud, 0, loc=(6.6, 0, 4.6)); key(cloud, 37, loc=(6.9, 0, 4.7))
    rnd = random.Random(40)
    for k in range(7):
        x = -1.8 + 3.6 * k / 6
        puff = sphere(f'tempete_puff{k}', 0.55 + rnd.uniform(0, 0.35), M('fx_cloud'), cloud,
                      (x, rnd.uniform(-0.3, 0.3), rnd.uniform(-0.15, 0.25)), sub=2)
        puff.scale = (1.0, 1.0, 0.7)
    xs = (5.0, 5.9, 6.6, 7.5)
    for k, x in enumerate(xs):
        pts = zigzag((x + rnd.uniform(-0.3, 0.3), 0, 4.3), (x, 0, 0.0), 7, 0.3, seed=50 + k, axis_perp=(1, 0, 0))
        bb = bolt_with_glow(f'tempete_bolt{k}', pts, r, w=0.06)
        f = 9 + k * 4
        flick(bb, [(f, f + 2), (f + 5, f + 6)])
        burst(f'tempete{k}', r, (x, 0, 0.3), f, 0.9, material='fx_bolt_glow', core='fx_bolt', dur=6)

# ---------------------------------------------------------------- sorts : arcane
def spell_projectile():
    r = spell('spell_projectile', 22)
    orb = sphere('projectile_orb', 0.18, M('fx_arcane'), r, (0.3, 0, T))
    halo = sphere('projectile_halo', 0.3, M('fx_arcane_glow'), r, (0.3, 0, T), sub=1)
    ring = torus('projectile_ring', 0.32, 0.03, M('fx_arcane'), r, (0.3, 0, T), plane='YZ')
    for ob in (orb, halo, ring):
        key(ob, 0, scale=0.0); key(ob, 3, scale=1.0)
        travel(ob, 2, 14, (0.4, 0, T), (E, 0, T), arc=0.25)
        key(ob, 14, scale=1.0); key(ob, 15, scale=0.0)
    key(ring, 0, rot=(0, 0, 0)); key(ring, 14, rot=(900, 0, 0))
    key(halo, 6, scale=1.3); key(halo, 10, scale=0.9)
    burst('projectile', r, (E, 0, T), 15, 1.4, material='fx_arcane_glow', core='fx_arcane', dur=7)

def spell_nova():
    r = spell('spell_nova', 28)
    core = sphere('nova_core', 0.3, M('fx_arcane'), r, (0, 0, T))
    key(core, 0, scale=0.0); key(core, 4, scale=1.6); key(core, 8, scale=0.0)
    for k, (z, w) in enumerate(((0.06, 0.08), (T, 0.05))):
        ring = torus(f'nova_ring{k}', 1.0, w, M('fx_arcane' if k == 0 else 'fx_arcane_glow'), r, (0, 0, z), plane='XY', segs=48)
        key(ring, 0, scale=0.0); key(ring, 3 + k, scale=(0.2, 0.2, 1.0))
        key(ring, 18 + k, scale=(E, E, 1.0)); key(ring, 24, scale=(E + 0.8, E + 0.8, 0.3)); key(ring, 25, scale=0.0)
        ease(ring, 'LINEAR', 'scale')
    wave = uvsphere('nova_wave', 1.0, M('fx_mana'), r, (0, 0, 0), half=True)
    key(wave, 0, scale=0.0); key(wave, 3, scale=(0.3, 0.3, 0.3))
    key(wave, 18, scale=(E, E, 1.6)); key(wave, 22, scale=(E + 0.5, E + 0.5, 0.05)); key(wave, 23, scale=0.0)
    ease(wave, 'LINEAR', 'scale')
    burst('nova', r, (E, 0, T), 18, 1.2, material='fx_arcane_glow', core='fx_arcane', dur=8)

def spell_trou_noir():
    r = spell('spell_trou_noir', 38)
    seed = sphere('trou_noir_seed', 0.12, M('fx_arcane'), r, (0.3, 0, T), sub=1)
    key(seed, 0, scale=0.0); key(seed, 1, scale=1.0)
    travel(seed, 1, 8, (0.4, 0, T), (E, 0, T + 0.2), steps=2)
    key(seed, 8, scale=1.0); key(seed, 9, scale=0.0)
    c = (E, 0, T + 0.2)
    hole = sphere('trou_noir_hole', 0.5, M('fx_void'), r, c, sub=3)
    rim = sphere('trou_noir_rim', 0.58, M('fx_arcane_glow'), r, c, sub=2)
    disk = torus('trou_noir_disk', 0.95, 0.1, M('fx_arcane'), r, c, plane='XZ', segs=40)
    for ob, s in ((hole, 1.0), (rim, 1.0), (disk, 1.0)):
        key(ob, 0, scale=0.0); key(ob, 8, scale=0.0); key(ob, 14, scale=s)
        key(ob, 30, scale=s * 1.1); key(ob, 34, scale=0.0)
    key(disk, 0, rot=(70, 0, 0)); key(disk, 38, rot=(70, 0, 1080)); ease(disk, 'LINEAR', 'rotation_euler')
    key(rim, 18, scale=1.15); key(rim, 24, scale=0.95)
    swirl = empty('trou_noir_swirl', r, c)
    key(swirl, 0, rot=(90, 0, 0)); key(swirl, 34, rot=(90, 0, 900)); ease(swirl, 'LINEAR', 'rotation_euler')
    key(swirl, 0, scale=0.0); key(swirl, 10, scale=2.2); key(swirl, 32, scale=0.1); key(swirl, 33, scale=0.0)
    rnd = random.Random(60)
    for k in range(10):
        a = 2 * math.pi * k / 10
        d = lump(f'trou_noir_debris{k}', 0.05 + rnd.uniform(0, 0.04), M('fx_arcane_glow'), swirl,
                 (math.cos(a), math.sin(a), rnd.uniform(-0.2, 0.2)), seed=k)
    burst('trou_noir', r, c, 34, 1.8, material='fx_arcane_glow', core='fx_arcane', dur=4)

def spell_bouclier():
    r = spell('spell_bouclier', 36)
    dome = uvsphere('bouclier_dome', 1.15, M('fx_mana'), r, (0, 0, 0), half=True)
    dome.scale = (1, 1, 1.5)
    shell = uvsphere('bouclier_shell', 1.2, M('fx_arcane_glow'), r, (0, 0, 0), half=True)
    base = torus('bouclier_base', 1.15, 0.05, M('fx_arcane'), r, (0, 0, 0.03), plane='XY')
    key(dome, 0, scale=(0, 0, 0)); key(dome, 6, scale=(1.1, 1.1, 1.6)); key(dome, 9, scale=(1, 1, 1.5))
    key(dome, 18, scale=(1.05, 1.05, 1.55)); key(dome, 26, scale=(1, 1, 1.5)); key(dome, 30, scale=(1, 1, 1.5))
    key(dome, 35, scale=(0, 0, 0))
    key(shell, 0, scale=(0, 0, 0)); key(shell, 5, scale=(0, 0, 0)); key(shell, 9, scale=(1.0, 1.0, 1.5))
    key(shell, 14, scale=(1.25, 1.25, 1.8)); key(shell, 15, scale=(0, 0, 0))
    key(shell, 21, scale=(0, 0, 0)); key(shell, 22, scale=(1.0, 1.0, 1.5)); key(shell, 27, scale=(1.25, 1.25, 1.8))
    key(shell, 28, scale=(0, 0, 0))
    set_interp(shell, 'LINEAR', 'scale')
    key(base, 0, scale=0.0); key(base, 5, scale=1.0); key(base, 30, scale=1.0); key(base, 35, scale=0.0)
    key(base, 0, rot=(0, 0, 0)); key(base, 35, rot=(0, 0, 360))
    for k in range(6):
        a = 2 * math.pi * k / 6
        rune = crystal(f'bouclier_rune{k}', 0.2, 0.06, M('fx_arcane'), r, (1.15 * math.cos(a), 1.15 * math.sin(a), 0.1), axis='Z')
        key(rune, 0, scale=0.0); key(rune, 4 + k, scale=1.0); key(rune, 30, scale=1.0); key(rune, 34, scale=0.0)

SPELLS = [spell_etincelle, spell_feu, spell_boule_feu, spell_meteore, spell_apocalypse,
          spell_givre, spell_blizzard, spell_gel,
          spell_eclair, spell_chaine, spell_tempete,
          spell_projectile, spell_nova, spell_trou_noir, spell_bouclier]

def build():
    global SC
    SC = get_scene()
    make_mats()
    for fn in SPELLS:
        fn()
    SC.frame_start, SC.frame_end = 0, 38
    SC.frame_set(0)
    return SC

build()
print('spells ok', len([o for o in SC.objects if o.name.startswith('spell_')]))
