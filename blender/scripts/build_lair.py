# Pièces du mode « Maître du donjon » -> public/models/lair.glb
# Cœur du donjon, pièges, brasero, échelle, porte de surface, tas d'or.
# Chaque pièce est un objet racine (vide) à l'origine, pieds à z = 0, face vers -Y (= +Z dans three.js).
# Lancer dans Blender : exec(open(r"D:/.../blender/scripts/build_lair.py").read())
import bpy, bmesh, math, random
random.seed(7)
OUT = r"D:\1-Roguelitednd\.claude\worktrees\refonte-mage\public\models\lair.glb"
BLEND = r"D:\1-Roguelitednd\.claude\worktrees\refonte-mage\blender\lair.blend"

for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)
for m in list(bpy.data.meshes):
    bpy.data.meshes.remove(m)
sc = bpy.context.scene
vl = bpy.context.view_layer


def M(name, color, rough=0.8, metal=0.0, emit=None, strength=0.0):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if emit:
        b.inputs['Emission Color'].default_value = (*emit, 1)
        b.inputs['Emission Strength'].default_value = strength
    return m


STONE = M('L_Stone', (0.32, 0.30, 0.29))
DARK = M('L_DarkStone', (0.14, 0.13, 0.13))
IRON = M('L_Iron', (0.18, 0.18, 0.2), 0.45, 0.8)
RUST = M('L_Rust', (0.35, 0.16, 0.08), 0.7, 0.4)
WOOD = M('L_Wood', (0.33, 0.2, 0.1))
ROPE = M('L_Rope', (0.55, 0.45, 0.28), 0.95)
HEART = M('L_HeartGlow', (0.8, 0.05, 0.1), 0.2, 0, (1.0, 0.08, 0.15), 6)
EMBER = M('L_Ember', (1.0, 0.4, 0.05), 0.5, 0, (1.0, 0.35, 0.05), 5)
GAS = M('L_GasGlow', (0.3, 0.9, 0.2), 0.5, 0, (0.35, 1.0, 0.2), 4)
RUNE = M('L_RuneBlue', (0.2, 0.5, 1.0), 0.4, 0, (0.25, 0.55, 1.0), 6)
BONE = M('L_Bone', (0.85, 0.8, 0.68))
GOLD = M('L_Gold', (0.9, 0.65, 0.2), 0.35, 0.9)
VENOM = M('L_Venom', (0.35, 0.85, 0.15), 0.3, 0, (0.4, 1.0, 0.15), 3)
ICE = M('L_Ice', (0.65, 0.88, 1.0), 0.15, 0, (0.45, 0.8, 1.0), 2)
COAL = M('L_Coal', (0.08, 0.06, 0.05), 0.9)
WEB = M('L_Web', (0.85, 0.85, 0.88), 0.9)
EGG = M('L_EggPale', (0.86, 0.82, 0.72), 0.5)
QUEEN = M('L_QueenMark', (0.62, 0.18, 0.95), 0.4, 0, (0.62, 0.18, 0.95), 2)
HIDE = M('L_BehemothHide', (0.38, 0.24, 0.17), 0.8)
WYRM = M('L_WyrmScale', (0.17, 0.08, 0.26), 0.5)
VOIDG = M('L_VoidGlow', (0.62, 0.28, 1.0), 0.3, 0, (0.62, 0.28, 1.0), 4)


def part(name, fn, mat, parent=None, loc=(0, 0, 0), rot=(0, 0, 0), scale=None):
    fn()
    o = vl.objects.active
    o.name = name
    o.data.name = name
    o.data.materials.clear()
    o.data.materials.append(mat)
    o.location = loc
    o.rotation_euler = rot
    if scale:
        o.scale = scale
    if parent:
        o.parent = parent
    for p in o.data.polygons:
        p.use_smooth = False
    return o


def empty(name, parent=None, loc=(0, 0, 0)):
    e = bpy.data.objects.new(name, None)
    sc.collection.objects.link(e)
    e.location = loc
    if parent:
        e.parent = parent
    return e


cube = lambda: bpy.ops.mesh.primitive_cube_add(size=1)

