"""Run with blender -b --disable-autoexec blender/Racer.blend -P blender/racer.py"""
from pathlib import Path
import bpy

rig = bpy.data.objects['Armature']
body = bpy.data.objects['Ch20']
bpy.ops.object.select_all(action='DESELECT')
for obj in (rig, body):
    obj.hide_set(False)
    obj.select_set(True)
    obj.animation_data_clear()
bpy.context.view_layer.objects.active = rig
for bone in rig.pose.bones:
    for constraint in list(bone.constraints):
        bone.constraints.remove(constraint)
    bone.matrix_basis.identity()
bpy.ops.object.mode_set(mode='EDIT')
bones = rig.data.edit_bones
for bone in list(bones):
    if not bone.name.startswith('mixamorig6:'):
        bones.remove(bone)
for bone in bones:
    bone.name = bone.name.split(':')[-1]
    bone.use_deform = True
bpy.ops.object.mode_set(mode='OBJECT')
mat = body.active_material
for node in list(mat.node_tree.nodes):
    if node.type == 'TEX_IMAGE':
        if node.image.name == 'file1':
            node.image.scale(1024, 1024)
        else:
            mat.node_tree.nodes.remove(node)
    elif node.type == 'NORMAL_MAP':
        mat.node_tree.nodes.remove(node)
shader = mat.node_tree.nodes.get('Principled BSDF')
shader.inputs['Roughness'].default_value = 0.58
shader.inputs['Metallic'].default_value = 0
out = Path(__file__).resolve().parents[1] / 'public' / 'racer.glb'
bpy.ops.export_scene.gltf(filepath=str(out), use_selection=True, export_format='GLB',
    export_animations=False, export_yup=True, export_image_format='JPEG',
    export_image_quality=92, export_extras=False)
