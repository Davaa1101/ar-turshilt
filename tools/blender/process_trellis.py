# TRELLIS (эсвэл бусад зургаас-3D) хүний загварыг AR сайтад бэлдэх Blender скрипт.
#
# Ажиллуулах:
#   "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" -b --factory-startup -P tools/blender/process_trellis.py -- \
#       --in input.glb --out models/tang.glb --height 1.85 --faces 40000 --tex 1024 [--mouth-drop 0.29] [--yaw 0]
#
# Хийх зүйл:
#   1. Импортлоод нэг mesh болгоно, мөрний шугамаар (PCA) урд тийш (-Y Blender = +Z glTF) эргүүлнэ (--yaw-оор нэмж эргүүлж болно).
#   2. Өндрийг --height метр болгож, хөлийг шалан дээр, хөлийн голыг эх цэг дээр тавина.
#   3. Гурвалжны тоог --faces хүртэл багасгана (Decimate), текстурыг --tex px болгоно, металлаг байдлыг 0 болгоно (бараан харагдахгүй).
#   4. Root -> Spine -> Head араг яс, өндрөөр тооцсон жин (хүзүүгээр зөөлөн шилжилт).
#   5. Ярихад ам нээгдэх "Mouth" объект (бараан эллипс, Head ястай хамт хөдөлнө) — сайтын lip-sync үүнийг scale.y-ээр нээнэ.
#   6. Idle (6 сек), Talk (4 сек) animation, GLB гаргана.
import bpy, bmesh, sys, math, argparse
import numpy as np
from mathutils import Vector, Matrix, Euler

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
ap = argparse.ArgumentParser()
ap.add_argument("--in", dest="inp", required=True)
ap.add_argument("--out", required=True)
ap.add_argument("--height", type=float, default=1.85)
ap.add_argument("--faces", type=int, default=40000)
ap.add_argument("--tex", type=int, default=1024)
ap.add_argument("--yaw", type=float, default=0.0, help="нэмэлт эргэлт (градус, дээрээс харахад цагийн зүүний эсрэг)")
ap.add_argument("--mouth-drop", type=float, default=0.29, help="оройгоос ам хүртэлх зай (өндрийн хэсгээр биш, метрээр)")
ap.add_argument("--neck", type=float, default=0.0, help="хүзүүний өндөр (м); 0 бол өндрийн 0.84")
ap.add_argument("--decals", default="", help="JSON: лавлагаа зургийн хурц хэсгүүдийг (хээ, бүс) урдаас наах")
ap.add_argument("--tex-gain", type=float, default=1.0, help="суурь өнгөний гэрэлтүүлэг (1 = өөрчлөхгүй)")
ap.add_argument("--tex-sat", type=float, default=1.0, help="суурь өнгөний ханалт")
ap.add_argument("--views", default="", help="JSON: эргэн тойрны (turnaround) зургийн урд/ар/хажуу харагдацыг текстур руу тусгана")
ap.add_argument("--debug-dir", default="", help="тусгалын тааруулгын шалгах зургуудыг энд хадгална")
ap.add_argument("--remesh", type=float, default=0.0, help="voxel remesh хэмжээ (м), ж: 0.005 — цоорсон/толбот гадаргууг битүүлнэ (0 = үгүй)")
ap.add_argument("--hand-detail", action="store_true", help="гар, нүүрийг багасгахгүй, текстурын нягтыг өсгөнө (гар ×2.5, нүүр ×1.6)")
ap.add_argument("--new-hands", action="store_true", help="нийлсэн гарыг устгаад хуруу нь салсан шинэ гар бүтээнэ (Hand ясанд залгана)")
ap.add_argument("--no-rig", action="store_true", help="яс/ам/animation хийхгүй, зөвхөн текстуртай тор гаргана (Mixamo-д)")
ap.add_argument("--fbx", default="", help="--no-rig үед FBX (текстур шигтгэсэн) мөн гаргана")
ap.add_argument("--hat-wings", type=float, default=0.0, help="Сүн улсын малгайн хоёр далавчийн нийт урт (м), ж: 1.0 (0 = үгүй)")
ap.add_argument("--wing-drop", type=float, default=0.17, help="далавч малгайн оройгоос хэр доор (м)")
ap.add_argument("--arms", action="store_true", help="гарын яс (мөр-тохой-бугуй-гар) нэмж, гар хөдөлгөсөн Idle/Talk/Wave animation хийнэ (A-байрлалтай загварт)")
args = ap.parse_args(argv)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=args.inp)
meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
bpy.ops.object.select_all(action="DESELECT")
for o in meshes: o.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]
if len(meshes) > 1: bpy.ops.object.join()
obj = bpy.context.view_layer.objects.active
obj.name = "Body"
# эцэг объектуудаас салгаад хувиргалтыг хэрэглэнэ
bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
for o in list(bpy.context.scene.objects):
    if o is not obj: bpy.data.objects.remove(o, do_unlink=True)

def verts_np(o):
    co = np.empty(len(o.data.vertices) * 3, dtype=np.float64); o.data.vertices.foreach_get("co", co); return co.reshape(-1, 3)
def set_verts(o, v):
    o.data.vertices.foreach_set("co", v.astype(np.float32).ravel()); o.data.update()

V = verts_np(obj)
zmin, zmax = V[:, 2].min(), V[:, 2].max(); H = zmax - zmin
# --- 1. Урд тийш эргүүлэх: мөрний өндөр (оройгоос 18–24%) дэх оройнуудын XY-ийн гол тэнхлэг = мөрний шугам
band = V[(V[:, 2] > zmax - 0.24 * H) & (V[:, 2] < zmax - 0.18 * H)][:, :2]
band = band - band.mean(axis=0)
w, vecs = np.linalg.eigh(np.cov(band.T))
axis = vecs[:, np.argmax(w)]                       # мөрний шугам
ang = math.atan2(axis[1], axis[0])                  # X тэнхлэгтэй өнцөг
if ang > math.pi / 2: ang -= math.pi
if ang < -math.pi / 2: ang += math.pi
rot = -ang + math.radians(args.yaw)
c, s = math.cos(rot), math.sin(rot)
R = np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])
V = V @ R.T
print(f"[trellis] shoulder axis angle {math.degrees(ang):.1f} deg -> rotate {math.degrees(rot):.1f} deg")

# --- 2. Хэмжээ, байрлал: өндөр = --height, хөл шалан дээр, хөлийн гол эх цэг дээр
k = args.height / H
V = (V - np.array([0, 0, zmin])) * k
feet = V[V[:, 2] < 0.12 * args.height]
V[:, 0] -= (feet[:, 0].min() + feet[:, 0].max()) / 2
V[:, 1] -= (feet[:, 1].min() + feet[:, 1].max()) / 2
set_verts(obj, V)
Hm = args.height

# --- 3. Гурвалжны тоог багасгах
if args.remesh > 0:
    # Hunyuan3D-ийн "surface net" гадаргууд жижиг цооролт (цэгэн толбо) гардаг — нарийн voxel remesh-ээр битүүлнэ
    bpy.ops.object.select_all(action="DESELECT"); obj.select_set(True); bpy.context.view_layer.objects.active = obj
    rmm = obj.modifiers.new("vox", "REMESH"); rmm.mode = "VOXEL"; rmm.voxel_size = args.remesh
    bpy.ops.object.modifier_apply(modifier=rmm.name)
    sm = obj.modifiers.new("cs", "CORRECTIVE_SMOOTH"); sm.iterations = 4; sm.smooth_type = "LENGTH_WEIGHTED"
    bpy.ops.object.modifier_apply(modifier=sm.name)
    print(f"[trellis] voxel remesh {args.remesh} m -> {len(obj.data.vertices)} verts")
def hand_tips(P):   # A-байрлалын хоёр гарын хурууны үзүүр = 0.55–1.25 м өндөрт хамгийн гадна цэгүүд
    b = P[(P[:, 2] > 0.55) & (P[:, 2] < 1.25)]
    return [b[np.argmax(b[:, 0])], b[np.argmin(b[:, 0])]] if len(b) else []
nfaces = sum(len(p.vertices) - 2 for p in obj.data.polygons)
if nfaces > args.faces:
    m = obj.modifiers.new("dec", "DECIMATE"); m.ratio = args.faces / nfaces; m.use_collapse_triangulate = True
    if args.hand_detail:
        # Гар (хуруу), нүүрийг багасгахгүй — бусад хэсгийг л багасгана (vertex group = багасгах хэсэг)
        Vd = verts_np(obj); keep = np.zeros(len(Vd))
        for tp in hand_tips(Vd): keep = np.maximum(keep, 1 - np.clip((np.linalg.norm(Vd - tp, axis=1) - 0.10) / 0.04, 0, 1))
        face_zone = (Vd[:, 2] > 1.48) & (Vd[:, 2] < 1.72) & (np.abs(Vd[:, 0]) < 0.12) & (Vd[:, 1] < -0.03)
        keep = np.maximum(keep, face_zone * 0.7)
        vg = obj.vertex_groups.new(name="decimate")
        for val in np.unique(np.round(1 - keep, 2)):
            idx = np.where(np.round(1 - keep, 2) == val)[0].tolist()
            if idx: vg.add(idx, float(val), "REPLACE")
        m.vertex_group = "decimate"; m.vertex_group_factor = 1.0
        print(f"[trellis] hand detail: {int((keep > 0.5).sum())} verts kept from decimation")
    bpy.ops.object.modifier_apply(modifier=m.name)
    if "decimate" in obj.vertex_groups: obj.vertex_groups.remove(obj.vertex_groups["decimate"])
print(f"[trellis] faces {nfaces} -> {sum(len(p.vertices) - 2 for p in obj.data.polygons)}")
bpy.ops.object.shade_smooth()

def has_base_tex(o):
    for mat in o.data.materials:
        if mat and mat.use_nodes:
            b = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
            if b and b.inputs["Base Color"].links and b.inputs["Base Color"].links[0].from_node.type == "TEX_IMAGE": return True
    return False
if not obj.data.uv_layers or not has_base_tex(obj):
    # Текстургүй тор (ж: Hunyuan3D-2mv зөвхөн хэлбэр гаргадаг): UV задлаад хоосон текстур үүсгэнэ — өнгийг --views зурагнаас буулгана
    bpy.ops.object.select_all(action="DESELECT"); obj.select_set(True); bpy.context.view_layer.objects.active = obj
    bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.004)
    if args.hand_detail:
        # Гар (×2.5), нүүр (×1.6)-д текстурын илүү олон пиксел: тэдгээрийг тусад нь задлаад UV-г томруулж, бүгдийг дахин багцална
        bm = bmesh.from_edit_mesh(obj.data); uvl = bm.loops.layers.uv.active
        Vd = np.array([v.co[:] for v in bm.verts]); tips = hand_tips(Vd)
        def zone(f):
            c = np.array(f.calc_center_median()[:])
            if any(np.linalg.norm(c - tp) < 0.07 for tp in tips): return 2.5   # зөвхөн гар (ханцуйн ам биш — бие бүдгэрэхгүй)
            if 1.48 < c[2] < 1.72 and abs(c[0]) < 0.10 and f.normal.y < -0.4: return 1.6
            return 0.0
        zs = {f.index: zone(f) for f in bm.faces}
        def uv_area(f):
            u = [l[uvl].uv for l in f.loops]
            return abs(sum(u[i].x * u[(i + 1) % len(u)].y - u[(i + 1) % len(u)].x * u[i].y for i in range(len(u)))) / 2
        dens0 = sum(uv_area(f) for f in bm.faces) / sum(f.calc_area() for f in bm.faces)   # бүх биеийн текстурын нягт
        for k in (2.5, 1.6):
            for f in bm.faces: f.select_set(zs[f.index] == k)
            bmesh.update_edit_mesh(obj.data)
            bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.004)   # сонгосныг тусад нь (0–1 дүүргэж) задална
            bm = bmesh.from_edit_mesh(obj.data); uvl = bm.loops.layers.uv.active
            sel = [f for f in bm.faces if f.select]
            if sel:
                # smart_project сонгосон хэсгийг бүтэн UV талбайд сунгадаг тул нягтыг биеийнхтэй тэнцүүлээд k дахин өсгөнө
                dens = sum(uv_area(f) for f in sel) / max(sum(f.calc_area() for f in sel), 1e-9)
                k_lin = k * math.sqrt(dens0 / max(dens, 1e-12))
                cu = np.mean([l[uvl].uv[:] for f in sel for l in f.loops], axis=0)
                for f in sel:
                    for l in f.loops: l[uvl].uv = (cu[0] + (l[uvl].uv.x - cu[0]) * k_lin, cu[1] + (l[uvl].uv.y - cu[1]) * k_lin)
            bmesh.update_edit_mesh(obj.data)
            print(f"[trellis] hand detail: {len(sel)} faces get x{k:.0f} texture density")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.context.scene.tool_settings.use_uv_select_sync = True   # торын сонголт = UV сонголт (UV цонхгүй ажиллахад)
        bpy.ops.uv.pack_islands(rotate=True, margin=0.003)
    bpy.ops.object.mode_set(mode="OBJECT")
    img0 = bpy.data.images.new("BaseColor", args.tex, args.tex)
    img0.pixels.foreach_set(np.tile(np.array([0.5, 0.5, 0.5, 1.0], np.float32), args.tex * args.tex))
    mat0 = bpy.data.materials.new("Body"); mat0.use_nodes = True
    b0 = next(n for n in mat0.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    t0n = mat0.node_tree.nodes.new("ShaderNodeTexImage"); t0n.image = img0
    mat0.node_tree.links.new(t0n.outputs["Color"], b0.inputs["Base Color"])
    obj.data.materials.clear(); obj.data.materials.append(mat0)
    print(f"[trellis] untextured mesh: smart UV unwrap + blank {args.tex}px texture")

# Материал: металлаг 0, гөлгөр байдал дунд, текстурыг багасгана
for mat in obj.data.materials:
    if not mat or not mat.use_nodes: continue
    bsdf = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if bsdf:
        for name, val in (("Metallic", 0.0), ("Roughness", 0.62)):
            sock = bsdf.inputs.get(name)
            if sock:
                for l in list(sock.links): mat.node_tree.links.remove(l)
                sock.default_value = val
    # AO (occlusion) текстурыг авна: сайтын гэрэлтүүлэгт нүдний хонхорыг хэт харанхуй болгодог
    for n in mat.node_tree.nodes:
        if n.type == "GROUP" and n.node_tree and "gltf" in n.node_tree.name.lower():
            for inp in n.inputs:
                if "occlusion" in inp.name.lower():
                    for l in list(inp.links): mat.node_tree.links.remove(l)
    for n in mat.node_tree.nodes:
        if n.type == "TEX_IMAGE" and n.image and max(n.image.size) > args.tex:
            n.image.scale(args.tex, args.tex)
        if n.type == "TEX_IMAGE" and n.image:
            n.image.file_format = "JPEG"   # гаргахад JPEG (жижиг)
    # Суурь өнгийг тодруулах (TRELLIS-ийн өнгө бүдэг гардаг)
    base = bsdf.inputs["Base Color"].links[0].from_node if bsdf and bsdf.inputs["Base Color"].links else None
    if base and base.type == "TEX_IMAGE" and (args.tex_gain != 1 or args.tex_sat != 1):
        img = base.image; px = np.empty(len(img.pixels), dtype=np.float32); img.pixels.foreach_get(px); px = px.reshape(-1, 4)
        rgb = px[:, :3]; lum = (rgb @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32))[:, None]
        rgb = np.clip((lum + (rgb - lum) * args.tex_sat) * args.tex_gain, 0, 1); px[:, :3] = rgb
        img.pixels.foreach_set(px.ravel()); img.update()
    # хэрэглэгдэхгүй болсон текстурын зангилааг (металлаг/гөлгөр) устгана
    for n in list(mat.node_tree.nodes):
        if n.type == "TEX_IMAGE" and not any(l for o in n.outputs for l in o.links): mat.node_tree.nodes.remove(n)
    for n in list(mat.node_tree.nodes):
        if n.type == "SEPARATE_COLOR" and not any(l for o in n.outputs for l in o.links): mat.node_tree.nodes.remove(n)


