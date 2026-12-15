# Сүн улсын нээлтүүдийн 3D загвар (Жао Куанжины хажуугийн тавцан дээр гарна): луужин, хөдөлгөөнт үсэг, цаасан мөнгө,
# галт жад, гангар шаазан. Харагдахуйц байлгах үүднээс бодит хэмжээнээс ~2 дахин том (галт жад 1 м).
# Эх цэг = объектын доод төв (тавцангийн гадаргуу). Текстурыг эхлээд tools/props/make_textures.py-оор зурна.
#   blender -b --factory-startup -P tools/blender/make_props.py -- [гаргах хавтас, анхдагч models/props] [нэрс…, ж: celadon]
import bpy, bmesh, math, os, sys
from mathutils import Vector, Matrix

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = os.path.abspath(argv[0]) if argv else os.path.join(ROOT, "models", "props")
ONLY = set(argv[1:])   # хоосон бол бүгдийг
TEX = os.path.join(ROOT, ".cache", "props")
os.makedirs(OUT, exist_ok=True)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def mat(name, color, metal=0.0, rough=0.5, tex=None):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Metallic"].default_value = metal; b.inputs["Roughness"].default_value = rough
    if tex:
        t = m.node_tree.nodes.new("ShaderNodeTexImage"); t.image = bpy.data.images.load(os.path.join(TEX, tex))
        m.node_tree.links.new(t.outputs["Color"], b.inputs["Base Color"])
    return m


def mesh_obj(name, bm, mats):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    for m in mats: me.materials.append(m)
    return o


def box(bm, c, s, mi=0):
    r = bmesh.ops.create_cube(bm, size=1.0)
    for v in r["verts"]: v.co = Vector((c[0] + v.co.x * s[0], c[1] + v.co.y * s[1], c[2] + v.co.z * s[2]))
    for f in {f for v in r["verts"] for f in v.link_faces}: f.material_index = mi
    return r["verts"]


def cyl(bm, p0, p1, r0, r1, seg=16, mi=0):
    # p0 -> p1 тэнхлэгтэй, хоёр үзүүрийн радиус өөр цилиндр (конус)
    p0, p1 = Vector(p0), Vector(p1); d = p1 - p0
    r = bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r0, radius2=r1, depth=d.length)
    rot = Vector((0, 0, 1)).rotation_difference(d.normalized()).to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=Matrix.Translation((p0 + p1) / 2) @ rot, verts=r["verts"])
    for f in {f for v in r["verts"] for f in v.link_faces}: f.material_index = mi
    return r["verts"]


def export(name, vcol=False):
    for o in bpy.context.scene.objects: o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, name + ".glb"), export_format="GLB", use_selection=True,
                              export_apply=True, export_yup=True, export_image_format="WEBP", export_image_quality=85,
                              export_vertex_color="ACTIVE" if vcol else "MATERIAL")
    print(f"[props] wrote {name}.glb")


def smooth(o, sub=0):
    for p in o.data.polygons: p.use_smooth = True
    if sub:
        m = o.modifiers.new("sub", "SUBSURF"); m.levels = m.render_levels = sub