# ---------- Cœur du donjon ----------
root = empty('dm_heart')
part('dm_heart_base', lambda: bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=0.85, depth=0.35), DARK, root, (0, 0, 0.175))
part('dm_heart_ped', lambda: bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=0.5, depth=0.6), STONE, root, (0, 0, 0.65))
part('dm_heart_top', lambda: bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=0.7, depth=0.15), DARK, root, (0, 0, 1.0))
for k in range(4):
    a = k * math.pi / 2 + math.pi / 4
    part(f'dm_heart_claw{k}', lambda: bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=0.09, radius2=0.02, depth=0.9), IRON, root,
         (math.cos(a) * 0.5, math.sin(a) * 0.5, 1.4), (-math.sin(a) * 0.45, math.cos(a) * 0.45, 0))
core = empty('dm_heart_core', root, (0, 0, 1.8))
part('dm_heart_crystal', lambda: bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=0.5), HEART, core, scale=(0.75, 0.75, 1.15))
for k in range(3):
    a = k * 2 * math.pi / 3
    part(f'dm_heart_shard{k}', lambda: bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=0.1, depth=0.35), HEART, core, (math.cos(a) * 1.0, math.sin(a) * 1.0, 0.25 * (k - 1)))

# ---------- Fosse à pics (les pointes sont dans trap_spikes_pins, animées en jeu) ----------
root = empty('trap_spikes')
part('trap_spikes_plate', cube, IRON, root, (0, 0, 0.03), scale=(1.3, 1.1, 0.06))
pins = empty('trap_spikes_pins', root)
for i in range(4):
    for j in range(3):
        part(f'trap_spike_{i}{j}', lambda: bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=0.08, depth=0.55), RUST, pins, (-0.45 + i * 0.3, -0.3 + j * 0.3, 0.3))

# ---------- Filet ----------
root = empty('trap_net')
n = part('trap_net_dome', lambda: bpy.ops.mesh.primitive_uv_sphere_add(segments=10, ring_count=6, radius=0.95), ROPE, root, scale=(1, 1, 0.7))
bm = bmesh.new(); bm.from_mesh(n.data)
bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < -0.05], context='VERTS')
bm.to_mesh(n.data); bm.free()
w = n.modifiers.new('w', 'WIREFRAME'); w.thickness = 0.04
for k in range(6):
    a = k * math.pi / 3
    part(f'trap_net_weight{k}', lambda: bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=0.08), IRON, root, (math.cos(a) * 0.95, math.sin(a) * 0.95, 0.05))

# ---------- Jet de flammes ----------
root = empty('trap_flame')
part('trap_flame_grate', cube, IRON, root, (0, 0, 0.05), scale=(1.1, 0.8, 0.1))
part('trap_flame_glow', cube, EMBER, root, (0, 0, 0.08), scale=(0.9, 0.6, 0.06))
for i in range(4):
    part(f'trap_flame_bar{i}', cube, IRON, root, (-0.36 + i * 0.24, 0, 0.12), scale=(0.05, 0.8, 0.05))
for i, x in enumerate((-0.6, 0.6)):
    part(f'trap_flame_nozzle{i}', lambda: bpy.ops.mesh.primitive_cylinder_add(vertices=6, radius=0.09, depth=0.35), RUST, root, (x, 0, 0.18))

# ---------- Rocher roulant ----------
root = empty('trap_boulder')
b = part('trap_boulder_rock', lambda: bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=0.75), STONE, root, (0, 0, 0.75))
for v in b.data.vertices:
    v.co *= 0.85 + random.random() * 0.25
part('trap_boulder_rubble', lambda: bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=0.18), DARK, root, (0.8, 0.3, 0.1))