# --- 3б. Олон талын тусгал: turnaround зургийн харагдац бүрийг өөрийн чиглэлээс текстур руу тусгаж холино
def project_views(obj, R, cfg_path, Hm, debug_dir=""):
    import json, os
    from mathutils.bvhtree import BVHTree
    debug_dir = os.path.abspath(debug_dir) if debug_dir else ""
    cfg = json.load(open(cfg_path, encoding="utf-8"))
    mat = obj.data.materials[0]
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    tex = bsdf.inputs["Base Color"].links[0].from_node.image
    T = tex.size[0]
    base = np.empty(T * T * 4, np.float32); tex.pixels.foreach_get(base); base = base.reshape(T, T, 4)   # мөр 0 = доод
    src = bpy.data.images.load(os.path.abspath(cfg["image"]))
    W_, H_ = src.size
    S = np.empty(W_ * H_ * 4, np.float32); src.pixels.foreach_get(S)
    S = S.reshape(H_, W_, 4)[::-1, :, :3].copy()                                                     # мөр 0 = дээд (зургийн пиксел)
    bg = np.array(cfg.get("bg", [226, 226, 218]), np.float32) / 255
    mask_img = None
    if cfg.get("mask"):   # дүрийн хуудастай ижил хэмжээтэй хар/цагаан маск (цагаан = дүрс)
        mi = bpy.data.images.load(os.path.abspath(cfg["mask"])); mw_, mh_ = mi.size
        MM = np.empty(mw_ * mh_ * 4, np.float32); mi.pixels.foreach_get(MM)
        mask_img = MM.reshape(mh_, mw_, 4)[::-1, :, 0] > 0.5

    def grow(m, allowed):          # m-ээс allowed дотор тархах (flood fill)
        while True:
            n = m.copy(); n[1:] |= m[:-1]; n[:-1] |= m[1:]; n[:, 1:] |= m[:, :-1]; n[:, :-1] |= m[:, 1:]; n &= allowed
            if (n == m).all(): return m
            m = n
    def erode(m, k):
        for _ in range(k):
            n = m.copy(); n[1:] &= m[:-1]; n[:-1] &= m[1:]; n[:, 1:] &= m[:, :-1]; n[:, :-1] &= m[:, 1:]; m = n
        return m
    def dilate(m, k):
        for _ in range(k):
            n = m.copy(); n[1:] |= m[:-1]; n[:-1] |= m[1:]; n[:, 1:] |= m[:, :-1]; n[:, :-1] |= m[:, 1:]; m = n
        return m
    def figure_mask(C):
        # дэвсгэр = ирмэгээс холбогдсон, дэвсгэртэй ойр эсвэл саарал сүүдэр (өнгөгүй, цайвар) пиксел
        lum = C.mean(-1); sat = C.max(-1) - C.min(-1)
        bgl = (np.abs(C - bg).sum(-1) < 0.18) | ((sat < 0.075) & (lum > 0.43))
        seed = np.zeros_like(bgl); seed[0] = bgl[0]; seed[-1] = bgl[-1]; seed[:, 0] |= bgl[:, 0]; seed[:, -1] |= bgl[:, -1]
        M = ~grow(seed, bgl)
        # хамгийн том хэсэг (голоос) — бичиг, шугамыг хасна
        cy, cx = np.array(M.shape) // 2
        ys, xs = np.nonzero(M); k = np.argmin((ys - cy) ** 2 + (xs - cx) ** 2)
        s0 = np.zeros_like(M); s0[ys[k], xs[k]] = True
        return grow(s0, M)

    def rotz(v, a):
        c, s = math.cos(a), math.sin(a); return np.array([c * v[0] - s * v[1], s * v[0] + c * v[1], v[2]])

    V = verts_np(obj)
    # Текселүүдийн 3D байрлал, нормаль (UV гурвалжнуудыг растерчилна)
    me = obj.data; me.calc_loop_triangles()
    nt = len(me.loop_triangles)
    tl = np.empty(nt * 3, np.int32); me.loop_triangles.foreach_get("loops", tl)
    tv = np.empty(nt * 3, np.int32); me.loop_triangles.foreach_get("vertices", tv)
    uv = np.empty(len(me.loops) * 2, np.float32); me.uv_layers.active.data.foreach_get("uv", uv); uv = uv.reshape(-1, 2)
    vn = np.empty(len(me.vertices) * 3, np.float32)
    try: me.vertex_normals.foreach_get("vector", vn)
    except Exception: me.vertices.foreach_get("normal", vn)
    vn = vn.reshape(-1, 3)
    TUV = (uv[tl] * T - 0.5).reshape(nt, 3, 2); TP = V[tv].reshape(nt, 3, 3); TN = vn[tv].reshape(nt, 3, 3)
    P = np.zeros((T, T, 3), np.float32); NN = np.zeros((T, T, 3), np.float32); cov = np.zeros((T, T), bool)
    TI = np.zeros((T, T), np.int32)   # тексел бүрийн гурвалжин (жинхэнэ хавтгай нормалийг авахад)
    FNt = np.empty(nt * 3, np.float32); me.loop_triangles.foreach_get("normal", FNt); FNt = FNt.reshape(nt, 3)
    lo = np.floor(TUV.min(1)).astype(int).clip(0, T - 1); hi = np.ceil(TUV.max(1)).astype(int).clip(0, T - 1)
    for t in range(nt):
        (ax, ay), (bx, by), (cx_, cy_) = TUV[t]
        den = (bx - ax) * (cy_ - ay) - (cx_ - ax) * (by - ay)
        if abs(den) < 1e-9: continue
        Y, X = np.mgrid[lo[t, 1]:hi[t, 1] + 1, lo[t, 0]:hi[t, 0] + 1]
        px, py = X - ax, Y - ay
        l1 = (px * (cy_ - ay) - (cx_ - ax) * py) / den; l2 = ((bx - ax) * py - px * (by - ay)) / den; l0 = 1 - l1 - l2
        ins = (l0 >= -1e-4) & (l1 >= -1e-4) & (l2 >= -1e-4)
        if not ins.any(): continue
        L = np.stack([l0[ins], l1[ins], l2[ins]], 1)
        P[Y[ins], X[ins]] = L @ TP[t]; NN[Y[ins], X[ins]] = L @ TN[t]; cov[Y[ins], X[ins]] = True; TI[Y[ins], X[ins]] = t
    iy, ix = np.nonzero(cov)
    pts = P[iy, ix].astype(np.float64); nrm = NN[iy, ix].astype(np.float64)
    nrm /= np.maximum(np.linalg.norm(nrm, axis=1, keepdims=True), 1e-9)
    fnrm = FNt[TI[iy, ix]].astype(np.float64)   # гурвалжны хавтгай нормаль (хонхорт гөлгөрүүлсэн нормаль хэт "урагш" харсан болдог)
    print(f"[views] {len(iy)} texels on {T}x{T}")
    # Загварын гар (A-байрлалын хурууны үзүүр) орчмын текселүүд
    band = pts[(pts[:, 2] > 0.55) & (pts[:, 2] < 1.25)]
    tips = [band[np.argmax(band[:, 0])], band[np.argmin(band[:, 0])]] if len(band) else []
    near_hand = np.zeros(len(pts), bool)
    for tp in tips: near_hand |= np.linalg.norm(pts - tp, axis=1) < 0.13
    hand_core = np.zeros(len(pts), bool)
    for tp in tips: hand_core |= np.linalg.norm(pts - tp, axis=1) < cfg.get("hand_radius", 0.10)
    print(f"[views] hand tips {[np.round(t, 2).tolist() for t in tips]}, core texels {int(hand_core.sum())} of {len(pts)}")
    bvh = BVHTree.FromObject(obj, bpy.context.evaluated_depsgraph_get())

    def sample(C, x, y):   # bilinear
        x0_, y0_ = np.floor(x).astype(int), np.floor(y).astype(int); fx, fy = (x - x0_)[:, None], (y - y0_)[:, None]
        return C[y0_, x0_] * (1 - fx) * (1 - fy) + C[y0_, x0_ + 1] * fx * (1 - fy) + C[y0_ + 1, x0_] * (1 - fx) * fy + C[y0_ + 1, x0_ + 1] * fx * fy
    def visible(idx, d):   # гадаргуугаас камер руу туяа — өөр юманд мөргөвөл далд
        dv = Vector(d); org = pts[idx] + d * 0.004 + nrm[idx] * 0.001
        return np.array([bvh.ray_cast(Vector(o), dv, 4.0)[0] is None for o in org], bool)
    def project(p, sc, idx):
        return (pts[idx] @ p["r"]) * sc + p["c0"], p["t0"] + (Hm - pts[idx, 2]) * sc

    ref = None   # лавлах (FRONT) харагдацын өнгө: бусад харагдацын эргэлтийг өнгөөр тааруулахад
    vlist = []
    for vw in cfg["views"]:
        x0, y0, x1, y1 = vw["rect"]; C = S[y0:y1, x0:x1]
        if vw.get("mirror"): C = C[:, ::-1].copy()   # зурагт буруу тал руу харсан профайлыг толин тусгалаар нөгөө тал болгоно
        if mask_img is not None:   # дүрсний маскийг урьдчилан бэлдсэн (цагаан дээл саарал дэвсгэрээс өнгөөр ялгарахгүй)
            M = mask_img[y0:y1, x0:x1].copy()
            if vw.get("mirror"): M = M[:, ::-1].copy()
        else:
            M = figure_mask(C)
        Me = erode(M, 2)
        rows = np.nonzero(M.any(1))[0]; top, bot = rows[0], rows[-1]
        sc = (bot - top) / Hm                                                        # пиксел / метр
        d0 = R @ np.array(vw["dir"], float); r0 = R @ np.array(vw["right"], float)    # TRELLIS-ийн оролтын зургийн хүрээнээс
        # (1) Эргэлт бүрт дүрсний тоймоор (silhouette) хамгийн сайн хэвтээ/босоо шилжилт
        h, w = M.shape; Md = M[::2, ::2]; cands = []
        ya, yb = vw.get("yaw_range", [-12, 12])
        for dl in np.radians(np.arange(ya, yb + 0.1, 1.5)):
            r = rotz(r0, dl); uu = V @ r
            col = ((uu - np.median(uu)) * sc + w / 2) / 2; row = (top + (Hm - V[:, 2]) * sc) / 2
            Mm = np.zeros_like(Md); ok = (col >= 0) & (col < Md.shape[1] - 1) & (row >= 0) & (row < Md.shape[0] - 1)
            Mm[row[ok].astype(int), col[ok].astype(int)] = True; Mm = erode(dilate(Mm, 2), 1)
            best = (-1, dl, 0, 0)
            for dx in range(-30, 31):
                Ms = np.roll(Mm, dx, axis=1)
                for dy in (-1, 0, 1):
                    Mt = np.roll(Ms, dy, axis=0)
                    iou = (Mt & Md).sum() / max(1, (Mt | Md).sum())
                    if iou > best[0]: best = (iou, dl, dx, dy)
            cands.append(best)
        def params(cand, ddx=0):
            iou, dl, dx, dy = cand; r = rotz(r0, dl); d = rotz(d0, dl)
            return dict(iou=iou, dl=dl, r=r, d=d, c0=w / 2 - np.median(V @ r) * sc + 2 * dx + ddx, t0=top + 2 * dy)
        if vw.get("fit") == "color" and ref is not None:
            # (2) Тойм нь эргэлтийг сайн тодорхойлдоггүй (гарын байрлал зурагт өөр) тул FRONT-оор будагдсан
            #     текселүүдийн өнгөтэй хамгийн сайн таарах эргэлт, шилжилтийг сонгоно (хээ, бүс хоёр дахин гарахгүй)
            ri, rc = ref; trials = []
            for cand in cands:
                for ddx in (-4, -2, 0, 2, 4):
                    p = params(cand, ddx)
                    g = np.nonzero((nrm[ri] @ p["d"]) > 0.25)[0]
                    col, row = project(p, sc, ri[g])
                    k = (col >= 0) & (col < w - 1) & (row >= 0) & (row < h - 1); g, col, row = g[k], col[k], row[k]
                    k = Me[row.round().astype(int), col.round().astype(int)]; g, col, row = g[k], col[k], row[k]
                    err = np.abs(sample(C, col, row) - rc[g]).mean() if len(g) > 500 else 9.0
                    trials.append((err, p))
            err, p = min(trials, key=lambda t: t[0])
            print(f"[views] {vw['name']}: colour fit err {err:.3f}")
        else:
            p = params(max(cands, key=lambda c: c[0]))
        print(f"[views] {vw['name']}: IoU {p['iou']:.3f}, yaw {math.degrees(p['dl']):+.1f} deg, {sc:.1f} px/m")
        Ci = C * 255; R_, G_, B_ = Ci[..., 0], Ci[..., 1], Ci[..., 2]
        # арьс: дулаан цайвар (B > 110, G - B > 18); дээлийн шар (B < 100), ягаан энгэр (G - B ~ 19 хүрэхгүй), ирмэг, хатгамлын
        # гялбаа зэрэг нарийн/жижиг зүйлсийг нээлтээр (том хэсгээс (erode 3) эхэлж бүх холбоотой арьс — нарийн хуруу — руу тэлээд, хүрээ шугамд 6 px нэмнэ) хасна, үлдсэн нь гар, нүүр
        skin = (B_ > 110) & (R_ - B_ > 25) & (R_ - B_ < 110) & (R_ > G_) & (G_ > B_) & (G_ - B_ > 18)
        Dm = np.zeros(M.shape, np.float32); mm = M.copy()   # зургийн дүрсний ирмэг хүртэлх зай (px, 12 хүртэл)
        for _ in range(12): mm = erode(mm, 1); Dm += mm
        vlist.append(dict(name=vw["name"], edge_dist=Dm, hand_mask=dilate(grow(erode(skin, 3), dilate(skin, 2)), 6), head_power=vw.get("head_power", cfg.get("power", 4)), hxf=vw.get("head_exclude_front"), zmin=vw.get("z_min"), torso_front=vw.get("torso_front"),
                          C=C, M=Me, d=p["d"], r=p["r"], sc=sc, c0=p["c0"], t0=p["t0"], Mfull=M))
        if vw.get("reference"):
            g = np.nonzero(nrm @ p["d"] > 0.6)[0]
            col, row = project(p, sc, g)
            k = (col >= 0) & (col < w - 1) & (row >= 0) & (row < h - 1); g, col, row = g[k], col[k], row[k]
            k = Me[row.round().astype(int), col.round().astype(int)]; g, col, row = g[k], col[k], row[k]
            k = visible(g, p["d"]); ref = (g[k], sample(C, col[k], row[k]))
        if debug_dir:
            dbg = np.zeros((h, w, 4), np.float32); dbg[..., 3] = 1; dbg[..., 1] = M * 0.6
            col = (V @ p["r"]) * sc + p["c0"]; row = p["t0"] + (Hm - V[:, 2]) * sc
            ok = (col >= 0) & (col < w) & (row >= 0) & (row < h)
            dbg[row[ok].astype(int), col[ok].astype(int), 0] = 1
            im = bpy.data.images.new("dbg_" + vw["name"], w, h); im.pixels.foreach_set(dbg[::-1].ravel())
            im.filepath_raw = os.path.join(debug_dir, f"fit_{vw['name']}.png"); im.file_format = "PNG"; im.save()


    power = cfg.get("power", 4); w0 = cfg.get("fallback", 0.03)
    acc = np.zeros((len(iy), 3)); wsum = np.zeros(len(iy))
    mc = np.zeros(len(iy))   # аль нэг зураг тухайн цэгийг хэр шууд харсан (хамгийн их n·d) — бага бол зөвхөн хажуунаас "долоосон" сунасан өнгө
    dom = np.full(len(iy), -1); wbest = np.zeros(len(iy))   # аль зураг давамгайлсан (шалгах горимд)
    for vw in vlist:
        C, M = vw["C"], vw["M"]; h, w = M.shape
        # толгойд (head_z-ээс дээш) хажуугийн зургийн профиль нүүр хацар дээр "хоёр дахь нүүр" болж буухгүйн тулд илүү хурц жин
        pw = np.where(pts[:, 2] > cfg.get("head_z", 99.0), vw.get("head_power", power), power)
        wt = np.clip(nrm @ vw["d"], 0, 1) ** pw
        if cfg.get("hand_views") and vw["name"] not in cfg["hand_views"]: wt[hand_core] = 0   # гарыг зөвхөн (урд) зургаар — хажуугийн зурагт гар өөр газар
        if vw["zmin"] is not None: wt[pts[:, 2] < vw["zmin"]] = 0   # зөвхөн энэ өндрөөс дээш (ж: 3/4 зураг зөвхөн толгойд)
        if vw["hxf"] is not None:   # толгойд урагш харсан (нүүр, хацар) текселийг хажуугийн зургаар будахгүй
            wt[(pts[:, 2] > cfg.get("head_z", 99.0)) & (nrm @ (R @ np.array([0.0, -1.0, 0.0])) > vw["hxf"])] = 0
        tf = vw.get("torso_front")
        if tf:   # {"z": [z0, z1], "cos": c}: хажуугийн зурагт гар өмнөө нийлсэн (загварт хажуудаа) — их биеийн урд талыг
            # энэ зургаар будвал гар, ханцуйн хүрээ шугам "сүнс гар" болж буудаг тул урагш харсан текселийг алгасна
            wt[(pts[:, 2] > tf["z"][0]) & (pts[:, 2] < tf["z"][1]) & (nrm @ (R @ np.array([0.0, -1.0, 0.0])) > tf["cos"])] = 0
        col = (pts @ vw["r"]) * vw["sc"] + vw["c0"]; row = vw["t0"] + (Hm - pts[:, 2]) * vw["sc"]
        ok = (wt > 1e-3) & (col >= 0) & (col < w - 1) & (row >= 0) & (row < h - 1)
        ok[ok] = M[row[ok].round().astype(int), col[ok].round().astype(int)]
        eg = cfg.get("edge_guard")
        if eg:
            # Зургийн дүрсний ирмэг орчим (хар хүрээ шугам, сүүдэр) загварын ирмэгтэй яг таардаггүй тул тэнд жинг бууруулна —
            # эс бөгөөс ханцуй-биеийн хонхорт урт бараан судал буудаг. Толгойд (сахал, малгайн далавч нарийн) хэрэглэхгүй.
            oi = np.nonzero(ok)[0]
            de = vw["edge_dist"][row[oi].round().astype(int), col[oi].round().astype(int)]
            tq = np.clip((de - eg[0]) / (eg[1] - eg[0]), 0, 1); fq = tq * tq * (3 - 2 * tq)
            fq = np.where(pts[oi, 2] > cfg.get("head_z", 99.0), 1.0, fq)
            wt[oi] *= fq
        # харагдах эсэх: гадаргуугаас камер руу туяа — өөр юманд мөргөвөл далд
        dv = Vector(vw["d"]); sel = np.nonzero(ok)[0]
        org = pts[sel] + vw["d"] * 0.004 + nrm[sel] * 0.001
        vis = np.array([bvh.ray_cast(Vector(o), dv, 4.0)[0] is None for o in org], bool)
        sel = sel[vis]
        # Зурагт гар биеийн хажууд унжсан ч загварт гар ханцуйны үзүүрт (A-байрлал) байдаг — зургийн гарыг (арьс + хүрээ)
        # загварын гараас хол, толгойноос доош текселд будахгүй (эс бөгөөс дээлийн хажууд "сүнс гар" гарна)
        hit = vw["hand_mask"][row[sel].round().astype(int), col[sel].round().astype(int)]
        drop = hit & ~near_hand[sel] & (pts[sel, 2] < cfg.get("head_z", 1.47) - 0.12)
        if drop.any(): print(f"[views] {vw["name"]}: {int(drop.sum())} ghost-hand texels skipped")
        sel = sel[~drop]
        mc[sel] = np.maximum(mc[sel], np.minimum(nrm[sel] @ vw["d"], fnrm[sel] @ vw["d"]))
        x, y = col[sel], row[sel]; x0_, y0_ = np.floor(x).astype(int), np.floor(y).astype(int)
        fx, fy = (x - x0_)[:, None], (y - y0_)[:, None]
        c = C[y0_, x0_] * (1 - fx) * (1 - fy) + C[y0_, x0_ + 1] * fx * (1 - fy) + C[y0_ + 1, x0_] * (1 - fx) * fy + C[y0_ + 1, x0_ + 1] * fx * fy
        acc[sel] += wt[sel, None] * c; wsum[sel] += wt[sel]
        bt = wt[sel] > wbest[sel]; dom[sel[bt]] = vlist.index(vw); wbest[sel[bt]] = wt[sel][bt]
        print(f"[views] {vw['name']}: {len(sel)} texels painted ({vis.mean() * 100:.0f}% visible)")
    if cfg.get("fallback_mode", "trellis") == "nearest":
        # TRELLIS-ийн текстурт найдахгүй (заримдаа бүтэн хар гардаг): зурагт харагдаагүй тексел (мөрний орой, ханцуйн дотор,
        # ул) 3D-д хамгийн ойр, зурагнаас будагдсан текселийн өнгийг авна
        from mathutils.kdtree import KDTree
        lo_c, hi_c = cfg.get("conf_cos", [0.0, 0.0])
        good = (wsum > 0.05) & (mc >= hi_c)   # ханцуй-биеийн хонхор зэрэг ямар ч зураг шууд хардаггүй хэсгийг эх сурвалж болгохгүй
        pure = np.zeros_like(acc); pure[good] = acc[good] / wsum[good, None]
        bc = cfg.get("bad_color")
        if bc:   # толгойн хэсэгт (хүзүүвчээс дээш) дэвсгэр/ирмэгээс орсон цайвар саарал толбыг хөршөөр нь дахин будна
            lum_ = pure.mean(1); sat_ = pure.max(1) - pure.min(1)
            bad = good & (pts[:, 2] > bc["z_min"]) & (lum_ > bc["lum_min"]) & (sat_ < bc["sat_max"])
            good &= ~bad; acc[bad] = 0; wsum[bad] = 0
            print(f"[views] {int(bad.sum())} light-grey head texels refilled")
        # Гарын (A-байрлалын хурууны үзүүр орчмын) өнгийг далд гадаргуу руу (ханцуйн доторлогоо, гарын ард) тараахгүй —
        # эс бөгөөс гар өргөхөд ханцуйн дотор арьсан толбо гарч ирнэ
        src_ok = good & ~near_hand
        print(f"[views] {int((good & near_hand).sum())} hand texels excluded as fill source")
        gi = np.nonzero(src_ok)[0]
        kd = KDTree(len(gi))
        for j, i in enumerate(gi): kd.insert(pts[i], j)
        kd.balance()
        ga = np.nonzero(good)[0]; kda = KDTree(len(ga))   # гарын далд хэсэг (алганы ар гэх мэт) гарынхаа өнгийг авна
        for j, i in enumerate(ga): kda.insert(pts[i], j)
        kda.balance()
        fill = pure.copy()
        for i in np.nonzero(~good)[0]:
            fill[i] = pure[ga[kda.find(pts[i])[1]]] if near_hand[i] else pure[gi[kd.find(pts[i])[1]]]
        base[iy, ix, :3] = (acc + w0 * fill) / (wsum + w0)[:, None]
        if hi_c > 0:
            # Шууд харагдаагүй (зөвхөн налуу өнцгөөс) цэгүүд: сунасан судал, хээний оронд хамгийн ойрын тод хэсгийн өнгө
            t_ = np.clip((mc - lo_c) / (hi_c - lo_c), 0, 1); conf = t_ * t_ * (3 - 2 * t_)
            cf = cfg.get("crease_fill")
            if cf:
                # Биеийн хонхор (ханцуй-биеийн завсар): ойрын цэгээс авахад "шат" шиг судал гардаг тул дээлийн
                # дундаж шар өнгийг бага зэрэг бараан (сүүдэр) болгож будна; хар (малгай, гутал), хөх (бүс) хэсгийг хэвээр
                body_z = (pts[:, 2] > 0.15) & (pts[:, 2] < cfg.get("head_z", 1.47) - 0.05)
                if cfg.get("robe_color"):   # дээлийн өнгийг тохиргоонд өгсөн (жишээ нь цагаан дээл)
                    rc = np.array(cfg["robe_color"], float) / 255
                    use = body_z & (np.abs(fill - rc).max(1) < 0.22) & ~near_hand
                    fill = fill.copy(); fill[use] = rc * cf
                else:
                    rp = pure[good] * 255; isr = (rp[:, 2] < 105) & (rp[:, 0] - rp[:, 2] > 60)
                    if isr.sum() > 100:
                        robe_ref = np.median(pure[good][isr], 0) * cf
                        use = body_z & (fill.mean(1) > 0.12) & (fill[:, 0] > fill[:, 2] + 0.05) & ~near_hand
                        fill = fill.copy(); fill[use] = robe_ref
            base[iy, ix, :3] = base[iy, ix, :3] * conf[:, None] + fill * (1 - conf[:, None])
        bgc_ = cfg.get("belt_guard")
        if bgc_:
            bgc_ = bgc_ if isinstance(bgc_, dict) else {}   # {"color": "red", "halfwidth": 0.27} — анхдагч нь хөх бүс
            red_belt = bgc_.get("color") == "red"
            # Бүс зөвхөн их биеийн гадаргуу дээр (бүсэлхийн өндөрт хамгийн дотор давхарга) байна. Зурагт бүс харагдах газар
            # загварт ханцуй унжиж байвал бүсний хөх/цагаан өнгө ханцуйн дээр буудаг — тэдгээрийг ойрын дээлийн өнгөөр солино
            cols = base[iy, ix, :3]; c255 = cols * 255
            blue = (c255[:, 2] > c255[:, 0] + 25) & (c255[:, 2] > 80)
            if red_belt:   # улаан бүс (цагаан дээл): зөвхөн улаан өнгө — цагаан/саарлыг бүс гэж үзвэл дээл бүхэлдээ орно
                blue = (c255[:, 0] > c255[:, 1] + 35) & (c255[:, 0] > c255[:, 2] + 30) & (c255[:, 0] > 70)
            front_blue = blue & (np.abs(pts[:, 0]) < 0.1) & (mc > 0.8) & (pts[:, 2] > 0.5) & (pts[:, 2] < cfg.get("head_z", 1.47) - 0.12)   # хүзүүвч, нүүр биш
            if front_blue.sum() > 50:
                zb = np.median(pts[front_blue, 2])
                lum_ = cols.mean(1); sat_ = cols.max(1) - cols.min(1)
                zone = np.abs(pts[:, 2] - zb) < bgc_.get("zone", 0.07)   # бүсний өндрөөс дээш/доош (м)
                cool = (c255[:, 2] >= c255[:, 0] - 5) & (lum_ > 0.3)          # саарал/хөхөвтөр (дээл үргэлж улаан > хөх)
                belt_like = zone & (blue if red_belt else (blue | ((lum_ > 0.6) & (sat_ < 0.18)) | cool))
                # Бүсний өнгөтэй цэгүүдийг 1 см-ийн торонд 3D-д холбоост хэсгүүдэд хуваана: жинхэнэ бүс нь бүсэлхийг тойрсон
                # том тууз (урд, ар), ханцуйн дээр буусан хэсгүүд нь жижиг салангид арлууд — тэдгээрийг ойрын дээлийн өнгөөр будна
                bi = np.nonzero(belt_like)[0]
                cell = np.floor(pts[bi] / 0.01).astype(np.int64)
                keys = {}
                for j, c in enumerate(map(tuple, cell)): keys.setdefault(c, []).append(j)
                lab = {}; comps = []
                for c0_ in keys:
                    if c0_ in lab: continue
                    stack = [c0_]; lab[c0_] = len(comps); members = []
                    while stack:
                        cc = stack.pop(); members += keys[cc]
                        for dx in (-1, 0, 1):
                            for dy in (-1, 0, 1):
                                for dz in (-1, 0, 1):
                                    nn_ = (cc[0] + dx, cc[1] + dy, cc[2] + dz)
                                    if nn_ in keys and nn_ not in lab: lab[nn_] = len(comps); stack.append(nn_)
                    comps.append(np.array(members))
                sizes = np.array([len(m) for m in comps]); big = sizes.max() if len(sizes) else 0
                small = [m for m in comps if len(m) < cfg.get("belt_min_frac", 0.15) * big]
                out_ = bi[np.concatenate(small)] if small else np.array([], int)
                # зурагт бүс төвөөс ~0.19 м хүртэл л байдаг; түүнээс гадагш, урагш хардаггүй бүсний өнгө = ханцуй дээр буусан
                side_ = np.nonzero(belt_like & (np.abs(pts[:, 0]) > bgc_.get("halfwidth", cfg.get("belt_halfwidth", 0.16))) & ((fnrm[:, 1] > -0.3) | red_belt))[0]   # улаан бүс урдаа ч их биеэс гадна байдаггүй
                out_ = np.union1d(out_, side_)
                if red_belt and len(out_):
                    # хассан бүсний хэсгийн бараан хүрээ шугам (1.5 см дотор, ханцуйн тал) — үлдвэл хоосон "хүрээ" харагдана
                    from mathutils.kdtree import KDTree as _KD
                    kd_ = _KD(len(out_))
                    for j_, i_ in enumerate(out_): kd_.insert(pts[i_], j_)
                    kd_.balance()
                    cand_ = np.nonzero(zone & (lum_ < 0.55) & (np.abs(pts[:, 0]) > bgc_.get("halfwidth", 0.16)))[0]
                    rim_ = np.array([i_ for i_ in cand_ if kd_.find(pts[i_])[2] < 0.015], int)
                    out_ = np.union1d(out_, rim_)
                if len(out_):
                    # ханцуйн доорх (зурагт харагддаггүй) бүсний хэсэг — завсраар харагдахад дээлийн сүүдэртэй шар өнгөтэй
                    if cfg.get("robe_color"): robe_sh = np.array(cfg["robe_color"], float) / 255 * cfg.get("crease_fill", 0.85)
                    else:
                        rp = cols[good] * 255; isr = (rp[:, 2] < 105) & (rp[:, 0] - rp[:, 2] > 60)
                        robe_sh = np.median(cols[good][isr], 0) * cfg.get("crease_fill", 0.85)
                    base[iy[out_], ix[out_], :3] = robe_sh
                if os.environ.get("BELT_DEBUG"):
                    bl = np.nonzero(belt_like)[0]; base[iy[bl], ix[bl], :3] = np.array([1.0, 0.0, 1.0])
                print(f"[views] belt guard: belt at z={zb:.3f}, {len(comps)} pieces (largest {big}), {len(small)} small pieces + {len(side_)} on sleeves = {len(out_)} texels repainted")
            print(f"[views] {int((conf < 0.5).sum())} grazing-only texels replaced by nearest clear surface")
        print(f"[views] filled {int((~good).sum())} unseen texels from the nearest painted surface")
    else:
        # Зурагт харагдаагүй хэсгүүд (мөрний орой, ханцуйн дотор) TRELLIS-ийн өнгөтэй үлдэнэ — түүнийг зургийн өнгөнд
        # ойртуулна: хоёулаа байгаа текселүүдээр сувгийн (R,G,B) харьцааг олж бүх текстурт хэрэглэнэ
        sure = wsum > 0.3
        gain = (acc[sure] / wsum[sure, None]).mean(0) / np.maximum(base[iy[sure], ix[sure], :3].mean(0), 1e-3)
        gain = np.clip(gain, 0.7, 1.6)
        base[..., :3] = np.clip(base[..., :3] * gain, 0, 1)
        print(f"[views] TRELLIS colour gain to match drawings: R{gain[0]:.2f} G{gain[1]:.2f} B{gain[2]:.2f}")
        old = base[iy, ix, :3]
        new = (acc + w0 * old) / (wsum + w0)[:, None]
        # Хар хэсгүүд (малгай, гутал) хар хэвээр: зураг, загварын хормой/хүрээ бага зэрэг зөрөхөд гутал дээр шар толбо гардаг
        lum = lambda c: c @ np.array([0.2126, 0.7152, 0.0722])
        keep = np.clip((0.16 - lum(old)) / 0.06, 0, 1) * np.clip((lum(new) - lum(old) - 0.12) / 0.1, 0, 1)
        base[iy, ix, :3] = new * (1 - keep[:, None]) + old * keep[:, None]
        print(f"[views] kept {int((keep > 0.5).sum())} dark texels (hat/shoes)")
    rd = cfg.get("roundels")
    if rd:
        # Мөрний дугуй хээ: урд, хажуу, ар зураг бүрт мөрний хээ өөр газар зурагдсан тул тусгалаар 2–3 хуулбар нь
        # бие биенээсээ зөрж, хагарсан/давхардсан хээ гардаг. Хажуугийн зургаас хээний төв, радиусыг авч, дээжийн
        # (swatch) цэвэр хээг гадаргуугийн дагуу (3D зай + нэг гадаргуу эсэхийг геодез замаар) нэг удаа наана,
        # эргэн тойрных нь хээний хэлтэрхийг дээлийн шараар будна.
        import heapq
        ev_ = np.empty(len(me.edges) * 2, np.int32); me.edges.foreach_get("vertices", ev_); ev_ = ev_.reshape(-1, 2)
        el_ = np.linalg.norm(V[ev_[:, 0]] - V[ev_[:, 1]], axis=1)
        nbr = [[] for _ in range(len(V))]
        for (a_, b_), l_ in zip(ev_.tolist(), el_.tolist()): nbr[a_].append((b_, l_)); nbr[b_].append((a_, l_))
        tri3 = tv.reshape(-1, 3)[TI[iy, ix]]
        sw = rd["swatch"]; scx, scy, srad = sw["center"][0], sw["center"][1], sw["radius"]
        clear = rd.get("clear", 1.3); clear_top = rd.get("clear_top", clear); cmax = max(clear, clear_top)
        c0_ = base[iy, ix, :3] * 255
        isr = (c0_[:, 2] < 105) & (c0_[:, 0] - c0_[:, 2] > 60) & (c0_.mean(1) > 90) & (pts[:, 2] > 0.9) & (pts[:, 2] < 1.4)
        robe_ref = np.median(base[iy[isr], ix[isr], :3], 0)
        for st in rd["stamps"]:
            vw = next(v for v in vlist if v["name"] == st["view"]); vc = next(v for v in cfg["views"] if v["name"] == st["view"])
            x0, y0, x1, y1 = vc["rect"]
            ccol = st["center"][0] - x0; crow = st["center"][1] - y0
            if vc.get("mirror"): ccol = (x1 - x0) - 1 - ccol
            s_ = (ccol - vw["c0"]) / vw["sc"]; z_ = Hm - (crow - vw["t0"]) / vw["sc"]
            q = vw["r"] * s_; q[2] = z_; q = q + vw["d"] * 3.0
            hit = bvh.ray_cast(Vector(q), Vector(-vw["d"]), 6.0)[0]
            if hit is None: print(f"[views] roundel {st['view']}: centre ray missed"); continue
            c = np.array(hit); Rm = st["radius"] / vw["sc"]
            if rd.get("snap", "outer") == "outer":
                # Зурагт гар биеийн хажууд, загварт A-байрлалд — хажуугийн зургийн тааруулга мөрийг урагш шилжүүлдэг.
                # Хээг тухайн өндөрт мөрний хамгийн гадна цэг дээр (урд, ар хоёр талаас тэнцүү харагдахаар) төвлөрүүлнэ
                sd = np.sign(c[0])
                band_ = np.nonzero((np.abs(pts[:, 2] - c[2]) < 0.01) & (pts[:, 0] * sd > 0.1))[0]
                xm = (pts[band_, 0] * sd).max(); ob = band_[pts[band_, 0] * sd > xm - 0.02]
                h2 = bvh.ray_cast(Vector((sd * 2.0, float(np.median(pts[ob, 1])), c[2])), Vector((-sd, 0.0, 0.0)), 4.0)[0]
                if h2 is not None: c = np.array(h2)
            near = np.linalg.norm(pts - c, axis=1) < 0.03
            n0 = nrm[near].mean(0); n0 /= np.linalg.norm(n0)
            eu = np.array([0.0, 0.0, 1.0]) - n0 * n0[2]; eu /= np.linalg.norm(eu)          # зургийн дээш
            er = vw["r"] - n0 * (vw["r"] @ n0) - eu * (vw["r"] @ eu); er /= np.linalg.norm(er)   # зургийн баруун
            # Гадаргуугаар (ирмэгийн дагуу) хэр хол вэ — ханцуйн доорх их бие, ханцуйн дотор тал 3D-д ойр ч зам нь хол
            dist = np.full(len(V), np.inf); heap = []
            for vi in np.nonzero((np.linalg.norm(V - c, axis=1) < 0.02) & (vn @ n0 > 0.3))[0]:
                dist[vi] = np.linalg.norm(V[vi] - c); heap.append((dist[vi], vi))
            heapq.heapify(heap); lim = Rm * cmax * 1.6 + 0.03
            while heap:
                dd, a_ = heapq.heappop(heap)
                if dd > dist[a_] or dd > lim: continue
                for b_, l_ in nbr[a_]:
                    if dd + l_ < dist[b_]: dist[b_] = dd + l_; heapq.heappush(heap, (dd + l_, b_))
            rel = pts - c; L = np.linalg.norm(rel, axis=1); dg = dist[tri3].mean(1); rr = L / Rm
            # Торны завсар/нугалаас болж геодез зам урт гарах тохиолдолд: нормалийн дагуу гадагш туяа юуг ч мөргөхгүй бол
            # (дээр нь өөр давхарга байхгүй) гаднах гадаргуу гэж үзнэ
            face_ok = nrm @ n0 > -0.3
            outer = np.zeros(len(pts), bool)
            for j in np.nonzero(face_ok & (rr < cmax))[0]:
                outer[j] = bvh.ray_cast(Vector(pts[j] + nrm[j] * 0.002), Vector(nrm[j]), 0.10)[0] is None
            on = face_ok & ((np.isfinite(dg) & (dg < 1.3 * L + 0.02)) | outer)
            ang = np.arctan2(rel @ eu, rel @ er)
            k = np.nonzero(on & (rr < 1.0))[0]
            stamp = sample(S, scx + rr[k] * np.cos(ang[k]) * srad, scy - rr[k] * np.sin(ang[k]) * srad)
            al = (1 - np.clip((rr[k] - 0.9) / 0.1, 0, 1))[:, None]
            base[iy[k], ix[k], :3] = base[iy[k], ix[k], :3] * (1 - al) + stamp * al
            # хээний гадна цагираг: дээлийн шараас ялгаатай (хээний хэлтэрхий) текселийг шар болгоно; бараан хүрээ шугамыг үлдээнэ
            # мөрний орой (хээнээс дээш, хүзүүвч хүртэл) — ямар ч зураг шууд хардаггүй тул хэлтэрхий, судал их; тэнд илүү өргөн цэвэрлэнэ
            ce = clear + (clear_top - clear) * np.clip(np.sin(ang), 0, 1)
            g = np.nonzero(on & (rr >= 0.97) & (rr < ce))[0]
            cg = base[iy[g], ix[g], :3]; lg = cg.mean(1)
            frag = (np.abs(cg - robe_ref).mean(1) > rd.get("frag_diff", 0.07)) & (lg > 0.16)
            fade = np.clip((ce[g] - rr[g]) / (ce[g] - 1.0) * 2, 0, 1)[:, None]      # гадна ирмэг рүү зөөлөн
            gi_ = g[frag]; base[iy[gi_], ix[gi_], :3] = cg[frag] * (1 - fade[frag]) + robe_ref * fade[frag]
            print(f"[views] roundel {st['view']}: centre {np.round(c, 3).tolist()}, n {np.round(n0, 2).tolist()}, R {Rm:.3f} m, "
                  f"{len(k)} texels stamped, {int(frag.sum())} fragment texels cleared")
            if os.environ.get("ROUNDEL_DEBUG"):
                inr = rr < 1.0
                print(f"[views]   inside R: far-by-surface {int((inr & ~(dg < 1.3 * L + 0.02)).sum())} (of them outer {int((inr & ~(dg < 1.3 * L + 0.02) & outer).sum())}), "
                      f"facing-away {int((inr & ~face_ok).sum())}, skipped {int((inr & ~on).sum())}")
                m_ = np.nonzero((rr < ce) & ~on)[0]; base[iy[m_], ix[m_], :3] = np.array([1.0, 0.0, 0.0])
                m_ = np.nonzero(on & (rr >= 0.97) & (rr < ce))[0]; base[iy[m_], ix[m_], :3] = base[iy[m_], ix[m_], :3] * 0.5 + np.array([0, 0.5, 0.5])
    bt_ = cfg.get("boots")
    if bt_:
        # Гутал: хар түрий + цагаан ул. Хөлийн хурууны орой, өсгий дээшээ/доошоо харсан тул ямар ч зураг шууд хардаггүй —
        # зургийн цагаан ул, шалны саарал шугам, дэвсгэр тэнд саарал толбо болж буудаг. Өнгөгүй (хар/саарал/цагаан)
        # текселийг шалнаас өндрөөр нь ул (sole_h-аас доош) ба түрий гэж хувааж, түрийн цайвар толбыг гутлын хараар,
        # улыг нэг жигд цагаан өнгөөр будна. Дээлийн шар, ягаан энгэр өнгөтэй тул хөндөхгүй.
        cols = base[iy, ix, :3]; lum_ = cols.mean(1); sat_ = cols.max(1) - cols.min(1)
        zf = pts[:, 2].min()
        cand = (pts[:, 2] < zf + bt_.get("z_max", 0.15)) & (sat_ < bt_.get("sat_max", 0.12))
        h_ = pts[:, 2] - zf; sh = bt_.get("sole_h", 0.02)
        sole = cand & (h_ < sh); upper = cand & (h_ >= sh)
        dark = upper & (lum_ < 0.22)
        if dark.sum() > 50 and (sole & (lum_ > 0.5)).sum() > 20:
            black = np.median(cols[dark], 0); white = np.median(cols[sole & (lum_ > 0.5)], 0)
            t_ = np.clip((lum_ - 0.18) / 0.12, 0, 1)[:, None]                    # цайвар толбо -> хар (зөөлөн ирмэгтэй)
            u_ = np.nonzero(upper)[0]; base[iy[u_], ix[u_], :3] = cols[u_] * (1 - t_[u_]) + black * t_[u_]
            s_ = np.nonzero(sole)[0]; base[iy[s_], ix[s_], :3] = white
            print(f"[views] boots: floor z={zf:.3f}, {len(u_)} upper texels ({int((t_[u_, 0] > 0.5).sum())} light spots -> black "
                  f"{np.round(black * 255).astype(int).tolist()}), {len(s_)} sole texels -> {np.round(white * 255).astype(int).tolist()}")
            if os.environ.get("BOOT_DEBUG"):
                base[iy[s_], ix[s_], :3] = np.array([0.0, 1.0, 1.0]); base[iy[u_], ix[u_], :3] = np.array([1.0, 0.0, 1.0]) * 0.5 + base[iy[u_], ix[u_], :3] * 0.5
    hs = cfg.get("hand_sharpen", 0.0)
    if hs > 0 and hand_core.any():
        # Гарын бүсэд өнгийг арьс / дээл / хүрээ шугам гэсэн 3 бүлэгт ангилж, бүлгийн дундаж руу ойртуулна —
        # бүдэг холимог (арьс+шар) арилж, хуруу дээлээс тод салж харагдана
        hc = np.nonzero(hand_core)[0]; cols = base[iy[hc], ix[hc], :3].astype(np.float64); c255 = cols * 255
        R_, G_, B_ = c255[:, 0], c255[:, 1], c255[:, 2]
        is_skin = (B_ > 110) & (R_ - B_ > 25) & (R_ - B_ < 110) & (R_ > G_) & (G_ > B_) & (G_ - B_ > 18)
        is_robe = (B_ < 100) & (R_ - B_ > 70) & (R_ >= G_)
        if is_skin.sum() > 20 and is_robe.sum() > 20:
            refs = np.stack([np.median(cols[is_skin], 0), np.median(cols[is_robe], 0), np.array([0.22, 0.15, 0.10])])
            cls = np.argmin(((cols[:, None, :] - refs[None]) ** 2).sum(-1), 1)
            lum = cols.mean(1, keepdims=True); rl = refs[cls].mean(1, keepdims=True)
            target = np.clip(refs[cls] * (0.75 + 0.25 * lum / np.maximum(rl, 1e-3)), 0, 1)   # бага зэрэг сүүдэр хадгална
            base[iy[hc], ix[hc], :3] = cols * (1 - hs) + target * hs
            print(f"[views] hand sharpen: {len(hc)} texels -> skin {int((cls == 0).sum())}, robe {int((cls == 1).sum())}, line {int((cls == 2).sum())}")
    if os.environ.get("VIEWS_DEBUG"):
        # шалгах горим: тексел бүрийг давамгайлсан зургийн өнгөөр (урд=улаан, 3/4=улбар, 3/4 толь=ягаан, зүүн=ногоон, баруун=цэнхэр, ар=шар, бөглөсөн=саарал)
        pal = np.array([[1, 0, 0], [1, 0.5, 0], [1, 0.4, 0.8], [0, 0.8, 0], [0, 0.3, 1], [1, 1, 0]], float)
        dc = np.where(dom[:, None] >= 0, pal[np.clip(dom, 0, len(pal) - 1)], 0.5)
        base[iy, ix, :3] = dc * (0.35 + 0.65 * base[iy, ix, :3].mean(1, keepdims=True))
    # арлуудын ирмэгээс гадагш хэдэн пиксел сунгана (нэхээс/залгаас, алсаас харахад mipmap-д харанхуй зураас гарахгүй)
    filled = cov.copy(); rgb = base[..., :3]
    for _ in range(12):
        a = np.zeros_like(rgb); n = np.zeros((T, T))
        for sy, sx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            f = np.roll(filled, (sy, sx), (0, 1)); a += np.roll(rgb, (sy, sx), (0, 1)) * f[..., None]; n += f
        new = (~filled) & (n > 0); rgb[new] = a[new] / n[new, None]; filled |= new
    base[..., :3] = rgb
    tex.pixels.foreach_set(base.ravel()); tex.update()
    if debug_dir:
        tex.save_render(os.path.join(debug_dir, "texture.png"))
    print(f"[views] coverage: {(wsum > 0.01).mean() * 100:.0f}% of texels from the drawings")
    return vlist

