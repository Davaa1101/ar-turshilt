# Тайван (хуруунууд бага зэрэг атийсан) гарын загвар бүтээгч — fix_character.py ашиглана.
#   build_hand(name, wrist, A, V, C, fore, inside, S, thick, skin, line, nail) -> объект (тор нь дэлхийн координатаар, эх нь бугуйд)
# Гарын локал тэнхлэгүүд: a = бугуй → хуруу (A), v = эрхий хурууны тал (V), c = алганы тал (C); хэмжээ метрээр, насанд хүрсэн
# эрэгтэй хүний гар (бугуйнаас дунд хурууны үзүүр ≈ 19 см). Зүүн, баруун гар V-ийн чиглэлээр л ялгаатай (толин тусгал).
# Хэсгүүд (шуу, алга, эрхий хурууны булчин, хуруу бүрийн үе — капсул) тусдаа битүү биетүүд; voxel remesh нэг гадаргуу болгон
# нэгтгэж, зөөлрүүлснээр хурууны салаа, үе мөч байгалийн мэт уусна. Хумс — хурууны үзүүрийн ар талд наасан тусдаа нимгэн хавтан.
import bpy, math
from mathutils import Vector, Matrix

A_, V_, C_ = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))
# (нэр, MCP үе (a, v, c), 3 үений урт, 4 үений радиус, сарвайлт° (+ = эрхий хурууны тал), атийлт° (MCP, PIP, DIP))
FINGERS = (
    ("index", (0.092, 0.0272, -0.0010), (0.043, 0.026, 0.022), (0.0102, 0.0094, 0.0086, 0.0076), 5.0, (14, 24, 13)),
    ("middle", (0.096, 0.0088, -0.0018), (0.047, 0.029, 0.023), (0.0105, 0.0096, 0.0088, 0.0078), 1.5, (20, 30, 15)),
    ("ring", (0.091, -0.0094, -0.0010), (0.043, 0.027, 0.022), (0.0099, 0.0091, 0.0083, 0.0074), -2.5, (26, 35, 17)),
    ("pinky", (0.081, -0.0264, 0.0006), (0.034, 0.020, 0.019), (0.0088, 0.0081, 0.0074, 0.0066), -7.0, (31, 39, 19)),
)


def rot(v, axis, deg):
    return Matrix.Rotation(math.radians(deg), 3, axis.normalized()) @ v


def _perp(d):
    u = d.cross(Vector((0, 0, 1)))
    if u.length < 1e-3: u = d.cross(Vector((1, 0, 0)))
    u.normalize(); return u, d.cross(u).normalized()


class Soup:
    """Битүү биетүүдийн орой, нүүрний жагсаалт."""
    def __init__(self): self.v, self.f = [], []

    def tube(self, secs, seg=20):
        """secs: [(төв, U, W, rU, rW, e)] — суперэллипс огтлолуудыг холбосон битүү хоолой (e = 2 → эллипс)."""
        base, n = len(self.v), len(secs)
        for c, u, w, ru, rw, e in secs:
            for k in range(seg):
                th = math.tau * k / seg; cu, sw = math.cos(th), math.sin(th)
                self.v.append(c + u * (math.copysign(abs(cu) ** (2 / e), cu) * ru) + w * (math.copysign(abs(sw) ** (2 / e), sw) * rw))
        for i in range(n - 1):
            for k in range(seg):
                p, q = base + i * seg + k, base + i * seg + (k + 1) % seg
                self.f.append((p, q, q + seg, p + seg))
        self.f.append(tuple(base + k for k in range(seg))[::-1]); self.f.append(tuple(base + (n - 1) * seg + k for k in range(seg)))

    def capsule(self, p0, r0, p1, r1, seg=14, cap=5):
        d = p1 - p0; d = d.normalized() if d.length > 1e-9 else Vector((1, 0, 0)); u, w = _perp(d); rings = []
        for i in range(cap, 0, -1):
            ph = math.pi / 2 * i / (cap + 0.3); rings.append((p0 - d * (r0 * math.sin(ph)), r0 * math.cos(ph)))
        rings += [(p0, r0), (p1, r1)]
        for i in range(1, cap + 1):
            ph = math.pi / 2 * i / (cap + 0.3); rings.append((p1 + d * (r1 * math.sin(ph)), r1 * math.cos(ph)))
        self.tube([(c, u, w, r, r, 2.0) for c, r in rings], seg)

    def ellipsoid(self, c, ax, rad, seg=20, rings=12):
        secs = []
        for i in range(rings + 1):
            ph = max(-math.pi / 2 + 0.12, min(math.pi / 2 - 0.12, -math.pi / 2 + math.pi * i / rings))
            secs.append((c + ax[0] * (rad[0] * math.sin(ph)), ax[1], ax[2], rad[1] * math.cos(ph), rad[2] * math.cos(ph), 2.0))
        self.tube(secs, seg)