# ---------- Gaz toxique ----------
root = empty('trap_gas')
part('trap_gas_grate', lambda: bpy.ops.mesh.primitive_cylinder_add(vertices=10, radius=0.6, depth=0.1), IRON, root, (0, 0, 0.05))
part('trap_gas_glow', lambda: bpy.ops.mesh.primitive_cylinder_add(vertices=10, radius=0.45, depth=0.04), GAS, root, (0, 0, 0.1))
for i, x in enumerate((-0.75, 0.75)):
    part(f'trap_gas_pipe{i}', lambda: bpy.ops.mesh.primitive_cylinder_add(vertices=6, radius=0.08, depth=1.1), RUST, root, (x, 0.2, 0.55))
    part(f'trap_gas_valve{i}', lambda: bpy.ops.mesh.primitive_torus_add(major_radius=0.13, minor_radius=0.03), IRON, root, (x, 0.2, 0.75), (math.pi / 2, 0, 0))

# ---------- Glyphe de mana ----------
root = empty('trap_glyph')
part('trap_glyph_ring', lambda: bpy.ops.mesh.primitive_torus_add(major_radius=0.8, minor_radius=0.04, major_segments=24, minor_segments=4), RUNE, root, (0, 0, 0.03))
part('trap_glyph_ring2', lambda: bpy.ops.mesh.primitive_torus_add(major_radius=0.5, minor_radius=0.03, major_segments=6, minor_segments=4), RUNE, root, (0, 0, 0.03))
for k in range(6):
    a = k * math.pi / 3
    part(f'trap_glyph_spoke{k}', cube, RUNE, root, (math.cos(a) * 0.65, math.sin(a) * 0.65, 0.03), (0, 0, a), (0.3, 0.05, 0.03))

# ---------- Herse à aiguilles (poison) ----------
root = empty('trap_needles')
part('trap_needles_plate', cube, IRON, root, (0, 0, 0.03), scale=(1.2, 1.0, 0.06))
part('trap_needles_pool', cube, VENOM, root, (0, 0, 0.065), scale=(1.0, 0.8, 0.02))
pins = empty('trap_needles_pins', root)
for i in range(6):
    for j in range(5):
        x, y = -0.42 + i * 0.17, -0.32 + j * 0.16
        part(f'trap_needle_{i}{j}', lambda: bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=0.035, depth=0.42), IRON, pins, (x, y, 0.24))
        if (i + j) % 2 == 0:
            part(f'trap_needle_tip{i}{j}', lambda: bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=0.035), VENOM, pins, (x, y, 0.38))
for i, x in enumerate((-0.68, 0.68)):
    part(f'trap_needles_vial{i}', lambda: bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=0.1, depth=0.32), VENOM, root, (x, 0.25, 0.16))
    part(f'trap_needles_cork{i}', lambda: bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=0.07, depth=0.08), WOOD, root, (x, 0.25, 0.36))

# ---------- Piège de givre (gel) ----------
root = empty('trap_frost')
part('trap_frost_plate', lambda: bpy.ops.mesh.primitive_cylinder_add(vertices=10, radius=0.75, depth=0.08), DARK, root, (0, 0, 0.04))
part('trap_frost_ring', lambda: bpy.ops.mesh.primitive_torus_add(major_radius=0.62, minor_radius=0.035, major_segments=20, minor_segments=4), ICE, root, (0, 0, 0.09))
shards = empty('trap_frost_shards', root)
for k in range(9):
    a = k * 2.4
    r = 0.12 + (k % 3) * 0.16
    h = 0.75 - (k % 3) * 0.18
    part(f'trap_frost_shard{k}', lambda: bpy.ops.mesh.primitive_cone_add(vertices=5, radius1=0.09 + 0.03 * (k % 2), depth=h), ICE, shards,
         (math.cos(a) * r, math.sin(a) * r, h / 2), (math.sin(a) * 0.25, -math.cos(a) * 0.25, a))
part('trap_frost_core', lambda: bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=0.14), ICE, shards, (0, 0, 0.95))

# ---------- Lit de braises (brûlure) ----------
root = empty('trap_embers')
part('trap_embers_rim', lambda: bpy.ops.mesh.primitive_torus_add(major_radius=0.65, minor_radius=0.12, major_segments=12, minor_segments=5), DARK, root, (0, 0, 0.1), scale=(1.15, 0.9, 0.9))
part('trap_embers_bed', lambda: bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.62, depth=0.08), EMBER, root, (0, 0, 0.06), scale=(1.15, 0.9, 1))
for k in range(11):
    part(f'trap_embers_coal{k}', lambda: bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=0.09 + random.random() * 0.06), COAL if k % 3 else EMBER, root,
         (random.uniform(-0.55, 0.55), random.uniform(-0.38, 0.38), 0.12), scale=(1, 1, 0.6))

