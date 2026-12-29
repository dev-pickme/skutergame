import json
import sys

import bpy

action, output = sys.argv[sys.argv.index("--") + 1:]
objects = list(bpy.context.view_layer.objects)
meshes = [obj for obj in objects if obj.type == "MESH" and obj.visible_get()]
result = {"visible_meshes": len(meshes)}
if action == "blender_inspect":
    result["objects"] = [{"name": obj.name, "type": obj.type} for obj in objects]
elif action == "blender_export":
    if not meshes:
        raise ValueError("No visible meshes to export")
    bpy.ops.object.select_all(action="DESELECT")
    for obj in meshes:
        obj.select_set(True)
    status = bpy.ops.export_scene.gltf(
        filepath=output, export_format="GLB", use_selection=True,
        export_yup=True, export_animations=False, export_apply=True,
    )
    if "FINISHED" not in status:
        raise RuntimeError("GLB export failed")
print("SKUTER_RESULT " + json.dumps(result))
