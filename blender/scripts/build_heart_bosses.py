# Boss gardiens de la salle du Cœur (Maître du donjon), éclos des œufs : même style organique que les ennemis.
# Usage dans Blender : exec de stylize_lib.py, build_enemies_stylized.py, build_new_monsters.py, puis de ce fichier ;
# build_bosses().  Chaque boss part d'un squelette existant (mêmes articulations, donc mêmes animations de anim.js).
import bpy, math
from mathutils import Vector

BOSS = {}


def boss(fn):
    BOSS[fn.__name__] = fn
    return fn


def boss_mats():
    ensure_mat('C_QueenMark', (0.62, 0.18, 0.95), 0.4, glow=1.6)
    ensure_mat('C_QueenShell', (0.24, 0.09, 0.3), 0.45)
    ensure_mat('C_QueenHair', (0.36, 0.16, 0.42), 0.8)
    ensure_mat('C_EggPale', (0.86, 0.82, 0.72), 0.5)
    ensure_mat('C_EggGlow', (0.55, 0.95, 0.35), 0.4, glow=1.2)
    ensure_mat('C_BehemothHide', (0.38, 0.24, 0.17), 0.8)
    ensure_mat('C_BehemothDark', (0.15, 0.1, 0.08), 0.75)
    ensure_mat('C_BehemothPlate', (0.33, 0.33, 0.36), 0.85)
    ensure_mat('C_LavaGlow', (1.0, 0.42, 0.06), 0.4, glow=3.0)
    ensure_mat('C_WyrmScale', (0.17, 0.08, 0.26), 0.5)
    ensure_mat('C_WyrmDark', (0.07, 0.03, 0.1), 0.55)
    ensure_mat('C_WyrmBelly', (0.42, 0.28, 0.5), 0.6)
    ensure_mat('C_WyrmMembrane', (0.3, 0.1, 0.36), 0.6)
    ensure_mat('C_WyrmGlow', (0.62, 0.28, 1.0), 0.3, glow=3.0)


def to_enemies(rig):
    """Les clones de familiers (collection Pets) passent dans CharEnemies pour l'export enemies.glb."""
    ce = bpy.data.collections['CharEnemies']
    root = bpy.data.objects[rig.root]
    for o in [root] + list(root.children_recursive):
        for c in list(o.users_collection):
            if c is not ce:
                c.objects.unlink(o)
        if ce not in o.users_collection:
            ce.objects.link(o)


def regrow(src, j, remap):
    """Reprend la géométrie d'un membre du monstre d'origine en changeant certains matériaux."""
    m = Mesh()
    o = bpy.data.objects[f'{src}__{j}']
    m.keep_from(o, [mm.name for mm in o.data.materials if mm])
    m.mats = [remap.get(n, n) for n in m.mats]
    return m


# ------------------------------------------------------------------ Reine-araignée : couronne, marques violettes, sac d'œufs
@boss
def reine_araignee():
    rig = clone_rig('enemy_araignee', 'enemy_reine_araignee', 76.0, 1.0)
    R = {'C_SpiderMark': 'C_QueenMark', 'C_EyeRed': 'C_VoidIris', 'C_Spider': 'C_QueenShell', 'C_SpiderHair': 'C_QueenHair'}
    m = regrow('enemy_araignee', 'head', R)  # couronne d'épines d'os et d'or
    for i in range(7):
        a = -1.3 + i * (2.6 / 6)
        b = Vector((math.sin(a) * 0.06, -0.02 + (1 - math.cos(a)) * 0.03, 0.06))
        h = 0.07 + 0.04 * (1 - abs(i - 3) / 3)
        m.cone('C_Gold', b, b + Vector((math.sin(a) * 0.02, 0.01, h)), 0.013, segs=5)
    m.torus('C_Gold', (0, -0.015, 0.062), 0.065, 0.011, sy=0.9)
    m.blob('C_QueenMark', (0, -0.075, 0.095), (0.016, 0.01, 0.022), u=10, v=6)
    put(rig, 'head', m)
    m = regrow('enemy_araignee', 'body', R)  # épines dorsales
    for i in range(4):
        y = -0.08 + i * 0.055
        m.cone('C_Bone', (0, y, 0.07), (0, y + 0.02, 0.13 - i * 0.01), 0.016, segs=5)
    put(rig, 'body', m)
    m = regrow('enemy_araignee', 'tail', R)  # abdomen + grappe d'œufs luisants accrochée à la filière
    for k, (x, y, z, r) in enumerate([(0, 0.44, -0.02, 0.07), (0.06, 0.4, -0.06, 0.055), (-0.06, 0.41, -0.05, 0.058), (0.03, 0.47, -0.09, 0.05), (-0.035, 0.46, -0.1, 0.048), (0, 0.38, -0.1, 0.05)]):
        m.blob('C_EggPale', (x, y, z), (r, r * 0.95, r * 1.1), u=12, v=8)
        m.blob('C_EggGlow', (x * 1.05, y - r * 0.6, z), (r * 0.35, r * 0.3, r * 0.35), u=8, v=4)
    m.blob('C_SpiderHair', (0, 0.42, -0.05), (0.08, 0.07, 0.06), u=12, v=8, rough=0.4, seed=5)
    for i in range(3):  # marques en chevrons
        m.blob('C_QueenMark', (0, 0.12 + i * 0.07, 0.25 - i * 0.03), (0.07 - i * 0.012, 0.02, 0.014), u=10, v=4)
    put(rig, 'tail', m)
    for k in ('leg_FL', 'leg_FR', 'leg_BL', 'leg_BR'):
        put(rig, k, regrow('enemy_araignee', k, R))


