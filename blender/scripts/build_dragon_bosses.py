# Grands dragons ennemis (enemies.glb) : Ignar le Dragon-Roi (mode crawler) et le Wyrm du néant (Maître du donjon).
# Ils ont leur propre modèle, distinct du Dragonnet (pet_dragon, compagnon des héros) : plus massifs, regard mauvais,
# gueule entrouverte et lumineuse, cornes et crête plus grandes, ailes plus vastes.
# Le squelette est celui du dragonnet (body > head, tail, leg_*, wing_*), donc mêmes animations (anim.js, QUADRUPED).
# Usage dans Blender (dungeon_kit.blend) : exec de stylize_lib.py, build_enemies_stylized.py, build_new_monsters.py,
# build_pets_stylized.py, build_heart_bosses.py, puis de ce fichier ; build_dragons().
# Géométrie écrite à l'échelle du dragonnet puis agrandie de K (pivots compris).
import bpy, math
from mathutils import Vector, Matrix


def dragon_mats():
    ensure_mat('D_KingScale', (0.42, 0.04, 0.03), 0.5)
    ensure_mat('D_KingDark', (0.1, 0.025, 0.025), 0.55)
    ensure_mat('D_KingBelly', (0.85, 0.55, 0.22), 0.55)
    ensure_mat('D_KingHorn', (0.09, 0.075, 0.07), 0.4)
    ensure_mat('D_KingWing', (0.3, 0.035, 0.03), 0.6)
    ensure_mat('D_KingGlow', (1.0, 0.42, 0.06), 0.4, glow=3.0)
    ensure_mat('D_Fang', (0.93, 0.88, 0.76), 0.45)
    ensure_mat('D_Gold', (0.95, 0.68, 0.18), 0.3, metal=0.6)


DRAGONS = {
    # Ignar : trapu, poitrail énorme, couronne d'or et couronne de cornes, braises dans la gueule et le poitrail
    'enemy_dragon_roi': dict(
        x=88.0, K=1.5, S='D_KingScale', D='D_KingDark', B='D_KingBelly', H='D_KingHorn', W='D_KingWing', G='D_KingGlow',
        T='D_Fang', head_s=1.12, neck=(0, -0.36, 0.25), wing_S=1.4, tail_len=1.0, crown=True, leg_th=1.35, eye='D_KingGlow'),
    # Wyrm : plus long et plus haut sur pattes, cou et queue serpentins, cristaux du néant sur le dos, veines violettes
    'enemy_wyrm': dict(
        x=82.0, K=1.4, S='C_WyrmScale', D='C_WyrmDark', B='C_WyrmBelly', H='C_WyrmDark', W='C_WyrmMembrane', G='C_WyrmGlow',
        T='C_Bone', head_s=1.0, neck=(0, -0.44, 0.33), wing_S=1.55, tail_len=1.3, crown=False, leg_th=1.15, eye='C_WyrmGlow'),
}


def grow(m, K):
    for v in m.bm.verts:
        v.co *= K


def evil_eye(m, c, r, glow, brow, s):
    """Œil en amande lumineux, pupille fendue, arcade lourde inclinée vers le museau (regard mauvais)."""
    c = Vector(c)
    m.blob(glow, c, (r * 1.05, r * 0.7, r * 0.55), rot=roty(-s * 18), u=10, v=6)
    m.blob('C_Void', c + Vector((s * r * 0.25, -r * 0.55, 0)), (r * 0.12, r * 0.2, r * 0.48), u=6, v=4)
    m.blob(brow, c + Vector((s * r * 0.1, -r * 0.05, r * 0.5)), (r * 1.55, r * 1.2, r * 0.6), rot=roty(-s * 30) @ rotx(-10), u=10, v=5,
           deform=lambda q: Vector((q.x, q.y, max(q.z, -0.15 * r))))
    m.blob(brow, c + Vector((s * r * 0.2, -r * 0.1, -r * 0.62)), (r * 1.25, r * 0.95, r * 0.4), rot=roty(-s * 8), u=10, v=5)  # paupière basse