# ---------- Луужин: дөрвөлжин хүрэл хавтан (24 зүг, найман тэмдэг), голын өнгөлсөн дугуй дээр соронзон чулуун шанага ----------
def compass():
    reset()
    S, T = 0.42, 0.022
    bronze = mat("Bronze", (0.6, 0.42, 0.22), 0.35, 0.5, "compass_plate.png")   # сайтад орчны гэрэл (env map) байхгүй тул метал бага
    bm = bmesh.new(); box(bm, (0, 0, T / 2), (S, S, T))
    disc = cyl(bm, (0, 0, T), (0, 0, T + 0.004), 0.084, 0.084, 64)
    uv = bm.loops.layers.uv.new()
    for f in bm.faces:
        for l in f.loops: l[uv].uv = (l.vert.co.x / S + 0.5, l.vert.co.y / S + 0.5)   # дээрээс проекц (子 = +Y, 午 = -Y/урд)
    mesh_obj("Plate", bm, [bronze])
    stone = mat("Lodestone", (0.035, 0.035, 0.04), 0.35, 0.16)
    bm = bmesh.new()
    sp = bmesh.ops.create_uvsphere(bm, u_segments=32, v_segments=16, radius=1.0)
    bmesh.ops.delete(bm, geom=[v for v in sp["verts"] if v.co.z > 0.001], context="VERTS")   # доод хагас (бөмбөрцөг ёроол)
    edge = [e for e in bm.edges if e.is_boundary]
    bmesh.ops.holes_fill(bm, edges=edge)
    for v in bm.verts: v.co = Vector((v.co.x * 0.048, v.co.y * 0.04, v.co.z * 0.03))
    cyl(bm, (0, -0.03, -0.004), (0, -0.165, 0.006), 0.012, 0.0065, 12)   # бариул өмнө (午) зүг
    bmesh.ops.transform(bm, matrix=Matrix.Translation((0, 0.035, T + 0.004 + 0.03)), verts=bm.verts)
    o = mesh_obj("Spoon", bm, [stone]); smooth(o, 1)
    export("compass")


# ---------- Хөдөлгөөнт үсэг: төмөр хүрээнд жагсаасан 10×7 шавар үсэг (Шэн Куогийн Би Шэнийн тухай бичээс, толин дүрс) ----------
def movable_type():
    reset()
    COLS, ROWS, C, H = 10, 7, 0.037, 0.03
    iron = mat("Iron", (0.2, 0.19, 0.18), 0.45, 0.55)
    clay = mat("Clay", (0.62, 0.47, 0.31), 0.0, 0.85)
    top = mat("TypeFace", (1, 1, 1), 0.0, 0.7, "type_atlas.png")
    W, D = COLS * C + 0.05, ROWS * C + 0.05
    bm = bmesh.new()
    box(bm, (0, 0, 0.006), (W, D, 0.012))
    for s in (-1, 1):
        box(bm, (s * (W / 2 - 0.008), 0, 0.012 + 0.014), (0.016, D, 0.028))
        box(bm, (0, s * (D / 2 - 0.008), 0.012 + 0.014), (W - 0.032, 0.016, 0.028))
    mesh_obj("Frame", bm, [iron])
    bm = bmesh.new(); uv = bm.loops.layers.uv.new()
    for r in range(ROWS):
        for c in range(COLS):
            cx = (c - (COLS - 1) / 2) * C; cy = ((ROWS - 1) / 2 - r) * C
            vs = box(bm, (cx, cy, 0.012 + H / 2), (C - 0.003, C - 0.003, H))
            for f in {f for v in vs for f in v.link_faces}:
                if f.normal.z > 0.9:
                    f.material_index = 1
                    for l in f.loops:   # нүдний дээд тал (+Y) = зургийн мөрийн дээд тал
                        fx = (l.vert.co.x - cx) / (C - 0.003) + 0.5; fy = (l.vert.co.y - cy) / (C - 0.003) + 0.5
                        l[uv].uv = ((c + fx) / COLS, 1 - (r + 1 - fy) / ROWS)
    o = mesh_obj("Types", bm, [clay, top])
    bv = o.modifiers.new("bevel", "BEVEL"); bv.width = 0.0025; bv.segments = 2; bv.limit_method = "ANGLE"
    export("movable_type")


