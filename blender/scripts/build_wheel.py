# Roue de combat (public/models/wheel.glb).
# Repère Blender : la roue est vue de face depuis -Y (axe X à droite, Z en haut).
# Après export glTF (Y en haut), la roue est dans le plan XY et regarde vers +Z :
# le jeu fait tourner l'objet vide `rot` autour de son axe Z.
# Segment 0 centré en haut, puis sens horaire vu de face. Diamètre extérieur : 2 unités.
import bpy, bmesh, math

SCENE = 'Wheel'
N_SEG, N_BULB = 12, 16
R_IN, R_OUT = 0.15, 0.86      # couronne des segments
R_RIM, R_RIM_MINOR = 0.93, 0.07  # jante : 0.93 + 0.07 = 1.0 de rayon
DEPTH = 0.05

def get_scene():
    sc = bpy.data.scenes.get(SCENE) or bpy.data.scenes.new(SCENE)
    for o in list(sc.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    sc.render.fps = 24
    return sc

def mat(name, color, metallic=0.0, rough=0.5, emit=None, strength=0.0):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    p = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    p.inputs['Base Color'].default_value = (*color, 1)
    p.inputs['Metallic'].default_value = metallic
    p.inputs['Roughness'].default_value = rough
    if emit:
        p.inputs['Emission Color'].default_value = (*emit, 1)
        p.inputs['Emission Strength'].default_value = strength
    else:
        p.inputs['Emission Strength'].default_value = 0.0
    m.diffuse_color = (*color, 1)
    return m

def mesh_obj(sc, name, bm, material, parent=None):
    me = bpy.data.meshes.get(name)
    if me: bpy.data.meshes.remove(me)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me); bm.free()
    me.materials.append(material)
    for poly in me.polygons: poly.use_smooth = False
    ob = bpy.data.objects.new(name, me)
    sc.collection.objects.link(ob)
    if parent: ob.parent = parent
    return ob

