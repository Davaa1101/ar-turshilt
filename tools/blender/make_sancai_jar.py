# Гурван өнгийн (саньцай) таглаатай ваар — бодит зургаас (Хонолулугийн урлагийн музей, #3009, CC0). 2-р алхам:
# tools/props/make_sancai_photo.py-ийн гаргасан профиль, текстураар эргэлтийн тор бүтээнэ.
#   «Jar»  — их бие (бодит зургийн текстур), амсрын ирмэг, дотор хана (шар хүрэн паалан), ёроол
#   «Lid»  — бөмбөгөр таг, бариул; доод тал нь шаталсан шавар, амсарт ордог цагираг ирмэгтэй. Эх цэг = тагны ирмэгийн төв
#            (js/exhibits.js-ийн lidDemo тагийг өргөж, хазайлгана)
#   «Rice» — амсар хүртэл дүүрэн будаа: товгор дэвсгэр (нягт будааны зураг) + ~700 будааны ширхэг (таг өргөхөд харагдана)
# Эх цэг = ваарны доод төв (тавцангийн гадаргуу). Урд тал (цэцэгтэй ногоон хавтас) = -Y (сайтад урагшаа, +Z).
#   blender -b --factory-startup -P tools/blender/make_sancai_jar.py -- [гаргах файл, анхдагч models/props/sancai.glb]
import bpy, bmesh, json, math, os, random, sys
from mathutils import Vector, Matrix

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = os.path.abspath(argv[0]) if argv else os.path.join(ROOT, "models", "props", "sancai.glb")
TEX = os.path.join(ROOT, ".cache", "props")
P = json.load(open(os.path.join(TEX, "sancai_profile.json")))

HEIGHT = 0.33                                   # бариулын оройгоос ёроол хүртэл (м)
Y_TOP, Y_BASE = P["lid"][0][0], P["body"][-1][0]
K = HEIGHT / (Y_BASE - Y_TOP)                   # зургийн нэгж → метр
N = 80                                          # тойргийн хэсэг
z_of = lambda y: (Y_BASE - y) * K

bpy.ops.wm.read_factory_settings(use_empty=True)


def mat(name, color=(1, 1, 1), rough=0.5, tex=None):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1); b.inputs["Metallic"].default_value = 0.0
    b.inputs["Roughness"].default_value = rough
    if tex:
        t = m.node_tree.nodes.new("ShaderNodeTexImage"); t.image = bpy.data.images.load(os.path.join(TEX, tex))
        m.node_tree.links.new(t.outputs["Color"], b.inputs["Base Color"])
    return m


def catmull(pts, sub=4):
    """Профилийн цэгүүдийг гөлгөр муруйгаар нягтруулна (Catmull-Rom); эхний, сүүлийн цэг хэвээр."""
    if len(pts) < 3: return pts
    out = []
    ext = [pts[0]] + pts + [pts[-1]]
    for i in range(1, len(ext) - 2):
        p0, p1, p2, p3 = (Vector(ext[j]) for j in (i - 1, i, i + 1, i + 2))
        for s in range(sub):
            t = s / sub; t2, t3 = t * t, t * t * t
            out.append(tuple(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3)))
    out.append(pts[-1])
    return out


def lathe(bm, uvl, segs, mi, vmap, flip=False):
    """segs: [(y, r), ...] хэсэг бүр тусдаа (заагт хурц ирмэг). vmap(y) → текстурын v. u = тойргийн байрлал."""
    for seg in segs:
        rings = []
        for (y, r) in seg:
            row = []
            for j in range(N):   # оёдлын цэгүүд нийтлэг (гэрэлтүүлэгт зураас гарахгүй), UV нь гадаргуу бүрт тусдаа
                a = math.tau * (j / N - 0.5)
                row.append(bm.verts.new((r * K * math.sin(a), -r * K * math.cos(a), z_of(y))))
            rings.append((row, vmap(y)))
        for (ra, va), (rb, vb) in zip(rings, rings[1:]):
            for j in range(N):
                j1 = (j + 1) % N
                q = (ra[j], ra[j1], rb[j1], rb[j])
                if flip: q = q[::-1]
                try: f = bm.faces.new(q)
                except ValueError: continue   # тэнхлэг дээрх давхардсан цэг (r = 0)
                f.material_index = mi; f.smooth = True
                uv = {ra[j]: (j / N, va), ra[j1]: ((j + 1) / N, va), rb[j1]: ((j + 1) / N, vb), rb[j]: (j / N, vb)}
                for l in f.loops: l[uvl].uv = uv[l.vert]