# ---------- Цаасан мөнгө (жяоз): модон тулгуур дээр арагшаа бага зэрэг хазайсан ----------
def jiaozi():
    reset()
    NW, NH = 0.30, 0.50
    paper = mat("Jiaozi", (1, 1, 1), 0.0, 0.9, "jiaozi.png")
    back = mat("Paper", (0.80, 0.72, 0.57), 0.0, 0.95)
    wood = mat("Wood", (0.30, 0.17, 0.08), 0.0, 0.55)
    tilt = math.radians(-12)
    bm = bmesh.new(); uv = bm.loops.layers.uv.new()
    vs = box(bm, (0, 0, NH / 2), (NW, 0.002, NH))
    for f in {f for v in vs for f in v.link_faces}:
        f.material_index = 0 if f.normal.y < -0.9 else 1
        for l in f.loops: l[uv].uv = (l.vert.co.x / NW + 0.5, l.vert.co.z / NH)
    bmesh.ops.transform(bm, matrix=Matrix.Translation((0, 0.0, 0.07)) @ Matrix.Rotation(tilt, 4, "X"), verts=bm.verts)
    mesh_obj("Note", bm, [paper, back])
    bm = bmesh.new()
    lean = Vector((0, -math.sin(tilt), math.cos(tilt)))
    for s in (-1, 1):
        p0 = Vector((s * 0.12, 0.012, 0)); cyl(bm, p0, p0 + lean * 0.56, 0.008, 0.007, 10)
    cyl(bm, (0, 0.03, 0), (0, 0.22, 0.0), 0.007, 0.007, 8)
    cyl(bm, (0, 0.22, 0.0), (0, 0.11, 0.40), 0.007, 0.006, 10)   # ар тулгуур
    box(bm, (0, -0.006, 0.062), (0.32, 0.03, 0.012))              # тавиур (мөнгө дээр нь тулна)
    box(bm, (0, -0.02, 0.07), (0.32, 0.006, 0.02))
    cyl(bm, Vector((-0.125, 0.012, 0.02)) + lean * 0.42, Vector((0.125, 0.012, 0.02)) + lean * 0.42, 0.006, 0.006, 8)
    mesh_obj("Easel", bm, [wood])
    export("jiaozi")


# ---------- Галт жад (火槍): жадны үзүүрт дарьтай хулсан хоолой улаан уяагаар уясан; хоёр салаа тулгуур дээр ----------
def fire_lance():
    reset()
    wood = mat("Shaft", (0.36, 0.22, 0.11), 0.0, 0.6)
    iron = mat("Blade", (0.62, 0.63, 0.66), 0.5, 0.3)
    bamboo = mat("Bamboo", (0.62, 0.52, 0.28), 0.0, 0.55)
    node_m = mat("Node", (0.38, 0.30, 0.15), 0.0, 0.6)
    red = mat("Cord", (0.62, 0.06, 0.05), 0.0, 0.7)
    fuse_m = mat("Fuse", (0.12, 0.10, 0.08), 0.0, 0.8)
    stand = mat("Stand", (0.42, 0.10, 0.07), 0.05, 0.45)
    up = math.radians(9)
    axis = Vector((math.cos(up), 0, math.sin(up)))
    base = Vector((0, 0, 0.30))
    P = lambda t, off=Vector((0, 0, 0)): base + axis * t + off
    bm = bmesh.new()
    cyl(bm, P(-0.52), P(0.38), 0.011, 0.0105, 12, 0)                     # иш
    blade = cyl(bm, P(0.38), P(0.53), 0.018, 0.0005, 4, 1)               # жадны үзүүр (дөрвөн ирмэгтэй)
    cyl(bm, P(0.365), P(0.40), 0.014, 0.012, 12, 1)                      # төмөр бугуйвч
    cyl(bm, P(0.14), P(0.35), 0.025, 0.024, 20, 2)                       # дарьтай хоолой
    for t in (0.18, 0.25, 0.32):
        cyl(bm, P(t - 0.004), P(t + 0.004), 0.0265, 0.0265, 20, 3)       # хулсны үе
    for t in (0.16, 0.215, 0.285, 0.335):
        r = bmesh.ops.create_circle(bm, cap_ends=False, segments=20, radius=0.0275)
        rot = Vector((0, 0, 1)).rotation_difference(axis).to_matrix().to_4x4()
        bmesh.ops.transform(bm, matrix=Matrix.Translation(P(t)) @ rot, verts=r["verts"])
        ext = bmesh.ops.extrude_edge_only(bm, edges=[e for e in bm.edges if all(v in r["verts"] for v in e.verts)])
        nv = [g for g in ext["geom"] if isinstance(g, bmesh.types.BMVert)]
        bmesh.ops.translate(bm, vec=axis * 0.006, verts=nv)
        for f in [g for g in ext["geom"] if isinstance(g, bmesh.types.BMFace)]: f.material_index = 4   # улаан уяа
    cyl(bm, P(0.14, Vector((0, 0, 0.0))), P(0.12, Vector((0, 0, 0.03))), 0.003, 0.0025, 8, 5)   # гал хамхуул
    cyl(bm, P(0.12, Vector((0, 0, 0.03))), P(0.09, Vector((0, 0, 0.04))), 0.0025, 0.002, 8, 5)
    cyl(bm, P(0.395), P(0.33, Vector((0, 0, -0.06))), 0.003, 0.025, 12, 4)   # улаан цацаг
    xs = []
    for t in (-0.30, 0.08):                                               # хоёр салаа тулгуур
        q = P(t); h = q.z - 0.012; xs.append(q.x)
        cyl(bm, (q.x, 0, 0.03), (q.x, 0, h - 0.03), 0.012, 0.01, 12, 6)
        for s in (-1, 1): cyl(bm, (q.x, 0, h - 0.035), (q.x, s * 0.028, h + 0.01), 0.007, 0.006, 8, 6)
    box(bm, ((xs[0] + xs[1]) / 2, 0, 0.015), (xs[1] - xs[0] + 0.14, 0.11, 0.03), 6)   # улаан лакан суурь
    o = mesh_obj("FireLance", bm, [wood, iron, bamboo, node_m, red, fuse_m, stand])
    for p in o.data.polygons: p.use_smooth = p.material_index not in (1,)
    export("fire_lance")