def hand_parts(curl=0.92, spread=1.0):
    """Гарын хэсгүүд локал (a, v, c) координатаар. -> (Soup, хумсны жагсаалт [(p2, p3, r2, r3, ар талын чиглэл)])."""
    sp = Soup(); nails = []
    # --- алга: бугуйнаас хурууны үе хүртэл; хурууны үений шугам чигчий хуруу руугаа ташуу
    palm = ((-0.006, 0.0, 0.0, 0.020, 0.014, 2.2), (0.004, 0.0, 0.0, 0.0285, 0.0195, 2.3), (0.020, 0.001, 0.0012, 0.0320, 0.0185, 2.4),
            (0.045, 0.001, 0.0016, 0.0385, 0.0158, 2.6), (0.070, 0.0, 0.0010, 0.0415, 0.0138, 2.8), (0.090, -0.0005, 0.0004, 0.0415, 0.0124, 2.8),
            (0.103, -0.0008, 0.0, 0.0405, 0.0104, 2.8), (0.110, -0.0008, 0.0, 0.0375, 0.0084, 2.6), (0.114, -0.0008, 0.0, 0.0300, 0.0050, 2.3))
    b0 = len(sp.v)
    sp.tube([(Vector((a, v, c)), V_, C_, hw, ht, e) for a, v, c, hw, ht, e in palm], 28)
    for p in sp.v[b0:]:
        t = max(0.0, min(1.0, (p.x - 0.06) / 0.04)); p.x -= 0.014 * t * t * (3 - 2 * t) * max(0.0, min(1.0, -p.y / 0.04))
    # эрхий хурууны булчин (thenar), чигчий хурууны талын булчин (hypothenar)
    td = rot(rot(A_, C_, 30), rot(A_, C_, 30).cross(C_), 22)
    sp.ellipsoid(Vector((0.040, 0.0235, 0.0085)), (td, td.cross(C_).normalized(), td.cross(td.cross(C_)).normalized()), (0.031, 0.0165, 0.0135))
    sp.ellipsoid(Vector((0.043, -0.0270, 0.0055)), (A_, V_, C_), (0.034, 0.0115, 0.0115))
    # --- хуруунууд
    for name, mcp, lens, rad, fan, curls in FINGERS:
        p = Vector(mcp); d = rot(A_, C_, fan * spread); n = d.cross(C_).normalized()
        sp.capsule(p - A_ * 0.030 + C_ * 0.001, rad[0] * 0.98, p, rad[0])              # алган доторх яс (хурууны суурь)
        top = 0.0120 * (1 - min(0.95, abs(p.y) / 0.0415) ** 2.8) ** (1 / 2.8) + 0.0008                 # гарын арын гадаргуугаас ~1 мм
        sp.ellipsoid(Vector((p.x + 0.002, p.y, -(top - 0.006))), (A_, V_, C_), (0.016, rad[0] * 0.95, 0.006), 16, 12)   # үений товгор (гарын ар тал)
        for k in range(3):
            d = rot(d, n, curls[k] * curl); q = p + d * lens[k]
            sp.capsule(p, rad[k], q, rad[k + 1])
            if k < 2: sp.ellipsoid(q, (d, n, n.cross(d)), (rad[k + 1] * 1.02, rad[k + 1] * 1.06, rad[k + 1] * 1.03), 14, 12)   # үе
            if k == 2: nails.append((p.copy(), q.copy(), rad[2], rad[3], -(n.cross(d))))
            p = q
    # --- эрхий хуруу: бугуйн эрхий талаас гадагш ~30°, алганы тал руу ~26°; үзүүр долоовор хурууны суурь үений орчим
    p = Vector((0.017, 0.0205, 0.0070)); d = rot(A_, C_, 30); d = rot(d, d.cross(C_), 26)
    q = p + d * 0.045; sp.capsule(p, 0.0138, q, 0.0120)
    n = d.cross(-V_ * 0.75 + C_ * 0.55 + A_ * 0.15).normalized(); p = q
    for k, (ln, fl, r0, r1) in enumerate(((0.034, 13, 0.0120, 0.0106), (0.029, 19, 0.0106, 0.0090))):
        d = rot(d, n, fl * curl); q = p + d * ln
        sp.capsule(p, r0, q, r1)
        if k == 0: sp.ellipsoid(q, (d, n, n.cross(d)), (r1 * 1.02, r1 * 1.07, r1 * 1.03), 14, 12)
        if k == 1: nails.append((p.copy(), q.copy(), r0, r1, -(n.cross(d))))
        p = q
    return sp, nails


