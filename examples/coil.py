"""Render one of three periodic sculptures in Blender. See README.md for commands."""
import argparse
from math import cos, pi, sin, tau
from pathlib import Path
import sys
import bpy
from mathutils import Vector

parser = argparse.ArgumentParser()
parser.add_argument("--out", type=Path, required=True)
parser.add_argument("--size", type=int, default=1120)
parser.add_argument("--frames", type=int, default=240)
parser.add_argument("--samples", type=int, default=6)
parser.add_argument("--device", choices=["OPTIX","CUDA","METAL","HIP","CPU"], default="CPU")
parser.add_argument("--preview", action="store_true")
parser.add_argument("--form", choices=["coil","fold","bloom"], default="coil")
args = parser.parse_args(sys.argv[sys.argv.index("--")+1:])
args.out.mkdir(exist_ok=True, parents=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = "CYCLES"
sc.render.resolution_x = sc.render.resolution_y = args.size
sc.render.resolution_percentage = 100
sc.render.image_settings.file_format = "PNG"
sc.render.image_settings.color_mode = "RGB"
sc.render.use_persistent_data = True
sc.render.fps = 30
sc.cycles.samples = args.samples
sc.cycles.max_bounces = 2
sc.cycles.diffuse_bounces = 1
sc.cycles.glossy_bounces = 1
sc.cycles.use_denoising = True
sc.cycles.use_adaptive_sampling = False
sc.view_settings.view_transform = "Standard"
if args.device != "CPU":
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = args.device
    prefs.refresh_devices()
    for dev in prefs.devices:
        dev.use = dev.type == args.device
    if not any(dev.use for dev in prefs.devices):
        raise RuntimeError("No device found for " + args.device)
    sc.cycles.device = "GPU"
    if args.device == "OPTIX":
        sc.cycles.denoiser = "OPTIX"

sc.world = bpy.data.worlds.new("Studio")
sc.world.use_nodes = True
bg = sc.world.node_tree.nodes.get("Background")
bg.inputs[0].default_value = (0.0056054,0.0056054,0.0056054,1)
bpy.ops.object.camera_add(location=(0,0,14))
sc.camera = bpy.context.object
sc.camera.data.type = "ORTHO"
sc.camera.data.ortho_scale = 8.66

def light(position, color, power, width, height):
    if args.form != "coil":
        color = (1, .98, .96) if position[1] > 0 else (.68,.64,.70)
        power *= .75
    data = bpy.data.lights.new("Strip", "AREA")
    data.shape = "RECTANGLE"
    data.energy = power
    data.size = width
    data.size_y = height
    data.color = color
    obj = bpy.data.objects.new("Strip", data)
    sc.collection.objects.link(obj)
    obj.location = position
    obj.rotation_euler = (-Vector(position)).to_track_quat("-Z", "Y").to_euler()

light((-4,5,6), (1,.87,.72), 1190, 6, 4)
light((5,1,4), (1,.31,.14), 795, 1.6, 5)
light((-4,-4,2), (1,.22,.055), 410, 5, 2)
light((1,5,-3), (1,.55,.18), 1440, 3, 4)
light((-3,-2,-3), (1,.075,.02), 880, 1, 6)
light((0,0,8), (1,.56,.32), 155, 6, 6)
mat = bpy.data.materials.new("Vermilion")
mat.use_nodes = True
bsdf = mat.node_tree.nodes.get("Principled BSDF")
bsdf.inputs["Base Color"].default_value = (.90,.059,.009,1)
bsdf.inputs["Metallic"].default_value = .55
bsdf.inputs["Roughness"].default_value = .31
bsdf.inputs["Coat Weight"].default_value = .18
bsdf.inputs["Coat Roughness"].default_value = .24
if args.form == "fold":
    bsdf.inputs["Base Color"].default_value = (.83,.82,.81,1)
    bsdf.inputs["Metallic"].default_value = .94
    bsdf.inputs["Roughness"].default_value = .23
elif args.form == "bloom":
    bsdf.inputs["Base Color"].default_value = (.58,.22,.88,1)
    bsdf.inputs["Metallic"].default_value = .22
    bsdf.inputs["Roughness"].default_value = .33

def curve(t):
    if args.form == "fold":
        return Vector((2.38*cos(t),2.38*sin(t),.63*sin(3*t)))
    if args.form == "bloom":
        radius = 2.05 + .38*cos(6*t)
        return Vector((radius*cos(t),radius*sin(t),.52*sin(6*t)))
    return Vector((sin(t)+2*sin(2*t), cos(t)-2*cos(2*t), -1.10*sin(3*t)))

def superellipse(x, power):
    return abs(x)**power if x >= 0 else -(abs(x)**power)

def build(count, shape):
    # Each lamella follows an orthonormal frame on the trefoil.
    verts, faces = [], []
    sides = 64
    profile = [(.001,-.044),(.92,-.044),(.973,-.042),(.996,-.029),
               (1,-.014),(1,.014),(.996,.029),(.973,.042),(.92,.044),(.001,.044)]
    for i in range(count):
        t = tau*i/count
        c = curve(t)
        tangent = (curve(t+.001)-curve(t-.001)).normalized()
        u = tangent.cross(Vector((0,0,1))).normalized()
        v = tangent.cross(u)
        twist = {"coil":3*t+.31,"fold":1.5*t+.56,"bloom":6*t+.75}[args.form]
        span, depth = {"coil":(1.04,.74),"fold":(1.56,.48),"bloom":(1.36,.82)}[args.form]
        a,b = u*cos(twist)+v*sin(twist), v*cos(twist)-u*sin(twist)
        for j,(r,z) in enumerate(profile):
            base = len(verts)
            for k in range(sides):
                q = tau*k/sides
                x,y = superellipse(cos(q),shape), superellipse(sin(q),shape)
                verts.append(c + (a*(span*x)+b*(depth*y))*r + tangent*z)
                if j:
                    m,n = base+k,base+(k+1)%sides
                    faces.append((m-sides,n-sides,n,m))
            if j == 0:
                faces.append(tuple(reversed(range(base,base+sides))))
            elif j == len(profile)-1:
                faces.append(tuple(range(base,base+sides)))
    mesh = bpy.data.meshes.new("Ribs")
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    mesh.polygons.foreach_set("use_smooth", [True]*len(faces))
    obj = bpy.data.objects.new("Coil",mesh)
    obj.data.materials.append(mat)
    sc.collection.objects.link(obj)
    return obj

body = build(*{"coil": (180,.7), "fold": (108,.27), "bloom": (132,1)}[args.form])
body.rotation_mode = "ZXY"
for frame in ([0,args.frames//3,args.frames*2//3] if args.preview else range(args.frames)):
    phase = tau * frame / args.frames
    body.rotation_euler = (.21+.26*sin(phase), -.28+.21*cos(phase), -.39+phase/3)
    if args.form == "fold":
        body.rotation_euler = (.6+.36*sin(phase), -.16+.28*cos(phase), .7-phase/3)
    if args.form == "bloom":
        body.rotation_euler = (.22+.46*sin(phase), .08+.41*cos(phase), .5+phase/3)
    sc.render.filepath = str(args.out / ("%04d.png" % frame))
    bpy.ops.render.render(write_still=True)
