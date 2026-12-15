# Чихний загвар бүтээгч — fix_character.py (--ears) ашиглана. Зурагнаас гаргасан тор чихгүй (толгойн хажуу гөлгөр) үед
# хажуугаас хүний царай шиг харагдуулахын тулд тусдаа чих нэмнэ.
#   build_ear(name, base, F, U, N, H, skin, line) -> объект (тор нь дэлхийн координатаар, эх нь чихний урд ирмэг — хацарт
#   залгах шугамын дунд)
# Чихний локал тэнхлэгүүд: F = урагш (нүүр рүү), U = дээш, N = толгойноос гадагш. Хэсгүүд (хүрээ — helix, дотор нугалаа —
# antihelix, хавтан, дэлбэн, tragus) капсул, эллипсоидууд; voxel remesh нэг гадаргуу болгож зөөлрүүлнэ (hand_model.py-тэй адил).
# Чихний ар тал толгойноос `flare`° дэрвийж, дээд тал нь `tilt`° хойш налсан.
import bpy, math
from mathutils import Vector, Matrix
from hand_model import Soup

# (p, u): чихний хавтгай дээрх цэгүүд — p = урагш (+) / хойш (−), u = дээш; 62 мм өндөр чихэнд (H = 0.062)
HELIX = ((0.011, 0.008), (0.0135, 0.019), (0.0095, 0.0275), (0.0005, 0.031), (-0.0095, 0.0275), (-0.0155, 0.0165), (-0.0168, 0.003),
         (-0.0140, -0.010), (-0.0080, -0.0200), (-0.0010, -0.0270), (0.0068, -0.0245), (0.0100, -0.0160))
ANTIHELIX = ((0.0005, 0.0205), (-0.0055, 0.0150), (-0.0085, 0.0050), (-0.0075, -0.0060), (-0.0025, -0.0135))


def _spline(pts, sub=4):
    """Catmull-Rom: цэгүүдийг дайрсан гөлгөр муруйн цэгүүд."""
    P = [Vector(p) for p in pts]; P = [P[0] * 2 - P[1]] + P + [P[-1] * 2 - P[-2]]; out = []
    for i in range(1, len(P) - 2):
        for k in range(sub):
            t = k / sub; t2, t3 = t * t, t * t * t
            out.append(0.5 * ((2 * P[i]) + (-P[i - 1] + P[i + 1]) * t + (2 * P[i - 1] - 5 * P[i] + 4 * P[i + 1] - P[i + 2]) * t2
                              + (-P[i - 1] + 3 * P[i] - 3 * P[i + 1] + P[i + 2]) * t3))
    out.append(P[-2]); return out


def ear_parts():
    """Чихний хэсгүүд хавтгай (p, u, t) координатаар: t = хавтгайгаас гадагш (үзэгч рүү)."""
    sp = Soup(); X, Y, Z = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))
    hx = _spline([(p, u, 0.0042) for p, u in HELIX]); n = len(hx)
    for i in range(n - 1):   # хүрээ: дэлбэн рүүгээ бүдүүрнэ
        r = lambda k: 0.0030 + 0.0016 * max(0.0, (k / (n - 1) - 0.72) / 0.28) ** 1.5 - 0.0008 * max(0.0, 1 - k / (n - 1) / 0.08)
        sp.capsule(hx[i], r(i), hx[i + 1], r(i + 1), 10, 3)
    ah = _spline([(p, u, 0.0036) for p, u in ANTIHELIX])
    for i in range(len(ah) - 1): sp.capsule(ah[i], 0.0026, ah[i + 1], 0.0026, 10, 3)
    sp.ellipsoid(Vector((-0.0020, 0.0015, 0.0016)), (Y, X, Z), (0.0270, 0.0140, 0.0026), 24, 14)     # хавтан
    sp.ellipsoid(Vector((0.0022, -0.0215, 0.0026)), (Y, X, Z), (0.0080, 0.0078, 0.0036), 18, 12)     # дэлбэн
    sp.ellipsoid(Vector((0.0098, -0.0030, 0.0034)), (Y, X, Z), (0.0062, 0.0036, 0.0032), 14, 10)     # tragus
    sp.ellipsoid(Vector((0.0050, 0.0000, -0.0030)), (Y, X, Z), (0.0210, 0.0090, 0.0060), 18, 12)     # толгойд залгах суурь (ар талын завсрыг бөглөнө)
    return sp


def build_ear(name, base, F, U, N, H=0.062, flare=27.0, tilt=10.0, skin=None, line=None, voxel=0.0007, tris=1800, smooth=10, line_w=0.0006):
    """base — чихний урд ирмэг толгойн гадаргуутай нийлэх цэг (чихний өндрийн дунд). F, U, N — нэгж, харилцан ⟂."""
    sc = bpy.context.scene; k = H / 0.062; sp = ear_parts(); p0 = 0.0125
    ca, sa = math.cos(math.radians(flare)), math.sin(math.radians(flare)); ct, st = math.cos(math.radians(tilt)), math.sin(math.radians(tilt))
    verts = []
    for v in sp.v:
        p, u, t = (v.x - p0) * k, v.y * k, v.z * k            # урд ирмэгийг (p0) тэнхлэг болгон ар талыг дэрвийлгэнэ
        f, n_ = p * ca - t * sa, -p * sa + t * ca
        f, u = f * ct - u * st, f * st + u * ct                 # дээд тал хойш налсан
        verts.append(F * f + U * u + N * (n_ - 0.0035 * k))    # урд ирмэг толгойд 3.5 мм шигдэнэ
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(p) for p in verts], [], list(sp.f)); me.update()
    ob = bpy.data.objects.new(name, me); sc.collection.objects.link(ob); ob.matrix_world = Matrix.Translation(base)
    bpy.ops.object.select_all(action="DESELECT"); ob.select_set(True); bpy.context.view_layer.objects.active = ob
    rm = ob.modifiers.new("union", "REMESH"); rm.mode = "VOXEL"; rm.voxel_size = voxel * k; rm.adaptivity = 0.0; rm.use_smooth_shade = True
    bpy.ops.object.modifier_apply(modifier=rm.name)
    smo = ob.modifiers.new("smooth", "SMOOTH"); smo.factor = 0.5; smo.iterations = smooth; bpy.ops.object.modifier_apply(modifier=smo.name)
    n_tri = sum(len(p.vertices) - 2 for p in me.polygons)
    if n_tri > tris:
        de = ob.modifiers.new("dec", "DECIMATE"); de.ratio = tris / n_tri; bpy.ops.object.modifier_apply(modifier=de.name)
    for nm in ("sharp_face", "sharp_edge"):
        if nm in me.attributes: me.attributes.remove(me.attributes[nm])
    for m in (skin, line):
        if m is not None: me.materials.append(m)
    for p in me.polygons: p.material_index = 0; p.use_smooth = True
    if line is not None and line_w > 0:
        so = ob.modifiers.new("line", "SOLIDIFY"); so.thickness = line_w; so.offset = 1.0; so.use_flip_normals = True
        so.material_offset = 1; so.use_rim = False; so.use_even_offset = True; so.use_quality_normals = True; bpy.ops.object.modifier_apply(modifier=so.name)
    return ob
