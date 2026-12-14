# Тан улсын үзмэрийн 3D загвар (Ли Юаний хажуугийн тавцан дээр гарна): Кайюань тунбао зоос, Алмазан судар,
# гурван өнгийн (саньцай) ваар. Морь, тэмээг зургаас TRELLIS.2-оор бүтээнэ (tools/blender/process_prop.py).
# Эх цэг = объектын доод төв (тавцангийн гадаргуу). Текстурыг эхлээд tools/props/make_tang_textures.py-оор зурна.
#   blender -b --factory-startup -P tools/blender/make_tang_props.py -- [гаргах хавтас, анхдагч models/props]
import bpy, bmesh, math, os, sys
from mathutils import Vector, Matrix

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = os.path.abspath(argv[0]) if argv else os.path.join(ROOT, "models", "props")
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
    p0, p1 = Vector(p0), Vector(p1); d = p1 - p0
    r = bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r0, radius2=r1, depth=d.length)
    rot = Vector((0, 0, 1)).rotation_difference(d.normalized()).to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=Matrix.Translation((p0 + p1) / 2) @ rot, verts=r["verts"])
    for f in {f for v in r["verts"] for f in v.link_faces}: f.material_index = mi
    return r["verts"]


def export(name):
    for o in bpy.context.scene.objects: o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, name + ".glb"), export_format="GLB", use_selection=True,
                              export_apply=True, export_yup=True, export_image_format="WEBP", export_image_quality=85)
    print(f"[tang] wrote {name}.glb")


# ---------- Кайюань тунбао (621): бодит зоосны зурагтай том хуулбар (Ø30 см, жинхэнэ нь 2.5 см), модон тулгуурт босоо ----------
# Нүүр (開元通寶) -Y тал руу (сайтад урагшаа), ар нь +Y. Ирмэг, нүхний эргэн тойрон бага зэрэг товгор.
def kaiyuan():
    reset()
    R, T, HOLE, RIM, N = 0.15, 0.016, 0.26, 0.0018, 128
    face = mat("CoinFace", (1, 1, 1), 0.3, 0.55, "kaiyuan_coin.png")
    edge = mat("Bronze", (0.42, 0.33, 0.2), 0.4, 0.5)
    wood = mat("Wood", (0.22, 0.12, 0.06), 0.0, 0.5)
    zc = 0.04 + R - 0.012   # зоосны төв (доод зах нь тулгуурын ангархайд)
    ts, hs = [0, 0.06, 0.075, 0.84, 0.86, 1.0], [1, 1, 0, 0, 1, 1]
    bm = bmesh.new(); uv = bm.loops.layers.uv.new()
    rings = {}
    for side in (-1, 1):
        for j, (t, h) in enumerate(zip(ts, hs)):
            row = []
            for i in range(N):
                a = i / N * math.tau; c, s = math.cos(a), math.sin(a)
                k = HOLE / max(abs(c), abs(s))   # дөрвөлжин нүх (хажуу нь тэнхлэгийн дагуу)
                x = (c * k * (1 - t) + c * t) * R; z = (s * k * (1 - t) + s * t) * R
                row.append(bm.verts.new((x, side * (T / 2 + RIM * h), zc + z)))
            rings[side, j] = row
    def uvs(f, side):
        for l in f.loops:
            x, z = l.vert.co.x / R, (l.vert.co.z - zc) / R
            l[uv].uv = ((0.25 + 0.25 * x) if side < 0 else (0.75 - 0.25 * x), 0.5 + 0.5 * z)
    for side in (-1, 1):
        for j in range(len(ts) - 1):
            a, b = rings[side, j], rings[side, j + 1]
            for i in range(N):
                q = (a[i], a[(i + 1) % N], b[(i + 1) % N], b[i])
                f = bm.faces.new(q if side > 0 else q[::-1]); f.material_index = 0; uvs(f, side)
    for j, mi in ((0, 1), (len(ts) - 1, 1)):   # нүхний хана, гадна ирмэг
        a, b = rings[-1, j], rings[1, j]
        for i in range(N):
            f = bm.faces.new((a[i], a[(i + 1) % N], b[(i + 1) % N], b[i])); f.material_index = mi; f.smooth = True
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh_obj("Coin", bm, [face, edge])
    bm = bmesh.new()
    box(bm, (0, 0, 0.02), (0.22, 0.09, 0.04))
    for s in (-1, 1):
        for x in (-0.07, 0.07): box(bm, (x, s * (T / 2 + RIM + 0.006), 0.065), (0.03, 0.01, 0.05))
    mesh_obj("Stand", bm, [wood])
    export("kaiyuan")


