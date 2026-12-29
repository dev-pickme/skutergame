"""blender -b --disable-autoexec blender/trotineta.blend -P blender/scooter.py"""
from pathlib import Path
import bpy
from mathutils import Matrix, Vector

# Undo the parked pose in deck coordinates, rotating the fork about its steering axis.
deck = bpy.data.objects['Cylinder.001']
level = deck.matrix_world.to_quaternion().inverted().to_matrix().to_4x4() @ Matrix.Translation(-deck.location)
pivot = Matrix.Translation((0, -4.23, -0.23))
straight = pivot @ Matrix.Rotation(-0.3713, 4, Vector((0, .236, .9718))) @ pivot.inverted() @ level
parts = {'Chassis': [], 'FrontWheel': [], 'RearWheel': []}
origins = {'Chassis': (0, 0, 0), 'FrontWheel': (0, -.593, .166), 'RearWheel': (0, .593, .166)}
materials = {}
for name, color, metallic in [
    ('Paint', (.8,.8,.8), .28), ('Rubber', (.015,.018,.026), 0),
    ('Alloy', (.24,.28,.34), .75), ('Graphite', (.046,.054,.075), .35),
]:
    mat = bpy.data.materials.new(name)
    shader = mat.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value = (*color, 1)
    shader.inputs['Metallic'].default_value = metallic
    shader.inputs['Roughness'].default_value = .4 if metallic else .8
    materials[name] = mat

bpy.ops.object.select_all(action='DESELECT')
for obj in list(bpy.context.scene.objects):
    if obj.type != 'MESH' or not obj.active_material:
        continue
    name = obj.name
    # Omit embossed grip and deck dots, retaining their solid bases.
    if name in {'Cylinder.003','Cylinder.039','Cylinder.043','Cylinder.018','Cube.006','Cylinder.034'}:
        continue
    number = int(name.split('.')[1]) if name.startswith('Cylinder.') else 0
    fork = (18 <= number <= 54 and number != 34) or name in {
        'Torus', 'Torus.003', 'Torus.004', 'Cylinder.004', 'Plane.001'}
    group = 'Chassis'
    if name in {'Torus', 'Cylinder.004'}:
        group = 'FrontWheel'
    if name in {'Torus.001','Cylinder.006','Cylinder.007','Cylinder.012'}:
        group = 'RearWheel'
    surface = obj.active_material.name
    if surface in {'Metal 1','Metal top','Fir rosu'} or name == 'Torus.002':
        finish = 'Paint'
    elif surface in {'Manere cauciuc','Cauciucuri','Cablu'}:
        finish = 'Rubber'
    elif surface.startswith(('Suruburi','Disc','Metal 2')):
        finish = 'Alloy'
    else:
        finish = 'Graphite'
    obj.data = obj.data.copy()
    obj.data.transform((straight if fork else level) @ obj.matrix_world)
    obj.matrix_world = Matrix.Identity(4)
    for vertex in obj.data.vertices:
        x, y, z = vertex.co
        # Match the game wheelbase, hand height and collision envelope.
        h = (z + 1.375) * .145 - max(0, z-2) * .047
        vertex.co = Vector((x*.18, (y+.14)*.145, h)) - Vector(origins[group])
    obj.data.materials.clear()
    obj.data.materials.append(materials[finish])
    obj.hide_set(False)
    bpy.context.view_layer.objects.active = obj
    if len(obj.data.vertices) > 180 and number != 28:
        mod = obj.modifiers.new('Race detail', 'DECIMATE')
        mod.ratio = min(.48, (680 if name.startswith('Torus') else 235) / len(obj.data.vertices))
        bpy.ops.object.modifier_apply(modifier=mod.name)
    parts[group].append(obj)

result = []
for group, objects in parts.items():
    bpy.ops.object.select_all(action='DESELECT')
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.object.join()
    obj = objects[0]
    obj.name = group
    obj.location = origins[group]
    obj.data.transform(Matrix.Rotation(3.14159265, 4, 'Z'))
    obj.location.y *= -1
    result.append(obj)
for obj in result:
    obj.select_set(True)
out = Path(__file__).resolve().parents[1] / 'public' / 'scooter.glb'
bpy.ops.export_scene.gltf(filepath=str(out), use_selection=True, export_format='GLB',
    export_animations=False, export_texcoords=False, export_yup=True)