if args.views:
    project_views(obj, R, args.views, Hm, args.debug_dir)

# --- 3в. Шинэ гар: Hunyuan-ий нийлсэн "бээлий" гарыг устгаад хуруу нь тус тусдаа салсан гар бүтээнэ
HAND_TIPS, HAND_OBJS = {}, {}
def replace_hands(obj, neck):
    # Hunyuan-ий гар хуруу нь нийлсэн "бээлий" тул: (1) шууны шугамаар бугуйгаас цааших хэсгийг таслан авч,
    # (2) оронд нь араг яс (Skin modifier) + Subdivision-оор хуруу нь салсан гөлгөр гар бүтээж, нимгэн хар хүрээ нэмнэ
    from mathutils import Matrix
    me = obj.data
    mat = me.materials[0]; bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    tex = bsdf.inputs["Base Color"].links[0].from_node.image; T = tex.size[0]
    px = np.empty(T * T * 4, np.float32); tex.pixels.foreach_get(px); px = px.reshape(T, T, 4)
    uv = np.empty(len(me.loops) * 2, np.float32); me.uv_layers.active.data.foreach_get("uv", uv); uv = uv.reshape(-1, 2)
    lv = np.empty(len(me.loops), np.int32); me.loops.foreach_get("vertex_index", lv)
    xy = np.clip((uv * T).astype(int), 0, T - 1)
    vc = np.zeros((len(me.vertices), 3)); cnt = np.zeros(len(me.vertices))
    np.add.at(vc, lv, px[xy[:, 1], xy[:, 0], :3]); np.add.at(cnt, lv, 1); vc = vc / np.maximum(cnt, 1)[:, None] * 255
    R_, G_, B_ = vc[:, 0], vc[:, 1], vc[:, 2]
    skin = (B_ > 110) & (R_ - B_ > 25) & (R_ - B_ < 110) & (R_ > G_) & (G_ > B_) & (G_ - B_ > 18)
    skin_rgb = np.median(vc[skin] / 255, 0) if skin.sum() > 20 else np.array([0.85, 0.72, 0.6])
    V = verts_np(obj)
    hx_ = V[(V[:, 2] > neck) & (V[:, 2] < neck + 0.12)][:, 0].mean()
    doomed = np.zeros(len(V), bool)
    sk = bpy.data.materials.new("Skin"); sk.use_nodes = True
    sb = next(n for n in sk.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    sb.inputs["Base Color"].default_value = (*[float(x) ** 2.2 for x in skin_rgb], 1); sb.inputs["Roughness"].default_value = 0.6
    ol = bpy.data.materials.new("HandLine"); ol.use_nodes = True
    ob = next(n for n in ol.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    ob.inputs["Base Color"].default_value = (0.035, 0.018, 0.01, 1); ob.inputs["Roughness"].default_value = 0.9
    ol.use_backface_culling = True; sk.use_backface_culling = True
    for side, tag in ((1, "L"), (-1, "R")):
        b = V[(V[:, 2] > 0.55) & (V[:, 2] < 1.25)]
        tip = b[np.argmax(b[:, 0] * side)]
        sh = np.array([hx_ + side * 0.17, 0.0, neck - 0.05])
        u = tip - sh; u[1] *= 0.5; u /= np.linalg.norm(u)                     # шууны чиглэл (гар үргэлжилнэ)
        wn = np.array([0.0, -1.0, 0.0]); wn -= u * (wn @ u); wn /= np.linalg.norm(wn)   # алга урагш
        v = np.cross(wn, u); v = v if v[0] * side > 0 else -v                   # гадагш (эрхий хуруу)
        Lh = 0.145
        wrist = tip - u * Lh
        # (1) хуучин гар: бугуйн хавтгайгаас цааш, шууны тэнхлэгээс 6.5 см дотор
        rel = V - wrist; t = rel @ u; radial = np.linalg.norm(rel - np.outer(t, u), axis=1)
        is_robe = (B_ < 105) & (R_ - B_ > 60)                                    # шар даавуу (ханцуй) — үлдээнэ
        reg = (t > 0.015) & (t < Lh + 0.06) & ((radial < 0.035) | ((radial < 0.07) & ~is_robe))
        doomed |= reg
        HAND_TIPS[tag] = tip
        # (2) шинэ гар: локал (a = бугуй->хуруу, bb = гадагш, c = алганы тал) — Skin modifier-ийн араг
        def Pw(a, bb, c): return wrist + u * a + v * bb + wn * c
        def rot(vec, axis, ang):
            axis = axis / np.linalg.norm(axis); return vec * math.cos(ang) + np.cross(axis, vec) * math.sin(ang) + axis * (axis @ vec) * (1 - math.cos(ang))
        pts_, rad_, edges_ = [], [], []
        def add(p, r, parent=None):
            pts_.append(p); rad_.append(r); i = len(pts_) - 1
            if parent is not None: edges_.append((parent, i))
            return i
        w0 = add(Pw(0.0, 0, 0), 0.019)
        p1 = add(Pw(0.045, 0, 0.002), 0.017, w0)
        for bb, segs, r0 in ((0.0225, (0.031, 0.021, 0.017), 0.0096), (0.0075, (0.034, 0.023, 0.018), 0.0100),
                             (-0.0075, (0.032, 0.022, 0.017), 0.0095), (-0.0215, (0.026, 0.018, 0.015), 0.0084)):
            k = add(Pw(0.088, bb, 0.002), r0 * 1.15, p1)
            s_ = math.radians(3) * bb / 0.0225; d = u * math.cos(s_) + v * math.sin(s_)   # бага зэрэг сарвайлт (тайван гар)
            p, r, prev = Pw(0.088, bb, 0.002), r0, k
            for sl, curl in zip(segs, (14, 24, 20)):
                d = d * math.cos(math.radians(curl)) + wn * math.sin(math.radians(curl)); d /= np.linalg.norm(d)   # алга руу нугална
                p = p + d * sl; r *= 0.9; prev = add(p, r, prev)
        d = u * math.cos(math.radians(20)) + v * math.sin(math.radians(20))       # эрхий хуруу: долоовортой зэрэгцэн, урагш 45°
        d = d * math.cos(math.radians(45)) + wn * math.sin(math.radians(45)); d /= np.linalg.norm(d)
        p = Pw(0.022, 0.016, 0.008); prev = add(p, 0.0125, w0); r = 0.0112
        for sl, curl in ((0.028, 6), (0.024, 16), (0.018, 14)):
            d = d * math.cos(math.radians(curl)) + (-v) * math.sin(math.radians(curl)); d /= np.linalg.norm(d)   # алга руу дотогш
            p = p + d * sl; r *= 0.9; prev = add(p, r, prev)
        hm = bpy.data.meshes.new(f"Hand_{tag}"); hm.from_pydata([tuple(x) for x in pts_], edges_, []); hm.update()
        ho = bpy.data.objects.new(f"Hand_{tag}", hm); bpy.context.scene.collection.objects.link(ho)
        bpy.ops.object.select_all(action="DESELECT"); ho.select_set(True); bpy.context.view_layer.objects.active = ho
        skm = ho.modifiers.new("skin", "SKIN"); skm.branch_smoothing = 0.6
        sv = hm.skin_vertices[0].data
        for i, r in enumerate(rad_): sv[i].radius = (r, r); sv[i].use_root = (i == 0)
        bpy.ops.object.modifier_apply(modifier=skm.name)
        ss = ho.modifiers.new("sub", "SUBSURF"); ss.levels = 2; bpy.ops.object.modifier_apply(modifier=ss.name)
        hm.materials.append(sk); hm.materials.append(ol)
        so = ho.modifiers.new("line", "SOLIDIFY"); so.thickness = 0.0013; so.offset = 1.0; so.use_flip_normals = True
        so.material_offset = 1; so.use_rim = False; bpy.ops.object.modifier_apply(modifier=so.name)   # "доторх" хар бүрхүүл = хүрээ шугам
        for poly in hm.polygons: poly.use_smooth = True
        HAND_OBJS[tag] = ho
        print(f"[hands] {tag}: cut {int(reg.sum())} old verts, new hand {len(hm.vertices)} verts, wrist {np.round(wrist, 3)}")
    bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table()
    gone = [f for f in bm.faces if all(doomed[vv.index] for vv in f.verts)]
    bmesh.ops.delete(bm, geom=gone, context="FACES")
    bmesh.ops.delete(bm, geom=[vv for vv in bm.verts if not vv.link_faces], context="VERTS")
    # гарын орчимд үлдсэн жижиг салангид хэсгүүд (хуучин хурууны үлдэгдэл) — 400-аас цөөн гурвалжинтай бол устгана
    seen = set(); small = []
    for f in bm.faces:
        if f.index in seen: continue
        comp, stack = [], [f]; seen.add(f.index)
        while stack:
            g = stack.pop(); comp.append(g)
            for e in g.edges:
                for h in e.link_faces:
                    if h.index not in seen: seen.add(h.index); stack.append(h)
        if len(comp) < 400:
            cc = np.mean([np.array(vv.co[:]) for g in comp for vv in g.verts], axis=0)
            if any(np.linalg.norm(cc - tp) < 0.25 for tp in HAND_TIPS.values()): small += comp
    bmesh.ops.delete(bm, geom=small, context="FACES")
    bmesh.ops.delete(bm, geom=[vv for vv in bm.verts if not vv.link_faces], context="VERTS")
    print(f"[hands] removed {len(small)} faces of loose leftover pieces")
    bm.to_mesh(me); bm.free(); me.update()
    bpy.ops.object.select_all(action="DESELECT"); obj.select_set(True); bpy.context.view_layer.objects.active = obj
    print(f"[hands] removed {len(gone)} faces of the old fused hands")
if args.new_hands:
    replace_hands(obj, args.neck or 0.84 * Hm)

if args.no_rig:
    # Зөвхөн текстуртай тор (яс, ам, animation-гүй) — Mixamo зэрэг автомат яс суулгагчид оруулахад
    import os
    tex_nodes = [n for m in obj.data.materials if m and m.use_nodes for n in m.node_tree.nodes if n.type == "TEX_IMAGE" and n.image]
    for n in tex_nodes:   # FBX текстурыг файлаас авдаг тул PNG болгон хадгална
        p = os.path.splitext(os.path.abspath(args.out))[0] + f"_{n.image.name}.png"
        n.image.filepath_raw = p; n.image.file_format = "PNG"; n.image.save()
    bpy.ops.object.select_all(action="DESELECT"); obj.select_set(True); bpy.context.view_layer.objects.active = obj
    bpy.ops.export_scene.gltf(filepath=args.out, export_format="GLB", use_selection=True, export_image_format="WEBP",
                              export_image_quality=85, export_animations=False, export_yup=True)
    if args.fbx:
        bpy.ops.export_scene.fbx(filepath=os.path.abspath(args.fbx), use_selection=True, path_mode="COPY", embed_textures=True,
                                 mesh_smooth_type="FACE", add_leaf_bones=False)
        print(f"[trellis] wrote {args.fbx}")
    print(f"[trellis] wrote {args.out} (mesh only)")
    sys.exit(0)

# --- 4. Араг яс: Root (шал) -> Spine (ташаа -> хүзүү) -> Head (хүзүү -> орой)
V = verts_np(obj)
neck = args.neck or 0.84 * Hm
hip = 0.52 * Hm
head_band = V[(V[:, 2] > neck) & (V[:, 2] < neck + 0.12)]
hx, hy = (head_band[:, 0].mean(), head_band[:, 1].mean()) if len(head_band) else (0.0, 0.0)
arm_data = bpy.data.armatures.new("Rig"); rig = bpy.data.objects.new("Rig", arm_data)
bpy.context.scene.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode="EDIT")
eb = arm_data.edit_bones
b_root = eb.new("Root"); b_root.head = (0, 0, 0); b_root.tail = (0, 0, 0.15)
b_spine = eb.new("Spine"); b_spine.head = (0, hy * 0.5, hip); b_spine.tail = (hx, hy, neck); b_spine.parent = b_root
b_head = eb.new("Head"); b_head.head = (hx, hy, neck); b_head.tail = (hx, hy, Hm); b_head.parent = b_spine; b_head.use_connect = True
ARM_BONES = []
if args.arms:
    # Гар (A-байрлал): хоёр талын хамгийн гадна цэг = хурууны үзүүр; мөр нь хүзүүнээс доош, толгойн голоос ±0.17 м
    band = V[(V[:, 2] > 0.55) & (V[:, 2] < 1.25)]
    b_hips = eb.new("Hips"); b_hips.head = (0, hy * 0.5, 0.2); b_hips.tail = (0, hy * 0.5, hip); b_hips.parent = b_root
    for side, tag, tip in ((1, "L", HAND_TIPS.get("L", band[np.argmax(band[:, 0])])), (-1, "R", HAND_TIPS.get("R", band[np.argmin(band[:, 0])]))):
        sh = np.array([hx + side * 0.17, hy, neck - 0.05]); u = (tip - sh) / np.linalg.norm(tip - sh)
        wr = tip - u * 0.10; el = sh + (wr - sh) * 0.5 + np.array([0, 0.02, 0])
        ua = eb.new(f"UpperArm.{tag}"); ua.head = sh; ua.tail = el; ua.parent = b_spine
        fa = eb.new(f"ForeArm.{tag}"); fa.head = el; fa.tail = wr; fa.parent = ua; fa.use_connect = True
        hd = eb.new(f"Hand.{tag}"); hd.head = wr; hd.tail = tip; hd.parent = fa; hd.use_connect = True
        ARM_BONES += [ua.name, fa.name, hd.name]
        print(f"[trellis] arm {tag}: shoulder {np.round(sh, 2)}, elbow {np.round(el, 2)}, wrist {np.round(wr, 2)}, tip {np.round(tip, 2)}")
bpy.ops.object.mode_set(mode="OBJECT")
for tag, ho in HAND_OBJS.items():   # шинэ гар Hand ясыг (эсвэл гаргүй бол Spine) хатуу дагана
    ho.parent = rig; ho.parent_type = "BONE"; ho.parent_bone = f"Hand.{tag}" if ARM_BONES else "Spine"
    ho.matrix_world = Matrix.Identity(4)

def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
z = V[:, 2]
w_head = smooth(neck - 0.04, neck + 0.05, z)
w_spine = smooth(hip - 0.08, hip + 0.12, z) * (1 - w_head)
w_root = 1 - w_head - w_spine
if ARM_BONES:
    # Гарын жин: Blender-ийн bone heat TRELLIS-ийн торон дээр бүтэлгүйтдэг тул ижил санааг өөрсдөө бодно —
    # битүү болгосон хуулбарын цэг бүр дотроосоо "харагдах" (туяа гадаргууг огтлохгүй) хамгийн ойрын ясанд очно,
    # дараа нь гадаргуугаар гөлгөршүүлнэ. Ингэснээр ханцуй гартаа, хажууд нь байгаа хормой биедээ үлдэнэ.
    from mathutils.kdtree import KDTree
    from mathutils.bvhtree import BVHTree as _BVH
    proxy = obj.copy(); proxy.data = obj.data.copy(); proxy.name = "Proxy"
    bpy.context.scene.collection.objects.link(proxy)
    for o in bpy.context.scene.objects: o.select_set(False)
    bpy.context.view_layer.objects.active = proxy; proxy.select_set(True)
    rm = proxy.modifiers.new("vox", "REMESH"); rm.mode = "VOXEL"; rm.voxel_size = 0.012   # битүү, цэвэр тор
    bpy.ops.object.modifier_apply(modifier=rm.name)
    dm = proxy.modifiers.new("dec", "DECIMATE"); dm.ratio = min(1.0, 20000 / max(1, len(proxy.data.polygons)))
    bpy.ops.object.modifier_apply(modifier=dm.name)
    PV = np.array([v.co[:] for v in proxy.data.vertices])
    PN = np.array([v.normal[:] for v in proxy.data.vertices])
    pbvh = _BVH.FromObject(proxy, bpy.context.evaluated_depsgraph_get())
    BONES = [(b.name, np.array(b.head_local[:]), np.array(b.tail_local[:])) for b in rig.data.bones]
    D = np.full((len(PV), len(BONES)), np.inf); Draw = np.zeros((len(PV), len(BONES)))
    for k, (nm, h, t) in enumerate(BONES):
        seg = t - h; tt = np.clip(((PV - h) @ seg) / max(seg @ seg, 1e-9), 0, 1); Cc = h + tt[:, None] * seg
        dist = np.linalg.norm(PV - Cc, axis=1); Draw[:, k] = dist
        for i in range(len(PV)):
            dd = dist[i]
            if dd < 0.005: D[i, k] = dd; continue
            dv = (PV[i] - Cc[i]) / dd
            if pbvh.ray_cast(Vector(Cc[i]), Vector(dv), dd - 0.006)[0] is None: D[i, k] = dd
    none = ~np.isfinite(D).any(1); D[none] = Draw[none]          # аль ч яс харагдахгүй бол зүгээр хамгийн ойрыг
    Wb = np.exp(-(D - D.min(1, keepdims=True)) / 0.025); Wb[~np.isfinite(D)] = 0
    Wb /= Wb.sum(1, keepdims=True)
    # гадаргуугаар гөлгөршүүлэх (ирмэгийн хөршүүдийн дундаж)
    E = np.empty(len(proxy.data.edges) * 2, np.int32); proxy.data.edges.foreach_get("vertices", E); E = E.reshape(-1, 2)
    deg = np.bincount(E.ravel(), minlength=len(PV)).astype(float)[:, None]
    for _ in range(12):
        S_ = np.zeros_like(Wb); np.add.at(S_, E[:, 0], Wb[E[:, 1]]); np.add.at(S_, E[:, 1], Wb[E[:, 0]])
        Wb = 0.5 * Wb + 0.5 * S_ / np.maximum(deg, 1)
    names = [b[0] for b in BONES]
    PW = Wb[:, [names.index(n) for n in ARM_BONES]]
    print(f"[trellis] weight proxy: {len(PV)} verts, {int(none.sum())} with no visible bone")
    kd = KDTree(len(PV))
    for i, c in enumerate(PV): kd.insert(c, i)
    kd.balance()
    AW = np.zeros((len(V), len(ARM_BONES)))
    for i, c in enumerate(V):
        near = kd.find_n(c, 4); ws = np.array([1 / (dd + 1e-4) for _, _, dd in near])
        AW[i] = (ws[:, None] * PW[[j for _, j, _ in near]]).sum(0) / ws.sum()
    bpy.data.objects.remove(proxy, do_unlink=True)
    # Жинг жинхэнэ торын гадаргуугаар хүчтэй гөлгөршүүлнэ: хөрш цэгүүдийн жин огцом зөрвөл гар хөдлөхөд ханцуй "хагарч" шовх гардаг
    E2 = np.empty(len(obj.data.edges) * 2, np.int32); obj.data.edges.foreach_get("vertices", E2); E2 = E2.reshape(-1, 2)
    deg2 = np.maximum(np.bincount(E2.ravel(), minlength=len(V)), 1).astype(float)[:, None]
    for _ in range(10):
        S2 = np.zeros_like(AW); np.add.at(S2, E2[:, 0], AW[E2[:, 1]]); np.add.at(S2, E2[:, 1], AW[E2[:, 0]])
        AW = 0.5 * AW + 0.5 * S2 / deg2
    # Ханцуйн нугалаас (бие биедээ ойр боловч тороор холбогдоогүй) өөр өөр хөдөлж "хуудас" болж урагдахгүйн тулд
    # жинг 3D орон зайгаар (4 см радиус, Gauss) дунджилна — ойрхон бүх зүйл хамт хөдөлнө
    kdv = KDTree(len(V))
    for i, c in enumerate(V): kdv.insert(c, i)
    kdv.balance()
    for _ in range(2):
        AW2 = np.empty_like(AW)
        for i, c in enumerate(V):
            nb = kdv.find_range(c, 0.04)
            js = [j for _, j, _ in nb]; ws = np.exp(-np.array([dd for _, _, dd in nb]) ** 2 / (2 * 0.02 ** 2))
            AW2[i] = (ws[:, None] * AW[js]).sum(0) / ws.sum()
        AW = AW2
    # Ханцуйн унжсан доод хэсэг (шуунаас доош) шуу/гарыг дагаж "самбар" шиг урагш эргэхгүй, бугалга (UpperArm)-ыг
    # дагаж унжсан хэвээр байна: шуу/гарын жингийн ихэнхийг бугалга руу шилжүүлнэ
    for tag in ("L", "R"):
        # Hand ясны нөлөөг жинхэнэ гарт (бугуй-хурууны үзүүрээс ~6 см дотор) хязгаарлана: ойрхон ханцуйн даавуу
        # гар даллахад "хавтас" шиг эргэхгүй, шууг дагана
        ih_, if_ = ARM_BONES.index(f"Hand.{tag}"), ARM_BONES.index(f"ForeArm.{tag}")
        bh = rig.data.bones[f"Hand.{tag}"]; hh, ht = np.array(bh.head_local[:]), np.array(bh.tail_local[:])
        sg = ht - hh; tq = np.clip(((V - hh) @ sg) / (sg @ sg), 0, 1); dh = np.linalg.norm(V - (hh + tq[:, None] * sg), axis=1)
        keep = 1 - smooth(0.05, 0.09, dh)
        AW[:, if_] += AW[:, ih_] * (1 - keep); AW[:, ih_] *= keep
    for tag in ("L", "R"):
        iu, i_f, ih = (ARM_BONES.index(f"{b}.{tag}") for b in ("UpperArm", "ForeArm", "Hand"))
        bf = rig.data.bones[f"ForeArm.{tag}"]; h0, t0_ = np.array(bf.head_local[:]), np.array(bf.tail_local[:])
        seg = t0_ - h0; tt = np.clip(((V - h0) @ seg) / (seg @ seg), 0, 1); below = (h0 + tt[:, None] * seg)[:, 2] - V[:, 2]
        hang = 0.8 * smooth(0.05, 0.22, below)
        moved = (AW[:, i_f] + AW[:, ih]) * hang
        AW[:, i_f] *= 1 - hang; AW[:, ih] *= 1 - hang; AW[:, iu] += moved
    AW[V[:, 2] < 0.45] = 0                                  # хормойн доод хэсэг, гутал гарт хамаарахгүй
    AW *= (1 - w_head)[:, None]                             # толгой, сахал, малгайн далавч зөвхөн Head ястай (нүүрний наалт урагдахгүй)
    tot = AW.sum(1)
    AW[tot > 1] /= tot[tot > 1, None]; tot = np.minimum(tot, 1)
    w_head, w_spine, w_root = w_head * (1 - tot), w_spine * (1 - tot), w_root * (1 - tot)
    print(f"[trellis] arm weights: {int((tot > 0.5).sum())} of {len(V)} vertices mostly on the arms")
    import json as _json
    tcl = _json.load(open(args.views, encoding="utf-8")).get("torso_clean") if args.views else None
    if tcl:
        # Их биеийн хажуу (гарын ясны жин бага, хажуу тийш харсан): урд зурагт ханцуй биеийн хажууд унждаг ч загварт гар
        # A-байрлалтай (ханцуй илүү гадна) тул зургийн ханцуйн нугалаасын зураас их биед буудаг — дээлийн өнгөөр будна
        rc_ = _json.load(open(args.views, encoding="utf-8")).get("robe_color", [240, 240, 230])
        robe = np.array(rc_, float) / 255; robe_l = robe.mean()
        me = obj.data; me.calc_loop_triangles()
        bs_ = next(n for n in me.materials[0].node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        img = bs_.inputs["Base Color"].links[0].from_node.image; T = img.size[0]
        px = np.empty(T * T * 4, np.float32); img.pixels.foreach_get(px); px = px.reshape(T, T, 4)
        nt_ = len(me.loop_triangles)
        tl_ = np.empty(nt_ * 3, np.int32); me.loop_triangles.foreach_get("loops", tl_)
        tv_ = np.empty(nt_ * 3, np.int32); me.loop_triangles.foreach_get("vertices", tv_)
        uv_ = np.empty(len(me.loops) * 2, np.float32); me.uv_layers.active.data.foreach_get("uv", uv_); uv_ = uv_.reshape(-1, 2)
        vn_ = np.empty(len(me.vertices) * 3, np.float32); me.vertex_normals.foreach_get("vector", vn_); vn_ = vn_.reshape(-1, 3)
        z0, z1 = tcl["z"]
        side_ = (tot < tcl.get("arm", 0.3)) & (np.abs(vn_[:, 0]) > tcl.get("side", 0.3))          # их биеийн хажуу
        inner_ = (vn_[:, 0] * np.sign(V[:, 0]) < -tcl.get("inner", 9)) & (np.abs(V[:, 0]) > 0.15)   # ханцуйн их бие рүү харсан дотор тал
        fl_ = tcl.get("flank")   # их биеийн хажуу зурвас (төвөөс x0..x1 м), урагш шууд хараагүй — ханцуй-биеийн заагийн зураас
        flank_ = (np.abs(V[:, 0]) > fl_[0]) & (np.abs(V[:, 0]) < fl_[1]) & (-vn_[:, 1] < tcl.get("front_max", 0.75)) if fl_ else np.zeros(len(V), bool)
        tv_ok = (V[:, 2] > z0) & (V[:, 2] < z1) & (side_ | inner_ | flank_)
        sel = np.nonzero(tv_ok[tv_.reshape(-1, 3)].all(1))[0]
        TUV = (uv_[tl_] * T - 0.5).reshape(nt_, 3, 2)
        hit = np.zeros((T, T), bool)
        for t in sel:
            (ax, ay), (bx, by), (cx_, cy_) = TUV[t]
            den = (bx - ax) * (cy_ - ay) - (cx_ - ax) * (by - ay)
            if abs(den) < 1e-9: continue
            x0_, y0_ = int(max(0, np.floor(min(ax, bx, cx_)) - 1)), int(max(0, np.floor(min(ay, by, cy_)) - 1))
            x1_, y1_ = int(min(T - 1, np.ceil(max(ax, bx, cx_)) + 1)), int(min(T - 1, np.ceil(max(ay, by, cy_)) + 1))
            Y, X = np.mgrid[y0_:y1_ + 1, x0_:x1_ + 1]
            l1 = ((X - ax) * (cy_ - ay) - (cx_ - ax) * (Y - ay)) / den; l2 = ((bx - ax) * (Y - ay) - (X - ax) * (by - ay)) / den
            ins = (l1 >= -0.08) & (l2 >= -0.08) & (1 - l1 - l2 >= -0.08)     # ирмэгээс бага зэрэг гадагш (mipmap-ийн оёдол)
            hit[Y[ins], X[ins]] = True
        ys, xs = np.nonzero(hit)
        cols = px[ys, xs, :3]; lum = cols.mean(1); sat = cols.max(1) - cols.min(1)
        line = (lum < robe_l - tcl.get("drop", 0.08)) & (sat < 0.15)        # бүс (улаан) зэрэг өнгөтийг хөндөхгүй
        px[ys[line], xs[line], :3] = robe * tcl.get("shade", 0.94)
        if __import__("os").environ.get("TORSO_DEBUG"):   # шалгах: их бие (ягаан), ханцуйн дотор тал (цэнхэр)
            for msk, colr in ((side_, (1.0, 0.2, 0.8)), (inner_ & ~side_, (0.2, 0.5, 1.0)), (flank_ & ~side_ & ~inner_, (0.1, 0.8, 0.3))):
                hm = np.zeros((T, T), bool)
                for t in np.nonzero((msk & (V[:, 2] > z0) & (V[:, 2] < z1))[tv_.reshape(-1, 3)].all(1))[0]:
                    (ax, ay), (bx, by), (cx_, cy_) = TUV[t]; mx_, my_ = int((ax + bx + cx_) / 3), int((ay + by + cy_) / 3)
                    hm[max(0, my_ - 1):my_ + 2, max(0, mx_ - 1):mx_ + 2] = True
                px[hm, :3] = colr
            img.pixels.foreach_set(px.ravel()); img.update()
        img.pixels.foreach_set(px.ravel()); img.update()
        print(f"[trellis] torso clean: {len(sel)} torso-side triangles, {int(line.sum())} of {len(ys)} texels repainted")
    for k, nm in enumerate(ARM_BONES):
        vg = obj.vertex_groups.new(name=nm); wv = AW[:, k]
        for val in np.unique(np.round(wv, 3)):
            idx = np.where(np.round(wv, 3) == val)[0].tolist()
            if val > 0.001 and idx: vg.add(idx, float(val), "REPLACE")
for name, wv in (("Root", w_root), ("Spine", w_spine), ("Head", w_head)):
    vg = obj.vertex_groups.new(name=name)
    for val in np.unique(np.round(wv, 3)):
        idx = np.where(np.round(wv, 3) == val)[0].tolist()
        if val > 0.001 and idx: vg.add(idx, float(val), "REPLACE")
obj.parent = rig
mod = obj.modifiers.new("Armature", "ARMATURE"); mod.object = rig

# --- 5. Ам: оройгоос --mouth-drop метр доор, нүүрний хамгийн урд цэг дээр (Head ястай хамт)
mz = Hm - args.mouth_drop
near = V[(np.abs(V[:, 2] - mz) < 0.02) & (np.abs(V[:, 0] - hx) < 0.04)]
my = near[:, 1].min() if len(near) else hy - 0.1          # Blender-д урд тал нь -Y
bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=10, radius=1, location=(0, 0, 0))
mouth = bpy.context.active_object; mouth.name = "Mouth"
mouth.scale = (0.016, 0.006, 0.009); bpy.ops.object.transform_apply(scale=True)   # хэмжээг mesh-д шингээнэ
# Сайтын дүрэм: Mouth node-ийн scale.y (Blender-д Z) 0.15 = хаалттай, ярихад 1.2 хүртэл өснө
mmat = bpy.data.materials.new("Am"); mmat.use_nodes = True
mb = next(n for n in mmat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
mb.inputs["Base Color"].default_value = (0.08, 0.03, 0.025, 1); mb.inputs["Roughness"].default_value = 0.6
mouth.data.materials.append(mmat)
bpy.ops.object.shade_smooth()
mouth.parent = rig; mouth.parent_type = "BONE"; mouth.parent_bone = "Head"
mouth.matrix_world = Matrix.Translation((hx, my - 0.004, mz)) @ Matrix.Diagonal((1, 1, 0.15, 1))
print(f"[trellis] head center ({hx:.3f},{hy:.3f}), mouth at z={mz:.3f}, y={my:.3f}")

# --- 5а. Сүн улсын малгайн (展脚幞头) урт шулуун далавч: нарийн тул зургаас-3D загвар бүтээж чаддаггүй — оролтоос
#     хасаад энд тусад нь нэмнэ. Малгайн оройгоос --wing-drop м доор, малгайн ар талаас хоёр тийш, Head ястай хамт.
if args.hat_wings > 0:
    zt = V[:, 2].max(); zw = zt - args.wing_drop
    band = V[(np.abs(V[:, 2] - zw) < 0.025) & (np.abs(V[:, 0] - hx) < 0.14)]
    yb = band[:, 1].max() if len(band) else hy + 0.08                       # малгайн ар (Blender-д ар = +Y)
    wmat = bpy.data.materials.new("HatWing"); wmat.use_nodes = True
    wb = next(n for n in wmat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    wb.inputs["Base Color"].default_value = (0.012, 0.012, 0.014, 1); wb.inputs["Roughness"].default_value = 0.5
    L = args.hat_wings / 2
    for s, tag in ((1, "L"), (-1, "R")):
        bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 0))
        w = bpy.context.active_object; w.name = f"HatWing_{tag}"
        w.scale = (L, 0.007, 0.022); bpy.ops.object.transform_apply(scale=True)
        bv = w.modifiers.new("bevel", "BEVEL"); bv.width = 0.003; bv.segments = 2
        bpy.ops.object.modifier_apply(modifier=bv.name)
        w.data.materials.append(wmat)
        w.parent = rig; w.parent_type = "BONE"; w.parent_bone = "Head"
        w.matrix_world = Matrix.Translation((hx + s * L / 2, yb - 0.012, zw))   # дотор тал нь малгай дотор нуугдана
    print(f"[trellis] hat wings: span {args.hat_wings:.2f} m at z={zw:.3f}, y={yb:.3f}")

# --- 5б. Хурц наалт (decal): лавлагаа зургаас тайрсан хээ/бүсийг урдаас биеийн гадаргуу дээр тусгана (Shrinkwrap)
if args.decals:
    import json, os
    cfg = json.load(open(args.decals, encoding="utf-8"))
    src = bpy.data.images.load(os.path.abspath(cfg["image"]))
    W_, H_ = src.size
    S = np.empty(W_ * H_ * 4, dtype=np.float32); src.pixels.foreach_get(S); S = S.reshape(H_, W_, 4)   # доороос дээш мөрүүд
    def sample_src(px, py):   # зургийн (x, y — дээрээс) пиксел -> RGBA (bilinear)
        px = np.clip(px, 0, W_ - 1.001); yb = np.clip(H_ - 1 - py, 0, H_ - 1.001)
        x0_, y0_ = np.floor(px).astype(int), np.floor(yb).astype(int); fx, fy = (px - x0_)[..., None], (yb - y0_)[..., None]
        return (S[y0_, x0_] * (1 - fx) * (1 - fy) + S[y0_, x0_ + 1] * fx * (1 - fy) + S[y0_ + 1, x0_] * (1 - fx) * fy + S[y0_ + 1, x0_ + 1] * fx * fy)
    for d in cfg["decals"]:
        if d.get("shape") == "face":
            # Нүүр: зургийн ойрын хагасыг эргэлтийн нарийслыг засаад (sx) толин тусгалаар тэгш хэмтэй болгоно.
            # Загварын (x - hx, z) -> зургийн (noseX + |x|/(scale*sx), eyeY + (eyeZ - z)/scale)
            bw, bz0, bz1 = d["halfWidth"], d["z"][0], d["z"][1]
            cw, ch = 192, int(192 * (bz1 - bz0) / (2 * bw))
            yy, xx = np.mgrid[0:ch, 0:cw]
            mx = (xx + 0.5) / cw * 2 * bw - bw; mz = bz0 + (yy + 0.5) / ch * (bz1 - bz0)       # доод мөр = bz0
            px = d["noseX"] + np.abs(mx) / (d["scale"] * d["sx"]); py = d["eyeY"] + (d["eyeZ"] - mz) / d["scale"]
            crop = sample_src(px, py)
            mk = d["mask"]; dist = np.sqrt((mx / mk["rx"]) ** 2 + ((mz - mk["cz"]) / mk["rz"]) ** 2)
            crop[:, :, 3] = 1 - np.clip((dist - 0.85) / 0.15, 0, 1)   # 0.85 хүртэл бүрэн тунгалаг бус
            d = dict(d, size=[2 * bw, bz1 - bz0], center=[hx, (bz0 + bz1) / 2], bone="Head")
        else:
            x0, y0, x1, y1 = d["crop"]; cw, ch = x1 - x0, y1 - y0
            crop = S[H_ - y1:H_ - y0, x0:x1].copy()                                                 # Blender: доод мөр эхэнд
            yy, xx = np.mgrid[0:ch, 0:cw]; u = (xx + 0.5) / cw * 2 - 1; v = (yy + 0.5) / ch * 2 - 1
            if d.get("shape") == "circle": dist = np.sqrt(u * u + v * v); a = 1 - np.clip((dist - 0.9) / 0.1, 0, 1)
            else: a = (1 - np.clip((np.abs(u) - 0.92) / 0.08, 0, 1)) * (1 - np.clip((np.abs(v) - 0.8) / 0.2, 0, 1))
            crop[:, :, 3] = a
        img = bpy.data.images.new(d["name"], cw, ch, alpha=True)
        img.pixels.foreach_set(crop.astype(np.float32).ravel()); img.file_format = "PNG"; img.pack()
        # тор: XZ хавтгай, урд (-Y) тийш харна
        sub = d.get("grid", 48)
        bpy.ops.mesh.primitive_grid_add(x_subdivisions=sub, y_subdivisions=sub, size=1, location=(0, 0, 0))
        g = bpy.context.active_object; g.name = d["name"]
        g.rotation_euler = (math.radians(90), 0, 0); g.scale = (d["size"][0], d["size"][1], 1)
        g.location = (d["center"][0], -1.0, d["center"][1])
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        sw = g.modifiers.new("wrap", "SHRINKWRAP"); sw.target = obj; sw.wrap_method = "PROJECT"
        sw.use_project_y = True; sw.use_negative_direction = True; sw.use_positive_direction = True
        sw.offset = 0.0 if d.get("shape") == "face" else d.get("offset", 0.004)
        bpy.ops.object.modifier_apply(modifier=sw.name)
        if d.get("shape") == "face":
            # (1) Нүүрийг гүний зураг (heightfield) болгоно: тусаагүй, толгойн цаашаа (малгайн далавч) үсэрсэн,
            #     хөршөөсөө огцом зөрсөн цэгүүдийг хөршөөр нь нөхөөд гөлгөршүүлнэ — нүх, шовх, сунасан зураас гарахгүй
            me_g = g.data; nv = len(me_g.vertices)
            co = np.empty(nv * 3); me_g.vertices.foreach_get("co", co); co = co.reshape(-1, 3)
            order = np.lexsort((co[:, 0], co[:, 2])); kk = int(round(math.sqrt(nv)))
            Yd = co[order, 1].reshape(kk, kk).copy()
            bad = (Yd < -0.6) | (Yd > hy - 0.03)
            import warnings; warnings.simplefilter("ignore", RuntimeWarning)
            Pp = np.pad(np.where(bad, np.nan, Yd), 1, mode="edge")
            med = np.nanmedian(np.stack([Pp[1 + a:kk + 1 + a, 1 + b:kk + 1 + b] for a in (-1, 0, 1) for b in (-1, 0, 1)]), axis=0)
            bad |= np.abs(Yd - med) > 0.015
            Yd[bad] = np.nan
            for _ in range(600):
                if not np.isnan(Yd).any(): break
                Pp = np.pad(Yd, 1, mode="edge")
                Yd = np.where(np.isnan(Yd), np.nanmean(np.stack([Pp[:-2, 1:-1], Pp[2:, 1:-1], Pp[1:-1, :-2], Pp[1:-1, 2:]]), axis=0), Yd)
            for _ in range(8):
                Pp = np.pad(Yd, 1, mode="edge"); Yd = 0.5 * Yd + 0.125 * (Pp[:-2, 1:-1] + Pp[2:, 1:-1] + Pp[1:-1, :-2] + Pp[1:-1, 2:])
            co[order, 1] = Yd.ravel() - d.get("offset", 0.004)
            me_g.vertices.foreach_set("co", co.astype(np.float32).ravel()); me_g.update()
            print(f"[trellis] face decal: filled {int(bad.sum())} of {nv} grid points")
        else:
            # Биед тусаагүй (анхны хавтгай дээрээ үлдсэн) цэгүүдийг устгана — эс бөгөөс сунасан зураас гарна
            bm = bmesh.new(); bm.from_mesh(g.data)
            bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.y < -0.6], context="VERTS")
            bm.to_mesh(g.data); bm.free(); g.data.update()
        if d.get("shape") == "face":
            # (2) Наалтын бүрэн тунгалаг бус төв хэсгийн ард байгаа TRELLIS-ийн урд гадаргууг устгана — юу ч цоолж гарахгүй
            mk = d["mask"]
            bm = bmesh.new(); bm.from_mesh(obj.data)
            def core(v):
                c = v.co; dd = math.hypot((c.x - hx) / mk["rx"], (c.z - mk["cz"]) / mk["rz"])
                return dd < 0.83 and c.y < hy - 0.02
            doomed = [f for f in bm.faces if all(core(v) for v in f.verts)]
            bmesh.ops.delete(bm, geom=doomed, context="FACES")
            bm.to_mesh(obj.data); bm.free(); obj.data.update()
            print(f"[trellis] face decal: removed {len(doomed)} faces behind it")
            bpy.context.view_layer.objects.active = g
        m = bpy.data.materials.new(d["name"]); m.use_nodes = True
        nt = m.node_tree; b = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
        t = nt.nodes.new("ShaderNodeTexImage"); t.image = img
        nt.links.new(t.outputs["Color"], b.inputs["Base Color"]); nt.links.new(t.outputs["Alpha"], b.inputs["Alpha"])
        b.inputs["Roughness"].default_value = 0.62; b.inputs["Metallic"].default_value = 0.0
        try: m.surface_render_method = "BLENDED"
        except Exception: m.blend_method = "BLEND"
        g.data.materials.append(m)
        bpy.ops.object.shade_smooth()
        g.parent = rig; g.parent_type = "BONE"; g.parent_bone = d.get("bone", "Spine")
        g.matrix_world = Matrix.Identity(4)
        print(f"[trellis] decal {d['name']} -> bone {g.parent_bone}")

