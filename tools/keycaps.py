"""Build the AtlasRush keycap mark in Blender. No texture or font dependencies."""
import bpy
from math import sin, cos, pi, radians, copysign
from mathutils import Vector
from pathlib import Path
import sys

args = sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
out = Path(args[0] if args else 'dist/brand').resolve()
out.mkdir(exist_ok=True, parents=True)
proof = 'proof' in args
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
prefs = bpy.context.preferences.addons['cycles'].preferences
try:
    prefs.compute_device_type = 'OPTIX'
    prefs.refresh_devices()
    if any(dev.type == 'OPTIX' for dev in prefs.devices):
        for dev in prefs.devices:
            dev.use = dev.type == 'OPTIX'
        scene.cycles.device = 'GPU'
except (TypeError,ValueError):
    pass
scene.cycles.samples = 16 if proof else 160
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 12
scene.cycles.transmission_bounces = 9
scene.cycles.glossy_bounces = 6
scene.cycles.sample_clamp_indirect = 10
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.color_mode = 'RGBA'
scene.render.film_transparent = True
scene.render.resolution_percentage = 100
scene.render.use_file_extension = True
scene.render.engine = 'CYCLES'
scene.view_settings.view_transform = 'Khronos PBR Neutral'
scene.view_settings.exposure = -.4
scene.world = bpy.data.worlds.new('Dark studio')
scene.world.use_nodes = True
sky = scene.world.node_tree.nodes.get('Background')
sky.inputs[0].default_value = (.018,.013,.031,1)
sky.inputs[1].default_value = .48
scene.render.fps = 24


