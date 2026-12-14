# Хоёр хааны (Ли Юань, Жао Куанжин) гар, амыг засна — process_trellis.py-ийн гаргасан GLB-д дараа нь ажиллуулна.
#   blender -b --factory-startup -P tools/blender/fix_hands_mouth.py -- --in models/zhao.glb --out models/zhao.glb
# 1) Гар: хуучин «бээлий» гарыг (бүдүүн, ижил урт 4 хуруу, алга урагш харсан, ханцуйн хажуугаас цухуйсан) устгаж,
#    ханцуйн амсраас (биеийн торны ирмэгийн төв) гарсан шинэ гар бүтээнэ: хавтгай алга, өөр өөр урттай нарийн хуруу,
#    бага зэрэг бөхийсөн, алга нь бие рүүгээ харсан, эрхий хуруу урагш. Гар ясандаа (Hand.L/R) хатуу залгагдана.
#    Ханцуйн дотор үлдсэн хуучин гарын арьсан өнгийн хэлтэрхийг бараан (ханцуйн доторх сүүдэр) болгоно.
# 2) Ам: нүүрнээс урагш цухуйсан хавтгай дискийг (Mouth) устгаж, нүүрний гадаргууг дагасан наалтаар солино:
#    «Mouth» — амны хөндий (бараан), гадаргуунаас 1.2 мм; дээд ирмэгээрээ (амны шугам) нээгдэнэ (scale.y);
#    «LipLower» — доод уруул; index.html-ийн updateMouth эрүүний тэнхлэгийг (2.2 см дээш, 7.5 см хойш) тойруулж доош эргүүлнэ.
import bpy, bmesh, math, sys, argparse
import numpy as np
from mathutils import Vector, Matrix

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
ap = argparse.ArgumentParser()
ap.add_argument("--in", dest="inp", required=True); ap.add_argument("--out", required=True)
ap.add_argument("--hand-scale", type=float, default=1.0)
ap.add_argument("--lip", default="0.66,0.40,0.36", help="уруулын өнгө (sRGB 0..1)")
a = ap.parse_args(argv)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=a.inp)
scene = bpy.context.scene
for o in [o for o in scene.objects if o.type == "MESH" and o.name.startswith("Icosphere") and o.parent is None]:
    bpy.data.objects.remove(o)   # glTF импортлогчийн ясны дүрс — гаргахгүй