def nail_patch(p2, p3, r2, r3, dorsal, lift=0.0006, nu=8, nt=7):
    """Хумс: хурууны үзүүрийн үений ар талд, хурууны гадаргууг дагасан бөөрөнхий булантай нимгэн хавтан (локал координат)."""
    d = p3 - p2; L = d.length; d /= L; e = (dorsal - d * dorsal.dot(d)).normalized(); l = d.cross(e)
    u0, u1 = 0.36 * L, L + 0.42 * r3; rows = []
    for i in range(nu):
        t = 0.03 + 0.94 * i / (nu - 1); u = u0 + (u1 - u0) * t
        r = r2 + (r3 - r2) * min(1.0, u / L) + lift
        half = math.radians(54) * (1 - abs(2 * t - 1) ** 3.2) ** (1 / 3.2)
        rows.append([p2 + d * u + (e * math.cos(half * j / (nt // 2)) + l * math.sin(half * j / (nt // 2))) * r for j in range(-(nt // 2), nt // 2 + 1)])
    verts = [p for row in rows for p in row]
    faces = [(i * nt + j, i * nt + j + 1, (i + 1) * nt + j + 1, (i + 1) * nt + j) for i in range(nu - 1) for j in range(nt - 1)]
    return verts, faces, p2 + d * (L * 0.7)


def build_hand(name, wrist, A, V, C, fore, inside, S=1.0, thick=1.0, skin=None, line=None, nail=None, voxel=0.0009, tris=5200,
               curl=0.92, spread=1.0, line_w=0.0007, smooth=24):
    """Гар + шууны үзүүр (бугуйнаас ясны эсрэг чиглэлд `inside` м — ханцуйн дотор дуусна) нэг тор болж гарна.
    A, V, C — гарын дэлхийн тэнхлэгүүд (нэгж, харилцан перпендикуляр), fore — шууны чиглэл (тохой → бугуй),
    S — хэмжээ, thick — өргөн/зузааны нэмэлт үржигч (махлаг гар). Объектын эх нь бугуйд (шууны тэнхлэг дээр)."""
    sc = bpy.context.scene; W = S * thick
    M = lambda p: wrist + A * (p.x * S) + V * (p.y * W) + C * (p.z * W)
    sp, nails = hand_parts(curl, spread)
    verts = [M(p) for p in sp.v]; faces = list(sp.f)
    # шууны үзүүр: зууван огтлолтой, бугуй руугаа нарийссан
    st = Soup(); Vf = (V - fore * V.dot(fore)).normalized(); Cf = fore.cross(Vf)
    if Cf.dot(C) < 0: Cf = -Cf
    Wf = S * (1 + (thick - 1) * 0.85)
    nseg = max(3, round(inside / 0.02)); ts = [-inside + (inside + 0.006 * S) * i / nseg for i in range(nseg + 1)]
    rad = lambda t: (0.0280 + 0.0038 * min(1.0, max(0.0, -t) / 0.12), 0.0196 + 0.0078 * min(1.0, max(0.0, -t) / 0.12))   # бугуй → шуу өргөснө
    st.tube([(wrist + fore * (ts[0] - 0.004), Vf, Cf, rad(ts[0])[0] * Wf * 0.7, rad(ts[0])[1] * Wf * 0.7, 2.2)]
            + [(wrist + fore * t, Vf, Cf, rad(t)[0] * Wf, rad(t)[1] * Wf, 2.2) for t in ts]
            + [(wrist + fore * (ts[-1] + 0.006 * S), Vf, Cf, 0.020 * Wf, 0.014 * Wf, 2.2)], 24)
    faces += [tuple(i + len(verts) for i in f) for f in st.f]; verts += st.v
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(p - wrist) for p in verts], [], faces); me.update()
    ob = bpy.data.objects.new(name, me); sc.collection.objects.link(ob); ob.matrix_world = Matrix.Translation(wrist)
    bpy.ops.object.select_all(action="DESELECT"); ob.select_set(True); bpy.context.view_layer.objects.active = ob
    rm = ob.modifiers.new("union", "REMESH"); rm.mode = "VOXEL"; rm.voxel_size = voxel; rm.adaptivity = 0.0; rm.use_smooth_shade = True
    bpy.ops.object.modifier_apply(modifier=rm.name)
    smo = ob.modifiers.new("smooth", "SMOOTH"); smo.factor = 0.5; smo.iterations = smooth
    bpy.ops.object.modifier_apply(modifier=smo.name)
    n_tri = sum(len(p.vertices) - 2 for p in me.polygons)
    if n_tri > tris:
        de = ob.modifiers.new("dec", "DECIMATE"); de.ratio = tris / n_tri; bpy.ops.object.modifier_apply(modifier=de.name)
        sm2 = ob.modifiers.new("smooth2", "SMOOTH"); sm2.factor = 0.5; sm2.iterations = 2; bpy.ops.object.modifier_apply(modifier=sm2.name)
    for nm in ("sharp_face", "sharp_edge"):
        if nm in me.attributes: me.attributes.remove(me.attributes[nm])
    for m in (skin, line, nail):
        if m is not None: me.materials.append(m)
    for p in me.polygons: p.material_index = 0; p.use_smooth = True
    if line is not None and line_w > 0:   # нимгэн хүрээ шугам: эргүүлсэн нормальтай бүрхүүл
        so = ob.modifiers.new("line", "SOLIDIFY"); so.thickness = line_w; so.offset = 1.0; so.use_flip_normals = True
        so.material_offset = 1; so.use_rim = False; so.use_even_offset = True; so.use_quality_normals = True; bpy.ops.object.modifier_apply(modifier=so.name)
    if nail is not None:                  # хумс (бүрхүүлийн дараа — хүрээ шугамгүй)
        import bmesh
        bm = bmesh.new(); bm.from_mesh(me); mi = len(me.materials) - 1
        for p2, p3, r2, r3, dorsal in nails:
            nv, nf, axis_pt = nail_patch(p2, p3, r2, r3, dorsal)
            wv = [M(p) - wrist for p in nv]; ctr = M(axis_pt) - wrist; bv = [bm.verts.new(p) for p in wv]
            for f in nf:
                c = sum((wv[i] for i in f), Vector()) / 4; nrm = (wv[f[1]] - wv[f[0]]).cross(wv[f[2]] - wv[f[0]])
                face = bm.faces.new([bv[i] for i in (f if nrm.dot(c - ctr) > 0 else f[::-1])]); face.material_index = mi; face.smooth = True
        bm.to_mesh(me); bm.free(); me.update()
    return ob