def mat(name, base, transmission=0, rough=.21, metal=0, coat=.3, glow=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bs = m.node_tree.nodes.get('Principled BSDF')
    for key,val in {'Base Color':(*base,1),'Transmission Weight':transmission,'Roughness':rough,
                    'Metallic':metal,'IOR':1.48,'Coat Weight':coat,'Coat Roughness':.15}.items():
        bs.inputs[key].default_value = val
    if glow:
        bs.inputs['Emission Color'].default_value = (*glow[:3],1)
        bs.inputs['Emission Strength'].default_value = glow[3]
    return m


violet = [
    mat("A · Cast violet resin",(.18,.001,.90),.82,.22,.15,.23,(.048,.001,.7,.06)),
    mat("A · Polished shoulder",(.48,.003,1),.38,.135,.28,.4,(.54,.001,1,.40)),
    mat("A · Violet face",(.21,.001,.86),.19,.29,.10,.065,(.185,.0,.98,.43)),
    mat("A · Switch core",(.18,.007,.61),.2,.32,.18,.3,(.18,0,1,.55))]
smoke = [
    mat("R · Smoke glass",(.13,.12,.13),.50,.32,.2,.32,(.078,.064,.073,.39)),
    mat("R · Machined rim",(.15,.14,.16),.23,.18,.54,.34),
    mat("R · Graphite face",(.042,.04,.044),.08,.34,.16,.24,(.032,.028,.031,.34)),
    mat("R · Switch core",(.11,.096,.121),.06,.34,.24,.28)]
ink = mat('Ivory legends',(.95,.93,.99),0,.25,0,.17,(1,.95,1,.65))
# Letterforms are editable 2D curves, with opposite winding for counters.
letters = {
  'A':[[(-.472,-.39),(-.157,.39),(.157,.39),(.472,-.39),(.25,-.39),(.196,-.245),(-.196,-.245),(-.25,-.39)],
       [(-.129,-.07),(.129,-.07),(0,.244)]],
  'R':[[(-.36,-.39),(-.36,.39),(.066,.39),(.174,.38),(.253,.35),(.315,.295),(.353,.218),(.362,.132),
        (.354,.056),(.322,-.016),(.266,-.076),(.195,-.112),(.401,-.39),(.142,-.39),(-.029,-.145),(-.142,-.145),(-.142,-.39)],
       [(-.142,.026),(.057,.026),(.105,.034),(.138,.057),(.154,.092),(.155,.136),
        (.139,.176),(.105,.199),(.056,.207),(-.142,.207)]]}


def legend(letter, parent):
    data = bpy.data.curves.new(letter+' • Outline','CURVE')
    data.dimensions = '2D'
    data.fill_mode = 'BOTH'
    data.extrude = .0035
    data.bevel_depth = .006
    data.bevel_resolution = 3
    for path in letters[letter]:
        poly = data.splines.new('POLY')
        poly.points.add(len(path)-1)
        for point,(x,y) in zip(poly.points,path):
            point.co = (x*.9,y*.98,0,1)
        poly.use_cyclic_u = True
    obj = bpy.data.objects.new(letter+' • Legend',data)
    scene.collection.objects.link(obj)
    obj.parent = parent
    obj.location.z = .672
    obj.data.materials.append(ink)


def loop(t, power=3.45):
    return [copysign(abs(k)**(2/power),k) for k in (cos(t),sin(t))]


def keycap(letter, pos, angles, finish):
    group = bpy.data.objects.new('Atlas' if letter == 'A' else 'Rush',None)
    scene.collection.objects.link(group)
    group.location = pos
    group.rotation_euler = [radians(v) for v in angles]
    # Curved taper from the skirt to a subtly dished top.
    shape = [(.04,-.59,0),(.83,-.59,0),(.956,-.585,0),(.995,-.578,1),
             (1.02,-.554,1),(1.028,-.517,0),(1.026,-.46,0),
             (.999,-.25,0),(.953,.017,0),(.91,.238,0),(.857,.478,0),
             (.841,.549,0),(.824,.588,1),(.798,.618,1),(.766,.64,1),
             (.73,.653,2),(.69,.661,2),(.58,.665,2),(.44,.664,2),(.18,.662,2),(.02,.662,2)]
    n = 144
    verts = []
    faces = []
    for j,(r,z,index) in enumerate(shape):
        for i in range(n):
            x,y = loop(2*pi*i/n)
            verts.append((r*x,r*y,z))
            if j:
                a,b = (j-1)*n+i,(j-1)*n+(i+1)%n
                faces.append((a,b,b+n,a+n))
    faces += [tuple(range(n-1,-1,-1)),tuple(range(len(verts)-n,len(verts)))]
    data = bpy.data.meshes.new(letter+' • Loft')
    data.from_pydata(verts,[],faces)
    data.update()
    obj = bpy.data.objects.new(letter+' • Shell',data)
    scene.collection.objects.link(obj)
    obj.parent = group
    for material in finish[:3]:
        data.materials.append(material)
    for p in data.polygons:
        p.use_smooth = True
        p.material_index = shape[min(p.index//n,len(shape)-1)][2]
    for index,(x,y) in enumerate(((.69,.19),(.19,.69))):
        bpy.ops.mesh.primitive_cube_add(size=1)
        post = bpy.context.object
        post.name = letter+' • Stem '+str(index+1)
        post.parent = group
        post.location = (0,0,-.04)
        post.dimensions = (x,y,.90)
        bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
        mod = post.modifiers.new('Edge polish','BEVEL')
        mod.width,mod.segments = .04,5
        post.data.materials.append(finish[3])
    group.scale.z = .865
    legend(letter,group)
    return group


a = keycap('A',(-1.015,.41,.12),(-1,19,26),violet)
r = keycap('R',(.98,-.455,-.03),(-1,-19,-25),smoke)


def aim(obj, point):
    obj.rotation_euler = (Vector(point)-obj.location).to_track_quat('-Z','Y').to_euler()


def softbox(name,pos,power,color,w,h,target=(0,0,0),diffuse=.45):
    lamp = bpy.data.lights.new(name,'AREA')
    lamp.energy = power
    lamp.shape = 'RECTANGLE'
    lamp.size,lamp.size_y = w,h
    lamp.color = color
    obj = bpy.data.objects.new(name,lamp)
    scene.collection.objects.link(obj)
    obj.location = pos
    aim(obj,target)
    return obj


softbox("Key",(-4,-4,7),125,(1,.92,.96),4,5)
softbox("Back strip",(1,5,3.4),270,(.97,.92,1),4,.42)
softbox("Silver edge",(5.6,1.24,1.9),385,(1,.98,.97),2,4)
softbox("Violet edge",(-5.3,.3,1.4),310,(.62,.006,1),1.4,4)
softbox("Rose cut",(-2.1,-4.6,.04),21,(1,.17,.61),2.8,.26)
softbox("Deep blue",(-2,.5,-2.5),110,(.36,.003,1),2.2,1.9)
softbox("Front strip",(0,-6,2.9),85,(1,.96,1),4,.28)
softbox("Sky",(1.75,2,6.9),35,(.75,.72,1),4.5,4.5)
camera = bpy.data.cameras.new('Orthographic')
cam = bpy.data.objects.new('Camera',camera)
scene.collection.objects.link(cam)
scene.camera = cam
camera.type = 'ORTHO'
cam.location = (0,-10,8.85)
aim(cam,(0,0,0))
camera.ortho_scale = 4.77
scene.render.resolution_x = 860 if proof else 2400
scene.render.resolution_y = 565 if proof else 1576
scene.render.filepath = str(out/'AtlasRush-AR.png')
if not proof:
    bpy.context.preferences.filepaths.save_version = 0
    scene.render.filepath = '//AtlasRush-AR.png'
    bpy.ops.wm.save_as_mainfile(filepath=str(out/'AtlasRush-AR.blend'),relative_remap=False)
    scene.render.filepath = str(out/'AtlasRush-AR.png')
bpy.ops.render.render(write_still=True)
if not proof:
    scene.render.image_settings.file_format = 'WEBP'
    scene.render.image_settings.quality = 94
    for w,h,label in [(820,538,'keys'),(192,126,'badge')]:
        scene.render.resolution_x, scene.render.resolution_y = w,h
        scene.cycles.samples = 52
        scene.render.filepath = str(out/(label+'.webp'))
        bpy.ops.render.render(write_still=True)