def big_leg(m, g, k, S, D, C, th):
    """Patte massive : cuisse ou épaule musclée, avant-bras épais, pied large à 3 griffes et ergot."""
    back = k[4] == 'B'
    if back:
        m.blob(S, (0, 0.012, -0.05), (0.07 * th, 0.095 * th, 0.11 * th), u=14, v=10)
        ctrl = [(0, 0.0, -0.06, 0.055 * th), (0, -0.045, -0.17, 0.045 * th), (0, 0.05, g * 0.74, 0.034 * th), (0, 0.02, g + 0.045, 0.032 * th)]
    else:
        m.blob(S, (0, 0.0, -0.05), (0.055 * th, 0.065 * th, 0.1 * th), u=14, v=10)
        ctrl = [(0, 0.0, -0.05, 0.05 * th), (0, 0.035, -0.17, 0.042 * th), (0, -0.005, g * 0.75, 0.033 * th), (0, -0.015, g + 0.045, 0.032 * th)]
    m.curve(ctrl, S, n=12, segs=10)
    mid = Vector(ctrl[2][:3])
    m.cone(C, mid + Vector((0, 0.025 if back else 0.03, 0.04)), mid + Vector((0, 0.075, 0.07)), 0.013 * th, segs=5)  # ergot
    fy = ctrl[-1][1]
    m.blob(D, (0, fy - 0.025, g + 0.024), (0.044 * th, 0.058 * th, 0.026), u=12, v=8)
    for a in (-26, 0, 26):
        dx, dy = math.sin(math.radians(a)), -math.cos(math.radians(a))
        b = Vector((dx * 0.03 * th, fy - 0.035 + dy * 0.04 * th, g + 0.018))
        m.blob(D, b, (0.016 * th, 0.026 * th, 0.016), rot=rotz(a), u=6, v=4)
        tip = b + Vector((dx * 0.026, dy * 0.026, 0.002))
        m.cone(C, tip, tip + Vector((dx * 0.04, dy * 0.04, -0.017)), 0.011 * th, segs=5, bend=(0, 0, 0.006))
    m.cone(C, (0, fy + 0.025, g + 0.024), (0, fy + 0.06, g + 0.004), 0.009, segs=5)