# ---------- Алмазан судар (868): налуу модон тавиур дээр задалсан ороомог ном (эхлэлийн зураг), зүүн талд нь ороосон үлдэгдэл ----------
def diamond():
    reset()
    W, H, A = 0.50, 0.36, math.radians(32)
    paper = mat("Sutra", (1, 1, 1), 0.0, 0.85, "diamond.jpg")
    back = mat("PaperBack", (0.72, 0.64, 0.48), 0.0, 0.9)
    wood = mat("Wood", (0.24, 0.13, 0.06), 0.0, 0.5)
    jade = mat("Jade", (0.62, 0.74, 0.62), 0.0, 0.3)
    # хавтангийн урд доод ирмэг суурин дээр (0.024 м) тулна
    zc = 0.024 + (H / 2 + 0.015) * math.sin(A) + 0.014 * math.cos(A)
    tilt = Matrix.Translation((0, 0.02, zc)) @ Matrix.Rotation(A, 4, "X")
    # хуудас (дээд тал = зураг; +Y = зургийн дээд тал)
    bm = bmesh.new(); uv = bm.loops.layers.uv.new()
    vs = box(bm, (0, 0, 0.0015), (W, H, 0.002))
    for f in {f for v in vs for f in v.link_faces}:
        f.material_index = 0 if f.normal.z > 0.9 else 1
        for l in f.loops: l[uv].uv = (l.vert.co.x / W + 0.5, l.vert.co.y / H + 0.5)
    # ороосон үлдэгдэл (зүүн): цаасан цилиндр + модон гол, хаш товчтой
    cyl(bm, (-W / 2 - 0.012, -H / 2, 0.026), (-W / 2 - 0.012, H / 2, 0.026), 0.026, 0.026, 32, 1)
    cyl(bm, (-W / 2 - 0.012, -H / 2 - 0.03, 0.026), (-W / 2 - 0.012, H / 2 + 0.03, 0.026), 0.007, 0.007, 12, 2)
    for s in (-1, 1): cyl(bm, (-W / 2 - 0.012, s * (H / 2 + 0.03), 0.026), (-W / 2 - 0.012, s * (H / 2 + 0.045), 0.026), 0.012, 0.012, 16, 3)
    cyl(bm, (W / 2 + 0.003, -H / 2, 0.005), (W / 2 + 0.003, H / 2, 0.005), 0.005, 0.005, 10, 2)   # эхлэлийн нимгэн мод
    bmesh.ops.transform(bm, matrix=tilt, verts=bm.verts)
    o = mesh_obj("Scroll", bm, [paper, back, wood, jade])
    for p in o.data.polygons: p.use_smooth = p.material_index != 0
    # тавиур: налуу хавтан, ар тулгуур, суурь
    bm = bmesh.new()
    vs = box(bm, (0, 0, -0.008), (W + 0.1, H + 0.03, 0.012))
    bmesh.ops.transform(bm, matrix=tilt, verts=vs)
    box(bm, (0, 0.02, 0.012), (W + 0.06, H * math.cos(A) + 0.02, 0.024))
    top = tilt @ Vector((0, H / 2, -0.014))
    for x in (-W / 2 + 0.03, W / 2 - 0.03): cyl(bm, (x, top.y - 0.01, 0.02), (x, top.y - 0.01, top.z), 0.012, 0.012, 10)
    front = tilt @ Vector((0, -H / 2 - 0.015, 0.0))
    box(bm, (0, front.y, front.z + 0.012), (W + 0.1, 0.012, 0.03))   # хуудсыг тогтоох урд хашлага
    mesh_obj("Lectern", bm, [wood])
    export("diamond_sutra")


# ---------- Гурван өнгийн (саньцай) таглаатай ваар — Тан улсын «мянган жилийн ваар» ----------
def sancai():
    reset()
    glaze = mat("Sancai", (1, 1, 1), 0.0, 0.32, "sancai.png")
    body = [(0.0, 0.0), (0.06, 0.0), (0.066, 0.006), (0.064, 0.016), (0.078, 0.04), (0.104, 0.08), (0.124, 0.13),
            (0.131, 0.168), (0.127, 0.2), (0.111, 0.233), (0.086, 0.256), (0.067, 0.266), (0.061, 0.274), (0.061, 0.286),
            (0.068, 0.292), (0.066, 0.297), (0.056, 0.296), (0.0, 0.29)]
    lid = [(0.0, 0.293), (0.07, 0.293), (0.077, 0.295), (0.078, 0.3), (0.069, 0.307), (0.049, 0.315), (0.03, 0.32),
           (0.02, 0.324), (0.022, 0.332), (0.026, 0.339), (0.022, 0.348), (0.012, 0.355), (0.0, 0.357)]
    def lathe(prof, vmap):
        bm = bmesh.new()
        vs = [bm.verts.new((r, 0, z)) for r, z in prof]
        for a, b in zip(vs, vs[1:]): bm.edges.new((a, b))
        bmesh.ops.spin(bm, geom=bm.verts[:] + bm.edges[:], cent=(0, 0, 0), axis=(0, 0, 1), angle=math.tau, steps=72, use_duplicate=False)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
        uv = bm.loops.layers.uv.new()
        for f in bm.faces:
            us = [math.atan2(l.vert.co.y, l.vert.co.x) / math.tau + 0.5 for l in f.loops]
            if max(us) - min(us) > 0.5: us = [u + 1 if u < 0.5 else u for u in us]   # оёдол
            for l, u in zip(f.loops, us): l[uv].uv = (u, vmap(l.vert.co.z))
        return bm
    o = mesh_obj("Jar", lathe(body, lambda z: min(z, 0.29) / 0.29 * 0.9), [glaze])
    for p in o.data.polygons: p.use_smooth = True
    o = mesh_obj("Lid", lathe(lid, lambda z: 0.9 + 0.1 * (z - 0.293) / 0.064), [glaze])
    for p in o.data.polygons: p.use_smooth = True
    export("sancai")


for f in (kaiyuan, diamond): f()   # ваарыг бодит зургаас tools/blender/make_sancai_jar.py бүтээнэ (sancai() — хуучин процедур хувилбар, дуудагдахгүй)
