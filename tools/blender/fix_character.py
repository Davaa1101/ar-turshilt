# Хоёр хааны (Ли Юань, Жао Куанжин) загварын гар, ханцуй, хувцас, амыг засна — process_trellis.py-ийн гаргасан GLB-д
# дараа нь ажиллуулна. ЗААВАЛ анхны (засаагүй) GLB-ээс: .cache/chars/*_before.glb.
#   blender -b --factory-startup -P tools/blender/fix_character.py -- --in .cache/chars/zhao_before.glb --out models/zhao.glb --clean-arms 1 --clean-sides 0.9
#   blender -b --factory-startup -P tools/blender/fix_character.py -- --in .cache/chars/liyuan_before.glb --out models/liyuan-anim.glb
# 1) Ханцуйн амсар: хуучин гарыг тасалсан газрын урагдсан ирмэг, дотор үлдсэн хуучин гарын бөөм, унжсан хэлтэрхийг
#    бөмбөлөг бүсээр тайрч, шинэ ирмэгийг гөлгөршүүлээд дотогш хонхойсон бараан «ханцуйн дотор» гадаргуугаар битүүлнэ
#    (SleeveIn материал) — ханцуйн нээлхий мэт харагдана.
# 2) Хувцасны текстур: --clean-arms (ханцуйн бүх гадаргуу) ба --clean-sides (их биеийн хажуу тийш харсан гадаргуу)-ыг
#    дээлийн үндсэн өнгө рүү уусгана — олон зургийн тусгалаас үүссэн саарал дөрвөлжин толбо, шатласан зураасыг арилгана
#    (нугалаа нь 3D хэлбэрийн гэрэл сүүдрээр харагдана). Ханцуйн амсрын орчмын хуучин гарын өнгийг үргэлж будна.
#    Зөвхөн дээлийн өнгөтэй текселийг уусгадаг тул бүс, зах, хээ хэвээр; --keep-lines / --line-lum бол нугалааны зураас ч үлдэнэ.
# 3) Гар: хуучин «бээлий» гарыг устгаж, ханцуйн нээлхийнээс гарсан шинэ гар: хавтгай алга, өөр өөр урттай хуруу,
#    гарын ар нь урагш (үзэгчид рүү), эрхий хуруу бие рүүгээ (лавлах зурагтай адил). Hand ясандаа хатуу залгагдана.
# 4) Ам: нүүрнээс урагш цухуйсан хавтгай дискийг устгаж, нүүрний гадаргууг дагасан наалтаар солино:
#    «Mouth» — амны хөндий (бараан), гадаргуунаас 1.2 мм; дээд ирмэгээрээ (амны шугам) нээгдэнэ (scale.y);
#    «LipLower» — доод уруул; index.html-ийн updateMouth эрүүний тэнхлэгийг (2.2 см дээш, 7.5 см хойш) тойруулж доош эргүүлнэ.
import bpy, bmesh, math, sys, argparse
from collections import deque
import numpy as np
from mathutils import Vector, Matrix

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
ap = argparse.ArgumentParser()
ap.add_argument("--in", dest="inp", required=True); ap.add_argument("--out", required=True)
ap.add_argument("--hand-scale", type=float, default=1.0)
ap.add_argument("--lip", default="0.66,0.40,0.36", help="уруулын өнгө (sRGB 0..1)")
ap.add_argument("--clean-arms", type=float, default=0.0, help="ханцуйн текстурыг дээлийн үндсэн өнгө рүү уусгах хэмжээ (0..1)")
ap.add_argument("--clean-sides", type=float, default=0.0, help="их биеийн хажуу тийш харсан гадаргууг уусгах хэмжээ (0..1)")
ap.add_argument("--hand-in", type=float, default=0.5, help="гарын хэвтээ чиглэлд ханцуйн нээлхийн чиглэлийн эзлэх хувь (үлдсэн нь ясны чиглэл)")
ap.add_argument("--hand-up", type=float, default=0.35, help="шуу нээлхийн төвөөс дээд ирмэг рүү хэдэн хувьд нэвтрэх (0 = төв, 1 = дээд ирмэг)")
ap.add_argument("--hand-out", type=float, default=0.05, help="бугуй нээлхийнээс хэдэн метр гарах")
ap.add_argument("--cuff-weights", action="store_true", help="ханцуйн нээлхийн орчмыг шууны ясанд жинлэж, жинг гөлгөршүүлнэ")
ap.add_argument("--hand-tilt", type=float, default=36, help="хуруунууд босоо доош чиглэлээс хэдэн градус гадагш хазайх")
ap.add_argument("--arms-top", type=float, default=0, help="--clean-arms-ыг энэ өндрөөс (м) доош л хэрэглэнэ (мөрний хээг хамгаална); 0 = хүзүү хүртэл")
ap.add_argument("--low-z", type=float, default=0, help="энэ өндрөөс доош --clean-sides ар тал руу харсан гадаргууд ч үйлчилнэ (хормойн зураас)")
ap.add_argument("--hem-z", type=float, default=0.16, help="--clean-sides-ийн доод хязгаар (гутлыг хамгаална)")
ap.add_argument("--keep-lines", action="store_true", help="--clean-arms зөвхөн дээлийн өнгөтэй текселд (нугалааны зураас, хээг үлдээнэ)")
ap.add_argument("--line-lum", type=float, default=0, help="дээлийн үндсэн өнгөний гэрэлтэлтийн энэ хувиас бараан текселийг үлдээнэ (зураас)")
ap.add_argument("--smooth-arms", type=int, default=0, help="ханцуйн торыг энэ тооны удаа зөөлрүүлнэ (жижиг хонхор, овойлтыг арилгана)")
ap.add_argument("--sleeve-x", type=float, default=0, help="> 0 бол |x| үүнээс их (z > 0.52) хэсгийг ханцуй гэж үзэж --clean-arms хэрэглэнэ (ханцуйн уут биеийн ясанд жинтэй загварт)")
a = ap.parse_args(argv)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=a.inp)
scene = bpy.context.scene
for o in [o for o in scene.objects if o.type == "MESH" and o.name.startswith("Icosphere") and o.parent is None]:
    bpy.data.objects.remove(o)   # glTF импортлогчийн ясны дүрс — гаргахгүй