# --- 6. Animation (24 fps)
scene = bpy.context.scene; scene.render.fps = 24
rig.animation_data_create()
def make_action(name, length, keys):
    act = bpy.data.actions.new(name); act.use_fake_user = True
    rig.animation_data.action = act
    for bone, frames in keys.items():
        pb = rig.pose.bones[bone]; pb.rotation_mode = "XYZ"
        for f, (rx, ry, rz) in frames:
            pb.rotation_euler = (math.radians(rx), math.radians(ry), math.radians(rz))
            pb.keyframe_insert("rotation_euler", frame=f)
    rig.animation_data.action = None
    for pb in rig.pose.bones: pb.rotation_euler = (0, 0, 0)
    return act
s = 24
def make_action_world(name, keys):
    # keys: яс -> [(секунд, [(тэнхлэг "x"/"y"/"z", градус), ...]), ...] — дэлхийн тэнхлэгээр (Blender: X = дүрийн зүүн,
    # -Y = урд, Z = дээш), ясны амрах байрлалын хүрээнд хөрвүүлнэ: q_local = R⁻¹ · q_world · R
    from mathutils import Quaternion
    AX = {"x": (1, 0, 0), "y": (0, 1, 0), "z": (0, 0, 1)}
    act = bpy.data.actions.new(name); act.use_fake_user = True
    rig.animation_data.action = act
    for bone, frames in keys.items():
        pb = rig.pose.bones[bone]; pb.rotation_mode = "QUATERNION"
        Rr = rig.data.bones[bone].matrix_local.to_quaternion()
        for t, rots in frames:
            q = Quaternion()
            for ax, deg in rots: q = Quaternion(AX[ax], math.radians(deg)) @ q
            pb.rotation_quaternion = Rr.inverted() @ q @ Rr
            pb.keyframe_insert("rotation_quaternion", frame=round(t * s))
    rig.animation_data.action = None
    for pb in rig.pose.bones: pb.rotation_quaternion = (1, 0, 0, 0); pb.rotation_euler = (0, 0, 0)
    return act
