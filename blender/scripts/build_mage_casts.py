# Actions de lancer du mage, ajoutées à heroes.glb (scène « Heroes » de mage_refonte.blend,
# importée depuis public/models/heroes.glb).
# Le mage regarde vers -Y dans Blender (+Z dans le jeu) ; ses membres pendent depuis l'épaule.
# Rotation X négative = bras levé vers l'avant ; rotation Y = bras écarté sur le côté.
# Chaque action démarre et finit dans la pose de repos (rotation nulle), à 24 i/s.
import bpy, math
from mathutils import Euler

P = 'hero_mage'
PARTS = ['', '__hips', '__torso', '__head', '__arm_L', '__forearm_L', '__hand_L', '__arm_R', '__forearm_R', '__hand_R']

# Skins du mage (build_mage_skins.py) : mêmes membres, animés par les mêmes actions.
# Chaque action contient donc les pistes de hero_mage ET de chaque hero_mage_<id>.
SKINS = ['braise', 'givre', 'orage', 'arcane', 'ombre', 'dore']

def prefixes():
    return [P] + [f'{P}_{s}' for s in SKINS if f'{P}_{s}' in bpy.data.objects]

def ob(part, pre=P):
    return bpy.data.objects[pre + part]

def q(rx=0, ry=0, rz=0):
    return Euler((math.radians(rx), math.radians(ry), math.radians(rz)), 'XYZ').to_quaternion()

def make(name, end, poses):
    """poses : {partie: [(image, (rx, ry, rz)) ...]} ; locs : clé spéciale '__hips_loc'."""
    act = bpy.data.actions.get(name)
    if act: bpy.data.actions.remove(act)
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    act.use_frame_range = True
    act.frame_start, act.frame_end = 0, end
    for pre in prefixes():
        key_rig(act, pre, end, poses)
    return act

def key_rig(act, pre, end, poses):
    rest = {}
    for part in PARTS:
        o = ob(part, pre)
        o.rotation_mode = 'QUATERNION'
        rest[part] = o.location.copy()
    for part, keys in poses.items():
        if part == '__hips_loc':
            o = ob('__hips', pre)
        else:
            o = ob(part, pre)
        o.animation_data_create()
        o.animation_data.action = act
        if part == '__hips_loc':
            base = rest['__hips']
            for f, dz in [(0, 0)] + keys + [(end, 0)]:
                o.location = (base.x, base.y, base.z + dz)
                o.keyframe_insert('location', frame=f)
            o.location = base
            continue
        for f, r in [(0, (0, 0, 0))] + keys + [(end, (0, 0, 0))]:
            o.rotation_quaternion = q(*r)
            o.keyframe_insert('rotation_quaternion', frame=f)
        o.rotation_quaternion = (1, 0, 0, 0)

def build():
    acts = []
    # Feu : élan en arrière puis poussée des deux mains vers l'ennemi
    acts.append(make('cast_feu', 18, {
        '__torso':     [(4, (8, 0, 10)), (8, (-14, 0, -6)), (12, (-12, 0, -6))],
        '__arm_L':     [(4, (35, 0, 0)), (8, (-88, 0, -8)), (12, (-85, 0, -8))],
        '__forearm_L': [(4, (-40, 0, 0)), (8, (-5, 0, 0)), (12, (-8, 0, 0))],
        '__arm_R':     [(4, (30, 0, 0)), (8, (-70, 0, 10)), (12, (-65, 0, 10))],
        '__forearm_R': [(4, (-30, 0, 0)), (8, (-20, 0, 0)), (12, (-20, 0, 0))],
        '__head':      [(8, (-8, 0, 0))],
    }))
    # Givre : bâton levé bien haut, torsion, puis abattu vers l'avant
    acts.append(make('cast_givre', 20, {
        '__torso':     [(6, (6, 0, 18)), (11, (-16, 0, -8)), (15, (-12, 0, -6))],
        '__arm_R':     [(6, (-165, 0, 8)), (11, (-55, 0, 0)), (15, (-60, 0, 0))],
        '__forearm_R': [(6, (-15, 0, 0)), (11, (-10, 0, 0))],
        '__arm_L':     [(6, (0, -55, 0)), (11, (-30, -40, 0)), (15, (-25, -35, 0))],
        '__forearm_L': [(6, (-30, 0, 0)), (11, (-20, 0, 0))],
        '__hips_loc':  [(11, -0.05), (15, -0.04)],
    }))
    # Foudre : les deux bras levés au ciel, petit saut, puis bâton pointé vers l'ennemi
    acts.append(make('cast_foudre', 20, {
        '__arm_L':     [(6, (-170, -15, 0)), (10, (-175, -12, 0)), (14, (-40, -20, 0))],
        '__arm_R':     [(6, (-170, 15, 0)), (10, (-175, 12, 0)), (14, (-95, 0, 0))],
        '__forearm_L': [(6, (-10, 0, 0)), (14, (-30, 0, 0))],
        '__forearm_R': [(6, (-10, 0, 0)), (14, (0, 0, 0))],
        '__torso':     [(6, (10, 0, 0)), (14, (-10, 0, 0))],
        '__head':      [(6, (16, 0, 0)), (14, (-6, 0, 0))],
        '__hips_loc':  [(6, 0.08), (9, 0.1), (13, 0.0)],
    }))
    # Arcane : bras écartés en cercle, puis mains réunies vers l'avant (orbe)
    acts.append(make('cast_arcane', 22, {
        '__arm_L':     [(6, (-20, -80, 0)), (10, (-40, -70, 0)), (14, (-85, -10, 15)), (18, (-82, -10, 15))],
        '__arm_R':     [(6, (-20, 80, 0)), (10, (-40, 70, 0)), (14, (-85, 10, -15)), (18, (-82, 10, -15))],
        '__forearm_L': [(6, (-20, 0, 0)), (14, (-25, 0, 0))],
        '__forearm_R': [(6, (-20, 0, 0)), (14, (-25, 0, 0))],
        '__torso':     [(6, (6, 0, 0)), (14, (-10, 0, 0))],
        '__head':      [(6, (10, 0, 0)), (14, (-6, 0, 0))],
    }))
    # Les actions inactives restent dans des pistes NLA muettes nommées comme l'action :
    # l'exportateur glTF les retrouve toutes.
    for pre, part in [(pre, part) for pre in prefixes() for part in PARTS]:
        o = ob(part, pre)
        if not o.animation_data: continue
        ad = o.animation_data
        for t in list(ad.nla_tracks): ad.nla_tracks.remove(t)
        for act in acts:
            slot = next((s for s in act.slots if s.identifier == 'OB' + o.name), None)
            if slot is None: continue
            tr = ad.nla_tracks.new()
            tr.name = act.name
            st = tr.strips.new(act.name, 0, act)
            st.action_slot = slot
            tr.mute = True
        ad.action = None
    for pre in prefixes():
        for part in PARTS:
            ob(part, pre).rotation_quaternion = (1, 0, 0, 0)
    return acts

build()
print('casts ok')
