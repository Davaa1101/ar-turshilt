# Хоёр хааны (Ли Юань, Жао Куанжин) загварын гар, ханцуй, хувцас, амыг засна — process_trellis.py-ийн гаргасан GLB-д
# дараа нь ажиллуулна. ЗААВАЛ анхны (засаагүй) GLB-ээс: .cache/chars/*_before.glb.
#   blender -b --factory-startup -P tools/blender/fix_character.py -- --in .cache/chars/zhao_before.glb --out models/zhao.glb --clean-arms 1 --clean-sides 0.9 --hand-thick 1.3 --hand-scale 0.97 --ears
#   blender -b --factory-startup -P tools/blender/fix_character.py -- --in .cache/chars/liyuan_before.glb --out models/liyuan-anim.glb
# 1) Ханцуйн амсар: хуучин гарыг тасалсан газрын урагдсан ирмэг, дотор үлдсэн хуучин гарын бөөм, унжсан хэлтэрхийг
#    бөмбөлөг бүсээр тайрч, шинэ ирмэгийг гөлгөршүүлээд дотогш хонхойсон бараан «ханцуйн дотор» гадаргуугаар битүүлнэ
#    (SleeveIn материал) — ханцуйн нээлхий мэт харагдана.
# 2) Хувцасны текстур: --clean-arms (ханцуйн бүх гадаргуу) ба --clean-sides (их биеийн хажуу тийш харсан гадаргуу)-ыг
#    дээлийн үндсэн өнгө рүү уусгана — олон зургийн тусгалаас үүссэн саарал дөрвөлжин толбо, шатласан зураасыг арилгана
#    (нугалаа нь 3D хэлбэрийн гэрэл сүүдрээр харагдана). Ханцуйн амсрын орчмын хуучин гарын өнгийг үргэлж будна.
#    Зөвхөн дээлийн өнгөтэй текселийг уусгадаг тул бүс, зах, хээ хэвээр; --keep-lines / --line-lum бол нугалааны зураас ч үлдэнэ.
# 3) Гар (hand_model.py): хуучин «бээлий» гарыг устгаж, ханцуйн нээлхийнээс гарсан шинэ гар — шууны үзүүр, алга, тайван атийсан
#    хуруунууд, хумс нэг тор. Бугуй ханцуйн дотор (ханцуй бугуйг давна), алга урагш-дээш харна. Hand ясандаа хатуу залгагдана;
#    гар өргөгдөхөд сайт (js/hands.js) бугуйг тэнийлгэж, эргүүлж алгыг яг дээш харуулна.
# 3б) Хамар, дээд уруул: хажуугаас хоншоор шиг харагддаг бөөрөнхий товгор хамрыг хүний хамрын хажуу дүрст шилжүүлнэ
#    (суурь, үзүүр, шулуун нуруу; дээд уруул босоо). Урдаас харахад өөрчлөгдөхгүй. --ears: чихгүй загварт чих (ear_model.py)
#    нэмж, толгойн хажуугийн үс / малгай / арьсны шатласан хилийг гөлгөр болгоно.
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
ap.add_argument("--hand-up", type=float, default=0.35, help="шуу нээлхийн төвөөс дээд ирмэг рүү хэдэн хувьд нэвтрэх (0 = төв, 1 = дээд ирмэг)")
ap.add_argument("--hand-out", type=float, default=-0.07, help="бугуй нээлхийн хавтгайгаас шууны чиглэлээр хэдэн метр гарах (сөрөг = ханцуйн дотор: ханцуй бугуйг давж гарна)")
ap.add_argument("--cuff-weights", action="store_true", help="ханцуйн нээлхийн орчмыг шууны ясанд жинлэж, жинг гөлгөршүүлнэ")
ap.add_argument("--hand-thick", type=float, default=1.0, help="гарын өргөн, зузаан, хурууны бүдүүний үржигч (махлаг гар > 1)")
ap.add_argument("--palm-turn", type=float, default=90, help="алга бие рүү харсан байрлалаас хэдэн градус урагш эргэх (0 = бие рүү, 90 = урагш, үзэгч рүү)")
ap.add_argument("--hand-curl", type=float, default=0.75, help="хурууны атийлтын үржигч (1 = тайван унжсан гар, бага = дэлгэсэн алга)")
ap.add_argument("--wrist-flex", type=float, default=40, help="бугуй алганы тал руу хэдэн градус нугарах (алга урагш харсан үед алгыг дээш харуулна)")
ap.add_argument("--arms-top", type=float, default=0, help="--clean-arms-ыг энэ өндрөөс (м) доош л хэрэглэнэ (мөрний хээг хамгаална); 0 = хүзүү хүртэл")
ap.add_argument("--low-z", type=float, default=0, help="энэ өндрөөс доош --clean-sides ар тал руу харсан гадаргууд ч үйлчилнэ (хормойн зураас)")
ap.add_argument("--hem-z", type=float, default=0.16, help="--clean-sides-ийн доод хязгаар (гутлыг хамгаална)")
ap.add_argument("--keep-lines", action="store_true", help="--clean-arms зөвхөн дээлийн өнгөтэй текселд (нугалааны зураас, хээг үлдээнэ)")
ap.add_argument("--line-lum", type=float, default=0, help="дээлийн үндсэн өнгөний гэрэлтэлтийн энэ хувиас бараан текселийг үлдээнэ (зураас)")
ap.add_argument("--smooth-arms", type=int, default=0, help="ханцуйн торыг энэ тооны удаа зөөлрүүлнэ (жижиг хонхор, овойлтыг арилгана)")
ap.add_argument("--nose", type=float, default=1.0, help="хамрын хажуу хэлбэрийг засах хэмжээ (0 = засахгүй, 1 = бүрэн)")
ap.add_argument("--nose-out", type=float, default=0.0, help="хамрын үзүүрийг хэдэн метр урагшлуулах")
ap.add_argument("--lip-flat", type=float, default=0.85, help="дээд уруулын урагш налууг хэдэн хувь босоо болгох (сахалтай хэсэг хоншоор шиг товойхгүй)")
ap.add_argument("--nose-tip", type=float, default=0.010, help="хамрын үзүүр суурь (дээд уруул)-аасаа хэдэн метр дээр байх")
ap.add_argument("--nose-w", type=float, default=0.02, help="хамрын хагас өргөн (засвар үүнээс цааш үйлчлэхгүй)")
ap.add_argument("--ears", action="store_true", help="чихгүй загварт чих нэмж, толгойн хажуугийн үс / арьсны хилийг цэвэрлэнэ")
ap.add_argument("--ear-y", type=float, default=-0.012, help="чихний төвийн Y (урд = сөрөг), м")
ap.add_argument("--ear-z", type=float, default=0.055, help="чихний төв амны шугамаас хэдэн метр дээр байх")
ap.add_argument("--ear-h", type=float, default=0.062, help="чихний өндөр, м")
ap.add_argument("--hat-z", type=float, default=0.093, help="малгайн доод ирмэг толгойн хажууд амны шугамаас хэдэн метр дээр байх (түүнээс дээш будахгүй)")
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
# Гар бүр нэг объект «Hand_L/R» (tools/blender/hand_model.py): шууны үзүүр (ханцуйн дотор) + алга + атийсан хуруунууд + хумс.
# Бугуй ханцуйн дотор (--hand-out < 0): ханцуй бугуйг давж гарна, гар л цухуйна. Алга урагш-дээш харна (--palm-turn, --wrist-flex).
# Hand ясанд хатуу залгагдана; объектын эх нь бугуйд, шууны тэнхлэг дээр — сайт (js/hands.js) гар өргөгдөх тусам гарыг энэ
# тэнхлэгээр эргүүлж алгыг яг дээш харуулдаг (шуу ханцуйн дотор байрандаа эргэнэ). Алганы нормаль: объектын «palm» шинж (extras).
import os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import hand_model
_sb = next(n for n in skin_mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"); _sc = _sb.inputs["Base Color"].default_value[:3]
nail_mat = bpy.data.materials.new("Nail"); nail_mat.use_nodes = True; nail_mat.use_backface_culling = True
_nb = next(n for n in nail_mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
_nb.inputs["Base Color"].default_value = (*[c * 0.72 + x * 0.28 for c, x in zip(_sc, (1.0, 0.80, 0.76))], 1); _nb.inputs["Roughness"].default_value = 0.32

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
    S_ = SLEEVE[side]; bdir = S_["bdir"]
    # гарын тэнхлэгүүд: C = алганы тал (--palm-turn: 0 = бие рүү, 90 = урагш), V = эрхий хурууны тал (алга урагш бол гадагш),
    # A = бугуй → хуруу. Бугуй алганы тал руу --wrist-flex° нугарна: алга урагш харсан үед хуруунууд урагш өргөгдөж алга дээш харна.
    t_ = math.radians(a.palm_turn); fl = math.radians(a.wrist_flex)
    C0 = Vector((-s, 0, 0)) * math.cos(t_) + Vector((0, -1, 0)) * math.sin(t_); C0 = (C0 - bdir * C0.dot(bdir)).normalized()
    V = bdir.cross(C0) * (-s)
    A = (bdir * math.cos(fl) + C0 * math.sin(fl)).normalized(); C = (C0 * math.cos(fl) - bdir * math.sin(fl)).normalized()
    wrist = S_["q"] + bdir * a.hand_out                              # нээлхийн хавтгай дээрх цэгээс ясны чиглэлээр --hand-out м (сөрөг = дотогш)
    # шууны ханцуйн доторх урт: бугуйнаас ясны эсрэг чиглэлд туяа — «ханцуйн дотор» аяганы гадаргууг онодог бол түүний ард 3 см
    # орж дуусна (агаарт тасрахгүй); бугуй аяганы ард байвал шууд ханцуйн гадна хана — түүнийг цоолж гарахгүй.
    h1 = BVH.ray_cast(wrist, -bdir)
    if h1[0] is not None and me.polygons[h1[2]].material_index == CAP_MI:
        h2 = BVH.ray_cast(h1[0] - bdir * 0.002, -bdir)
        inside = h1[3] + (min(0.03, 0.55 * h2[3]) if h2[0] is not None else 0.03)
    else: inside = min(0.03, 0.55 * h1[3]) if h1[0] is not None else 0.03
    inside = max(0.015, inside)
    hand = hand_model.build_hand("Hand_" + side, wrist, A, V, C, bdir, inside, S=a.hand_scale, thick=a.hand_thick,
                                 skin=skin_mat, line=line_mat, nail=nail_mat, curl=a.hand_curl)
    mw = hand.matrix_world.copy(); hand.parent = rig; hand.parent_type = "BONE"; hand.parent_bone = "Hand." + side; hand.matrix_world = mw
    hand["palm"] = [round(C.x, 4), round(C.z, 4), round(-C.y, 4)]   # алганы нормаль амрах байрлалд, glTF тэнхлэгээр (js/hands.js)
    print(f"[fix] hand {side}: up {(S_['q'] - S_['c']).dot(S_['ut']) / S_['r_top']:.2f} of r_top {S_['r_top']:.3f}, wrist {(wrist - S_['c']).dot(S_['n']) * 100:.1f} cm from the opening plane; wrist {tuple(round(x, 3) for x in wrist)} dir {tuple(round(x, 2) for x in A)} palm {tuple(round(x, 2) for x in C)} "
          f"forearm {tuple(round(x, 2) for x in bdir)}; faces {len(hand.data.polygons)}; bone head is {(S_['head'] - wrist).length * 100:.1f} cm from the placed wrist; "
          f"forearm {inside * 100:.1f} cm back")

# ---------- 3б. Хамар, дээд уруулын хажуу хэлбэр ----------
# Зурагнаас гаргасан торны хамар урагш чиглэсэн бөөрөнхий товгор: үзүүр нь хамрын дунд, доод тал нь (сахалтай дээд уруул)
# амнаас хамрын үзүүр хүртэл аажуухан урагш налсан — хажуугаас гахайн хоншоор шиг харагддаг. Голын шугамын хажуу дүрсийг
# (өндөр бүрт хамгийн урд цэг) хэмжиж хүний хэлбэрт шилжүүлнэ:
#   (1) дээд уруулыг (амнаас хамрын суурь хүртэл; суурь = голын шугам дээрх сахал / хамрын нүхний бараан зургийн дээд ирмэг)
#       уруулын түвшинд босоо болгож хойшлуулна; (2) хамрын суурь огцом урагш гарч үзүүр болно (доод тал бараг хэвтээ);
#   (3) нуруу үзүүрээс духны уулзвар хүртэл бараг шулуун.
# Оройг зөвхөн урагш-хойш (Y) шилжүүлдэг тул урдаас харахад зураг (нүд, хамрын нүх, сахал) байрандаа үлдэнэ.
old = bpy.data.objects["Mouth"]; ov = [old.matrix_world @ v.co for v in old.data.vertices]
oc = sum(ov, Vector()) / len(ov); bpy.data.objects.remove(old)
mx, mz = oc.x, oc.z
if a.nose > 0:
    co = np.array([list(MW @ v.co) for v in me.vertices]); d = np.abs(co[:, 0] - mx)
    sm3 = lambda arr: np.convolve(np.pad(arr, 1, mode="edge"), [0.25, 0.5, 0.25], "valid")
    zs = np.arange(mz + 0.002, mz + 0.14, 0.002); mid = d < 0.005
    def front(maskx, z, h=0.003):
        m_ = maskx & (np.abs(co[:, 2] - z) < h); return co[m_, 1].min() if m_.any() else np.nan
    P = np.array([front(mid, z) for z in zs]); ok = ~np.isnan(P); P = sm3(np.interp(zs, zs[ok], P[ok]))
    r = zs - mz
    it = int(np.argmin(np.where((r > 0.014) & (r < 0.075), P, 1e9)))                     # хуучин үзүүр: хамгийн урд цэг
    y_lip = float(np.median(P[(r > 0.003) & (r < 0.011)]))
    il = max(i for i in range(it) if P[i] >= y_lip - 0.003)                              # дээд уруул урагш налж эхлэх цэг
    y_fh = float(np.median(P[(zs > zs[it] + 0.05) & (zs < zs[it] + 0.08)]))
    inn = next((i for i in range(it, len(zs)) if P[i] >= y_fh - 0.002), len(zs) - 1)     # духтай нийлэх цэг
    # хамрын суурь: голын шугам дээрх бараан зургийн (сахал, хамрын нүхний сүүдэр) дээд ирмэг
    vuv = {}
    for l in me.loops: vuv.setdefault(l.vertex_index, me.uv_layers.active.data[l.index].uv)
    def mid_lum(z):
        idx = np.nonzero(mid & (np.abs(co[:, 2] - z) < 0.003))[0]
        if not len(idx): return np.nan
        u, v = vuv[int(idx[np.argmin(co[idx, 1])])]
        return float(PX[min(TH - 1, int(v * TH)), min(TW - 1, int(u * TW)), :3] @ np.array([0.3, 0.59, 0.11]))
    L = np.array([mid_lum(z) for z in zs]); skin_l = float(np.nanmedian(L[it:inn + 1]))
    dark = [i for i in range(it + 1) if r[i] > 0.003 and L[i] < 0.62 * skin_l]
    ib = min(max(il + 1, (max(dark) + 1) if dark else il + 1), it)
    zl, zb, zn, yn = zs[il], zs[ib], zs[inn], P[inn]
    # (1) дээд уруул: zl түвшний хөндлөн огтлолыг (x бүрт) дээш zb хүртэл босоо сунгана
    xs = np.arange(0.0, 0.049, 0.003)
    S = np.array([front(np.abs(d - x) < 0.003, zl, 0.004) for x in xs]); ok = ~np.isnan(S); S = sm3(np.interp(xs, xs[ok], S[ok]))
    sst = lambda x: np.clip(x, 0, 1) ** 2 * (3 - 2 * np.clip(x, 0, 1))
    face = co[:, 1] < np.interp(co[:, 2], zs, P) + 0.04                                  # нүүрний урд гадаргуу л (толгойн ар биш)
    wl = (1 - sst((d - 0.02) / 0.022)) * sst((co[:, 2] - zl) / 0.004) * (1 - sst((co[:, 2] - (zb - 0.002)) / 0.008)) * face
    dy_lip = np.maximum(0.0, np.interp(d, xs, S) - co[:, 1]) * wl * a.lip_flat           # зөвхөн хойшлуулна
    P2 = P + np.maximum(0.0, S[0] - P) * sst((zs - zl) / 0.004) * (1 - sst((zs - (zb - 0.002)) / 0.008)) * a.lip_flat
    # (2), (3) хамар: суурь zb → үзүүр zt → духны уулзвар zn
    yb = float(np.interp(zb, zs, P2)); zt = min(zb + a.nose_tip, max(zs[it], zb + 0.006)); yt = P[it] - a.nose_out
    def nose_y(z):
        if z <= zb or z >= zn: return float(np.interp(z, zs, P2))
        if z <= zt: return yb + (yt - yb) * (1 - (1 - (z - zb) / (zt - zb)) ** 2.4)       # доод тал: сууриас огцом урагш
        return yt + (yn - yt) * ((z - zt) / (zn - zt)) ** 1.12                           # нуруу: бараг шулуун
    Tn = np.array([nose_y(z) for z in zs])
    for _ in range(2): Tn = sm3(Tn)                                                      # үзүүрийг бөөрөнхийлнө
    D = (Tn - P2) * a.nose; D[(zs <= zb - 0.004) | (zs >= zn + 0.004)] = 0
    flat = 0.004 + 0.005 * np.exp(-((co[:, 2] - zt) / 0.012) ** 2)                       # үзүүрийн орчимд өргөн (бөөрөнхий), нуруунд нарийн
    wx = np.where(d < flat, 1.0, np.cos(np.clip((d - flat) / (a.nose_w - flat), 0, 1) * math.pi / 2) ** 2)
    dy = dy_lip * a.nose + np.interp(co[:, 2], zs, D) * wx * (d < a.nose_w) * face
    sel = np.abs(dy) > 1e-5
    for i in np.nonzero(sel)[0]: me.vertices[i].co = MWi @ (Vector(co[i]) + Vector((0, float(dy[i]), 0)))
    me.update()
    print(f"[fix] nose: lip slope from z+{zl - mz:.3f} (y {P[il]:.4f}), dark top z+{(zs[max(dark)] - mz) if dark else 0:.3f} -> base z+{zb - mz:.3f}; "
          f"tip z+{zs[it] - mz:.3f} -> z+{zt - mz:.3f}, y {P[it]:.4f} -> {yt:.4f}; forehead z+{zn - mz:.3f} y {yn:.4f}; "
          f"moved {int(sel.sum())} verts, back up to {dy.max() * 1000:.1f} mm, forward up to {-dy.min() * 1000:.1f} mm")

# ---------- 3в. Чих, толгойн хажуугийн үсний хил (--ears) ----------
# Зурагнаас гаргасан зарим тор чихгүй, толгойн хажуугийн текстур нь олон зургийн тусгалаас үүссэн шатласан ирмэгтэй хэлтэрхийнүүд
# (үсэн дотор арьсны өнгийн толбо, арьсан дээр үсний хэлтэрхий) байдаг — хажуугаас хүний толгой шиг харагддаггүй.
#   (1) Бараан хэсгийн (үс, малгай) хилийг хажуугийн дүрсэнд гөлгөр шугам болгоно: чихний төвөөр дайрч доошоо хойш (дагз),
#       дээшээ урагш (чамархай), малгайн ирмэгээс дээш илүү налуу (малгайн ирмэг духан руу өгсөнө). Шугамын ард цайвар
#       текселийг үсний (малгайн түвшнээс дээш бол малгайн) өнгөөр, урд бараан текселийг арьсны өнгөөр будна; зах (улаан,
#       цагаан), нүүрний урд хэсэг (сахал, нүд, хөмсөг) хөндөгдөхгүй.
#   (2) Хил дээр нь чих (ear_model.py) нэмнэ — Head ясанд хатуу залгагдана.
if a.ears:
    import ear_model
    ey, ez = a.ear_y, mz + a.ear_z
    co = np.array([list(MW @ v.co) for v in me.vertices]); ax = np.abs(co[:, 0] - mx); yy = co[:, 1]; rz = co[:, 2] - mz
    sst = lambda x: np.clip(x, 0, 1) ** 2 * (3 - 2 * np.clip(x, 0, 1))
    yk = (ey + 0.004) - 0.95 * (mz + a.hat_z - 0.005 - ez)                                # хилийн нугарах цэг (малгайн ирмэгийн доор)
    yh = np.where(rz < a.hat_z - 0.005, (ey + 0.004) - 0.95 * (co[:, 2] - ez), yk - (rz - (a.hat_z - 0.005)) / 0.54)   # бараан хэсгийн хилийн Y энэ өндөрт
    y_front = -0.055 - 0.05 * sst((rz - 0.07) / 0.02)                                    # чамархайд урагшаа илүү хол (хөмсөгний үзүүр хүртэл биш)
    region = sst((ax - 0.045) / 0.02) * sst((rz - 0.012) / 0.012) * (1 - sst((rz - (a.hat_z + 0.03)) / 0.01)) * sst((yy - y_front) / 0.012) * (1 - sst((yy - 0.07) / 0.02))
    in_hat = sst((rz - (a.hat_z - 0.004)) / 0.008)                                       # малгайн ирмэгээс дээш: бараан тал = малгай
    behind = sst((yy - yh) / 0.008 + 0.5); w_hair = region * behind; w_skin = region * (1 - behind)
    Hmap = np.zeros((TH, TW), np.float32); Kmap = np.zeros((TH, TW), np.float32); Tmap = np.zeros((TH, TW), np.float32); Zmap = np.zeros((TH, TW), np.float32)
    above = sst((rz - 0.022) / 0.012)                                                    # захаас дээш (зах зөвхөн хүзүүний орчимд)
    for p in me.polygons:
        if p.material_index != 0: continue
        vi = list(p.vertices)
        if region[vi].max() > 0.01: splat(p, above[vi], Zmap)
        if w_hair[vi].max() > 0.01: splat(p, w_hair[vi], Hmap); splat(p, (w_hair * in_hat)[vi], Tmap)
        if w_skin[vi].max() > 0.01: splat(p, w_skin[vi], Kmap)
    rgb = PX[..., :3]; lum = rgb @ np.array([0.3, 0.59, 0.11]); rb = rgb[..., 0] - rgb[..., 2]
    hat_like = (lum < 0.24) & (rb < 0.035)                                                # малгай: саарал хар
    collar = (((rb > 0.2) & (rgb[..., 1] < 0.42) & (rgb[..., 0] > 0.4)) | ((lum > 0.72) & (rb < 0.15))) & (Zmap < 0.5)   # улаан, цагаан зах (хүзүүний орчимд л)
    skin_like = (rgb[..., 0] > 0.6) & (rb > 0.18) & (lum > 0.5)
    hair_px = (Hmap > 0.5) & ~hat_like & ~collar & (lum < 0.34) & (rb > 0.03)
    HAIR = np.median(rgb[hair_px], 0) * 0.92 if hair_px.sum() > 50 else np.array([0.24, 0.195, 0.16])
    SKIN = np.median(rgb[(Kmap > 0.5) & skin_like], 0)
    HAT = np.median(rgb[(Tmap > 0.5) & hat_like], 0) if ((Tmap > 0.5) & hat_like).sum() > 50 else np.array([0.17, 0.17, 0.17])
    wh = (Hmap * (~hat_like & ~collar) * sst((lum - 0.26) / 0.08))[..., None]             # бараан тал дахь цайвар толбо → үс / малгай
    wk = (Kmap * (~collar & ~skin_like))[..., None]                                       # арьсан дээрх бараан хэлтэрхий → арьс
    dark_c = HAIR[None, None, :] * (1 - Tmap[..., None]) + HAT[None, None, :] * Tmap[..., None]
    PX[..., :3] = rgb * (1 - wh) * (1 - wk) + dark_c * wh * (1 - wk) + SKIN[None, None, :] * wk
    img.pixels.foreach_set(PX.ravel()); img.update()
    print(f"[fix] head sides: hair {np.round(HAIR, 3)}, skin {np.round(SKIN, 3)}; repainted {int((wh > 0.5).sum())} texels to hair, {int((wk > 0.5).sum())} to skin")
    for side, s in SIDES:
        old = bpy.data.objects.get("Ear_" + side)
        if old: bpy.data.objects.remove(old)
        k = a.ear_h / 0.062; lat = Vector((s, 0, 0)); nrm = Vector()
        for dy_, dz_ in ((-0.0125 * k, 0), (0, 0.015), (0, -0.015), (0.01, 0)):          # гадаргуугийн дундаж нормаль чихний орчимд
            h = BVH.ray_cast(Vector((mx + s * 0.5, ey + dy_, ez + dz_)), -lat)
            if h[0] is not None: nrm += h[1] if h[1].dot(lat) > 0 else -h[1]
        N = (nrm.normalized() * 0.5 + lat * 0.5).normalized()
        F = Vector((0, -1, 0)); F = (F - N * F.dot(N)).normalized(); U = F.cross(N)
        if U.z < 0: U = -U
        hb = BVH.ray_cast(Vector((mx + s * 0.5, ey - 0.0125 * k, ez)), -lat)             # урд ирмэг хацартай нийлэх цэг
        ear = ear_model.build_ear("Ear_" + side, hb[0], F, U, N, H=a.ear_h, skin=skin_mat, line=line_mat)
        mw = ear.matrix_world.copy(); ear.parent = rig; ear.parent_type = "BONE"; ear.parent_bone = "Head"; ear.matrix_world = mw
        print(f"[fix] ear {side}: base {tuple(round(c, 3) for c in hb[0])} normal {tuple(round(c, 2) for c in N)}; faces {len(ear.data.polygons)}")

# ---------- 4. Ам ----------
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
                          export_apply=False, export_yup=True, export_extras=True)
print("[fix] wrote", a.out)