if args.arms:
    # Тэмдэглэгээ: x+ = толгой/их бие урагш бөхийх; гарын хувьд x- = гар урагш өргөх; z+ = дүрийн зүүн тийш эргэх;
    # баруун гарыг (R, -X тал) гадагш = y+, зүүн гарыг (L) гадагш = y-
    Z = [("x", 0)]
    make_action_world("Idle", {   # 6 сек: амьсгал, жин шилжүүлэх, эргэн тойрноо харах, гар бага зэрэг савлах
        "Spine": [(0, Z), (1.5, [("x", 0.8), ("y", 0.6)]), (3, [("x", 0.2), ("z", 1.5)]), (4.5, [("x", 0.8), ("y", -0.6)]), (6, Z)],
        "Head": [(0, Z), (1.5, [("z", 5)]), (3, [("x", 2)]), (4.5, [("z", -4.5)]), (6, Z)],
        "UpperArm.R": [(0, Z), (1.5, [("x", -3), ("y", -1.5)]), (3, [("x", 1)]), (4.5, [("x", -2), ("y", 1)]), (6, Z)],
        "UpperArm.L": [(0, Z), (1.5, [("x", 1)]), (3, [("x", -3), ("y", 1.5)]), (4.5, [("x", -1)]), (6, Z)],
        "ForeArm.R": [(0, Z), (3, [("x", -5)]), (6, Z)],
        "ForeArm.L": [(0, Z), (3, [("x", -4)]), (6, Z)],
        "Hand.R": [(0, Z), (2, [("x", -8)]), (4, [("x", 4)]), (6, Z)],
        "Hand.L": [(0, Z), (2, [("x", 4)]), (4, [("x", -8)]), (6, Z)],
    })
    make_action_world("Talk", {   # 4 сек: толгой дохих, их бие эргэх, баруун гараар тайлбарлах, зүүн гар дагах
        "Spine": [(0, Z), (1, [("x", 1.5), ("z", 3)]), (2, [("x", 0.5)]), (3, [("x", 1.5), ("z", -2.5)]), (4, Z)],
        "Head": [(0, Z), (0.5, [("x", 4)]), (1, [("x", -1), ("z", 7)]), (1.5, [("x", 3.5), ("z", 2)]), (2, [("z", 1)]),
                 (2.5, [("x", 4)]), (3, [("x", -1), ("z", -7)]), (3.5, [("x", 3), ("z", -2)]), (4, Z)],
        "UpperArm.R": [(0, Z), (0.8, [("x", -9), ("y", 3)]), (1.6, [("x", -4), ("y", 1)]), (2.4, [("x", -10), ("y", 4)]), (3.3, [("x", -3)]), (4, Z)],
        "ForeArm.R": [(0, Z), (0.8, [("x", -16)]), (1.2, [("x", -11)]), (1.6, [("x", -7)]), (2.4, [("x", -18)]), (3.3, [("x", -5)]), (4, Z)],
        "Hand.R": [(0, Z), (0.8, [("x", -12)]), (1.2, [("x", -3)]), (1.6, [("x", -10)]), (2.4, [("x", -14)]), (2.8, [("x", -5)]), (4, Z)],
        "UpperArm.L": [(0, Z), (1.4, [("x", -4), ("y", -1)]), (2.6, [("x", -6), ("y", -2)]), (4, Z)],
        "ForeArm.L": [(0, Z), (1.4, [("x", -7)]), (2.6, [("x", -10)]), (4, Z)],
        "Hand.L": [(0, Z), (1.4, [("x", -6)]), (2.6, [("x", -10)]), (4, Z)],
    })
    make_action_world("Wave", {   # 3 сек, нэг удаа: баруун гараа өргөн мэндлэх, бага зэрэг бөхийх
        "Spine": [(0, Z), (0.9, [("x", 5)]), (1.6, [("x", 3)]), (3, Z)],
        "Head": [(0, Z), (0.9, [("x", 7)]), (1.6, [("x", 2)]), (3, Z)],
        "UpperArm.R": [(0, Z), (0.8, [("x", -18), ("y", 8)]), (2.3, [("x", -18), ("y", 8)]), (3, Z)],
        "ForeArm.R": [(0, Z), (0.8, [("x", -32)]), (2.3, [("x", -32)]), (3, Z)],
        "Hand.R": [(0, Z), (0.8, [("x", -20)]), (1.1, [("x", -20), ("z", 14)]), (1.4, [("x", -20), ("z", -10)]),
                   (1.7, [("x", -20), ("z", 14)]), (2.0, [("x", -20), ("z", -10)]), (2.3, [("x", -20)]), (3, Z)],
        "UpperArm.L": [(0, Z), (0.9, [("x", -5)]), (2.3, [("x", -5)]), (3, Z)],
    })