# ---------- Œufs de boss (la coquille « *_shell » tremble en jeu) ----------
root = empty('egg_spider')
part('egg_spider_web', lambda: bpy.ops.mesh.primitive_torus_add(major_radius=0.55, minor_radius=0.06, major_segments=14, minor_segments=4), WEB, root, (0, 0, 0.06), scale=(1, 0.85, 1))
for k, (x, y, s) in enumerate([(0.38, 0.12, 0.55), (-0.36, 0.18, 0.5), (0.05, 0.4, 0.45)]):
    part(f'egg_spider_small{k}', lambda: bpy.ops.mesh.primitive_uv_sphere_add(segments=10, ring_count=8, radius=0.3), EGG, root, (x, y, 0.3 * s * 1.25), scale=(s, s, s * 1.25))
shell = empty('egg_spider_shell', root)
part('egg_spider_egg', lambda: bpy.ops.mesh.primitive_uv_sphere_add(segments=14, ring_count=10, radius=0.42), EGG, shell, (0, 0, 0.55), scale=(1, 1, 1.3))
for k in range(6):
    a = k * 1.05
    part(f'egg_spider_spot{k}', lambda: bpy.ops.mesh.primitive_uv_sphere_add(segments=8, ring_count=5, radius=0.07), QUEEN, shell,
         (math.cos(a) * 0.39, math.sin(a) * 0.39, 0.45 + (k % 3) * 0.17), scale=(1, 1, 0.5), rot=(0, math.pi / 2, a))
for k in range(5):
    a = k * 1.25
    part(f'egg_spider_strand{k}', cube, WEB, root, (math.cos(a) * 0.32, math.sin(a) * 0.32, 0.55), (math.sin(a) * 0.5, -math.cos(a) * 0.5, 0), (0.025, 0.025, 1.0))

root = empty('egg_behemoth')
for k in range(7):
    a = k * 0.9
    part(f'egg_behemoth_rubble{k}', lambda: bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=0.16 + random.random() * 0.1), DARK, root, (math.cos(a) * 0.55, math.sin(a) * 0.45, 0.1))
shell = empty('egg_behemoth_shell', root)
e = part('egg_behemoth_egg', lambda: bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=0.5), HIDE, shell, (0, 0, 0.62), scale=(1, 1, 1.25))
for v in e.data.vertices:
    v.co *= 0.94 + random.random() * 0.1
for k in range(5):
    a = k * 1.3
    part(f'egg_behemoth_crack{k}', cube, EMBER, shell, (math.cos(a) * 0.48, math.sin(a) * 0.48, 0.45 + (k % 3) * 0.2), (0.4 * (k % 2 - 0.5), 0, a + math.pi / 2), (0.05, 0.04, 0.42))
for k in range(4):
    a = k * math.pi / 2 + 0.4
    part(f'egg_behemoth_plate{k}', lambda: bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=0.2), STONE, shell, (math.cos(a) * 0.45, math.sin(a) * 0.45, 0.85), scale=(1, 1, 0.45), rot=(0, 0.9, a))

root = empty('egg_wyrm')
part('egg_wyrm_ring', lambda: bpy.ops.mesh.primitive_torus_add(major_radius=0.6, minor_radius=0.04, major_segments=24, minor_segments=4), VOIDG, root, (0, 0, 0.03))
part('egg_wyrm_base', lambda: bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=0.45, depth=0.16), DARK, root, (0, 0, 0.08))
shell = empty('egg_wyrm_shell', root)
part('egg_wyrm_egg', lambda: bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=10, radius=0.4), WYRM, shell, (0, 0, 0.7), scale=(1, 1, 1.45))
for k in range(8):
    a = k * math.pi / 4
    z = 0.5 + (k % 2) * 0.35
    part(f'egg_wyrm_spike{k}', lambda: bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=0.07, depth=0.26), BONE, shell,
         (math.cos(a) * 0.38, math.sin(a) * 0.38, z), (math.sin(a) * -1.3, math.cos(a) * 1.3, 0))
    part(f'egg_wyrm_vein{k}', cube, VOIDG, shell, (math.cos(a + 0.4) * 0.39, math.sin(a + 0.4) * 0.39, 0.72), (0, 0, a + 0.4 + math.pi / 2), (0.03, 0.03, 0.75))