rig = next(o for o in scene.objects if o.type == "ARMATURE")
rig.data.pose_position = "REST"; bpy.context.view_layer.update()   # эцэг-хүүгийн тооцоог тайван байрлалаар
body = bpy.data.objects["Body"]; me = body.data; MW = body.matrix_world; MWi = MW.inverted(); W3 = MW.to_3x3()
skin_mat = bpy.data.materials.get("Skin"); line_mat = bpy.data.materials.get("HandLine")
line_mat.diffuse_color = (0.09, 0.05, 0.03, 1)
lb = next(n for n in line_mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"); lb.inputs["Base Color"].default_value = (0.06, 0.03, 0.018, 1)
SIDES = (("L", 1), ("R", -1))
ARM_GROUPS = [g.index for g in body.vertex_groups if g.name.split(".")[0] in ("UpperArm", "ForeArm", "Hand")]

def bone_pts(name):
    b = rig.data.bones[name]; return rig.matrix_world @ b.head_local, rig.matrix_world @ b.tail_local

# ---------- Биеийн текстур ----------
bmat = me.materials[0]
img = next(n.image for n in bmat.node_tree.nodes if n.type == "TEX_IMAGE" and n.image)
TW, TH = img.size
PX = np.empty(TW * TH * 4, np.float32); img.pixels.foreach_get(PX); PX = PX.reshape(TH, TW, 4)

def face_rgb(p, uvl):
    u = sum(uvl[i].uv[0] for i in p.loop_indices) / p.loop_total; v = sum(uvl[i].uv[1] for i in p.loop_indices) / p.loop_total
    return PX[min(TH - 1, int(v * TH)), min(TW - 1, int(u * TW)), :3]

def arm_weight(v): return sum(g.weight for g in v.groups if g.group in ARM_GROUPS)

# Дээлийн үндсэн өнгө: ханцуйн гадаргуугийн цайвар талын дундаж (зураас, сүүдрийн толбыг оруулахгүй)
_uvl = me.uv_layers.active.data
_cols = np.array([face_rgb(p, _uvl) for p in me.polygons if all(arm_weight(me.vertices[i]) > 0.6 for i in p.vertices)])
_lum = _cols @ np.array([0.3, 0.59, 0.11]); _lo, _hi = np.percentile(_lum, [55, 85])
ROBE = np.median(_cols[(_lum >= _lo) & (_lum <= _hi)], 0)
print("[fix] robe base colour", np.round(ROBE, 3))

# ---------- 1. Ханцуйн амсар ----------
bm = bmesh.new(); bm.from_mesh(me)
n0 = len(bm.verts); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)   # glTF оройг UV оёдлоор хуваадаг — нийлүүлж байж жинхэнэ ирмэг олдоно
print(f"[fix] merged {n0 - len(bm.verts)} duplicate verts (UV seams)")
dl = bm.verts.layers.deform.verify()
wco = lambda v: MW @ v.co
CAP_MI = len(me.materials)
SLEEVE = {}

def new_vert(pw, src):
    v = bm.verts.new(MWi @ pw)
    for k, w in src[dl].items(): v[dl][k] = w
    return v