else:
  make_action("Idle", 6 * s, {
    "Spine": [(0, (0, 0, 0)), (3 * s, (0.6, 0, 0.5)), (6 * s, (0, 0, 0))],
    "Head": [(0, (0, 0, 0)), (int(1.5 * s), (0, 0, 4)), (3 * s, (1.5, 0, 1)), (int(4.5 * s), (0, 0, -3.5)), (6 * s, (0, 0, 0))],
})
  make_action("Talk", 4 * s, {
    "Spine": [(0, (0, 0, 0)), (1 * s, (0.8, 0, 0.8)), (2 * s, (0.4, 0, 0)), (3 * s, (0.8, 0, -0.8)), (4 * s, (0, 0, 0))],
    "Head": [(0, (0, 0, 0)), (int(0.5 * s), (3.5, 0, 0)), (1 * s, (-1, 0, 6)), (int(1.5 * s), (3, 0, 2)), (2 * s, (0, 0, 1)),
             (int(2.5 * s), (3.5, 0, 0)), (3 * s, (-1, 0, -6)), (int(3.5 * s), (3, 0, -2)), (4 * s, (0, 0, 0))],
})
scene.frame_start, scene.frame_end = 0, 6 * s

# --- Гаргах
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(
    filepath=args.out, export_format="GLB", use_selection=False,
    export_image_format="WEBP", export_image_quality=82,   # WebP: жижиг, тунгалаг байдлыг (наалт) хадгална
    export_skins=True, export_animations=True, export_animation_mode="ACTIONS",
    export_morph=False, export_apply=False, export_yup=True,
)
print(f"[trellis] wrote {args.out}")