def obj(name, bm, mats, origin=(0, 0, 0)):
    bmesh.ops.remove_doubles(bm, verts=[v for v in bm.verts if v.co.xy.length < 1e-7], dist=1e-7)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    me.transform(Matrix.Translation(-Vector(origin)))
    o = bpy.data.objects.new(name, me); o.location = origin
    bpy.context.scene.collection.objects.link(o)
    for m in mats: me.materials.append(m)
    return o


def outward_check(o, z, label):
    """Их биеийн гадаргуугийн нормаль гадагшаа харж буй эсэх (тойргийн хамгийн өргөн хэсэгт)."""
    me = o.data; best = None
    for p in me.polygons:
        c = o.matrix_world @ p.center
        if abs(c.z - z) < 0.01 and (best is None or c.xy.length > best[0]): best = (c.xy.length, p)
    if best: print(f"[jar] {label} normal·radial =", round(best[1].normal.xy.normalized().dot((o.matrix_world @ best[1].center).xy.normalized()), 3))


body_tex = mat("SancaiBody", rough=0.32, tex="sancai_body.jpg")
lid_tex = mat("SancaiLid", rough=0.3, tex="sancai_lid.jpg")
inside = mat("SancaiInside", (0.42, 0.25, 0.08), 0.38)       # дотор талын шар хүрэн паалан
clay = mat("Clay", (0.66, 0.53, 0.38), 0.85)                   # паалангүй шавар (тагны доод тал)
rice_m = mat("Rice", (0.97, 0.95, 0.90), 0.42)
bed_m = mat("RiceBed", rough=0.75, tex="rice_bed.jpg")  # нягт будааны зураг (make_sancai_photo.py)

# ---------- Их бие ----------
body = [tuple(p) for p in P["body"]]          # (y, r) дээрээс доош: амсар → ёроол
vb0, vb1 = P["body_v"]
vbody = lambda y: 1 - (min(max(y, vb0), vb1) - vb0) / (vb1 - vb0)
neck = [p for p in body if p[0] <= 595]       # амсар → хүзүүний доод
torso = [p for p in body if p[0] >= 595]      # хүзүүний доод → ёроол
rim_r = neck[0][1]; RIM_IN = 442; FLOOR_Y = 548; IN_R = 432
segs_out = [
    [(Y_BASE, 0.0), (Y_BASE, torso[-1][1] * 0.97)],                          # ёроол
    [(Y_BASE, torso[-1][1] * 0.97)] + catmull(torso[::-1], 3),               # их бие (доороос дээш)
    catmull(neck[::-1], 3),                                                  # хүзүү
    [(neck[0][0], rim_r), (neck[0][0], RIM_IN)],                             # амсрын ирмэгийн дээд тал
]
segs_in = [
    [(neck[0][0], RIM_IN), (neck[0][0] + 18, IN_R + 4), (FLOOR_Y, IN_R)],     # дотор хана
    [(FLOOR_Y, IN_R), (FLOOR_Y, 0.0)],                                       # доторх ёроол (будааны доор)
]
bm = bmesh.new(); uvl = bm.loops.layers.uv.new()
lathe(bm, uvl, segs_out, 0, vbody)
lathe(bm, uvl, segs_in, 1, lambda y: 0.5)
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
jar = obj("Jar", bm, [body_tex, inside])
outward_check(jar, z_of(1001), "body")

# ---------- Таг ----------
lid = [tuple(p) for p in P["lid"]]
vl0, vl1 = P["lid_v"]
vlid = lambda y: 1 - (min(max(y, vl0), vl1) - vl0) / (vl1 - vl0)
knob = [p for p in lid if p[0] <= 186]
dome = [p for p in lid if p[0] >= 184]
LID_Y = lid[-1][0] + 2                         # тагны доод хавтгай (амсрын ирмэг дээр тулна: neck[0][0] = 452)
segs_lid = [catmull(knob, 3), catmull(dome, 3)]
segs_under = [
    [(lid[-1][0], lid[-1][1]), (LID_Y, 428)],                                # доод хавтгай цагираг
    [(LID_Y, 428), (LID_Y + 34, 424), (LID_Y + 36, 404)],                    # амсарт ордог цагираг ирмэг
    [(LID_Y + 36, 404), (LID_Y + 6, 398), (LID_Y - 10, 200), (LID_Y - 14, 0.0)],   # дотор талын хонхор
]
bm = bmesh.new(); uvl = bm.loops.layers.uv.new()
lathe(bm, uvl, segs_lid, 0, vlid)
lathe(bm, uvl, segs_under, 1, lambda y: 0.5)
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
lid_o = obj("Lid", bm, [lid_tex, clay], origin=(0, 0, z_of(neck[0][0])))
outward_check(lid_o, z_of(300), "lid")