# ---------- Гангар шаазан (Лунцюаний ногоон паалантай мэйпин ваар) ----------
# Жинхэнэ ваар шиг дотроо хөндий (багшийн хүсэлтээр, 2026-12-15): ~6 мм хана, 1.6 см ёроол, нарийн амсраар дотогш нүх,
# ёроолд нь хонхор суурь (хөлийн цагираг). Дотор тал тусдаа материал (CeladonInside: гялбаагүй) бөгөөд оройн өнгөөр
# (COLOR_0) амсраас доош гүн рүүгээ харанхуйлна — three.js-д сүүдэр/AO байхгүй тул амсраар харахад гүн мэт харагдана.
# Хагарах үед (js/exhibits.js shatter) хэлтэрхий бүр гадна, дотор хананаас бүрдэнэ.
def _catmull(pts, sub=4):
    P = [Vector((p[0], p[1], 0)) for p in pts]; P = [P[0] * 2 - P[1]] + P + [P[-1] * 2 - P[-2]]; out = []
    for i in range(1, len(P) - 2):
        for k in range(sub):
            t = k / sub; t2, t3 = t * t, t * t * t
            q = 0.5 * ((2 * P[i]) + (-P[i - 1] + P[i + 1]) * t + (2 * P[i - 1] - 5 * P[i] + 4 * P[i + 1] - P[i + 2]) * t2
                       + (-P[i - 1] + 3 * P[i] - 3 * P[i + 1] + P[i + 2]) * t3)
            out.append((q.x, q.y))
    out.append(pts[-1]); return out