def cap_loop(loop, elbow, depth):
    """Ирмэгийн гогцоог битүүлнэ: depth > 0 бол дотогш хонхойсон аяга (ханцуйн дотор), 0 бол хавтгай."""
    n_ = len(loop); Pw = [wco(v) for v in loop]
    cl = sum(Pw, Vector()) / n_
    w_, V_ = np.linalg.eigh(np.cov((np.array([list(p) for p in Pw]) - np.array(list(cl))).T)); nl = Vector(V_[:, 0])
    if nl.dot(cl - elbow) < 0: nl = -nl
    per = sum((Pw[i] - Pw[i - 1]).length for i in range(n_)); req = per / math.tau
    rings = [loop]
    if depth > 0:
        for t, dz in ((0.3, 0.6), (0.62, 0.92)):
            rings.append([new_vert(Pw[i].lerp(cl, t) - nl * depth * dz, loop[i]) for i in range(n_)])
    ctr = new_vert(cl - nl * depth, loop[0])
    faces = []
    for ra, rb in zip(rings, rings[1:]):
        for i in range(n_):
            try: faces.append(bm.faces.new((ra[i], ra[(i + 1) % n_], rb[(i + 1) % n_], rb[i])))
            except ValueError: pass
    last = rings[-1]
    for i in range(n_):
        try: faces.append(bm.faces.new((last[i], last[(i + 1) % n_], ctr)))
        except ValueError: pass
    for f in faces: f.material_index = CAP_MI; f.smooth = True; f.normal_update()
    if sum((W3 @ f.normal).dot(nl) * f.calc_area() for f in faces) < 0: bmesh.ops.reverse_faces(bm, faces=faces)
    return cl, nl, req

def boundary_loops(cands):
    """Ирмэгийн гогцоонууд: орой бүрт нүүрнүүдийг тойрч дараагийн ирмэгийг олно (хавчуулсан оройд ч зөв)."""
    def next_boundary(v, e_in):
        f = e_in.link_faces[0]; e = e_in
        for _ in range(400):
            e2 = next((x for x in f.edges if x is not e and v in x.verts), None)
            if e2 is None: return None
            if e2.is_boundary: return e2
            f2 = next((g for g in e2.link_faces if g is not f), None)
            if f2 is None: return None
            f, e = f2, e2
        return None
    used, loops = set(), []
    for e0 in cands:
        if e0 in used: continue
        used.add(e0); loop = [e0.verts[0]]; cur = e0.verts[1]; e = e0; ok = False
        for _ in range(6000):
            loop.append(cur); e = next_boundary(cur, e)
            if e is None: break
            used.add(e); cur = e.other_vert(cur)
            if cur is loop[0]: ok = True; break
        if ok and len(loop) >= 3: loops.append(loop)
    return loops

uvb = bm.loops.layers.uv.active
def fill_flat(loop):
    """Жижиг нүхийг хавтгай битүүлнэ: биеийн материал, нүүр бүр хөрш гадаргуугийнхаа нэг текселийн өнгөтэй."""
    n_ = len(loop); ctr = new_vert(sum((wco(v) for v in loop), Vector()) / n_, loop[0])
    uv_of = {v: next(iter(v.link_loops))[uvb].uv.copy() for v in loop}
    for i in range(n_):
        try: f = bm.faces.new((loop[i], loop[(i + 1) % n_], ctr))
        except ValueError: continue
        f.material_index = 0; f.smooth = True
        for l in f.loops: l[uvb].uv = uv_of[loop[i]]