# ---------- Будаа ----------
R_BED, Y_C, Y_E = IN_R + 2, neck[0][0] + 25, neck[0][0] + 74      # төв нь амсраас ~4 мм, захаараа ~12 мм доош
bed_y = lambda r: Y_C + (Y_E - Y_C) * (r / R_BED) ** 2
bm = bmesh.new(); uvl = bm.loops.layers.uv.new()
lathe(bm, uvl, [[(bed_y(R_BED * t), R_BED * t) for t in (0, 0.25, 0.5, 0.7, 0.85, 1.0)]], 1, lambda y: 0.5, flip=True)
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
for f in bm.faces:   # дээшээ харна; UV = хавтгай (дээрээс), текстур = амсрын диаметр
    if f.normal.z < 0: f.normal_flip()
    for l in f.loops: l[uvl].uv = (0.5 + l.vert.co.x / (2 * R_BED * K), 0.5 + l.vert.co.y / (2 * R_BED * K))
rnd = random.Random(868)
L, Wd = 7.0e-3, 2.6e-3                          # будааны ширхэг (м)
GR = []
for _ in range(700):
    rr = R_BED * 0.95 * math.sqrt(rnd.random()); a = rnd.random() * math.tau
    x, y = rr * K * math.cos(a), rr * K * math.sin(a)
    z = z_of(bed_y(rr)) + rnd.uniform(0.2, 1.4) * 1e-3
    # гадаргуугийн налууг дагаж хэвтэнэ (+ санамсаргүй хазайлт)
    slope = 2 * (Y_E - Y_C) * rr / R_BED ** 2   # dy/dr (зургийн нэгжээр) → z буурна
    tilt = Matrix.Rotation(math.atan(slope), 4, Vector((-math.sin(a), math.cos(a), 0)))
    m = Matrix.Translation((x, y, z)) @ tilt @ Matrix.Rotation(rnd.uniform(-0.35, 0.35), 4, "X") \
        @ Matrix.Rotation(rnd.random() * math.tau, 4, "Z") @ Matrix.Rotation(rnd.uniform(-0.2, 0.2), 4, "Y")
    s = rnd.uniform(0.85, 1.12)
    tips = [Vector((s * L / 2, 0, 0)), Vector((-s * L / 2, 0, 0))]
    ring = [Vector((0, s * Wd / 2 * math.cos(t * math.tau / 6), s * Wd / 2 * 0.8 * math.sin(t * math.tau / 6))) for t in range(6)]
    vs = [bm.verts.new(m @ p) for p in tips + ring]
    for t in range(6):
        for tip in (0, 1):
            f = bm.faces.new((vs[tip], vs[2 + t], vs[2 + (t + 1) % 6]) if tip == 0 else (vs[tip], vs[2 + (t + 1) % 6], vs[2 + t]))
            f.material_index = 0; f.smooth = True
bmesh.ops.recalc_face_normals(bm, faces=[f for f in bm.faces if f.material_index == 0])
rice = obj("Rice", bm, [rice_m, bed_m], origin=(0, 0, z_of(Y_C)))

tris = sum(len(p.vertices) - 2 for o in (jar, lid_o, rice) for p in o.data.polygons)
print("[jar] tris", tris, "height", round(HEIGHT, 3), "max r", round(max(r for _, r in body) * K, 4), "rim z", round(z_of(neck[0][0]), 4),
      "rice top z", round(z_of(Y_C), 4))
for img in bpy.data.images:
    if img.size[0] > 2048: img.scale(2048, 2048 * img.size[1] // img.size[0])
for o in bpy.context.scene.objects: o.select_set(True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_selection=True, export_apply=True, export_yup=True,
                          export_image_format="WEBP", export_image_quality=82)
print("[jar] wrote", OUT, os.path.getsize(OUT))