def celadon():
    reset()
    glaze = mat("Celadon", (0.50, 0.66, 0.54), 0.0, 0.12)
    inside_m = mat("CeladonInside", (0.46, 0.60, 0.50), 0.0, 0.85)
    # гадна хажуу дүрс (r, z): хонхор суурь, хөлийн цагираг → их бие (гөлгөр муруй) → хүзүү → амсрын эргэсэн ирмэг
    body_key = [(0.076, 0.012), (0.082, 0.05), (0.10, 0.13), (0.118, 0.2), (0.122, 0.235), (0.112, 0.265), (0.085, 0.29),
                (0.05, 0.305), (0.034, 0.312)]
    body = _catmull(body_key, 4)
    outer = [(0.0, 0.004), (0.058, 0.004), (0.062, 0.0), (0.072, 0.0)] + body + [(0.032, 0.322), (0.04, 0.33), (0.041, 0.338),
             (0.0375, 0.3405), (0.033, 0.340)]
    T, FLOOR = 0.006, 0.016
    def offset(pts):   # гадна дүрсийг хана зузаанаар дотогш (тэнхлэг рүү) шилжүүлнэ
        out = []
        for i, (r, z) in enumerate(pts):
            a_ = pts[max(i - 1, 0)]; b_ = pts[min(i + 1, len(pts) - 1)]
            dr, dz = b_[0] - a_[0], b_[1] - a_[1]; L = math.hypot(dr, dz) or 1
            out.append((r - dz / L * T, z + dr / L * T))
        return out
    wall = [p for p in reversed(offset(body)) if p[1] > FLOOR + 0.01 and p[1] < 0.306]
    inner = [(0.029, 0.3395), (0.0265, 0.333), (0.0255, 0.322), (0.027, 0.313)] + wall
    a_, b_ = inner[-2], inner[-1]
    r_floor = b_[0] + (b_[0] - a_[0]) * (FLOOR - b_[1]) / ((b_[1] - a_[1]) or 1)
    inner += [(r_floor - 0.002, FLOOR + 0.003), (r_floor - 0.010, FLOOR), (0.0, FLOOR)]
    prof = outer + inner; n_out = len(outer)
    lip = inner[0][1]
    shade = [1.0] * n_out + [0.07 + 0.93 * math.exp(-max(0.0, lip - z) / 0.010) for r, z in inner]
    bm = bmesh.new()
    vs = [bm.verts.new((r, 0, z)) for r, z in prof]
    for a_, b_ in zip(vs, vs[1:]): bm.edges.new((a_, b_))
    bmesh.ops.spin(bm, geom=bm.verts[:] + bm.edges[:], cent=(0, 0, 0), axis=(0, 0, 1), angle=math.tau, steps=96, use_duplicate=False)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    pidx = {}
    for v in bm.verts:   # оройн хажуу дүрсийн дугаар (хамгийн ойрын цэг)
        r, z = math.hypot(v.co.x, v.co.y), v.co.z
        pidx[v] = min(range(len(prof)), key=lambda j: (prof[j][0] - r) ** 2 + (prof[j][1] - z) ** 2)
    for fc in bm.faces: fc.material_index = 1 if all(pidx[v] >= n_out for v in fc.verts) else 0
    bm.verts.index_update(); vk = [shade[pidx[v]] for v in bm.verts]
    o = mesh_obj("Vase", bm, [glaze, inside_m]); smooth(o)
    me = o.data; ca = me.color_attributes.new("Color", "BYTE_COLOR", "POINT")   # орой бүрт (bmesh-ийн булангийн өнгө экспортлогдохгүй байв)
    for i, k in enumerate(vk): ca.data[i].color = (k, k, k, 1.0)
    me.color_attributes.active_color = ca; me.attributes.default_color_name = ca.name
    print(f"[props] celadon: hollow, wall {T * 1000:.0f} mm, floor {FLOOR * 100:.1f} cm, mouth r {inner[0][0] * 100:.1f} cm, "
          f"{len(o.data.polygons)} faces ({sum(1 for p in o.data.polygons if p.material_index == 1)} inside)")
    export("celadon", vcol=True)


for f in (compass, movable_type, jiaozi, fire_lance, celadon):
    if not ONLY or f.__name__ in ONLY: f()
