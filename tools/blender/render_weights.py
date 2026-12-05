# Ясны жинг өнгөөр (улаан = баруун гар, ногоон = зүүн гар, саарал = бие) зурж шалгах туслах.
#   blender -b --factory-startup -P tools/blender/render_weights.py -- --in models/x.glb --out weights.png
import bpy, sys, math, argparse, os
import numpy as np
from mathutils import Vector
argv = sys.argv[sys.argv.index("--") + 1:]
ap = argparse.ArgumentParser(); ap.add_argument("--in", dest="inp"); ap.add_argument("--out"); ap.add_argument("--yaws", default="0,90,180,270")
args = ap.parse_args(argv)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=os.path.abspath(args.inp))
sc = bpy.context.scene
for o in list(sc.objects):
    if o.type == "MESH" and (o.name.startswith("Icosphere") or o.name != "Body"): o.hide_render = True
body = sc.objects["Body"]; me = body.data
names = {g.index: g.name for g in body.vertex_groups}
col = np.full((len(me.vertices), 4), 0.75, np.float32); col[:, 3] = 1
for v in me.vertices:
    r = g = 0.0
    for gr in v.groups:
        n = names[gr.group]
        if n.endswith(".R") : r += gr.weight
        if n.endswith(".L"): g += gr.weight
    col[v.index, :3] = (0.75 * (1 - r - g) + r, 0.75 * (1 - r - g) + g, 0.75 * (1 - r - g))
attr = me.color_attributes.new("W", "FLOAT_COLOR", "POINT"); attr.data.foreach_set("color", col.ravel())
sc.render.engine = "BLENDER_WORKBENCH"; sh = sc.display.shading; sh.light = "STUDIO"; sh.color_type = "VERTEX"
sc.render.resolution_x, sc.render.resolution_y = 300, 600
sc.world = bpy.data.worlds.new("w"); sc.world.color = (0.2, 0.2, 0.22)
cd = bpy.data.cameras.new("c"); cd.type = "ORTHO"; cd.ortho_scale = 2.0
cam = bpy.data.objects.new("c", cd); sc.collection.objects.link(cam); sc.camera = cam
paths = []
for i, y in enumerate(float(v) for v in args.yaws.split(",")):
    a = math.radians(y); d = Vector((math.sin(a), -math.cos(a), 0))
    cam.location = Vector((0, 0, 0.95)) + d * 6; cam.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()
    p = os.path.abspath(f"{args.out}.{i}.png"); sc.render.filepath = p; bpy.ops.render.render(write_still=True); paths.append(p)
imgs = [bpy.data.images.load(p) for p in paths]
out = np.ones((600, 306 * len(imgs), 4), np.float32)
for i, im in enumerate(imgs):
    a = np.empty(300 * 600 * 4, np.float32); im.pixels.foreach_get(a); out[:, i * 306:i * 306 + 300] = a.reshape(600, 300, 4)
res = bpy.data.images.new("s", out.shape[1], 600); res.pixels.foreach_set(out.ravel())
res.filepath_raw = os.path.abspath(args.out); res.file_format = "PNG"; res.save()
for p in paths: os.remove(p)
print("[render] wrote", args.out)