def great_dragon(name, P):
    K = P['K']
    S, D, B, H, W, G, T = (P[k] for k in 'SDBHWGT')
    hx, hy, hz = P['neck']
    over = {
        'body': (0, 0, 0.45), 'head': (hx, hy, hz), 'tail': (0, 0.3, 0.02),
        'leg_FL': (0.12, -0.2, -0.06), 'leg_FR': (-0.12, -0.2, -0.06), 'leg_BL': (0.125, 0.18, -0.03), 'leg_BR': (-0.125, 0.18, -0.03),
        'wing_L': (0.1, -0.12, 0.13), 'wing_R': (-0.1, -0.12, 0.13)}
    over = {k: tuple(c * K for c in v) for k, v in over.items()}
    rig = clone_rig('pet_dragon', name, P['x'], K, over=over)
    to_enemies(rig)
    king = P['crown']

    # ---------------- corps : poitrail massif, épaules et hanches saillantes, plaques ventrales, crête
    m = Mesh()
    m.blob(S, (0, 0.04, 0.0), (0.155, 0.3, 0.14), u=18, v=12)
    m.blob(S, (0, -0.17, 0.045), (0.17, 0.17, 0.17), u=18, v=12)  # poitrail
    for s in (1, -1):
        m.blob(S, (s * 0.1, -0.15, 0.1), (0.08, 0.1, 0.075), u=12, v=8)  # épaules (portent les ailes)
        m.blob(S, (s * 0.105, 0.17, 0.0), (0.072, 0.11, 0.115), u=12, v=8)  # cuisses

    def under(y):
        z1 = -0.14 * math.sqrt(max(0.0, 1 - ((y - 0.04) / 0.3) ** 2))
        z2 = 0.045 - 0.17 * math.sqrt(max(0.0, 1 - ((y + 0.17) / 0.17) ** 2))
        return min(z1, z2)

    def over_z(y):
        z1 = 0.14 * math.sqrt(max(0.0, 1 - ((y - 0.04) / 0.3) ** 2))
        z2 = 0.045 + 0.17 * math.sqrt(max(0.0, 1 - ((y + 0.17) / 0.17) ** 2))
        return max(z1, z2)
    for i in range(9):  # plaques ventrales qui épousent le ventre
        y = -0.29 + i * 0.062
        w = 0.105 * (1 - 0.35 * max(0, (y - 0.05) / 0.3))
        m.blob(B, (0, y, under(y) + 0.016), (w, 0.034, 0.02), u=10, v=6,
               deform=lambda c, w=w: Vector((c.x, c.y, c.z + 0.06 * (c.x / w) ** 2)))
    for i in range(8):  # crête dorsale (lames sombres ; cristaux lumineux un sur deux pour le Wyrm)
        y = -0.27 + i * 0.075
        h = 0.06 + 0.05 * (1 - ((y + 0.02) / 0.3) ** 2)
        z = over_z(y) - 0.015
        if not king and i % 2:
            m.crystal(G, (0, y, z - 0.01), (0, y + 0.03, z + h * 1.05), 0.022, sides=5)
        else:
            blade(m, (0, y, z), (0, y + 0.035, z + h), 0.032, 0.012, H, sweep=0.3, u=6, v=4)
    if king:  # braises entre les écailles du poitrail
        for i, (x, z) in enumerate([(0.0, 0.02), (0.06, -0.03), (-0.06, -0.03), (0.03, 0.09), (-0.03, 0.09), (0.0, -0.08)]):
            m.blob(G, (x, -0.33 + abs(x) * 0.4, z), (0.03, 0.012, 0.008), rot=rotx(80) @ rotz(30 if x > 0 else -30), u=8, v=4)
    else:  # veines du néant sur les flancs
        for s in (1, -1):
            m.curve([(s * 0.15, -0.26, 0.05, 0.01), (s * 0.155, -0.1, -0.02, 0.009), (s * 0.15, 0.06, 0.03, 0.008), (s * 0.12, 0.24, -0.03, 0.005)], G, n=12, segs=6)
            m.curve([(s * 0.12, -0.05, 0.08, 0.007), (s * 0.13, 0.08, 0.1, 0.006), (s * 0.1, 0.2, 0.08, 0.004)], G, n=8, segs=5)
    grow(m, K)
    put(rig, 'body', m)

    # ---------------- tête + cou
    hs = P['head_s']
    m = Mesh()
    base = Vector((0, -0.08, 0.02)) - Vector((hx, hy, hz))  # naissance du cou, dans le poitrail
    mid1 = base * 0.62 + Vector((0, 0.0, 0.05))
    mid2 = base * 0.3 + Vector((0, 0.0, 0.03))
    neck = [(*base, 0.11), (*mid1, 0.09), (*mid2, 0.078), (0, 0.015, 0.0, 0.074 * hs)]
    m.curve(neck, S, n=14, segs=14)
    pts, rad = spline(neck, 7)
    scale_strip(m, pts, rad, B, lambda d: Vector((0, -d.z, d.y)) if d.y < 0 else Vector((0, d.z, -d.y)))
    for i in range(1, len(pts) - 1):
        d = (pts[i + 1] - pts[i - 1]).normalized()
        up = Vector((0, d.z, -d.y)) if d.y < 0 else Vector((0, -d.z, d.y))
        b = pts[i] + up * rad[i] * 0.85
        if not king and i % 2 == 0:
            m.crystal(G, b, b + up * 0.05 + Vector((0, 0.02, 0)), 0.016, sides=5)
        else:
            blade(m, b, b + up * (0.04 + 0.005 * i) + Vector((0, 0.025, 0)), 0.024, 0.01, H, sweep=0.25, u=6, v=4)
    h = m  # la tête elle-même, agrandie de hs autour de son pivot (sommets créés après n0)
    n0 = len(m.bm.verts)
    h.blob(S, (0, -0.035, 0.045), (0.095, 0.1, 0.085), u=18, v=12)  # crâne
    h.blob(S, (0, -0.18, 0.03), (0.066, 0.125, 0.05), u=16, v=10,
           deform=lambda c: Vector((c.x * (1 - 0.25 * max(0, -c.y / 0.125)), c.y, c.z + 0.012 * max(0, -c.y / 0.125) * (c.z > 0))))
    h.blob(D, (0, -0.2, 0.06), (0.04, 0.1, 0.018), u=12, v=6)  # arête du museau
    jaw = rotx(12)
    h.blob(S, (0, -0.14, -0.05), (0.06, 0.115, 0.028), rot=jaw, u=14, v=8,
           deform=lambda c: Vector((c.x * (1 - 0.3 * max(0, -c.y / 0.115)), c.y, c.z)))  # mâchoire entrouverte
    h.blob(B, (0, -0.13, -0.07), (0.045, 0.09, 0.014), rot=jaw, u=12, v=6)  # menton
    h.blob(G, (0, -0.15, -0.02), (0.05, 0.11, 0.016), rot=rotx(6), u=12, v=6)  # gueule ardente
    for s in (1, -1):
        h.blob(D, (s * 0.024, -0.285, 0.055), (0.012, 0.01, 0.008), u=6, v=4)  # naseaux
        evil_eye(h, (s * 0.058, -0.095, 0.078), 0.026, P['eye'], S, s)
        for t in range(4):  # crocs du haut
            y = -0.27 + t * 0.045
            L = 0.04 if t == 0 else 0.026
            h.cone(T, (s * (0.035 + t * 0.006), y, -0.005), (s * (0.035 + t * 0.006), y + 0.004, -0.005 - L), 0.008, segs=5)
        for t in range(3):  # crocs du bas
            y = -0.22 + t * 0.05
            h.cone(T, (s * (0.034 + t * 0.006), y, -0.045 + t * 0.006), (s * (0.034 + t * 0.006), y, -0.02 + t * 0.006), 0.007, segs=5)
        # grandes cornes qui balaient vers l'arrière
        horn = [(s * 0.05, 0.0, 0.1, 0.03), (s * 0.08, 0.08, 0.15, 0.024), (s * 0.1, 0.18, 0.17, 0.014), (s * 0.1, 0.27, 0.13, 0.003)]
        if not king:
            horn = [(s * 0.05, 0.0, 0.1, 0.028), (s * 0.075, 0.1, 0.13, 0.021), (s * 0.085, 0.22, 0.12, 0.013), (s * 0.08, 0.33, 0.07, 0.003)]
        h.curve(horn, H, n=14, segs=9)
        hp, hr = spline(horn, 6)
        for j in (1, 2, 3):
            q = (hp[j + 1] - hp[j - 1]).normalized()
            h.torus(D if king else G, hp[j], hr[j] * 0.98, hr[j] * 0.13, segs=10, minor=4, rot=frame(q, (1, 0, 0)))
        # cornes secondaires (couronne de cornes chez Ignar, éventail chez le Wyrm)
        for k, (a, b2, ln) in enumerate([(0.085, 0.015, 0.1), (0.09, -0.02, 0.085), (0.075, -0.06, 0.07)]):
            root = Vector((s * a, 0.03 + k * 0.01, 0.06 - k * 0.035))
            tip = root + Vector((s * ln * 0.7, ln, b2 + 0.02))
            h.cone(H, root, tip, 0.016 - k * 0.002, segs=6, bend=(s * 0.01, 0, 0.012))
        # frange des joues
        jw = Vector((s * 0.07, -0.04, -0.02))
        for e in (Vector((s * 0.14, 0.03, 0.02)), Vector((s * 0.15, 0.04, -0.04)), Vector((s * 0.12, 0.02, -0.09))):
            blade(h, jw, e, 0.016, 0.008, H, side=(0, 0, 1), sweep=0.15, u=6, v=4)
    if king:  # couronne d'or : cercle sur le front, pointes, rubis ardent
        h.torus('D_Gold', (0, -0.035, 0.105), 0.07, 0.011, sy=1.05, segs=20, minor=6, rot=rotx(-12))
        for i in range(7):
            a = -1.25 + i * (2.5 / 6)
            b = Vector((math.sin(a) * 0.07, -0.035 - math.cos(a) * 0.07 * 1.05 + 0.0, 0.11 - math.cos(a) * 0.012))
            ln = 0.05 + 0.03 * (1 - abs(i - 3) / 3)
            h.cone('D_Gold', b, b + Vector((math.sin(a) * 0.012, 0.012, ln)), 0.012, segs=5)
        h.crystal(G, (0, -0.105, 0.1), (0, -0.12, 0.14), 0.016, sides=6)
    else:  # cristal du néant au front, piquants sous la mâchoire
        h.crystal(G, (0, -0.07, 0.11), (0, -0.04, 0.17), 0.02, sides=5)
        for i in range(4):
            y = -0.17 + i * 0.045
            h.cone(H, (0, y, -0.075 + i * 0.006), (0, y + 0.03, -0.12 + i * 0.008), 0.012, segs=5)
    m.bm.verts.ensure_lookup_table()
    for v in m.bm.verts[n0:]:
        v.co *= hs
    grow(m, K)
    put(rig, 'head', m)

    # ---------------- pattes
    for k in ('leg_FL', 'leg_FR', 'leg_BL', 'leg_BR'):
        m = Mesh()
        big_leg(m, rig.ground(k) / K, k, S, D, H, P['leg_th'])
        grow(m, K)
        put(rig, k, m)

    # ---------------- queue
    tl = P['tail_len']
    m = Mesh()
    if king:
        ctrl = [(0, -0.05, 0.01, 0.1), (0.0, 0.13, -0.07, 0.078), (0.06, 0.33, -0.16, 0.055), (0.15, 0.5, -0.21, 0.035), (0.22, 0.63, -0.21, 0.02), (0.25, 0.7, -0.19, 0.01)]
    else:
        ctrl = [(0, -0.05, 0.01, 0.095), (0.0, 0.16, -0.08, 0.07), (0.1, 0.38, -0.17, 0.05), (0.26, 0.56, -0.22, 0.034), (0.36, 0.74, -0.19, 0.022), (0.3, 0.88, -0.12, 0.012), (0.2, 0.93, -0.06, 0.006)]
    ctrl = [(x * tl, y * tl, z, r) for x, y, z, r in ctrl]
    m.curve(ctrl, S, n=28, segs=11)
    pts, rad = spline(ctrl, 12)
    scale_strip(m, pts[1:], rad[1:], B, lambda d: (lambda v: v if v.z < 0 else -v)(d.cross(Vector((1, 0, 0))).normalized()), w=0.55)
    for i in range(1, len(pts) - 1):
        d = (pts[i + 1] - pts[i - 1]).normalized()
        up = (lambda v: v if v.z > 0 else -v)(d.cross(Vector((1, 0, 0))).normalized())
        b = pts[i] + up * rad[i] * 0.8
        if not king and i % 3 == 1:
            m.crystal(G, b, b + up * (rad[i] * 0.7 + 0.02) + d * 0.015, rad[i] * 0.3 + 0.006, sides=5)
        else:
            blade(m, b, b + up * (rad[i] * 0.6 + 0.02) + d * 0.02, rad[i] * 0.34 + 0.007, rad[i] * 0.14 + 0.003, H, sweep=0.2, u=6, v=4)
    tip = pts[-1]
    d = (pts[-1] - pts[-2]).normalized()
    if king:
        side = Vector((0, 0, 1))
        side = (side - d * side.dot(d)).normalized()

        def spade(c):
            t = min(1.0, max(0.0, (c.y / 0.12 + 1) / 2))
            k = 1.9 * (1 - t) ** 0.85 * t ** 0.45
            return Vector((c.x * k, c.y, c.z * (0.4 + 0.6 * k)))
        m.blob(H, tip + d * 0.07, (0.08, 0.12, 0.016), rot=Matrix((d.cross(side).normalized(), d, side)).transposed(), u=14, v=8, deform=spade)
    else:
        m.crystal(G, tip, tip + d * 0.12 + Vector((0, 0, 0.03)), 0.04, sides=5)
        for a in (-1, 1):
            m.crystal(G, tip - d * 0.01, tip + d * 0.06 + Vector((a * 0.05, 0, 0.04)), 0.02, sides=5)
    grow(m, K)
    put(rig, 'tail', m)

    # ---------------- ailes
    for side_ in ('wing_L', 'wing_R'):
        m = Mesh()
        dragon_wing(m, 1 if side_.endswith('L') else -1, bone=S, skin=W, claw=H, S=P['wing_S'], attach=(0.02, 0.3 / P['wing_S'] * 1.0, -0.1))
        grow(m, K)
        put(rig, side_, m)
    lighten(rig, P.get('lod', 0.62))
    return rig


def lighten(rig, ratio):
    """Allège chaque pièce (Decimate « collapse ») : le mobile dessine ~100k triangles pour toute la scène."""
    for o in rig.o.values():
        mod = o.modifiers.new('lod', 'DECIMATE')
        mod.decimate_type = 'COLLAPSE'
        mod.ratio = ratio
        mod.use_collapse_triangulate = True
        with bpy.context.temp_override(object=o, active_object=o, selected_objects=[o]):
            bpy.ops.object.modifier_apply(modifier=mod.name)


def build_dragons(ids=None):
    mats()
    boss_mats()
    dragon_mats()
    for n in ids or list(DRAGONS):
        great_dragon(n, DRAGONS[n])
        print('dragon :', n)
