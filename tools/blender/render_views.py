# GLB загварыг хэд хэдэн талаас (ортографик) зурж шалгах туслах скрипт.
#   blender -b --factory-startup -P tools/blender/render_views.py -- --in models/x.glb --out .cache/views.png \
#       [--yaws 0,90,180,270] [--px 360] [--zoom 1] [--center-z 0.9]
# yaw 0 = урдаас (Blender -Y), 90 = дүрийн зүүн талаас (+X), 180 = араас, 270 = баруун талаас.
import bpy, sys, math, argparse, os
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
ap = argparse.ArgumentParser()
ap.add_argument("--in", dest="inp", required=True)
ap.add_argument("--out", required=True)
ap.add_argument("--yaws", default="0,90,180,270")
ap.add_argument("--px", type=int, default=360, help="нэг зургийн өргөн (өндөр = 2x)")
ap.add_argument("--zoom", type=float, default=1.0)
ap.add_argument("--center-z", type=float, default=-1, help="камерын төвийн өндөр (м); -1 бол дүрийн гол")
ap.add_argument("--el", type=float, default=0, help="камерын өндөрлөг (градус): 40 бол дээрээс доош харна (мөр, малгай)")
ap.add_argument("--center-x", type=float, default=0, help="камерын төвийн X (м): мөр рүү ойртоход")
args = ap.parse_args(argv)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=os.path.abspath(args.inp))
sc = bpy.context.scene
objs = [o for o in sc.objects if o.type == "MESH" and o.visible_get() and not o.hide_render and o.users_collection and not o.name.startswith("Icosphere")]
lo = Vector((1e9,) * 3); hi = Vector((-1e9,) * 3)
dg = bpy.context.evaluated_depsgraph_get()
for o in objs:   # бодит оройнуудаар (арматур, эцэг хувиргалтыг тооцно)
    ev = o.evaluated_get(dg); me = ev.to_mesh()
    for v in me.vertices:
        w = ev.matrix_world @ v.co; lo = Vector(map(min, lo, w)); hi = Vector(map(max, hi, w))
    ev.to_mesh_clear()
H = hi.z - lo.z
cz = args.center_z if args.center_z >= 0 else (lo.z + hi.z) / 2
sc.render.engine = "BLENDER_WORKBENCH"
sh = sc.display.shading
sh.light = "STUDIO"; sh.color_type = "TEXTURE"; sh.show_specular_highlight = False
sc.render.resolution_x = args.px; sc.render.resolution_y = args.px * 2
sc.render.film_transparent = False
sc.world = bpy.data.worlds.new("w"); sc.world.color = (0.86, 0.87, 0.89)
cam_data = bpy.data.cameras.new("cam"); cam_data.type = "ORTHO"; cam_data.ortho_scale = H * 1.08 / args.zoom
cam = bpy.data.objects.new("cam", cam_data); sc.collection.objects.link(cam); sc.camera = cam
paths = []
for i, y in enumerate(float(v) for v in args.yaws.split(",")):
    a = math.radians(y)
    e = math.radians(args.el)
    d = Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)))   # загвараас камер руу
    cam.location = Vector((args.center_x, 0, cz)) + d * 6
    cam.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()
    p = os.path.abspath(f"{args.out}.{i}.png"); sc.render.filepath = p
    bpy.ops.render.render(write_still=True); paths.append(p)
# нэг зураг болгон нийлүүлнэ
imgs = [bpy.data.images.load(p) for p in paths]
import numpy as np
W, Hh = args.px, args.px * 2
out = np.ones((Hh, (W + 6) * len(imgs), 4), np.float32)
for i, im in enumerate(imgs):
    a = np.empty(W * Hh * 4, np.float32); im.pixels.foreach_get(a); out[:, i * (W + 6):i * (W + 6) + W] = a.reshape(Hh, W, 4)
res = bpy.data.images.new("sheet", out.shape[1], Hh); res.pixels.foreach_set(out.ravel())
res.filepath_raw = os.path.abspath(args.out); res.file_format = "PNG"; res.save()
for p in paths: os.remove(p)
print("[render] wrote", args.out)