# ------------------------------------------------------------------ Béhémoth : sanglier titanesque cuirassé de pierre, fissures de lave
@boss
def behemoth():
    rig = clone_rig('enemy_rat_geant', 'enemy_behemoth', 79.0, 1.0, over={
        'body': (0, 0.05, 0.52), 'head': (0, -0.5, 0.02), 'tail': (0, 0.52, 0.02),
        'leg_FL': (0.22, -0.3, -0.14), 'leg_FR': (-0.22, -0.3, -0.14), 'leg_BL': (0.23, 0.32, -0.12), 'leg_BR': (-0.23, 0.32, -0.12)})
    H, D, P, L = 'C_BehemothHide', 'C_BehemothDark', 'C_BehemothPlate', 'C_LavaGlow'
    m = Mesh()
    m.blob(H, (0, 0.08, 0.0), (0.3, 0.5, 0.28), u=24, v=16)  # tronc
    m.blob(H, (0, -0.22, 0.1), (0.33, 0.3, 0.33), u=22, v=14)  # garrot massif
    m.blob(D, (0, -0.05, -0.17), (0.24, 0.42, 0.12), u=18, v=10)  # ventre
    m.blob(D, (0, -0.32, 0.0), (0.26, 0.15, 0.3), u=16, v=10, rough=0.35, seed=4)  # crinière
    for i in range(5):  # carapace de plaques de pierre, lave dans les joints
        y = -0.3 + i * 0.17
        z = 0.38 - abs(i - 1) * 0.06
        m.blob(L, (0, y + 0.085, z - 0.04), (0.2, 0.03, 0.05), u=12, v=4)
        m.slab(P, (0, y, z), (0.44 - abs(i - 1.5) * 0.05, 0.17, 0.12), bevel=0.45, rough=0.25, seed=i)
        m.cone('C_Bone', (0, y, z + 0.05), (0, y + 0.04, z + 0.16 - i * 0.012), 0.035, segs=6)
        for s in (1, -1):
            m.slab(P, (s * 0.25, y + 0.02, z - 0.16), (0.12, 0.15, 0.16), bevel=0.45, rough=0.25, seed=10 + i, rot=roty(s * 35))
    put(rig, 'body', m)
    m = Mesh()  # tête de sanglier : groin, défenses, cornes, petits yeux rouges
    m.blob(H, (0, -0.05, 0.0), (0.2, 0.22, 0.19), u=20, v=14)
    m.blob(H, (0, -0.24, -0.06), (0.13, 0.14, 0.11), u=16, v=10)
    m.blob(D, (0, -0.37, -0.06), (0.1, 0.03, 0.08), u=14, v=8)  # groin
    m.slab(P, (0, -0.1, 0.16), (0.24, 0.2, 0.08), bevel=0.45, rough=0.2, seed=3)  # front cuirassé
    m.blob(L, (0, -0.205, 0.15), (0.05, 0.012, 0.012), u=8, v=4)
    for s in (1, -1):
        m.blob('C_Void', (s * 0.035, -0.395, -0.05), (0.018, 0.008, 0.024), u=8, v=4)
        eye(m, (s * 0.12, -0.17, 0.07), 0.026, 'C_EyeRed', look=(s * 0.4, -0.9, 0), lid=H, lid_angle=-25)
        m.cone('C_Bone', (s * 0.1, -0.3, -0.1), (s * 0.2, -0.42, 0.12), 0.035, segs=8, bend=(s * 0.03, 0.04, -0.02))  # défenses
        m.cone('C_BoneDark', (s * 0.13, -0.02, 0.14), (s * 0.34, 0.12, 0.3), 0.05, segs=8, bend=(s * 0.06, -0.08, 0.08))  # cornes
        m.curve([(s * 0.16, 0.05, 0.1, 0.05), (s * 0.24, 0.1, 0.12, 0.035), (s * 0.3, 0.13, 0.08, 0.005)], H, n=10, segs=8, flat=0.35)  # oreilles
    put(rig, 'head', m)
    for k in ('leg_FL', 'leg_FR', 'leg_BL', 'leg_BR'):
        g = rig.ground(k)
        m = Mesh()
        m.blob(H, (0, 0, -0.02), (0.13, 0.15, 0.17), u=14, v=10)
        m.curve([(0, 0, -0.05, 0.11), (0, 0.02, g * 0.55, 0.09), (0, 0, g + 0.08, 0.08)], H, n=12, segs=12)
        m.slab(P, (0, -0.02, g * 0.45), (0.17, 0.17, 0.13), bevel=0.45, rough=0.2, seed=7)
        m.blob(D, (0, -0.02, g + 0.045), (0.1, 0.11, 0.05), u=12, v=8)  # sabot
        m.blob('C_Void', (0, -0.12, g + 0.04), (0.012, 0.02, 0.04), u=6, v=4)
        put(rig, k, m)
    m = Mesh()  # queue courte et touffe
    m.curve([(0, 0, 0, 0.05), (0, 0.1, -0.08, 0.035), (0, 0.13, -0.2, 0.025)], H, n=10, segs=8)
    m.blob(D, (0, 0.13, -0.24), (0.04, 0.04, 0.07), u=10, v=6, rough=0.4, seed=2)
    put(rig, 'tail', m)


