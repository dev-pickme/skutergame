"""Build the 1:1 Nanrobot-style dual C-suspension racing scooter in Blender and export public/scooter.glb.

Run cleanly from repo root:
  D:/Blender/blender.exe -b --factory-startup --python-exit-code 1 -P blender/build_scooter.py
"""
from math import cos, pi, sin, atan2
from pathlib import Path
import bmesh
import bpy
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parents[1]
BLEND_OUT = ROOT / 'blender' / 'scooter_v2.blend'
GLB_OUT = ROOT / 'public' / 'scooter.glb'


def G(x, y, z):
    """Convert game coordinates (+X right, +Y up, -Z forward) to Blender coords (+X, -Z, +Y)."""
    return Vector((x, -z, y))


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_materials():
    specs = [
        ('PlayerPaint', (0.36, 0.72, 0.48), 0.25, 0.34),
        ('CarbonFrame', (0.045, 0.052, 0.065), 0.35, 0.44),
        ('AlloyMetal', (0.58, 0.63, 0.70), 0.85, 0.24),
        ('TireRubber', (0.025, 0.028, 0.034), 0.0, 0.82),
        ('HeadGlass', (0.85, 0.92, 1.0), 0.1, 0.08),
        ('ScreenDark', (0.02, 0.03, 0.05), 0.1, 0.15),
        ('BrakeTailRed', (0.72, 0.04, 0.04), 0.1, 0.25),
    ]
    mats = {}
    for name, color, metallic, rough in specs:
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        bsdf = m.node_tree.nodes.get('Principled BSDF')
        bsdf.inputs['Base Color'].default_value = (*color, 1.0)
        bsdf.inputs['Metallic'].default_value = metallic
        bsdf.inputs['Roughness'].default_value = rough
        mats[name] = m
    return mats


def smooth_all(obj):
    if obj.type != 'MESH' or not obj.data.polygons:
        return
    obj.data.polygons.foreach_set('use_smooth', [True] * len(obj.data.polygons))


def new_mesh_obj(name, bm, mat, col):
    mesh = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    col.objects.link(obj)
    obj.data.materials.append(mat)
    smooth_all(obj)
    return obj


def add_bevel(obj, width=0.004, segments=2):
    mod = obj.modifiers.new('Bevel', 'BEVEL')
    mod.width = width
    mod.segments = segments
    mod.limit_method = 'ANGLE'
    mod.angle_limit = 0.52
    return mod


def make_box(name, size, center_g, mat, col, bevel=0.005, rot_euler=(0, 0, 0)):
    sx, sy, sz = size
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(sx, sz, sy), verts=bm.verts)
    obj = new_mesh_obj(name, bm, mat, col)
    obj.location = G(*center_g)
    obj.rotation_euler = rot_euler
    if bevel > 0:
        add_bevel(obj, bevel, 2)
    return obj


def make_cyl_pts(name, p1_g, p2_g, r1, r2, mat, col, segs=18, caps=True):
    p1 = G(*p1_g)
    p2 = G(*p2_g)
    delta = p2 - p1
    length = delta.length
    mid = (p1 + p2) * 0.5
    rot = delta.normalized().to_track_quat('Z', 'Y').to_matrix().to_4x4()
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=caps,
        cap_tris=False,
        segments=segs,
        radius1=r1,
        radius2=r2,
        depth=length,
    )
    obj = new_mesh_obj(name, bm, mat, col)
    obj.location = mid
    obj.rotation_euler = rot.to_euler()
    return obj