# ---------- Brasero ----------
root = empty('obj_brazier')
for k in range(3):
    a = k * 2 * math.pi / 3
    part(f'obj_brazier_leg{k}', lambda: bpy.ops.mesh.primitive_cylinder_add(vertices=5, radius=0.05, depth=1.0), IRON, root,
         (math.cos(a) * 0.28, math.sin(a) * 0.28, 0.45), (math.sin(a) * 0.25, -math.cos(a) * 0.25, 0))
part('obj_brazier_bowl', lambda: bpy.ops.mesh.primitive_cone_add(vertices=8, radius1=0.25, radius2=0.5, depth=0.35), IRON, root, (0, 0, 1.05))
part('obj_brazier_coals', lambda: bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=0.42), EMBER, root, (0, 0, 1.18), scale=(1, 1, 0.35))

# ---------- Échelle (puits entre deux étages) ----------
root = empty('lair_ladder')
for i, x in enumerate((-0.35, 0.35)):
    part(f'lair_ladder_rail{i}', cube, WOOD, root, (x, 0, 2.25), scale=(0.1, 0.1, 4.5))
for i in range(11):
    part(f'lair_ladder_rung{i}', cube, WOOD, root, (0, 0, 0.25 + i * 0.4), scale=(0.75, 0.07, 0.07))

# ---------- Porte du donjon (surface) ----------
root = empty('lair_gate')
for i, x in enumerate((-1.6, 1.6)):
    part(f'lair_gate_post{i}', cube, STONE, root, (x, 0, 1.6), scale=(0.7, 0.8, 3.2))
part('lair_gate_arch', cube, STONE, root, (0, 0, 3.5), scale=(4.0, 0.9, 0.8))
part('lair_gate_skull', lambda: bpy.ops.mesh.primitive_uv_sphere_add(segments=8, ring_count=6, radius=0.42), BONE, root, (0, -0.5, 3.5))
for i, x in enumerate((-0.15, 0.15)):
    part(f'lair_gate_eye{i}', lambda: bpy.ops.mesh.primitive_uv_sphere_add(segments=6, ring_count=4, radius=0.09), HEART, root, (x, -0.85, 3.55))
for k in range(5):
    part(f'lair_gate_rubble{k}', lambda: bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=0.2 + random.random() * 0.15), DARK, root, (-2.3 + random.random() * 4.6, -0.6, 0.12))

# ---------- Tas d'or ----------
root = empty('lair_gold')
part('lair_gold_pile', lambda: bpy.ops.mesh.primitive_uv_sphere_add(segments=8, ring_count=5, radius=0.4), GOLD, root, scale=(1.2, 0.9, 0.5))
for k in range(14):
    part(f'lair_gold_c{k}', lambda: bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=0.13, depth=0.04), GOLD, root,
         (random.uniform(-0.6, 0.6), random.uniform(-0.4, 0.4), 0.02 + 0.05 * (k % 4)))

# modificateurs appliqués
for o in bpy.data.objects:
    if o.type == 'MESH' and o.modifiers:
        vl.objects.active = o
        for md in list(o.modifiers):
            bpy.ops.object.modifier_apply(modifier=md.name)

# disposition pour l'aperçu dans Blender (à l'export, chaque pièce est replacée à l'origine par le jeu)
roots = sorted([o for o in bpy.data.objects if o.parent is None], key=lambda o: o.name)
for i, r in enumerate(roots):
    r.location.x = (i % 5) * 3.5
    r.location.y = (i // 5) * 4
bpy.ops.wm.save_as_mainfile(filepath=BLEND)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_apply=True, export_yup=True)
print('exporté', [r.name for r in roots])
