# TRELLIS.2-оор зургаас бүтээсэн үзмэрийг (морь, тэмээ) сайтад бэлдэнэ: торыг цөөлж, текстурыг багасгаж,
# хамгийн урт хэмжээг заасан урттай болгож, доод төвийг (0,0,0) дээр тавина (тавцангийн гадаргуу).
#   blender -b --factory-startup -P tools/blender/process_prop.py -- --in X.glb --out models/props/Y.glb
#       [--size 0.5 (м, хамгийн урт хэмжээ)] [--faces 40000] [--tex 1024] [--yaw 0 (градус, Z тэнхлэгээр эргүүлэх)]
import bpy, math, os, sys, argparse
from mathutils import Vector, Matrix

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
ap = argparse.ArgumentParser()
ap.add_argument("--in", dest="inp", required=True); ap.add_argument("--out", required=True)
ap.add_argument("--size", type=float, default=0.5); ap.add_argument("--faces", type=int, default=40000)
ap.add_argument("--tex", type=int, default=1024); ap.add_argument("--yaw", type=float, default=0.0)
ap.add_argument("--rough", type=float, default=0.38)
a = ap.parse_args(argv)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=os.path.abspath(a.inp))
meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
print("[prop] meshes", len(meshes), "faces", sum(len(o.data.polygons) for o in meshes))
# нэг тор болгоно, хувиргалтыг шингээнэ
bpy.ops.object.select_all(action="DESELECT")
for o in meshes: o.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]
if len(meshes) > 1: bpy.ops.object.join()
o = bpy.context.view_layer.objects.active
bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
for e in [x for x in bpy.context.scene.objects if x.type != "MESH"]: bpy.data.objects.remove(e)
# цөөлөх (UV-г хадгална)
n = len(o.data.polygons)
if n > a.faces:
    m = o.modifiers.new("dec", "DECIMATE"); m.ratio = a.faces / n
    bpy.ops.object.modifier_apply(modifier=m.name)
print("[prop] faces after", len(o.data.polygons))
# эргүүлэх, хэмжээ, доод төв
o.data.transform(Matrix.Rotation(math.radians(a.yaw), 4, "Z"))
vs = [v.co for v in o.data.vertices]
lo = Vector((min(v.x for v in vs), min(v.y for v in vs), min(v.z for v in vs)))
hi = Vector((max(v.x for v in vs), max(v.y for v in vs), max(v.z for v in vs)))
dim = hi - lo; k = a.size / max(dim)
o.data.transform(Matrix.Scale(k, 4) @ Matrix.Translation((-(lo.x + hi.x) / 2, -(lo.y + hi.y) / 2, -lo.z)))
print("[prop] size (m)", tuple(round(x * k, 3) for x in dim))
for p in o.data.polygons: p.use_smooth = True
# паалантай шавар: металл биш, гялгар (сайтад орчны гэрэл байхгүй тул металл бараан харагддаг)
for mt in o.data.materials:
    b = next((nd for nd in mt.node_tree.nodes if nd.type == "BSDF_PRINCIPLED"), None) if mt and mt.use_nodes else None
    if not b: continue
    for name, val in (("Metallic", 0.0), ("Roughness", a.rough)):
        for l in list(b.inputs[name].links): mt.node_tree.links.remove(l)
        b.inputs[name].default_value = val
for img in [i for i in bpy.data.images if i.users == 0]: bpy.data.images.remove(img)
# текстурыг багасгана
for img in bpy.data.images:
    if img.size[0] > a.tex: img.scale(a.tex, a.tex * img.size[1] // img.size[0])
    print("[prop] image", img.name, tuple(img.size))
o.select_set(True)
bpy.ops.export_scene.gltf(filepath=os.path.abspath(a.out), export_format="GLB", use_selection=True, export_apply=True,
                          export_yup=True, export_image_format="WEBP", export_image_quality=82)
print("[prop] wrote", a.out, os.path.getsize(a.out))