def make_curve_tube(name, pts_g, radius, mat, col, bevel_res=2, order_u=4, res_u=8):
    curve = bpy.data.curves.new(name + '_crv', 'CURVE')
    curve.dimensions = '3D'
    curve.bevel_depth = radius
    curve.bevel_resolution = bevel_res
    curve.resolution_u = res_u
    curve.use_fill_caps = True
    spline = curve.splines.new('NURBS')
    spline.points.add(len(pts_g) - 1)
    for i, pg in enumerate(pts_g):
        bx, by, bz = G(*pg)
        spline.points[i].co = (bx, by, bz, 1.0)
    spline.use_endpoint_u = True
    spline.order_u = min(order_u, len(pts_g))
    crv_obj = bpy.data.objects.new(name + '_crvobj', curve)
    col.objects.link(crv_obj)
    deps = bpy.context.evaluated_depsgraph_get()
    eval_obj = crv_obj.evaluated_get(deps)
    mesh = bpy.data.meshes.new_from_object(eval_obj)
    bpy.data.objects.remove(crv_obj, do_unlink=True)
    bpy.data.curves.remove(curve)
    obj = bpy.data.objects.new(name, mesh)
    col.objects.link(obj)
    obj.data.materials.append(mat)
    smooth_all(obj)
    return obj


def make_coil_spring(name, p1_g, p2_g, coil_r, wire_r, turns, mat, col):
    p1 = Vector(p1_g)
    p2 = Vector(p2_g)
    axis = (p2 - p1)
    length = axis.length
    n_dir = axis.normalized()
    ref = Vector((1, 0, 0)) if abs(n_dir.x) < 0.8 else Vector((0, 1, 0))
    u = n_dir.cross(ref).normalized()
    v = n_dir.cross(u).normalized()
    pts = []
    steps = turns * 9
    for i in range(steps + 1):
        t = i / steps
        ang = t * turns * 2 * pi
        pos = p1 + n_dir * (t * length) + u * (cos(ang) * coil_r) + v * (sin(ang) * coil_r)
        pts.append((pos.x, pos.y, pos.z))
    return make_curve_tube(name, pts, wire_r, mat, col, bevel_res=1, order_u=3, res_u=3)