def wedge(i):
    """Secteur i : centre à 90° - i*30° (dans le plan XZ), petit espace entre secteurs."""
    step = 2 * math.pi / N_SEG
    c = math.pi / 2 - i * step
    gap = 0.012
    a0, a1 = c - step / 2, c + step / 2
    bm = bmesh.new()
    steps = 6
    front, back = [], []
    for k in range(steps + 1):
        a = a0 + (a1 - a0) * k / steps
        for r in (R_IN, R_OUT):
            # décalage latéral constant pour un joint régulier entre secteurs
            off = gap / r
            aa = min(max(a, a0 + off), a1 - off)
            x, z = r * math.cos(aa), r * math.sin(aa)
            front.append(bm.verts.new((x, -DEPTH / 2, z)))
            back.append(bm.verts.new((x, DEPTH / 2, z)))
    def idx(k, j): return k * 2 + j
    for k in range(steps):
        a, b, c2, d = idx(k, 0), idx(k + 1, 0), idx(k + 1, 1), idx(k, 1)
        bm.faces.new((front[a], front[d], front[c2], front[b]))   # face avant (vers -Y)
        bm.faces.new((back[a], back[b], back[c2], back[d]))
        bm.faces.new((front[a], front[b], back[b], back[a]))       # bord intérieur
        bm.faces.new((front[d], back[d], back[c2], front[c2]))     # bord extérieur
    last = steps
    bm.faces.new((front[idx(0, 0)], back[idx(0, 0)], back[idx(0, 1)], front[idx(0, 1)]))
    bm.faces.new((front[idx(last, 0)], front[idx(last, 1)], back[idx(last, 1)], back[idx(last, 0)]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm

def build():
    sc = get_scene()
    gold = mat('wheel_gold', (1.0, 0.72, 0.22), metallic=0.9, rough=0.3)
    dark = mat('wheel_dark', (0.08, 0.05, 0.04), rough=0.6)
    bulb_m = mat('bulb_mat', (1.0, 0.92, 0.6), emit=(1.0, 0.85, 0.45), strength=3.0)
    ptr_m = mat('pointer_mat', (0.85, 0.08, 0.08), metallic=0.2, rough=0.35)
    palette = [(0.75, 0.1, 0.1), (0.06, 0.06, 0.08)]

    rot = bpy.data.objects.new('rot', None)
    rot.empty_display_type = 'CIRCLE'
    rot.empty_display_size = 1.0
    rot.rotation_euler = (math.pi / 2, 0, 0)  # cercle d'affichage dans le plan XZ
    sc.collection.objects.link(rot)
    # Rotation d'affichage remise à zéro : le jeu fait tourner `rot` autour de son Z (glTF).
    rot.rotation_euler = (0, 0, 0)

    # Jante dorée (statique, symétrique)
    bm = bmesh.new()
    seg_major, seg_minor = 64, 10
    rings = []
    for i in range(seg_major):
        a = 2 * math.pi * i / seg_major
        ring = []
        for j in range(seg_minor):
            b = 2 * math.pi * j / seg_minor
            r = R_RIM + R_RIM_MINOR * math.cos(b)
            ring.append(bm.verts.new((r * math.cos(a), R_RIM_MINOR * math.sin(b) * 1.2, r * math.sin(a))))
        rings.append(ring)
    for i in range(seg_major):
        for j in range(seg_minor):
            a, b = rings[i][j], rings[(i + 1) % seg_major][j]
            c, d = rings[(i + 1) % seg_major][(j + 1) % seg_minor], rings[i][(j + 1) % seg_minor]
            bm.faces.new((a, b, c, d))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    rim = mesh_obj(sc, 'rim', bm, gold)
    for p in rim.data.polygons: p.use_smooth = True

    # Fond sombre derrière les segments
    bm = bmesh.new()
    bmesh.ops.create_circle(bm, cap_ends=True, segments=48, radius=R_RIM)
    bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=__import__('mathutils').Matrix.Rotation(math.pi / 2, 3, 'X'))
    bmesh.ops.translate(bm, verts=bm.verts, vec=(0, DEPTH, 0))
    back = mesh_obj(sc, 'backplate', bm, dark)

    # Segments
    for i in range(N_SEG):
        m = mat(f'seg_mat_{i:02d}', palette[i % 2], rough=0.45)
        mesh_obj(sc, f'seg_{i:02d}', wedge(i), m, parent=rot)

    # Séparateurs dorés entre segments (enfants de rot)
    from mathutils import Matrix
    bm = bmesh.new()
    step = 2 * math.pi / N_SEG
    for i in range(N_SEG):
        a = math.pi / 2 - i * step + step / 2
        geom = bmesh.ops.create_cube(bm, size=1.0)
        vs = geom['verts']
        bmesh.ops.scale(bm, verts=vs, vec=(R_OUT - R_IN + 0.04, DEPTH * 1.6, 0.018))
        bmesh.ops.translate(bm, verts=vs, vec=((R_IN + R_OUT) / 2, 0, 0))
        bmesh.ops.rotate(bm, verts=vs, cent=(0, 0, 0), matrix=Matrix.Rotation(-a, 3, 'Y'))
    mesh_obj(sc, 'dividers', bm, gold, parent=rot)

    # Moyeu
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=32, radius1=R_IN + 0.02, radius2=R_IN - 0.03, depth=0.1)
    bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=Matrix.Rotation(-math.pi / 2, 3, 'X'))
    bmesh.ops.translate(bm, verts=bm.verts, vec=(0, -0.03, 0))
    hub = mesh_obj(sc, 'hub', bm, gold, parent=rot)
    for p in hub.data.polygons: p.use_smooth = True

    # Ampoules sur la jante (enfants de rot), bulb_00 en haut, sens horaire
    for i in range(N_BULB):
        a = math.pi / 2 - i * 2 * math.pi / N_BULB
        bm = bmesh.new()
        bmesh.ops.create_uvsphere(bm, u_segments=10, v_segments=6, radius=0.045)
        ob = mesh_obj(sc, f'bulb_{i:02d}', bm, bulb_m, parent=rot)
        ob.location = (R_RIM * math.cos(a), -R_RIM_MINOR * 1.1, R_RIM * math.sin(a))
        for p in ob.data.polygons: p.use_smooth = True

    # Aiguille en haut, pointe vers le centre ; origine au pivot (haut)
    bm = bmesh.new()
    pts = [(0, -0.06, 0.0), (-0.09, -0.06, 0.04), (0.0, -0.06, -0.24), (0.09, -0.06, 0.04)]
    top = [bm.verts.new(p) for p in pts]
    bot = [bm.verts.new((p[0], p[1] + 0.06, p[2])) for p in pts]
    bm.faces.new(top[::-1]); bm.faces.new(bot)
    for k in range(4):
        bm.faces.new((top[k], top[(k + 1) % 4], bot[(k + 1) % 4], bot[k]))
    cap = bmesh.ops.create_uvsphere(bm, u_segments=12, v_segments=8, radius=0.06)
    bmesh.ops.translate(bm, verts=cap['verts'], vec=(0, -0.05, 0.02))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ptr = mesh_obj(sc, 'pointer', bm, ptr_m)
    ptr.location = (0, -0.04, 1.06)

    # Action pointer_tick : battement quand un segment passe (rotation autour de l'axe de la roue)
    ptr.animation_data_create()
    act = bpy.data.actions.get('pointer_tick')
    if act: bpy.data.actions.remove(act)
    act = bpy.data.actions.new('pointer_tick')
    ptr.animation_data.action = act
    ptr.rotation_mode = 'XYZ'
    for f, ang in ((1, 0), (3, -14), (6, 5), (8, 0)):
        ptr.rotation_euler = (0, math.radians(ang), 0)
        ptr.keyframe_insert('rotation_euler', index=1, frame=f)
    ptr.rotation_euler = (0, 0, 0)
    sc.frame_start, sc.frame_end = 1, 8
    sc.frame_set(1)
    return sc

build()
print('wheel ok')
