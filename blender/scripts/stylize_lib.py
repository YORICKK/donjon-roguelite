# Bibliothèque de formes organiques pour les refontes stylisées (mage, ennemis, décors).
# Utilisation dans Blender : exec(open(<ce fichier>).read()) puis les scripts build_*_stylized.py.
# Repère des personnages : face vers -Y, Z en haut, coordonnées locales à chaque membre.
import bpy, bmesh, math, random
from mathutils import Vector, Matrix, noise

TAU = 2 * math.pi


def mat(name):
    m = bpy.data.materials.get(name)
    if m is None:
        raise KeyError(f'matériau absent : {name}')
    return m


class Mesh:
    """Géométrie construite pièce par pièce (bmesh), puis posée sur un objet existant (pivot et nom conservés)."""

    def __init__(self):
        self.bm = bmesh.new()
        self.mats = []
        self.tint = (1.0, 1.0, 1.0)  # teinte des prochaines formes (couleur de sommet, multiplie le matériau)
        self.tints = []  # teinte par sommet, dans l'ordre de création

    def mi(self, name):
        if name not in self.mats:
            self.mats.append(name)
        return self.mats.index(name)

    def _faces(self, faces, m, smooth=True):
        self._tag()
        i = self.mi(m)
        for f in faces:
            f.material_index = i
            f.smooth = smooth

    def _tag(self):
        n = len(self.bm.verts)
        if n > len(self.tints):
            self.tints += [self.tint] * (n - len(self.tints))

    # --- révolution : profil [(r, z)] de haut en bas ; rmod/zmod(theta, t) ; theta = 0 devant (-Y)
    def lathe(self, profile, m, segs=24, sy=1.0, rmod=None, zmod=None, cap_top=False, cap_bot=False, arc=None, center=(0, 0, 0), smooth=True):
        bm = self.bm
        n = len(profile)
        rings = []
        full = arc is None
        cols = segs if full else segs + 1
        for k, (r, z) in enumerate(profile):
            t = k / max(1, n - 1)
            ring = []
            for j in range(cols):
                th = (TAU * j / segs) if full else arc[0] + (arc[1] - arc[0]) * j / segs
                rr = r * (rmod(th, t) if rmod else 1)
                zz = z + (zmod(th, t) if zmod else 0)
                ring.append(bm.verts.new((center[0] + rr * math.sin(th), center[1] - rr * math.cos(th) * sy, center[2] + zz)))
            rings.append(ring)
        faces = []
        for k in range(n - 1):
            for j in range(segs):
                j2 = (j + 1) % cols if full else j + 1
                faces.append(bm.faces.new((rings[k][j], rings[k + 1][j], rings[k + 1][j2], rings[k][j2])))
        if cap_top and full:
            faces.append(bm.faces.new(rings[0]))
        if cap_bot and full:
            faces.append(bm.faces.new(list(reversed(rings[-1]))))
        self._faces(faces, m, smooth)
        return rings

    # --- sphère déformée (ellipsoïde, superellipsoïde avec p < 2 = plus carrée, déformation libre)
    def blob(self, m, center, radii, rot=None, deform=None, u=16, v=10, smooth=True, p=2.0, rough=0.0, seed=0):
        g = bmesh.ops.create_uvsphere(self.bm, u_segments=u, v_segments=v, radius=1.0)
        vs = g['verts']
        off = Vector((seed * 7.31, seed * 3.17, seed * 5.53))
        for q in vs:
            c = Vector(q.co)
            if p != 2.0:  # superellipsoïde : pousse les sommets vers les coins
                c = Vector([math.copysign(abs(x) ** (p / 2.0), x) for x in c])
            if rough:
                c *= 1 + rough * noise.noise(c * 2.2 + off)
            co = Vector((c.x * radii[0], c.y * radii[1], c.z * radii[2]))
            if deform:
                co = deform(co)
            if rot:
                co = rot @ co
            q.co = co + Vector(center)
        self._faces({f for q in vs for f in q.link_faces}, m, smooth)
        return vs

    # --- tube le long d'une polyligne, rayon variable ; flat < 1 aplatit la section
    def tube(self, pts, radii, m, segs=12, flat=1.0, cap=True, smooth=True, twist=0.0):
        bm = self.bm
        pts = [Vector(q) for q in pts]
        rings = []
        prev_n = None
        for k, q in enumerate(pts):
            t = (pts[min(k + 1, len(pts) - 1)] - pts[max(k - 1, 0)]).normalized()
            ref = Vector((0, -1, 0)) if abs(t.dot(Vector((0, -1, 0)))) < 0.9 else Vector((1, 0, 0))
            nrm = (ref - t * ref.dot(t)).normalized() if prev_n is None else (prev_n - t * prev_n.dot(t)).normalized()
            prev_n = nrm
            bin_ = t.cross(nrm)
            r = radii[k]
            a0 = twist * k / max(1, len(pts) - 1)
            ring = [bm.verts.new(q + (nrm * math.cos(TAU * j / segs + a0) * flat + bin_ * math.sin(TAU * j / segs + a0)) * r) for j in range(segs)]
            rings.append(ring)
        faces = []
        for k in range(len(rings) - 1):
            for j in range(segs):
                faces.append(bm.faces.new((rings[k][j], rings[k][(j + 1) % segs], rings[k + 1][(j + 1) % segs], rings[k + 1][j])))
        if cap:
            faces.append(bm.faces.new(list(reversed(rings[0]))))
            faces.append(bm.faces.new(rings[-1]))
        self._faces(faces, m, smooth)

    def curve(self, ctrl, m, n=16, segs=10, flat=1.0, cap=True, twist=0.0):
        """Tube lisse passant par les points [(x, y, z, r)]."""
        pts, rad = spline(ctrl, n)
        self.tube(pts, rad, m, segs=segs, flat=flat, cap=cap, twist=twist)

    def torus(self, m, center, R, r, sy=1.0, segs=28, minor=8, rot=None):
        bm = self.bm
        rings = []
        c = Vector(center)
        for i in range(segs):
            a = TAU * i / segs
            ring = []
            for j in range(minor):
                b = TAU * j / minor
                rr = R + r * math.cos(b)
                co = Vector((rr * math.sin(a), -rr * math.cos(a) * sy, r * math.sin(b)))
                if rot:
                    co = rot @ co
                ring.append(bm.verts.new(c + co))
            rings.append(ring)
        faces = [bm.faces.new((rings[i][j], rings[(i + 1) % segs][j], rings[(i + 1) % segs][(j + 1) % minor], rings[i][(j + 1) % minor])) for i in range(segs) for j in range(minor)]
        self._faces(faces, m)

    def cone(self, m, base, tip, r, segs=8, smooth=False, bend=None):
        """Pointe (corne, épine, dent, griffe) de base vers tip ; bend : décalage du milieu (courbure)."""
        base, tip = Vector(base), Vector(tip)
        mid = (base + tip) / 2 + (Vector(bend) if bend else Vector())
        bm = self.bm
        rings = []
        for k, (c, rr) in enumerate([(base, r), ((base + mid) / 2, r * 0.82), (mid, r * 0.55), ((mid + tip) / 2, r * 0.28)]):
            nxt = [base, (base + mid) / 2, mid, (mid + tip) / 2, tip][k + 1]
            d = (nxt - c).normalized()
            q = d.to_track_quat('Z', 'Y').to_matrix()
            rings.append([bm.verts.new(c + q @ Vector((rr * math.cos(TAU * j / segs), rr * math.sin(TAU * j / segs), 0))) for j in range(segs)])
        top = bm.verts.new(tip)
        faces = []
        for k in range(len(rings) - 1):
            for j in range(segs):
                faces.append(bm.faces.new((rings[k][j], rings[k][(j + 1) % segs], rings[k + 1][(j + 1) % segs], rings[k + 1][j])))
        faces += [bm.faces.new((rings[-1][j], rings[-1][(j + 1) % segs], top)) for j in range(segs)]
        faces.append(bm.faces.new(list(reversed(rings[0]))))
        self._faces(faces, m, smooth)

    def crystal(self, m, base, tip, r, sides=6, smooth=False):
        """Cristal facetté : prisme hexagonal à pointe."""
        base, tip = Vector(base), Vector(tip)
        d = tip - base
        L = d.length
        q = d.normalized().to_track_quat('Z', 'Y').to_matrix()
        bm = self.bm
        ring0 = [bm.verts.new(base + q @ Vector((r * 0.8 * math.cos(TAU * j / sides), r * 0.8 * math.sin(TAU * j / sides), 0))) for j in range(sides)]
        ring1 = [bm.verts.new(base + q @ Vector((r * math.cos(TAU * j / sides), r * math.sin(TAU * j / sides), L * 0.7))) for j in range(sides)]
        top = bm.verts.new(tip)
        faces = [bm.faces.new((ring0[j], ring0[(j + 1) % sides], ring1[(j + 1) % sides], ring1[j])) for j in range(sides)]
        faces += [bm.faces.new((ring1[j], ring1[(j + 1) % sides], top)) for j in range(sides)]
        faces.append(bm.faces.new(list(reversed(ring0))))
        self._faces(faces, m, smooth)

    def slab(self, m, center, size, bevel=0.3, rough=0.0, seed=0, rot=None, smooth=True):
        """Bloc arrondi (pierre taillée, planche, plaque) : superellipsoïde aplatie, irrégularité optionnelle."""
        return self.blob(m, center, [s / 2 for s in size], rot=rot, u=16, v=10, p=max(0.25, bevel), rough=rough, seed=seed, smooth=smooth)

    def keep_from(self, obj, mats):
        """Reprend telles quelles les faces de l'objet d'origine portant ces matériaux (armes, couronnes…)."""
        src = obj.data
        names = [mm.name if mm else '' for mm in src.materials]
        tmp = bmesh.new()
        tmp.from_mesh(src)
        dead = [f for f in tmp.faces if names[f.material_index] not in mats]
        bmesh.ops.delete(tmp, geom=dead, context='FACES')
        for f in tmp.faces:
            f.material_index = self.mi(names[f.material_index])
        me2 = bpy.data.meshes.new('__keep')
        tmp.to_mesh(me2)
        tmp.free()
        self.bm.from_mesh(me2)
        bpy.data.meshes.remove(me2)
        self._tag()

    def apply(self, obj, ao=None):
        """ao(co) -> facteur de luminosité par sommet (creux, pied des pièces) ; multiplié par self.tints."""
        self._tag()
        bm = self.bm
        bm.verts.index_update()
        shade = []
        for v in bm.verts:
            t = self.tints[v.index]
            k = ao(v.co) if ao else 1.0
            shade.append((t[0] * k, t[1] * k, t[2] * k))
        me = obj.data
        me.clear_geometry()
        me.materials.clear()
        for n in self.mats:
            me.materials.append(mat(n))
        self.bm.to_mesh(me)
        self.bm.free()
        for a in list(me.color_attributes):
            me.color_attributes.remove(a)
        col = me.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER')
        for lp in me.loops:
            r, g, b = shade[lp.vertex_index]
            col.data[lp.index].color = (min(1, r), min(1, g), min(1, b), 1)
        me.color_attributes.active_color = col
        me.update()


def spline(ctrl, n=24):
    """Catmull-Rom à travers les points de contrôle [(x, y, z, r)]."""
    P = [Vector(c[:3]) for c in ctrl]
    R = [c[3] for c in ctrl]
    out, rad = [], []
    P2 = [P[0]] + P + [P[-1]]
    R2 = [R[0]] + R + [R[-1]]
    segs = len(P) - 1
    for i in range(n + 1):
        u = i / n * segs
        k = min(int(u), segs - 1)
        t = u - k
        p0, p1, p2, p3 = P2[k], P2[k + 1], P2[k + 2], P2[k + 3]
        t2, t3 = t * t, t * t * t
        out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3))
        rad.append(R2[k + 1] + (R2[k + 2] - R2[k + 1]) * t)
    return out, rad


def rotx(deg):
    return Matrix.Rotation(math.radians(deg), 3, 'X')


def roty(deg):
    return Matrix.Rotation(math.radians(deg), 3, 'Y')


def rotz(deg):
    return Matrix.Rotation(math.radians(deg), 3, 'Z')


def part(root, name):
    return bpy.data.objects[f'{root}__{name}']