for side, s in SIDES:
    head, tail = bone_pts("Hand." + side); bdir = (tail - head).normalized(); elbow = bone_pts("ForeArm." + side)[0]
    bm.edges.ensure_lookup_table()
    bp = [wco(v) for e in bm.edges if e.is_boundary and (wco(e.verts[0]) - head).length < 0.16 for v in e.verts]
    c0 = sum(bp, Vector()) / len(bp)
    ds = sorted((p - c0).length for p in bp); Rc = min(0.12, ds[int(len(ds) * 0.9)] + 0.012)
    doomed = [f for f in bm.faces if any((wco(v) - c0).length < Rc for v in f.verts)]
    bmesh.ops.delete(bm, geom=doomed, context="FACES")
    # салангид жижиг хэсгүүд (хуучин гарын бөөм, унжсан хэлтэрхий)
    bm.faces.ensure_lookup_table(); bm.faces.index_update()
    seen, kill = set(), []
    for f in bm.faces:
        if f.index in seen or (MW @ f.calc_center_median() - c0).length > Rc + 0.14: continue
        comp, dq, big = [f], deque([f]), False; seen.add(f.index)
        while dq:
            g = dq.popleft()
            for e in g.edges:
                for h in e.link_faces:
                    if h.index not in seen: seen.add(h.index); comp.append(h); dq.append(h)
            if len(comp) > 6000: big = True; break
        if not big: kill += comp
    bmesh.ops.delete(bm, geom=kill, context="FACES")
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    loops = boundary_loops([e for e in bm.edges if e.is_boundary and all((wco(v) - c0).length < Rc + 0.05 for v in e.verts)])
    for loop in loops:   # ирмэгийг гөлгөршүүлнэ
        n_ = len(loop)
        for _ in range(24):
            cs = [v.co.copy() for v in loop]
            for i, v in enumerate(loop): v.co = cs[i] * 0.5 + (cs[i - 1] + cs[(i + 1) % n_]) * 0.25
    ring = {v for L_ in loops for v in L_}; near_ = set()        # ирмэгийн хажуугийн 3 эгнээ оройг зөөлрүүлнэ (ирмэг нь хэвээр)
    front = set(ring)
    for _ in range(3):
        front = {e.other_vert(v) for v in front for e in v.link_edges} - ring - near_; near_ |= front
    for _ in range(4): bmesh.ops.smooth_vert(bm, verts=list(near_), factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    loops.sort(key=lambda L: -sum((L[i].co - L[i - 1].co).length for i in range(len(L))))
    info = []
    for k, loop in enumerate(loops):
        if k > 0: fill_flat(loop); info.append((len(loop), "filled")); continue
        cl, nl, req = cap_loop(loop, elbow, 0.075)
        info.append((len(loop), round(req, 3)))
        SLEEVE[side] = dict(c=cl, n=nl, r=req, bdir=bdir, head=head, pts=[wco(v) for v in loop])
    print(f"[fix] sleeve {side}: cut R {Rc:.3f} ({len(doomed)} faces, loose {len(kill)}), loops {info}, opening {tuple(round(x, 3) for x in SLEEVE[side]['c'])} "
          f"normal {tuple(round(x, 2) for x in SLEEVE[side]['n'])} r {SLEEVE[side]['r']:.3f}")
# Торны бусад жижиг нүхийг (ханцуйн ёроолын цоорхой г.м.) битүүлнэ
bm.edges.ensure_lookup_table()
rest = boundary_loops([e for e in bm.edges if e.is_boundary]); n_fill = 0
for loop in rest:
    per = sum((wco(loop[i]) - wco(loop[i - 1])).length for i in range(len(loop)))
    if per < 0.35: fill_flat(loop); n_fill += 1
print(f"[fix] other holes: {len(rest)} boundary loops, filled {n_fill}; still open edges {sum(1 for e in bm.edges if e.is_boundary)}")

# Ханцуйн амсрын орчмын ясны жин (--cuff-weights): ханцуйн уут биеийн ясанд жинтэй загварт гар өргөхөд нээлхийн ирмэгийн
# нэг хэсэг гараа дагаж, нөгөө нь биедээ үлдэж урагддаг — нээлхийн орчмыг (14 см дотор бүрэн, 28 см хүртэл уусгаж) шууны
# ясанд өгч, эргэн тойрны жинг гөлгөршүүлнэ. Тайван байрлалд юу ч өөрчлөгдөхгүй.
if a.cuff_weights:
    sm = lambda x: max(0.0, min(1.0, x)) ** 2 * (3 - 2 * max(0.0, min(1.0, x)))
    for side, s in SIDES:
        gi = body.vertex_groups["ForeArm." + side].index; cl = SLEEVE[side]["c"]
        def is_sleeve(v, p):
            if sum(w for k, w in v[dl].items() if k in ARM_GROUPS) > 0.3: return True
            return a.sleeve_x > 0 and abs(p.x) > a.sleeve_x and p.z > 0.52
        reg = []
        for v in bm.verts:
            p = wco(v); d = (p - cl).length
            if d < 0.5 and p.x * s > 0 and is_sleeve(v, p): reg.append((v, d))
        for v, d in reg:
            t = 1 - sm((d - 0.14) / 0.14)
            if t <= 0: continue
            w = dict(v[dl].items()); tot = sum(w.values()) or 1.0
            v[dl].clear()
            for k, x in w.items():
                if x / tot * (1 - t) > 1e-4: v[dl][k] = x / tot * (1 - t)
            v[dl][gi] = v[dl].get(gi, 0.0) + t
        vs = [v for v, d in reg]
        for _ in range(12):
            new = {}
            for v in vs:
                nb_ = [e.other_vert(v) for e in v.link_edges]; acc = {}
                for u in nb_:
                    for k, x in u[dl].items(): acc[k] = acc.get(k, 0.0) + x / len(nb_)
                cur = dict(v[dl].items())
                new[v] = {k: 0.5 * cur.get(k, 0.0) + 0.5 * acc.get(k, 0.0) for k in set(acc) | set(cur)}
            for v, w in new.items():
                v[dl].clear(); tot = sum(w.values()) or 1.0
                for k, x in w.items():
                    if x / tot > 1e-4: v[dl][k] = x / tot
        print(f"[fix] cuff weights {side}: {len(reg)} sleeve verts re-weighted / smoothed")

if a.smooth_arms > 0:   # ханцуйн жижиг хонхор, овойлт (хуучин гарын ул мөр, remesh-ийн алдаа)-ыг зөөлрүүлнэ; нээлхийн ирмэг хэвээр
    rim = {v for f in bm.faces if f.material_index == CAP_MI for v in f.verts}   # нээлхийн ирмэг, «ханцуйн дотор» аяга
    rim |= {e.other_vert(v) for v in rim for e in v.link_edges}
    sv_ = []
    for v in bm.verts:
        if v in rim: continue
        p = wco(v)
        if sum(w for k, w in v[dl].items() if k in ARM_GROUPS) > 0.5 or (a.sleeve_x > 0 and abs(p.x) > a.sleeve_x + 0.03 and p.z > 0.55): sv_.append(v)
    for _ in range(a.smooth_arms): bmesh.ops.smooth_vert(bm, verts=sv_, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    print(f"[fix] smoothed {len(sv_)} sleeve verts x{a.smooth_arms}")

# Нүүрний чиглэлийг жигдлэнэ: анхны торонд урвуу эргэсэн гурвалжны бүлгүүд байдаг — хоёр талт материалд тэдгээр нь
# дотроосоо гэрэлтсэн мэт саарал, шатласан захтай толбо болж харагддаг (ханцуй, хормойн хажуу).
caps = [f for f in bm.faces if f.material_index == CAP_MI]
cap_n = {f: f.normal.copy() for f in caps}
before = {f: f.normal.copy() for f in bm.faces}
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
flipped = sum(1 for f, n in before.items() if f.normal.dot(n) < 0)
back = [f for f in caps if f.normal.dot(cap_n[f]) < 0]
if back: bmesh.ops.reverse_faces(bm, faces=back)            # ханцуйн доторх аяга гадагшаа (нээлхий рүү) харсан хэвээр
for f in bm.faces: f.smooth = True
print(f"[fix] normals: {flipped} of {len(bm.faces)} faces were flipped")
bm.to_mesh(me); bm.free(); me.update()
for nm in ("custom_normal", "sharp_face", "sharp_edge"):       # хуучин (урвуу нүүртэй тооцсон) нормалийг хаяж шинээр тооцуулна
    if nm in me.attributes: me.attributes.remove(me.attributes[nm])
me.update()
cap_mat = bpy.data.materials.new("SleeveIn"); cap_mat.use_nodes = True
cb = next(n for n in cap_mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
cb.inputs["Base Color"].default_value = (*[float(c) ** 2.2 * 0.42 for c in ROBE], 1); cb.inputs["Roughness"].default_value = 0.9
me.materials.append(cap_mat)

# ---------- 2. Хувцасны текстур ----------
uvl = me.uv_layers.active.data
nv = len(me.vertices)
VW = np.array([list(MW @ v.co) for v in me.vertices]); VN = np.array([list(W3 @ v.normal) for v in me.vertices])
AW = np.array([arm_weight(v) for v in me.vertices])
sstep = lambda x: np.clip(x, 0, 1) ** 2 * (3 - 2 * np.clip(x, 0, 1))
neck_z = bone_pts("Head")[0].z
w_arm = sstep((AW - 0.3) / 0.4)
if a.sleeve_x > 0: w_arm = np.maximum(w_arm, sstep((np.abs(VW[:, 0]) - a.sleeve_x) / 0.05) * sstep((VW[:, 2] - 0.52) / 0.06) * (VW[:, 2] < neck_z - 0.02))
in_arm = w_arm.copy()
arms_top = a.arms_top if a.arms_top > 0 else neck_z                  # мөрний дугуй хээтэй загварт түүнээс доош л цэвэрлэнэ
w_arm = w_arm * a.clean_arms * (1 - sstep((VW[:, 2] - arms_top + 0.04) / 0.04))
side_f = sstep((0.7 - np.abs(VN[:, 1])) / 0.3)                       # хажуу тийш харсан = 1, урд/ар = 0
back_f = sstep((0.75 + VN[:, 1]) / 0.3) * (VW[:, 2] < a.low_z)       # --low-z-ээс доош: ар тал руу харсныг ч (урд биш бүгдийг)
back_f = back_f * ~((np.abs(VW[:, 0]) < 0.03) & (VN[:, 1] > 0.5))     # арын голын оёдлын шугамыг үлдээнэ
w_side = np.maximum(side_f, back_f) * a.clean_sides * (VW[:, 2] > a.hem_z) * (VW[:, 2] < neck_z - 0.06) * (1 - in_arm)
w_cuff = np.zeros(nv)                                               # ханцуйн амсрын орчим: хуучин гарын өнгө, хүрээ шугам
for side, s in SIDES:
    d = np.linalg.norm(VW - np.array(list(SLEEVE[side]["c"])), axis=1); w_cuff = np.maximum(w_cuff, 1 - sstep((d - 0.085) / 0.05))
Cmap = np.zeros((TH, TW), np.float32); Wmap = np.zeros((TH, TW), np.float32); Smap = np.zeros((TH, TW), np.float32)

def splat(p, wv, target):   # нүүрний UV гурвалжнуудад оройн жинг (барицентрээр) тараана; target = max
    lis = list(p.loop_indices); uv = [(uvl[i].uv[0] * TW, uvl[i].uv[1] * TH) for i in lis]
    for k in range(1, len(uv) - 1):
        (ax, ay), (bx, by), (cx, cy) = uv[0], uv[k], uv[k + 1]; wa, wb, wc = wv[0], wv[k], wv[k + 1]
        x0, x1 = int(max(0, min(ax, bx, cx) - 2)), int(min(TW - 1, max(ax, bx, cx) + 2))
        y0, y1 = int(max(0, min(ay, by, cy) - 2)), int(min(TH - 1, max(ay, by, cy) + 2))
        if x1 < x0 or y1 < y0: continue
        d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
        if abs(d) < 1e-9: continue
        X, Y = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
        l1 = ((by - cy) * (X - cx) + (cx - bx) * (Y - cy)) / d; l2 = ((cy - ay) * (X - cx) + (ax - cx) * (Y - cy)) / d; l3 = 1 - l1 - l2
        tol = min(0.6, 3.0 / math.sqrt(abs(d)))                      # ~1.5 px-ээр тэлнэ (UV арлын зах)
        ins = (l1 >= -tol) & (l2 >= -tol) & (l3 >= -tol)
        w = np.clip(l1 * wa + l2 * wb + l3 * wc, 0, 1)
        sub = target[y0:y1 + 1, x0:x1 + 1]; sub[ins] = np.maximum(sub[ins], w[ins])

n_a = n_s = 0
for p in me.polygons:
    if p.material_index != 0: continue
    vi = list(p.vertices)
    wc = w_cuff[vi]; wa = w_arm[vi]; ws = w_side[vi]
    if wc.max() > 0.01: splat(p, wc, Cmap)
    if wa.max() > 0.01: splat(p, wa, Wmap); n_a += 1
    if ws.max() > 0.01: splat(p, ws, Smap); n_s += 1
# Зөвхөн «дээлийн өнгөтэй» текселийг уусгана: өнгөний харьцаа (хамгийн их сувагт хуваасан) дээлийн үндсэн өнгөтэй ойр —
# бүс, зах, хээ, арьс, ягаан зурвас хөндөгдөхгүй. --line-lum > 0 бол үүнээс бараан текселийг (нугалааны зураас) ч үлдээнэ.
rgb = PX[..., :3]
ch = rgb / np.maximum(rgb.max(2, keepdims=True), 1e-3); ch0 = ROBE / ROBE.max()
lum = rgb @ np.array([0.3, 0.59, 0.11]); lum0 = float(ROBE @ np.array([0.3, 0.59, 0.11]))
robe_like = (np.abs(ch - ch0[None, None, :]).sum(2) < 0.2) & (lum > a.line_lum * lum0)
Smap *= robe_like
if a.keep_lines: Wmap *= (lum > a.line_lum * lum0)                   # ханцуй: бараан зураас л үлдэнэ (өөр өнгийн толбо будагдана)
Wtot = np.maximum(np.maximum(Cmap, Wmap), Smap)[..., None]
PX[..., :3] = rgb * (1 - Wtot) + ROBE[None, None, :] * Wtot
img.pixels.foreach_set(PX.ravel()); img.update()
print(f"[fix] texture: arms/cuffs {n_a} faces, sides {n_s} faces, {int((Wtot > 0.5).sum())} texels repainted")

# ---------- 3. Гар ----------
from mathutils.bvhtree import BVHTree
BVH = BVHTree.FromPolygons([tuple(MW @ v.co) for v in me.vertices], [tuple(p.vertices) for p in me.polygons])
# Гар бүр хоёр объект: «Arm_L/R» — шууны үзүүр (ханцуйн нээлхийнээс гарч бугуйд хүрнэ; ForeArm ясанд), «Hand_L/R» — алга,
# хуруунууд (Hand ясанд; бугуйн үе = Hand ясны эх). Хэсгүүд (алга, хуруу бүр) тусдаа битүү биетүүд, бие биедээ шигдэнэ.
def rotv(vec, axis, ang):
    axis = axis.normalized(); return vec * math.cos(ang) + axis.cross(vec) * math.sin(ang) + axis * axis.dot(vec) * (1 - math.cos(ang))

def finish(obj, name, bone):
    """Гөлгөршүүлж, арьсны материал + нимгэн бор хүрээ шугам (эргүүлсэн нормальтай бүрхүүл) өгч, ясанд залгана."""
    bpy.ops.object.select_all(action="DESELECT"); obj.select_set(True); bpy.context.view_layer.objects.active = obj
    obj.name = name; obj.data.name = name
    bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode="OBJECT")
    ss = obj.modifiers.new("sub", "SUBSURF"); ss.levels = 1; bpy.ops.object.modifier_apply(modifier=ss.name)
    obj.data.materials.clear(); obj.data.materials.append(skin_mat); obj.data.materials.append(line_mat)
    for poly in obj.data.polygons: poly.material_index = 0; poly.use_smooth = True
    so = obj.modifiers.new("line", "SOLIDIFY"); so.thickness = 0.0009; so.offset = 1.0; so.use_flip_normals = True
    so.material_offset = 1; so.use_rim = False; bpy.ops.object.modifier_apply(modifier=so.name)
    mw = obj.matrix_world.copy(); obj.parent = rig; obj.parent_type = "BONE"; obj.parent_bone = bone; obj.matrix_world = mw
    return obj

def mesh_obj(name, verts, faces):
    m = bpy.data.meshes.new(name); m.from_pydata([tuple(v) for v in verts], [], faces); m.update()
    o = bpy.data.objects.new(name, m); scene.collection.objects.link(o); return o

# Бугуйн байрлал: ясны үзүүр ханцуйн нээлхийн дээд ирмэгээс гадна байж болдог (яс, ханцуйн тор яг таардаггүй) тул шууг
# нээлхийн төвөөс дээд ирмэг рүү --hand-up хувьд нэвтрүүлнэ. Хоёр нээлхий өөр өндөрт таслагдсан бол доод талынхыг дээш
# (дээд ирмэгийн 0.8 хүртэл) татаж хоёр гарыг ойролцоо өндөрт тавина.
for side, s in SIDES:
    S_ = SLEEVE[side]; ut = Vector((0, 0, 1)); ut = (ut - S_["n"] * ut.dot(S_["n"])).normalized()
    S_["ut"] = ut; S_["r_top"] = max((p - S_["c"]).dot(ut) for p in S_["pts"])
z_t = max((S_["c"] + S_["ut"] * (a.hand_up * S_["r_top"])).z for S_ in SLEEVE.values())
for S_ in SLEEVE.values():
    up = (z_t - S_["c"].z) / max(1e-3, S_["ut"].z * S_["r_top"])
    S_["q"] = S_["c"] + S_["ut"] * (min(0.8, max(a.hand_up, up)) * S_["r_top"])

for side, s in SIDES:
    for nm in ("Hand_", "Arm_"):
        old = bpy.data.objects.get(nm + side)
        if old: bpy.data.objects.remove(old)
    S_ = SLEEVE[side]; nl, bdir, head = S_["n"], S_["bdir"], S_["head"]
    # гарын тэнхлэгүүд: A = бугуй → хуруу (хэвтээ чиглэл нь нээлхий + ясны чиглэлийн дундаж, босоогоос --hand-tilt°),
    # C = алганы тал (арагш — гарын ар урагш, үзэгчид рүү харна), V = эрхий хурууны тал (бие рүү)
    hz = nl * a.hand_in + bdir * (1 - a.hand_in); hz.z = 0; hz.normalize()
    A = (hz * math.sin(math.radians(a.hand_tilt)) + Vector((0, 0, -1)) * math.cos(math.radians(a.hand_tilt))).normalized()
    C = Vector((0, 1, 0)); C = (C - A * C.dot(A)).normalized()
    V = Vector((-s, 0, 0)); V = (V - A * V.dot(A) - C * V.dot(C)).normalized()
    wrist = S_["q"] + bdir * a.hand_out; S = a.hand_scale         # нээлхийгээр нэвтэрсэн цэгээс ясны чиглэлээр --hand-out м
    # шууны ханцуйн доторх урт: бугуйнаас ясны эсрэг чиглэлд туяа — эхлээд «ханцуйн дотор» аяганы гадаргууг (d1), цаашлаад
    # ханцуйн гадна ханыг (d2) онодог. Шуу аяганы ард 3 см орж дуусна (агаарт тасрахгүй), гэхдээ ханцуйг цоолж гарахгүй.
    h1 = BVH.ray_cast(wrist, -bdir)
    if h1[0] is not None and me.polygons[h1[2]].material_index == CAP_MI:
        h2 = BVH.ray_cast(h1[0] - bdir * 0.002, -bdir)
        inside = h1[3] + (min(0.03, 0.55 * h2[3]) if h2[0] is not None else 0.03)
    else: inside = a.hand_out + 0.06
    S_["inside"] = inside
    def P(aa, vv, cc): return wrist + A * (aa * S) + V * (vv * S) + C * (cc * S)
    # --- алга: бага зэрэг дөрвөлжин эллипсоид, бугуй тал руугаа нарийсна
    pbm = bmesh.new(); bmesh.ops.create_uvsphere(pbm, u_segments=20, v_segments=12, radius=1.0)
    pv = []
    for v in pbm.verts:
        x, y, z = (math.copysign(abs(c) ** 0.72, c) for c in v.co)   # z = урт (A), x = өргөн (V), y = зузаан (C)
        t = (z + 1) / 2                                              # 0 = бугуй, 1 = хурууны үе
        pv.append(P(0.043 + z * 0.056, x * 0.037 * (0.78 + 0.22 * t), y * 0.0125 * (0.9 + 0.1 * t) + 0.001))
    pbm.verts.index_update()
    palm = mesh_obj("Palm", pv, [[v.index for v in f.verts] for f in pbm.faces]); pbm.free()
    # --- хуруунууд: Skin modifier-ийн тусдаа гинжнүүд (салаалсан арагт давхцсан салаанууд урвуу нүүр үүсгэдэг)
    pts_, rad_, edges_, roots_ = [], [], [], []
    def add(p, r, parent=None):
        pts_.append(p); rad_.append(r * S * 1.15); i = len(pts_) - 1   # Subdivision гөлгөршүүлэхэд нарийсдагийг нөхнө
        if parent is not None: edges_.append((parent, i))
        else: roots_.append(i)
        return i
    # (хурууны үеийн байрлал a, V дагуу, 3 үений урт, суурийн радиус, сарвайлт° — + = эрхий хурууны тал руу)
    for a0, vv, segs, r0, fan in ((0.090, 0.0245, (0.034, 0.021, 0.017), 0.0083, 6), (0.094, 0.0085, (0.037, 0.023, 0.018), 0.0086, 1.5),
                                  (0.092, -0.0075, (0.035, 0.022, 0.017), 0.0081, -3), (0.085, -0.023, (0.027, 0.017, 0.014), 0.0072, -8)):
        prev = add(P(a0 - 0.03, vv * 0.9, 0.0), r0)                  # алган дотроос эхэлнэ
        d = (A * math.cos(math.radians(fan)) + V * math.sin(math.radians(fan))).normalized()
        p, r = P(a0, vv, 0.001), r0; prev = add(p, r0, prev)
        for sl, curl in zip(segs, (10, 16, 12)):
            d = rotv(d, d.cross(C), math.radians(curl))              # алганы тал руу нугална
            p = p + d * (sl * S); r *= 0.9; prev = add(p, r, prev)
    d = (A * math.cos(math.radians(30)) + V * math.sin(math.radians(30))).normalized()   # эрхий хуруу
    d = (d * math.cos(math.radians(26)) + C * math.sin(math.radians(26))).normalized()
    prev = add(P(0.012, 0.012, 0.003), 0.0125); p = P(0.03, 0.029, 0.006); prev = add(p, 0.012, prev); r = 0.0108
    for sl, curl in ((0.03, 8), (0.024, 14), (0.018, 12)):
        d = (d * math.cos(math.radians(curl)) + C * math.sin(math.radians(curl))).normalized()
        p = p + d * (sl * S); r *= 0.88; prev = add(p, r, prev)
    hm = bpy.data.meshes.new("Fingers"); hm.from_pydata([tuple(x) for x in pts_], edges_, []); hm.update()
    ho = bpy.data.objects.new("Fingers", hm); scene.collection.objects.link(ho)
    bpy.ops.object.select_all(action="DESELECT"); ho.select_set(True); bpy.context.view_layer.objects.active = ho
    sk = ho.modifiers.new("skin", "SKIN"); sk.branch_smoothing = 0.0
    sv = hm.skin_vertices[0].data
    for i, r in enumerate(rad_): sv[i].radius = (r, r); sv[i].use_root = i in roots_
    bpy.ops.object.modifier_apply(modifier=sk.name)
    bpy.ops.object.select_all(action="DESELECT"); palm.select_set(True); ho.select_set(True)
    bpy.context.view_layer.objects.active = ho; bpy.ops.object.join()
    hand = finish(bpy.context.active_object, "Hand_" + side, "Hand." + side)
    # --- шууны үзүүр: зууван огтлолтой, бугуй руугаа нарийссан хоолой; бугуйн үзүүр бөөрөнхий (алган дотор орно)
    Vf = (V - bdir * V.dot(bdir)).normalized(); Cf = bdir.cross(Vf)
    if Cf.dot(C) < 0: Cf = -Cf
    N = 18; rings = []
    t_in = -inside
    for t, rv, rc in ((t_in, 0.031, 0.026), (t_in / 2, 0.029, 0.0235), (-0.03, 0.0265, 0.0195), (0.0, 0.0255, 0.0185), (0.012, 0.021, 0.015), (0.02, 0.012, 0.009)):
        rings.append([wrist + bdir * (t * S) + Vf * (math.cos(math.tau * k / N) * rv * S) + Cf * (math.sin(math.tau * k / N) * rc * S) for k in range(N)])
    av = [p for r_ in rings for p in r_] + [wrist + bdir * (t_in * S), wrist + bdir * (0.024 * S)]
    af = [[i * N + k, i * N + (k + 1) % N, (i + 1) * N + (k + 1) % N, (i + 1) * N + k] for i in range(len(rings) - 1) for k in range(N)]
    c0i, c1i = len(rings) * N, len(rings) * N + 1
    af += [[(k + 1) % N, k, c0i] for k in range(N)] + [[(len(rings) - 1) * N + k, (len(rings) - 1) * N + (k + 1) % N, c1i] for k in range(N)]
    arm = finish(mesh_obj("Arm", av, af), "Arm_" + side, "ForeArm." + side)
    print(f"[fix] hand {side}: wrist {tuple(round(x, 3) for x in wrist)} dir {tuple(round(x, 2) for x in A)} forearm {tuple(round(x, 2) for x in bdir)} "
          f"faces {len(hand.data.polygons)} + {len(arm.data.polygons)}; bone head is {(head - wrist).length * 100:.1f} cm from the placed wrist; forearm {S_['inside'] * 100:.1f} cm back")

# ---------- 4. Ам ----------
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