def make_swingarm_c_arm(name, x_center, width_x, p_top_yz, p_ax_yz, r_top, r_ax, mat, col):
    """Build sculpted tapered C-swingarm shroud with chamfered recessed cheek like the reference scooter."""
    y_t, z_t = p_top_yz
    y_a, z_a = p_ax_yz
    dy = y_a - y_t
    dz = z_a - z_t
    length = (dy * dy + dz * dz) ** 0.5
    ang = atan2(dz, dy)  # rotation around game X axis in Blender: lets use explicit 2D contour extrusion cleanly!
    bm = bmesh.new()
    # Create tapered stadium contour in YZ plane (Y=height, Z=forward) -> Blender (Y=-Z, Z=Y)
    ny = -dz / length
    nz = dy / length
    pts_2d = []
    # Arc around top pivot
    for i in range(13):
        a = ang + pi * 0.5 + (pi * i / 12)
        pts_2d.append((y_t + cos(a) * r_top, z_t + sin(a) * r_top))
    # Arc around axle
    for i in range(13):
        a = ang - pi * 0.5 + (pi * i / 12)
        pts_2d.append((y_a + cos(a) * r_ax, z_a + sin(a) * r_ax))

    hx = width_x * 0.5
    verts_l = [bm.verts.new(G(x_center - hx, py, pz)) for (py, pz) in pts_2d]
    verts_r = [bm.verts.new(G(x_center + hx, py, pz)) for (py, pz) in pts_2d]
    n = len(pts_2d)
    bm.faces.new(verts_l[::-1])
    bm.faces.new(verts_r)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((verts_l[i], verts_l[j], verts_r[j], verts_r[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    obj = new_mesh_obj(name, bm, mat, col)
    add_bevel(obj, 0.0085, 3)
    return obj


def make_arch_fender(name, center_g, inner_r, outer_r, width, a_start, a_end, segs, mat, col):
    """Solid arched mudguard in YZ plane; angles: 0=top(+Y), +PI/2=rear(+Z), -PI/2=front(-Z)."""
    cx, cy, cz = center_g
    bm = bmesh.new()
    hx = width * 0.5
    outer_pts = [(cy + cos(a) * outer_r, cz + sin(a) * outer_r) for a in [a_start + (a_end - a_start) * i / segs for i in range(segs + 1)]]
    inner_pts = [(cy + cos(a) * inner_r, cz + sin(a) * inner_r) for a in [a_end - (a_end - a_start) * i / segs for i in range(segs + 1)]]
    ring = outer_pts + inner_pts
    vl = [bm.verts.new(G(cx - hx, py, pz)) for (py, pz) in ring]
    vr = [bm.verts.new(G(cx + hx, py, pz)) for (py, pz) in ring]
    n = len(ring)
    # Build quads segment by segment along arch for clean manifold topology
    m = segs + 1
    for i in range(m - 1):
        # outer index i, i+1; matching inner index (2*m - 1 - i), (2*m - 2 - i)
        o0, o1 = i, i + 1
        i0, i1 = 2 * m - 1 - i, 2 * m - 2 - i
        bm.faces.new((vl[o0], vl[o1], vl[i1], vl[i0]))
        bm.faces.new((vr[o0], vr[i0], vr[i1], vr[o1]))
        bm.faces.new((vl[o0], vr[o0], vr[o1], vl[o1]))
        bm.faces.new((vl[i0], vl[i1], vr[i1], vr[i0]))
    bm.faces.new((vl[0], vl[2 * m - 1], vr[2 * m - 1], vr[0]))
    bm.faces.new((vl[m - 1], vr[m - 1], vr[m], vl[m]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    obj = new_mesh_obj(name, bm, mat, col)
    add_bevel(obj, 0.003, 2)
    return obj


def make_kicktail(name, mat, col):
    """Swept matte rear footrest spoiler angled at ~32 deg like image 5."""
    bm = bmesh.new()
    # Cross section polygon in YZ plane (game coords), extruded & tapered along width X
    profile_yz = [
        (0.214, 0.335),
        (0.226, 0.338),
        (0.328, 0.515),
        (0.342, 0.555),
        (0.334, 0.562),
        (0.305, 0.525),
        (0.212, 0.375),
    ]
    w_back = 0.088
    w_front = 0.118
    vl = []
    vr = []
    for py, pz in profile_yz:
        t = max(0.0, min(1.0, (pz - 0.335) / (0.562 - 0.335)))
        hw = w_front + (w_back - w_front) * t
        vl.append(bm.verts.new(G(-hw, py, pz)))
        vr.append(bm.verts.new(G(+hw, py, pz)))
    n = len(profile_yz)
    bm.faces.new(vl[::-1])
    bm.faces.new(vr)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((vl[i], vl[j], vr[j], vr[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    obj = new_mesh_obj(name, bm, mat, col)
    add_bevel(obj, 0.006, 2)
    return obj


def build_rounded_wheel(prefix, axle_g, mats, col):
    """Build rounded pneumatic scooter tire + closed aluminum in-wheel hub motor + rim bolts + brake rotor."""
    cx, cy, cz = axle_g
    parts = []

    # 1. Rounded pneumatic tire (Lathe revolved around X axis in game coords -> X axis in Blender!)
    bm = bmesh.new()
    r_mid, r_rad, w_half, prof_segs, rev_segs = 0.116, 0.050, 0.056, 14, 30
    rings = []
    for k in range(rev_segs):
        theta = (k / rev_segs) * 2 * pi
        ring = []
        for s in range(prof_segs + 1):
            t = -pi * 0.62 + (pi * 1.24 * s) / prof_segs
            r = r_mid + cos(t) * r_rad
            wx = sin(t) * w_half
            # Center bead groove subtle ridge
            if abs(s - prof_segs * 0.5) < 1.2:
                r -= 0.0012
            v = bm.verts.new(G(wx, cos(theta) * r, sin(theta) * r))
            ring.append(v)
        rings.append(ring)
    for k in range(rev_segs):
        k2 = (k + 1) % rev_segs
        for s in range(prof_segs):
            bm.faces.new((rings[k][s], rings[k2][s], rings[k2][s + 1], rings[k][s + 1]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    tire = new_mesh_obj(prefix + '_Tire', bm, mats['TireRubber'], col)
    parts.append(tire)

    # 2. Closed aluminum in-wheel hub motor housing + stepped silver rim beads
    bm_hub = bmesh.new()
    bmesh.ops.create_cone(bm_hub, cap_ends=True, cap_tris=False, segments=32, radius1=0.098, radius2=0.098, depth=0.088)
    bmesh.ops.rotate(bm_hub, cent=(0, 0, 0), matrix=Matrix.Rotation(pi * 0.5, 3, 'Y'), verts=bm_hub.verts)
    hub = new_mesh_obj(prefix + '_HubMotor', bm_hub, mats['CarbonFrame'], col)
    add_bevel(hub, 0.005, 2)
    parts.append(hub)

    # Stepped rim flanges + motor perimeter alloy bolt ring + axle nuts
    for side in (-1, 1):
        p_in = (side * 0.044, 0, 0)
        p_out = (side * 0.049, 0, 0)
        parts.append(make_cyl_pts(f'{prefix}_Rim{side}', p_in, p_out, 0.104, 0.100, mats['AlloyMetal'], col, 32))
        parts.append(make_cyl_pts(f'{prefix}_AxleNut{side}', (side * 0.045, 0, 0), (side * 0.072, 0, 0), 0.022, 0.017, mats['AlloyMetal'], col, 12))
        for b in range(8):
            ba = (b / 8) * 2 * pi
            by, bz = cos(ba) * 0.078, sin(ba) * 0.078
            parts.append(make_cyl_pts(f'{prefix}_Bolt{side}_{b}', (side * 0.044, by, bz), (side * 0.050, by, bz), 0.005, 0.005, mats['AlloyMetal'], col, 8))

    # 3. Left-side perforated stainless brake rotor
    parts.append(make_cyl_pts(prefix + '_BrakeDisc', (-0.056, 0, 0), (-0.062, 0, 0), 0.076, 0.076, mats['AlloyMetal'], col, 28))

    # Join wheel parts into world-baked origin at (0,0,0), then position group cleanly at axle_g
    for o in parts:
        bpy.context.view_layer.objects.active = o
        for mod in list(o.modifiers):
            bpy.ops.object.modifier_apply(modifier=mod.name)
        o.data.transform(o.matrix_world)
        o.matrix_world = Matrix.Identity(4)
    bpy.ops.object.select_all(action='DESELECT')
    for o in parts:
        o.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    wheel = parts[0]
    wheel.name = prefix
    wheel.location = G(cx, cy, cz)
    return wheel


def join_group(name, objs, location_g=(0, 0, 0)):
    for o in objs:
        bpy.context.view_layer.objects.active = o
        for mod in list(o.modifiers):
            bpy.ops.object.modifier_apply(modifier=mod.name)
        o.data.transform(o.matrix_world)
        o.matrix_world = Matrix.Identity(4)
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    res = objs[0]
    res.name = name
    loc = G(*location_g)
    if loc.length > 1e-6:
        for v in res.data.vertices:
            v.co -= loc
        res.location = loc
    return res


def build():
    clear_scene()
    mats = make_materials()
    col = bpy.context.scene.collection

    # === 1. CHASSIS SPRUNG (Deck, Curved GooseNeck, Headtube Block, Rear Kicktail & Rear Coilover Shocks) ===
    chassis = []
    # Main aluminum battery box (twin chamfered plate + recessed side channel)
    chassis.append(make_box('DeckMain', (0.268, 0.064, 0.650), (0, 0.178, 0.010), mats['CarbonFrame'], col, bevel=0.009))
    chassis.append(make_box('DeckTopPad', (0.236, 0.010, 0.610), (0, 0.214, 0.010), mats['TireRubber'], col, bevel=0.004))
    for sx in (-1, 1):
        chassis.append(make_box(f'SideRailUp{sx}', (0.014, 0.016, 0.620), (sx * 0.132, 0.204, 0.010), mats['CarbonFrame'], col, bevel=0.003))
        chassis.append(make_box(f'SideRailLo{sx}', (0.014, 0.016, 0.620), (sx * 0.132, 0.156, 0.010), mats['CarbonFrame'], col, bevel=0.003))
        for bz in (-0.27, 0.29):
            chassis.append(make_cyl_pts(f'DeckBolt{sx}_{bz}', (sx * 0.130, 0.180, bz), (sx * 0.141, 0.180, bz), 0.007, 0.007, mats['AlloyMetal'], col, 10))
    # Retracted racing side kickstand tucked neatly horizontally along left underside
    chassis.append(make_cyl_pts('KickstandTucked', (-0.105, 0.138, 0.02), (-0.125, 0.132, 0.20), 0.007, 0.006, mats['CarbonFrame'], col, 10))
    chassis.append(make_cyl_pts('KickstandFoot', (-0.122, 0.130, 0.19), (-0.135, 0.126, 0.22), 0.011, 0.011, mats['TireRubber'], col, 10))

    # Sweeping curved twin goose-neck bars rising from deck front (-0.30, 0.19) to headtube (-0.485, 0.365)
    for sx in (-1, 1):
        chassis.append(make_curve_tube(
            f'GooseNeck{sx}',
            [
                (sx * 0.056, 0.184, -0.295),
                (sx * 0.056, 0.228, -0.365),
                (sx * 0.052, 0.305, -0.432),
                (sx * 0.048, 0.358, -0.482),
            ],
            0.020,
            mats['CarbonFrame'],
            col,
        ))
        chassis.append(make_curve_tube(
            f'NeckBrace{sx}',
            [
                (sx * 0.052, 0.156, -0.310),
                (sx * 0.052, 0.236, -0.405),
                (sx * 0.046, 0.316, -0.478),
            ],
            0.014,
            mats['CarbonFrame'],
            col,
        ))
    # Central headtube gusset & outer bearing block (steered pole raked cleanly ~9 deg back)
    chassis.append(make_cyl_pts('HeadtubeBlock', (0, 0.305, -0.492), (0, 0.408, -0.476), 0.036, 0.036, mats['CarbonFrame'], col, 20))
    chassis.append(make_box('DeckFrontCap', (0.15, 0.055, 0.06), (0, 0.180, -0.310), mats['CarbonFrame'], col, bevel=0.008))

    # Rear swept footrest kicktail spoiler placed cleanly forward of RearMudguard (per Image 5)
    bm_kt = bmesh.new()
    kt_prof = [
        (0.214, 0.275),
        (0.226, 0.278),
        (0.326, 0.422),
        (0.338, 0.456),
        (0.326, 0.464),
        (0.296, 0.432),
        (0.212, 0.315),
    ]
    vl_kt, vr_kt = [], []
    for py, pz in kt_prof:
        tk = max(0.0, min(1.0, (pz - 0.275) / (0.464 - 0.275)))
        hw = 0.118 + (0.088 - 0.118) * tk
        vl_kt.append(bm_kt.verts.new(G(-hw, py, pz)))
        vr_kt.append(bm_kt.verts.new(G(+hw, py, pz)))
    bm_kt.faces.new(vl_kt[::-1])
    bm_kt.faces.new(vr_kt)
    for i in range(len(kt_prof)):
        j = (i + 1) % len(kt_prof)
        bm_kt.faces.new((vl_kt[i], vl_kt[j], vr_kt[j], vr_kt[i]))
    bmesh.ops.recalc_face_normals(bm_kt, faces=bm_kt.faces)
    kt_obj = new_mesh_obj('RearKicktail', bm_kt, mats['CarbonFrame'], col)
    add_bevel(kt_obj, 0.006, 2)
    chassis.append(kt_obj)
    chassis.append(make_box('KicktailPad', (0.156, 0.008, 0.16), (0, 0.285, 0.365), mats['TireRubber'], col, bevel=0.003, rot_euler=(-0.58, 0, 0)))

    # Dual exposed rear coilover suspension shocks tucked cleanly UNDER kicktail down to rear deck/swingarm link
    for sx in (-1, 1):
        chassis.append(make_cyl_pts(f'RearShockRod{sx}', (sx * 0.068, 0.282, 0.422), (sx * 0.068, 0.214, 0.370), 0.012, 0.014, mats['AlloyMetal'], col, 12))
        chassis.append(make_coil_spring(f'RearCoil{sx}', (sx * 0.068, 0.278, 0.418), (sx * 0.068, 0.220, 0.374), 0.021, 0.005, 5, mats['CarbonFrame'], col))
        chassis.append(make_box(f'RearPivotEar{sx}', (0.022, 0.036, 0.055), (sx * 0.072, 0.184, 0.340), mats['CarbonFrame'], col, bevel=0.004))

    chassis_obj = join_group('ChassisSprung', chassis, (0, 0, 0))

    # === 2. STEER SPRUNG (Pivoted Stem, Green Folding Collar, Wide Handlebar, Grips, Levers, LCD, Cables, Headlight) ===
    steer = []
    steer_pivot = (0, 0, -0.485)
    # Player-colored ribbed folding clamp collar & latch lever right at stem base (green in reference!)
    steer.append(make_cyl_pts('FoldingCollarPaint', (0, 0.408, -0.476), (0, 0.456, -0.470), 0.033, 0.031, mats['PlayerPaint'], col, 20))
    steer.append(make_box('FoldingLatchPaint', (0.026, 0.040, 0.034), (0, 0.432, -0.508), mats['PlayerPaint'], col, bevel=0.005))
    steer.append(make_cyl_pts('CollarBolt', (-0.018, 0.432, -0.508), (0.018, 0.432, -0.508), 0.007, 0.007, mats['AlloyMetal'], col, 10))

    # Sleek raked steering stem pole (~9 deg rake) rising from (-0.470, 0.450) cleanly to (-0.392, 1.215)
    steer.append(make_cyl_pts('StemPole', (0, 0.450, -0.470), (0, 1.215, -0.392), 0.022, 0.020, mats['CarbonFrame'], col, 20))
    steer.append(make_cyl_pts('StemTopRingPaint', (0, 1.185, -0.395), (0, 1.202, -0.393), 0.023, 0.023, mats['PlayerPaint'], col, 18))
    steer.append(make_box('BarClamp', (0.064, 0.042, 0.048), (0, 1.225, -0.392), mats['CarbonFrame'], col, bevel=0.006))

    # Contoured riser handlebar (centered at y = 1.225, z = -0.392, sweeping slightly back at grips)
    steer.append(make_curve_tube(
        'HandleBarTube',
        [
            (-0.305, 1.228, -0.378),
            (-0.195, 1.230, -0.392),
            (-0.070, 1.226, -0.392),
            (0.0, 1.225, -0.392),
            (0.070, 1.226, -0.392),
            (0.195, 1.230, -0.392),
            (0.305, 1.228, -0.378),
        ],
        0.0135,
        mats['CarbonFrame'],
        col,
    ))
    # Ergonomic contoured rubber grips, bar-end caps, brake levers & tidy routed brake cables
    for sx in (-1, 1):
        steer.append(make_cyl_pts(f'GripRubber{sx}', (sx * 0.210, 1.229, -0.388), (sx * 0.312, 1.228, -0.377), 0.0185, 0.0175, mats['TireRubber'], col, 16))
        steer.append(make_cyl_pts(f'GripCollar{sx}', (sx * 0.205, 1.229, -0.389), (sx * 0.216, 1.229, -0.388), 0.020, 0.020, mats['AlloyMetal'], col, 14))
        steer.append(make_cyl_pts(f'BrakeMount{sx}', (sx * 0.165, 1.229, -0.392), (sx * 0.198, 1.229, -0.390), 0.019, 0.019, mats['CarbonFrame'], col, 12))
        steer.append(make_curve_tube(
            f'BrakeLever{sx}',
            [
                (sx * 0.175, 1.216, -0.405),
                (sx * 0.210, 1.214, -0.432),
                (sx * 0.262, 1.213, -0.422),
            ],
            0.0055,
            mats['CarbonFrame'],
            col,
        ))
        # Realistic sweeping upper loop entering cleanly directly into stem cable port (per Image 1 & 4)
        steer.append(make_curve_tube(
            f'BrakeCable{sx}',
            [
                (sx * 0.168, 1.216, -0.415),
                (sx * 0.110, 1.135, -0.455),
                (sx * 0.022, 1.040, -0.418),
                (sx * 0.010, 0.960, -0.418),
            ],
            0.0042,
            mats['TireRubber'],
            col,
        ))
    # Lower stem brake line entering front fork smoothly
    steer.append(make_curve_tube(
        'FrontHydraulicLine',
        [
            (-0.014, 0.620, -0.455),
            (-0.026, 0.455, -0.485),
            (-0.048, 0.340, -0.505),
        ],
        0.0038,
        mats['TireRubber'],
        col,
    ))

    # Cockpit throttle LCD eyeball display + left switch box
    steer.append(make_cyl_pts('DisplayPod', (0.125, 1.252, -0.395), (0.125, 1.268, -0.385), 0.026, 0.026, mats['CarbonFrame'], col, 18))
    steer.append(make_cyl_pts('DisplayScreen', (0.125, 1.267, -0.385), (0.125, 1.270, -0.383), 0.021, 0.021, mats['ScreenDark'], col, 18))
    steer.append(make_box('LeftSwitchBox', (0.036, 0.032, 0.038), (-0.175, 1.226, -0.392), mats['CarbonFrame'], col, bevel=0.004))

    # Lower-headtube forward bracket + cylindrical cooling-fin projector headlight elevated clearly above mudguard
    steer.append(make_box('HeadBracket', (0.038, 0.024, 0.082), (0, 0.385, -0.525), mats['CarbonFrame'], col, bevel=0.004))
    steer.append(make_cyl_pts('HeadHousing', (0, 0.392, -0.535), (0, 0.392, -0.588), 0.033, 0.031, mats['CarbonFrame'], col, 20))
    steer.append(make_cyl_pts('HeadBezel', (0, 0.392, -0.586), (0, 0.392, -0.594), 0.032, 0.029, mats['AlloyMetal'], col, 20))
    steer.append(make_cyl_pts('HeadLensMesh', (0, 0.392, -0.592), (0, 0.392, -0.598), 0.026, 0.023, mats['HeadGlass'], col, 18))

    steer_sprung_obj = join_group('SteerSprung', steer, steer_pivot)

    # === 3. FRONT SWINGARM & MUDGUARD (Player-colored front C-suspension arms + coil + front fender + caliper) ===
    front_susp = []
    front_susp.append(make_box('FrontForkCrown', (0.165, 0.030, 0.055), (0, 0.285, -0.482), mats['CarbonFrame'], col, bevel=0.005))
    front_susp.append(make_cyl_pts('FrontCenterShockRod', (0, 0.295, -0.488), (0, 0.205, -0.538), 0.013, 0.015, mats['AlloyMetal'], col, 14))
    front_susp.append(make_coil_spring('FrontCenterCoil', (0, 0.285, -0.492), (0, 0.215, -0.534), 0.024, 0.006, 5, mats['CarbonFrame'], col))

    # Signature green -> player-colored front C-type leading swingarm cheeks on BOTH sides!
    for sx in (-1, 1):
        front_susp.append(make_swingarm_c_arm(
            f'FrontCArmPaint{sx}',
            sx * 0.090,
            0.032,
            (0.262, -0.462),
            (0.166, -0.593),
            0.044,
            0.034,
            mats['PlayerPaint'],
            col,
        ))
        front_susp.append(make_cyl_pts(f'FrontArmPivotBolt{sx}', (sx * 0.070, 0.262, -0.462), (sx * 0.112, 0.262, -0.462), 0.012, 0.012, mats['AlloyMetal'], col, 12))
    # Front arched matte black mudguard (hugging top of front tire clearly below headlight)
    front_susp.append(make_arch_fender('FrontMudguard', (0, 0.166, -0.593), 0.180, 0.190, 0.118, -0.35, 0.45, 16, mats['CarbonFrame'], col))
    front_susp.append(make_box('FrontCaliper', (0.024, 0.044, 0.036), (-0.060, 0.215, -0.535), mats['CarbonFrame'], col, bevel=0.004))

    front_susp_obj = join_group('FrontSwingarm', front_susp, steer_pivot)

    # === 4. REAR SWINGARM & MUDGUARD (Player-colored rear C-suspension arms + curved rear spakbor + taillight) ===
    rear_susp = []
    rear_pivot = (0, 0, 0.593)
    for sx in (-1, 1):
        rear_susp.append(make_swingarm_c_arm(
            f'RearCArmPaint{sx}',
            sx * 0.090,
            0.032,
            (0.242, 0.365),
            (0.166, 0.593),
            0.042,
            0.034,
            mats['PlayerPaint'],
            col,
        ))
        rear_susp.append(make_cyl_pts(f'RearArmPivotBolt{sx}', (sx * 0.070, 0.242, 0.365), (sx * 0.112, 0.242, 0.365), 0.011, 0.011, mats['AlloyMetal'], col, 12))
    # Curved solid rear mudguard (spakbor belakang) cleanly behind kicktail + inner stays + reflector
    rear_susp.append(make_arch_fender('RearMudguard', (0, 0.166, 0.593), 0.181, 0.193, 0.126, -0.30, 1.52, 22, mats['CarbonFrame'], col))
    for sx in (-1, 1):
        rear_susp.append(make_cyl_pts(f'RearFenderStay{sx}', (sx * 0.070, 0.184, 0.625), (sx * 0.060, 0.230, 0.722), 0.0055, 0.0055, mats['AlloyMetal'], col, 8))
    rear_susp.append(make_box('RearCaliper', (0.024, 0.044, 0.036), (-0.060, 0.215, 0.535), mats['CarbonFrame'], col, bevel=0.004))
    rear_susp.append(make_box('RearReflector', (0.048, 0.026, 0.012), (0, 0.188, 0.786), mats['BrakeTailRed'], col, bevel=0.003, rot_euler=(0.25, 0, 0)))

    rear_susp_obj = join_group('RearSwingarm', rear_susp, rear_pivot)

    # === 5. FRONT & REAR ROUNDED WHEELS + HUB MOTORS ===
    fw = build_rounded_wheel('FrontWheel', (0, 0.166, -0.593), mats, col)
    rw = build_rounded_wheel('RearWheel', (0, 0.166, 0.593), mats, col)

    # Save master Blender file + export glTF GLB cleanly
    bpy.ops.wm.save_as_mainfile(filepath=str(BLEND_OUT))
    bpy.ops.object.select_all(action='DESELECT')
    for o in (chassis_obj, steer_sprung_obj, front_susp_obj, rear_susp_obj, fw, rw):
        o.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=str(GLB_OUT),
        use_selection=True,
        export_format='GLB',
        export_apply=True,
        export_animations=False,
        export_texcoords=False,
        export_yup=True,
        export_materials='EXPORT',
    )
    tris = sum(len(o.data.polygons) for o in (chassis_obj, steer_sprung_obj, front_susp_obj, rear_susp_obj, fw, rw))
    print(f'SKUTER_SCOOTER_OK file={GLB_OUT} polys={tris}')


if __name__ == '__main__':
    build()