# ------------------------------------------------------------------ Wyrm du néant : dragon d'ombre aux veines violettes
@boss
def wyrm():
    rig = clone_rig('pet_dragon', 'enemy_wyrm', 82.0, 1.0, over={
        'body': (0, 0.0, 0.5), 'head': (0, -0.42, 0.22), 'tail': (0, 0.42, 0.0),
        'leg_FL': (0.14, -0.24, -0.1), 'leg_FR': (-0.14, -0.24, -0.1), 'leg_BL': (0.15, 0.24, -0.08), 'leg_BR': (-0.15, 0.24, -0.08),
        'wing_L': (0.12, -0.14, 0.14), 'wing_R': (-0.12, -0.14, 0.14)})
    to_enemies(rig)
    S, D, B, G = 'C_WyrmScale', 'C_WyrmDark', 'C_WyrmBelly', 'C_WyrmGlow'
    m = Mesh()
    m.blob(S, (0, 0.04, 0.0), (0.21, 0.42, 0.19), u=24, v=16)
    m.blob(S, (0, -0.22, 0.07), (0.2, 0.2, 0.2), u=20, v=12)  # poitrail
    for i in range(6):  # plaques ventrales
        y = -0.3 + i * 0.12
        m.blob(B, (0, y, -0.17 + abs(i - 2) * 0.012), (0.13, 0.06, 0.035), u=12, v=6)
    for i in range(7):  # crête dorsale
        y = -0.3 + i * 0.11
        m.cone(D, (0, y, 0.18 - abs(i - 2) * 0.012), (0, y + 0.05, 0.31 - i * 0.015), 0.04, segs=5)
    for s in (1, -1):  # veines du néant
        m.curve([(s * 0.2, -0.28, 0.02, 0.012), (s * 0.21, -0.1, -0.03, 0.01), (s * 0.19, 0.08, 0.02, 0.009), (s * 0.16, 0.25, -0.03, 0.006)], G, n=12, segs=6)
    put(rig, 'body', m)
    m = Mesh()  # cou + tête allongée, gueule entrouverte et lumineuse
    m.curve([(0, 0.3, -0.3, 0.11), (0, 0.18, -0.17, 0.09), (0, 0.06, -0.06, 0.075), (0, 0.0, 0.0, 0.08)], S, n=14, segs=14)
    for i in range(3):
        m.cone(D, (0, 0.22 - i * 0.08, -0.15 + i * 0.07), (0, 0.27 - i * 0.08, -0.08 + i * 0.07), 0.025, segs=5)
    m.blob(S, (0, -0.03, 0.04), (0.11, 0.12, 0.1), u=18, v=12)
    m.blob(S, (0, -0.2, 0.02), (0.075, 0.15, 0.055), u=16, v=10,
           deform=lambda c: Vector((c.x * (1 - 0.35 * max(0, -c.y / 0.15)), c.y, c.z)))
    m.blob(D, (0, -0.17, -0.07), (0.065, 0.13, 0.028), u=14, v=8)  # mâchoire
    m.blob(G, (0, -0.16, -0.035), (0.05, 0.11, 0.016), u=12, v=6)  # gueule
    for s in (1, -1):
        m.blob('C_Void', (s * 0.025, -0.33, 0.04), (0.01, 0.008, 0.006), u=6, v=4)
        eye(m, (s * 0.065, -0.1, 0.085), 0.024, 'C_VoidIris', look=(s * 0.45, -0.85, 0), lid=S, lid_angle=-28)
        m.cone('C_BoneDark', (s * 0.06, 0.0, 0.1), (s * 0.13, 0.25, 0.2), 0.034, segs=8, bend=(s * 0.02, 0, 0.06))  # cornes
        m.cone('C_BoneDark', (s * 0.09, 0.03, 0.04), (s * 0.18, 0.13, 0.06), 0.02, segs=5)
        for t in range(3):
            y = -0.27 + t * 0.05
            m.cone('C_Bone', (s * 0.04, y, -0.03), (s * 0.04, y, -0.06), 0.007, segs=4)
    put(rig, 'head', m)
    for k in ('leg_FL', 'leg_FR', 'leg_BL', 'leg_BR'):
        g = rig.ground(k)
        back = k[4] == 'B'
        m = Mesh()
        m.blob(S, (0, 0, -0.02), (0.085, 0.1, 0.12), u=14, v=10)
        ctrl = [(0, 0, -0.04, 0.07), (0, -0.05 if back else 0.03, g * 0.5, 0.055), (0, 0.04 if back else 0, g * 0.85, 0.04), (0, 0, g + 0.03, 0.04)]
        m.curve(ctrl, S, n=12, segs=10)
        m.blob(D, (0, -0.03, g + 0.025), (0.055, 0.07, 0.03), u=10, v=6)
        for i in (-1, 0, 1):
            m.cone('C_Bone', (i * 0.025, -0.08, g + 0.03), (i * 0.035, -0.13, g + 0.003), 0.011, segs=5, bend=(0, -0.005, 0.01))
        put(rig, k, m)
    m = Mesh()  # queue longue à piquants, cristal du néant au bout
    ctrl = [(0, 0, 0, 0.09), (0.03, 0.2, -0.12, 0.065), (0.13, 0.42, -0.22, 0.045), (0.24, 0.62, -0.26, 0.028), (0.3, 0.74, -0.22, 0.016)]
    m.curve(ctrl, S, n=26, segs=12)
    pts, rad = spline(ctrl, 12)
    for i in range(1, 11):
        p = pts[i]
        m.cone(D, (p.x, p.y, p.z + rad[i] * 0.8), (p.x, p.y + 0.03, p.z + rad[i] * 0.8 + 0.05 - i * 0.003), rad[i] * 0.45 + 0.006, segs=5)
    tip = pts[-1]
    m.crystal(G, tip, tip + Vector((0.04, 0.1, 0.05)), 0.035, sides=5)
    put(rig, 'tail', m)
    for side in ('wing_L', 'wing_R'):
        s = 1 if side.endswith('L') else -1
        m = Mesh()
        wing(m, s, 'C_WyrmMembrane', S, span=0.8, up=0.5, back=0.16, claw='C_Bone')
        put(rig, side, m)


def build_bosses(ids=None):
    mats()
    boss_mats()
    for i in ids or list(BOSS):
        BOSS[i]()
        print('boss :', i)