rig = next(o for o in scene.objects if o.type == "ARMATURE")
rig.data.pose_position = "REST"; bpy.context.view_layer.update()   # эцэг-хүүгийн тооцоог тайван байрлалаар
body = bpy.data.objects["Body"]; me = body.data; MW = body.matrix_world
skin_mat = bpy.data.materials.get("Skin"); line_mat = bpy.data.materials.get("HandLine")
line_mat.diffuse_color = (0.09, 0.05, 0.03, 1)
lb = next(n for n in line_mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"); lb.inputs["Base Color"].default_value = (0.06, 0.03, 0.018, 1)

# ---------- Биеийн текстур (хуучин гарын үлдэгдлийг будахад) ----------
bmat = me.materials[0]
img = next(n.image for n in bmat.node_tree.nodes if n.type == "TEX_IMAGE" and n.image)
TW, TH = img.size
PX = np.empty(TW * TH * 4, np.float32); img.pixels.foreach_get(PX); PX = PX.reshape(TH, TW, 4)
uvl = me.uv_layers.active.data

def face_rgb(p):
    u = sum(uvl[i].uv[0] for i in p.loop_indices) / p.loop_total; v = sum(uvl[i].uv[1] for i in p.loop_indices) / p.loop_total
    return PX[min(TH - 1, int(v * TH)), min(TW - 1, int(u * TW)), :3]

def paint_face(p, rgb):   # нүүрний UV гурвалжнуудыг өнгөөр дүүргэнэ
    uv = [Vector((uvl[i].uv[0] * TW, uvl[i].uv[1] * TH)) for i in p.loop_indices]
    for k in range(1, len(uv) - 1):
        A, B, C = uv[0], uv[k], uv[k + 1]
        x0, x1 = int(max(0, min(A.x, B.x, C.x) - 1)), int(min(TW - 1, max(A.x, B.x, C.x) + 1))
        y0, y1 = int(max(0, min(A.y, B.y, C.y) - 1)), int(min(TH - 1, max(A.y, B.y, C.y) + 1))
        if x1 < x0 or y1 < y0: continue
        X, Y = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
        d = (B.y - C.y) * (A.x - C.x) + (C.x - B.x) * (A.y - C.y)
        if abs(d) < 1e-9: continue
        l1 = ((B.y - C.y) * (X - C.x) + (C.x - B.x) * (Y - C.y)) / d; l2 = ((C.y - A.y) * (X - C.x) + (A.x - C.x) * (Y - C.y)) / d
        ins = (l1 >= -0.08) & (l2 >= -0.08) & (1 - l1 - l2 >= -0.08)
        sub = PX[y0:y1 + 1, x0:x1 + 1]; sub[ins, 0], sub[ins, 1], sub[ins, 2] = rgb

def is_skin(c):
    r, g, b = c * 255
    return b > 95 and 25 < r - b < 120 and r > g > b and g - b > 12

# ---------- 1. Гар ----------
bm = bmesh.new(); bm.from_mesh(me); bm.edges.ensure_lookup_table()
for side, s in (("L", 1), ("R", -1)):
    old = bpy.data.objects.get("Hand_" + side)
    if old: bpy.data.objects.remove(old)
    bone = rig.data.bones["Hand." + side]
    head = rig.matrix_world @ bone.head_local; tail = rig.matrix_world @ bone.tail_local; bdir = (tail - head).normalized()
    # ханцуйн амсар = гарын орчмын торны ирмэгийн төв
    pts = np.array([list(MW @ v.co) for e in bm.edges if e.is_boundary and (MW @ e.verts[0].co - head).length < 0.15 for v in e.verts])
    cuff = Vector(pts.mean(0)) if len(pts) > 20 else head
    # хуучин гарын арьсан өнгийн хэлтэрхий → ханцуйн доторх сүүдэр
    # хуучин гарын үлдэгдлийг ханцуйн (ойролцоох арьсан бус гадаргуугийн дундаж) өнгөөр будна
    near = [p for p in me.polygons if (MW @ p.center - cuff).length < 0.1]
    cols = [face_rgb(p) for p in near]; skinf = [is_skin(c) for c in cols]
    robe = np.median(np.array([c for c, k in zip(cols, skinf) if not k]), 0) * 0.9 if not all(skinf) else np.array([0.5, 0.45, 0.4])
    n_dark = 0
    for p, k in zip(near, skinf):
        if k: paint_face(p, robe); n_dark += 1
    # гарын тэнхлэгүүд: A = бугуй → хуруу (ясны чиглэл ба босоо доош хоёрын дунд), C = алганы тал (бие рүү), V = эрхий хуруу (урагш)
    A = (bdir * 0.55 + Vector((0, 0, -1)) * 0.45).normalized()
    C = Vector((-s, 0, 0)); C = (C - A * C.dot(A)).normalized()
    V = A.cross(C).normalized()
    if V.y > 0: V = -V
    wrist = cuff + A * 0.005   # бугуй ханцуйн амсар дээр (алга бүтнээрээ харагдана; бугуйн цилиндр ханцуй руу орно)
    S = a.hand_scale
    def P(aa, vv, cc): return wrist + A * (aa * S) + V * (vv * S) + C * (cc * S)
    parts = []
    # алга: бөөрөнхий хавтгай (урт 0.085, өргөн 0.07, зузаан 0.026)
    bpy.ops.mesh.primitive_cube_add(size=1)
    palm = bpy.context.active_object
    palm.matrix_world = Matrix.Translation(P(0.05, 0.0, 0.0)) @ Matrix(((A.x, V.x, C.x, 0), (A.y, V.y, C.y, 0), (A.z, V.z, C.z, 0), (0, 0, 0, 1))) @ Matrix.Diagonal((0.085 * S, 0.068 * S, 0.024 * S, 1))
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    bv = palm.modifiers.new("bev", "BEVEL"); bv.width = 0.011 * S; bv.segments = 3; bv.limit_method = "NONE"
    bpy.ops.object.modifier_apply(modifier=bv.name)
    parts.append(palm)
    # бугуй, хуруу, эрхий хуруу: Skin modifier-ийн араг
    pts_, rad_, edges_ = [], [], []
    def add(p, r, parent=None):
        pts_.append(p); rad_.append(r * S * 1.22); i = len(pts_) - 1   # Subdivision гөлгөршүүлэхэд нарийсдагийг нөхнө
        if parent is not None: edges_.append((parent, i))
        return i
    w0 = add(P(-0.045, 0.0, 0.0), 0.021); w1 = add(P(0.012, 0.0, 0.0), 0.02, w0)   # бугуй ханцуйн дотор
    def rotv(vec, axis, ang):
        axis = axis.normalized(); return vec * math.cos(ang) + axis.cross(vec) * math.sin(ang) + axis * axis.dot(vec) * (1 - math.cos(ang))
    # (алганы төгсгөл дэх үе, V дагуух байрлал, 3 үений урт, суурийн радиус, сарвайлт°)
    for a0, vv, segs, r0, fan in ((0.088, 0.024, (0.034, 0.021, 0.017), 0.0083, 5), (0.091, 0.0085, (0.037, 0.023, 0.018), 0.0086, 1),
                                  (0.089, -0.0075, (0.035, 0.022, 0.017), 0.0081, -2), (0.082, -0.0235, (0.027, 0.017, 0.014), 0.0072, -6)):
        k = add(P(a0 - 0.012, vv, 0.0), r0 * 1.05, w1)
        d = rotv(A, C, -math.radians(fan))   # + = эрхий хурууны тал руу
        p, r, prev = P(a0, vv, 0.001), r0, add(P(a0, vv, 0.001), r0, k)
        for sl, curl in zip(segs, (10, 16, 12)):
            d = rotv(d, d.cross(C), math.radians(curl))   # алганы тал руу нугална
            p = p + d * (sl * S); r *= 0.88; prev = add(p, r, prev)
    # эрхий хуруу: алганы урд (V) талаас, урагш-доош, алга руу бага зэрэг
    d = (A * math.cos(math.radians(24)) + V * math.sin(math.radians(24))).normalized()
    d = (d * math.cos(math.radians(30)) + C * math.sin(math.radians(30))).normalized()
    t0 = add(P(0.022, 0.026, 0.006), 0.0125, w1); p = P(0.022, 0.026, 0.006); r = 0.0118
    prev = t0
    for sl, curl in ((0.03, 8), (0.024, 14), (0.019, 12)):
        d = (d * math.cos(math.radians(curl)) + C * math.sin(math.radians(curl))).normalized()
        p = p + d * (sl * S); r *= 0.86; prev = add(p, r, prev)
    hm = bpy.data.meshes.new("HandSkel_" + side); hm.from_pydata([tuple(x) for x in pts_], edges_, []); hm.update()
    ho = bpy.data.objects.new("HandSkel_" + side, hm); scene.collection.objects.link(ho)
    bpy.ops.object.select_all(action="DESELECT"); ho.select_set(True); bpy.context.view_layer.objects.active = ho
    sk = ho.modifiers.new("skin", "SKIN"); sk.branch_smoothing = 0.5
    sv = hm.skin_vertices[0].data
    for i, r in enumerate(rad_): sv[i].radius = (r, r); sv[i].use_root = (i == 0)
    bpy.ops.object.modifier_apply(modifier=sk.name)
    parts.append(ho)
    # нэгтгэж гөлгөршүүлнэ
    bpy.ops.object.select_all(action="DESELECT")
    for o in parts: o.select_set(True)
    bpy.context.view_layer.objects.active = ho; bpy.ops.object.join()
    hand = bpy.context.active_object; hand.name = "Hand_" + side; hand.data.name = "Hand_" + side
    ss = hand.modifiers.new("sub", "SUBSURF"); ss.levels = 2; bpy.ops.object.modifier_apply(modifier=ss.name)
    hand.data.materials.clear(); hand.data.materials.append(skin_mat); hand.data.materials.append(line_mat)
    for poly in hand.data.polygons: poly.material_index = 0; poly.use_smooth = True
    so = hand.modifiers.new("line", "SOLIDIFY"); so.thickness = 0.0009; so.offset = 1.0; so.use_flip_normals = True
    so.material_offset = 1; so.use_rim = False; bpy.ops.object.modifier_apply(modifier=so.name)   # нимгэн хүрээ шугам
    mw = hand.matrix_world.copy(); hand.parent = rig; hand.parent_type = "BONE"; hand.parent_bone = "Hand." + side; hand.matrix_world = mw
    print(f"[fix] hand {side}: cuff {tuple(round(x, 3) for x in cuff)} bone head {tuple(round(x, 3) for x in head)} faces {len(hand.data.polygons)} darkened {n_dark}")
bm.free()
img.pixels.foreach_set(PX.ravel()); img.update()

# ---------- 2. Ам ----------
old = bpy.data.objects["Mouth"]; ov = [old.matrix_world @ v.co for v in old.data.vertices]
oc = sum(ov, Vector()) / len(ov); bpy.data.objects.remove(old)
mx, mz = oc.x, oc.z
near = [MW @ v.co for v in me.vertices if abs((MW @ v.co).z - mz) < 0.004 and abs((MW @ v.co).x - mx) < 0.004]
yf = min(p.y for p in near)   # нүүрний урд гадаргуу амны төвд
print(f"[fix] mouth line ({mx:.4f}, {yf:.4f}, {mz:.4f}); old disc protruded {(yf - oc.y) * 1000:.1f} mm")

def lip_rgb():
    return [float(x) for x in a.lip.split(",")]

def make_tex(name, W, H, draw):
    im = bpy.data.images.new(name, W, H, alpha=True)
    arr = np.zeros((H, W, 4), np.float32); draw(arr, W, H)
    im.pixels.foreach_set(arr.ravel()); im.pack(); return im

def mouth_draw(arr, W, H):   # амны хөндий: дээд ирмэг = амны шугам (v = 1), доош хонхойсон линз хэлбэр
    yy, xx = np.mgrid[0:H, 0:W]; u = (xx + 0.5) / W * 2 - 1; v = (yy + 0.5) / H   # v: 0 доор, 1 дээр
    bottom = 1 - 0.92 * np.clip(1 - u ** 2, 0, 1) ** 0.7     # доод ирмэг (төвд хамгийн доор)
    inside = (v <= 0.985) & (v >= bottom) & (np.abs(u) < 0.98)
    edge = np.clip(np.minimum((v - bottom) / 0.12, (0.985 - v) / 0.05), 0, 1) * np.clip((0.98 - np.abs(u)) / 0.08, 0, 1)
    depth = np.clip((v - bottom) / np.maximum(1e-3, 0.985 - bottom), 0, 1)
    col = np.stack([0.16 + 0.10 * (1 - depth), 0.05 + 0.03 * (1 - depth), 0.045 + 0.02 * (1 - depth)], -1)
    # шүд зурахгүй: хаалттай үед бүх зураг нимгэн шугамд шахагддаг тул цайвар зураас болж харагдана
    arr[..., :3] = col; arr[..., 3] = np.where(inside, edge, 0) * 0.97

def lip_draw(arr, W, H):     # доод уруул: дээд ирмэг амны шугам, доош бөөрөнхий
    yy, xx = np.mgrid[0:H, 0:W]; u = (xx + 0.5) / W * 2 - 1; v = (yy + 0.5) / H
    top = 0.97 - 0.05 * u ** 2; bot = 0.97 - 0.62 * np.clip(1 - u ** 2, 0, 1) ** 0.6
    t = np.clip((top - v) / np.maximum(1e-3, top - bot), 0, 1)
    alpha = np.clip(np.minimum((top - v) / 0.06, (v - bot) / 0.16), 0, 1) * np.clip((0.97 - np.abs(u)) / 0.15, 0, 1)
    base = np.array(lip_rgb()); hi = 1 + 0.18 * np.exp(-((t - 0.4) / 0.18) ** 2) * np.clip(1 - np.abs(u) / 0.6, 0, 1)
    shade = (0.78 + 0.22 * np.sin(np.pi * t))[..., None]
    arr[..., :3] = np.clip(base[None, None] * shade * hi[..., None], 0, 1); arr[..., 3] = alpha * 0.9

def decal(name, x0, x1, z0, z1, off, tex, origin):
    sel = [p for p in me.polygons if x0 <= (MW @ p.center).x <= x1 and z0 <= (MW @ p.center).z <= z1
           and (MW.to_3x3() @ p.normal).y < -0.25 and (MW @ p.center).y < yf + 0.02]
    vid = sorted({i for p in sel for i in p.vertices}); remap = {v: k for k, v in enumerate(vid)}
    N = {}
    for p in sel:
        for i in p.vertices: N.setdefault(i, Vector()); N[i] += MW.to_3x3() @ p.normal
    verts = [(MW @ me.vertices[i].co) + N[i].normalized() * off - origin for i in vid]
    dm = bpy.data.meshes.new(name); dm.from_pydata([tuple(v) for v in verts], [], [[remap[i] for i in p.vertices] for p in sel]); dm.update()
    uvd = dm.uv_layers.new(name="UVMap").data
    for poly in dm.polygons:
        for li in poly.loop_indices:
            co = dm.vertices[dm.loops[li].vertex_index].co + origin
            uvd[li].uv = ((co.x - x0) / (x1 - x0), (co.z - z0) / (z1 - z0))
    for poly in dm.polygons: poly.use_smooth = True
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    ti = nt.nodes.new("ShaderNodeTexImage"); ti.image = tex; ti.interpolation = "Linear"; ti.extension = "CLIP"
    nt.links.new(ti.outputs["Color"], bsdf.inputs["Base Color"]); nt.links.new(ti.outputs["Alpha"], bsdf.inputs["Alpha"])
    bsdf.inputs["Roughness"].default_value = 0.55
    m.surface_render_method = "BLENDED"; m.use_backface_culling = True
    dm.materials.append(m)
    o = bpy.data.objects.new(name, dm); scene.collection.objects.link(o); o.location = origin
    print(f"[fix] {name}: {len(sel)} faces")
    return o

origin = Vector((mx, yf, mz))
HM = 0.015   # амны хөндий бүрэн нээгдсэн өндөр (м)
mouth = decal("Mouth", mx - 0.017, mx + 0.017, mz - HM, mz + 0.0012, 0.0012, make_tex("MouthTex", 128, 64, mouth_draw), origin)
mouth.parent = rig; mouth.parent_type = "BONE"; mouth.parent_bone = "Head"
mouth.matrix_world = Matrix.Translation(origin) @ Matrix.Diagonal((1, 1, 0.12, 1))   # хаалттай: нимгэн шугам (scale.y 0.12)
lip = decal("LipLower", mx - 0.019, mx + 0.019, mz - 0.0115, mz - 0.0012, 0.0018, make_tex("LipTex", 128, 48, lip_draw), origin)
lw = Matrix.Translation(origin); lip.parent = rig; lip.parent_type = "BONE"; lip.parent_bone = "Head"; lip.matrix_world = lw
# эрүүний тэнхлэг: уруулаас 2.2 см дээш, 7.5 см хойш — index.html (updateMouth) уруулыг үүнийг тойруулж эргүүлнэ

# ---------- Гаргах ----------
rig.data.pose_position = "POSE"; bpy.context.view_layer.update()
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=a.out, export_format="GLB", use_selection=False, export_image_format="WEBP", export_image_quality=82,
                          export_skins=True, export_animations=True, export_animation_mode="ACTIONS", export_morph=False,
                          export_apply=False, export_yup=True)
print("[fix] wrote", a.out)
