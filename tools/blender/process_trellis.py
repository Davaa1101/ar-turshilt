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
nfaces = sum(len(p.vertices) - 2 for p in obj.data.polygons)
if nfaces > args.faces:
    m = obj.modifiers.new("dec", "DECIMATE"); m.ratio = args.faces / nfaces; m.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier=m.name)
print(f"[trellis] faces {nfaces} -> {sum(len(p.vertices) - 2 for p in obj.data.polygons)}")
bpy.ops.object.shade_smooth()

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
bpy.ops.object.mode_set(mode="OBJECT")

def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
z = V[:, 2]
w_head = smooth(neck - 0.04, neck + 0.05, z)
w_spine = smooth(hip - 0.08, hip + 0.12, z) * (1 - w_head)
w_root = 1 - w_head - w_spine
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
        sw.use_project_y = True; sw.use_negative_direction = True; sw.use_positive_direction = True; sw.offset = d.get("offset", 0.004)
        bpy.ops.object.modifier_apply(modifier=sw.name)
        # Биед тусаагүй (анхны хавтгай дээрээ үлдсэн) цэгүүдийг устгана — эс бөгөөс сунасан зураас гарна
        bm = bmesh.new(); bm.from_mesh(g.data)
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.y < -0.6], context="VERTS")
        bm.to_mesh(g.data); bm.free(); g.data.update()
        if d.get("shape") == "face":
            # (1) Наалтын торыг гөлгөр болгоно (TRELLIS-ийн шовх сахлыг дагаж хэврээгүй, жигд нүүр)
            bpy.context.view_layer.objects.active = g
            sm = g.modifiers.new("smooth", "SMOOTH"); sm.factor = 0.7; sm.iterations = 12
            bpy.ops.object.modifier_apply(modifier=sm.name)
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
