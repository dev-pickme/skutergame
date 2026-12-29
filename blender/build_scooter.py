"""
Generate the 1:1 Nanrobot-style 3D electric scooter in Blender 5.3.1 and export `public/scooter.glb`.

Articulated nodes exported (with game-axis Y-up alignment: X=right, Y=up, -Z=forward):
  - `ChassisSprung` : Octagonal chamfered deck, twin goose-neck plates, headtube block, kicktail, rear coilovers
  - `SteerSprung`   : Folding clamp collar (`PlayerPaint`), raked stem, gull-wing bar, grips, levers, UV-mapped `SpeedoDial`, finned headlight
  - `FrontSwingarm` : Sculpted front C-swingarms (`PlayerPaint`), exposed front coilover shock, ducktail fender, caliper
  - `RearSwingarm`  : Sculpted rear C-swingarms (`PlayerPaint`), curved rear mudguard (`spakbor belakang`), stay rods, caliper, taillight (`BrakeTailRed`)
  - `FrontWheel`    : Rounded pneumatic tire, matte-black split hub motor, alloy rim lip, 8 perimeter bolts, left rotor
  - `RearWheel`     : Rounded pneumatic tire, matte-black split hub motor, alloy rim lip, 8 perimeter bolts, left rotor

Coordinate mapping:
  Game (gx, gy, gz)  --->  Blender (gx, -gz, gy)
  With glTF `export_yup=True`, Blender re-emits exact game (gx, gy, gz).
"""

import bpy
import bmesh
from math import sin, cos, pi
from mathutils import Vector, Matrix, Euler
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BLEND_OUT = ROOT / 'blender' / 'scooter_v2.blend'
GLB_OUT = ROOT / 'public' / 'scooter.glb'


def G(gx, gy, gz):
    """Game (X right, Y up, Z back) -> Blender (X right, Y forward=-gz, Z up=gy)."""
    return Vector((gx, -gz, gy))


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def ensure_mat(name, base_color, roughness=0.4, metallic=0.1, emission=None, emission_strength=0.0):
    m = bpy.data.materials.new(name=name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get('Principled BSDF')
    if bsdf:
        bsdf.inputs['Base Color'].default_value = (*base_color, 1.0)
        bsdf.inputs['Roughness'].default_value = roughness
        bsdf.inputs['Metallic'].default_value = metallic
        if emission is not None and 'Emission Color' in bsdf.inputs:
            bsdf.inputs['Emission Color'].default_value = (*emission, 1.0)
            bsdf.inputs['Emission Strength'].default_value = emission_strength
    return m


def make_materials():
    return {
        'PlayerPaint': ensure_mat('PlayerPaint', (0.45, 0.72, 0.50), roughness=0.34, metallic=0.38),
        'CarbonFrame': ensure_mat('CarbonFrame', (0.048, 0.052, 0.065), roughness=0.42, metallic=0.34),
        'AlloyMetal': ensure_mat('AlloyMetal', (0.68, 0.72, 0.77), roughness=0.22, metallic=0.88),
        'TireRubber': ensure_mat('TireRubber', (0.025, 0.028, 0.036), roughness=0.86, metallic=0.02),
        'HeadGlass': ensure_mat('HeadGlass', (0.85, 0.91, 1.0), roughness=0.08, metallic=0.1, emission=(0.85, 0.92, 1.0), emission_strength=0.4),
        'SpeedoDial': ensure_mat('SpeedoDial', (0.03, 0.08, 0.14), roughness=0.12, metallic=0.15, emission=(0.15, 0.65, 0.55), emission_strength=0.8),
        'BrakeTailRed': ensure_mat('BrakeTailRed', (0.72, 0.03, 0.03), roughness=0.22, metallic=0.1, emission=(0.75, 0.02, 0.02), emission_strength=0.8),
    }


def add_uv_layer(bm):
    return bm.loops.layers.uv.verify()


def new_mesh_obj(name, bm, mat, col):
    add_uv_layer(bm)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    col.objects.link(obj)
    obj.data.materials.append(mat)
    for p in obj.data.polygons:
        p.use_smooth = True
    return obj


def add_bevel(obj, width=0.004, segments=2):
    mod = obj.modifiers.new(name='Bevel', type='BEVEL')
    mod.width = width
    mod.segments = segments
    mod.limit_method = 'ANGLE'
    mod.angle_limit = 0.52
    mod.use_clamp_overlap = True


def make_box(name, size_g, center_g, mat, col, bevel=0.004, rot_euler=(0.0, 0.0, 0.0)):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    sx, sy, sz = size_g
    rot_m = Euler((-rot_euler[0], -rot_euler[2], rot_euler[1]), 'XYZ').to_matrix().to_4x4()
    ctr = G(*center_g)
    for v in bm.verts:
        p = Vector((v.co.x * sx, v.co.y * sz, v.co.z * sy))
        v.co = (rot_m @ p) + ctr
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    obj = new_mesh_obj(name, bm, mat, col)
    if bevel > 0:
        add_bevel(obj, bevel, 2)
    return obj


def make_oct_plate(name, w, h, length, ch_x, ch_z, center_g, mat, col, bevel=0.006):
    """Chamfered octagonal horizontal deck plate matching top-view reference shape."""
    bm = bmesh.new()
    hw, hl = w * 0.5, length * 0.5
    pts = [
        (-hw + ch_x, -hl),
        (+hw - ch_x, -hl),
        (+hw, -hl + ch_z),
        (+hw, +hl - ch_z),
        (+hw - ch_x, +hl),
        (-hw + ch_x, +hl),
        (-hw, +hl - ch_z),
        (-hw, -hl + ch_z),
    ]
    cx, cy, cz = center_g
    top = [bm.verts.new(G(cx + px, cy + h * 0.5, cz + pz)) for px, pz in pts]
    bot = [bm.verts.new(G(cx + px, cy - h * 0.5, cz + pz)) for px, pz in pts]
    bm.faces.new(top[::-1])
    bm.faces.new(bot)
    n = len(pts)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((top[i], bot[i], bot[j], top[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    obj = new_mesh_obj(name, bm, mat, col)
    if bevel > 0:
        add_bevel(obj, bevel, 2)
    return obj


def make_cyl_pts(name, p0_g, p1_g, r0, r1, mat, col, segs=18, cap=True):
    a = G(*p0_g)
    b = G(*p1_g)
    d = b - a
    length = d.length
    if length < 1e-6:
        length = 1e-6
    mid = (a + b) * 0.5
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=cap, cap_tris=False, segments=segs, radius1=r0, radius2=r1, depth=length)
    q = d.normalized().to_track_quat('Z', 'Y').to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=Matrix.Translation(mid) @ q, verts=bm.verts)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    obj = new_mesh_obj(name, bm, mat, col)
    return obj


def make_curve_tube(name, pts_g, radius, mat, col, ring_segs=12, bevel_res=2, flat_x=1.0, flat_y=1.0):
    """Smooth elliptical/round extruded tube through game-coord points with optional oval cross-section."""
    pts = [G(*p) for p in pts_g]
    sub = []
    steps = max(1, (len(pts) - 1) * bevel_res * 2)
    for i in range(steps + 1):
        t = (i / steps) * (len(pts) - 1)
        idx = min(len(pts) - 2, int(t))
        u = t - idx
        p0 = pts[max(0, idx - 1)]
        p1 = pts[idx]
        p2 = pts[idx + 1]
        p3 = pts[min(len(pts) - 1, idx + 2)]
        u2, u3 = u * u, u * u * u
        p = 0.5 * (
            (2.0 * p1)
            + (-p0 + p2) * u
            + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * u2
            + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * u3
        )
        sub.append(p)

    bm = bmesh.new()
    rings = []
    prev_n = None
    for i, p in enumerate(sub):
        if i == 0:
            tan = (sub[1] - sub[0]).normalized()
        elif i == len(sub) - 1:
            tan = (sub[-1] - sub[-2]).normalized()
        else:
            tan = (sub[i + 1] - sub[i - 1]).normalized()
        if prev_n is None:
            up = Vector((1, 0, 0)) if abs(tan.x) < 0.8 else Vector((0, 0, 1))
            norm = up.cross(tan).normalized()
        else:
            norm = (prev_n - tan * prev_n.dot(tan)).normalized()
        binorm = tan.cross(norm).normalized()
        prev_n = norm
        ring = []
        for s in range(ring_segs):
            ang = (s / ring_segs) * 2 * pi
            off = norm * (cos(ang) * radius * flat_x) + binorm * (sin(ang) * radius * flat_y)
            ring.append(bm.verts.new(p + off))
        rings.append(ring)

    for i in range(len(rings) - 1):
        for s in range(ring_segs):
            s2 = (s + 1) % ring_segs
            bm.faces.new((rings[i][s], rings[i + 1][s], rings[i + 1][s2], rings[i][s2]))
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return new_mesh_obj(name, bm, mat, col)


def make_coil_spring(name, p0_g, p1_g, coil_r=0.021, wire_r=0.0052, turns=5, mat=None, col=None):
    a = Vector(p0_g)
    b = Vector(p1_g)
    axis = b - a
    length = axis.length
    u = axis.normalized()
    perp1 = Vector((1, 0, 0)) if abs(u.x) < 0.8 else Vector((0, 1, 0))
    n1 = u.cross(perp1).normalized()
    n2 = u.cross(n1).normalized()
    pts_g = []
    samples = turns * 10
    for i in range(samples + 1):
        t = i / samples
        ang = t * turns * 2 * pi
        pt = a + u * (t * length) + n1 * (cos(ang) * coil_r) + n2 * (sin(ang) * coil_r)
        pts_g.append((pt.x, pt.y, pt.z))
    return make_curve_tube(name, pts_g, wire_r, mat, col, ring_segs=8, bevel_res=1)


def make_nanrobot_c_arm(name, x_center, thickness, upper_yz, axle_yz, r_upper, r_axle, is_front, mat, col, alt_mat):
    """Build 1:1 Nanrobot sculpted stepped-armor C-suspension arm with outer recessed pocket & twin upper pivot bolts."""
    bm = bmesh.new()
    uy, uz = upper_yz
    ay, az = axle_yz
    p_u = Vector((uz, uy))
    p_a = Vector((az, ay))
    dv = p_a - p_u
    length = dv.length
    dir2 = dv.normalized()
    nrm2 = Vector((-dir2.y, dir2.x))
    s_dir = 1 if is_front else -1

    # Perimeter outline: evenly sampled tangent-continuous convex oval shoulder + tapered side rails + axle boss
    pts = []
    n_arc = 12
    for i in range(n_arc + 1):
        a = pi * 0.50 + pi * (i / n_arc)
        loc = p_u + dir2 * (cos(a) * r_upper) + nrm2 * (sin(a) * r_upper)
        pts.append(loc)
    for t_side in (0.20, 0.45, 0.70, 0.88):
        r_side = r_upper + (r_axle - r_upper) * t_side
        pts.append(p_u.lerp(p_a, t_side) - nrm2 * r_side)
    for i in range(n_arc + 1):
        a = -pi * 0.50 + pi * (i / n_arc)
        loc = p_a + dir2 * (cos(a) * r_axle) + nrm2 * (sin(a) * r_axle)
        pts.append(loc)
    for t_side in (0.88, 0.70, 0.45, 0.20):
        r_side = r_upper + (r_axle - r_upper) * t_side
        pts.append(p_u.lerp(p_a, t_side) + nrm2 * r_side)

    ht = thickness * 0.5
    # Create stepped chamfered outer & inner cap inset directly in bmesh (zero bevel-modifier spikes!)
    bevel_d = 0.0045
    bevel_in = 0.91
    c_mid = (p_u + p_a) * 0.5
    vl_in = [bm.verts.new(G(x_center - ht, pt.y, pt.x)) for pt in pts]
    vr_in = [bm.verts.new(G(x_center + ht, pt.y, pt.x)) for pt in pts]
    vl_cap = [bm.verts.new(G(x_center - ht - bevel_d, c_mid.y + (pt.y - c_mid.y) * bevel_in, c_mid.x + (pt.x - c_mid.x) * bevel_in)) for pt in pts]
    vr_cap = [bm.verts.new(G(x_center + ht + bevel_d, c_mid.y + (pt.y - c_mid.y) * bevel_in, c_mid.x + (pt.x - c_mid.x) * bevel_in)) for pt in pts]
    bm.faces.new(vl_cap[::-1])
    bm.faces.new(vr_cap)
    n = len(pts)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((vl_cap[i], vl_in[i], vl_in[j], vl_cap[j]))
        bm.faces.new((vl_in[i], vr_in[i], vr_in[j], vl_in[j]))
        bm.faces.new((vr_in[i], vr_cap[i], vr_cap[j], vr_in[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    arm_obj = new_mesh_obj(name, bm, mat, col)

    parts = [arm_obj]
    # Stepped outer armor cheek rib + twin upper inset pivot screws (matches Image 1 & 5 surface detailing)
    side_sign = 1 if x_center > 0 else -1
    ox = x_center + side_sign * (ht + 0.002)
    rib_p0 = p_u + dir2 * 0.025
    rib_p1 = p_a - dir2 * 0.028
    parts.append(make_cyl_pts(
        f'{name}_PocketRib',
        (ox - side_sign * 0.001, rib_p0.y, rib_p0.x),
        (ox - side_sign * 0.001, rib_p1.y, rib_p1.x),
        r_upper * 0.36,
        r_axle * 0.38,
        mat,
        col,
        10,
    ))
    # Two dark recessed pivot bolts on upper shoulder
    b_off1 = p_u - dir2 * 0.010 + nrm2 * 0.012
    b_off2 = p_u + dir2 * 0.014 - nrm2 * 0.014
    for bi, bp in enumerate((b_off1, b_off2)):
        parts.append(make_cyl_pts(
            f'{name}_ShoulderBolt{bi}',
            (x_center - ht - 0.002, bp.y, bp.x),
            (x_center + ht + 0.002, bp.y, bp.x),
            0.0072,
            0.0072,
            alt_mat,
            col,
            10,
        ))
    return parts


def make_arch_fender(name, axle_g, inner_r, outer_r, width, ang0, ang1, segs, mat, col):
    cx, cy, cz = axle_g
    bm = bmesh.new()
    m = segs + 1
    out_pts = []
    in_pts = []
    for i in range(m):
        a = ang0 + (ang1 - ang0) * (i / segs)
        oy = cy + cos(a) * outer_r
        oz = cz + sin(a) * outer_r
        iy = cy + cos(a) * inner_r
        iz = cz + sin(a) * inner_r
        out_pts.append((oy, oz))
        in_pts.append((iy, iz))
    all_pts = out_pts + in_pts[::-1]
    hw = width * 0.5
    vl = [bm.verts.new(G(cx - hw, py, pz)) for py, pz in all_pts]
    vr = [bm.verts.new(G(cx + hw, py, pz)) for py, pz in all_pts]
    bm.faces.new(vl[::-1])
    bm.faces.new(vr)
    for i in range(m - 1):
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
    add_bevel(obj, 0.0018, 2)
    return obj


def make_uv_speedo_dial(name, p0_g, p1_g, radius, mat, col):
    """Build circular digital speedometer dial face flush inside bezel axis (p0_g -> p1_g) with upright [0..1] UVs."""
    bm = bmesh.new()
    segs = 32
    ctr = bm.verts.new((0, 0, 0))
    ring = []
    for s in range(segs):
        a = (s / segs) * 2 * pi
        ring.append(bm.verts.new((cos(a) * radius, sin(a) * radius, 0)))
    for s in range(segs):
        bm.faces.new((ctr, ring[s], ring[(s + 1) % segs]))

    uv_layer = add_uv_layer(bm)
    for face in bm.faces:
        for loop in face.loops:
            vx, vy, _ = loop.vert.co
            u = 0.5 + (vx / (2 * radius))
            v = 0.5 + (vy / (2 * radius))
            loop[uv_layer].uv = (u, v)

    d = G(*p1_g) - G(*p0_g)
    rot_m = d.normalized().to_track_quat('Z', 'Y').to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=Matrix.Translation(G(*p1_g)) @ rot_m, verts=bm.verts)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    obj = bpy.data.objects.new(name, bpy.data.meshes.new(name))
    col.objects.link(obj)
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.materials.append(mat)
    for p in obj.data.polygons:
        p.use_smooth = False
    return obj


def build_rounded_wheel(prefix, axle_g, mats, col):
    """1:1 Nanrobot wheel: deep UV-treaded pneumatic tire, matte-black closed hub motor, valve stem, silver rim bolts & vented rotor."""
    parts = []

    # 1. Rounded pneumatic tire (chamfered tread crown + subtle center bead groove + cylindrical tread UVs)
    bm = bmesh.new()
    r_mid, r_rad, w_half, prof_segs, rev_segs = 0.115, 0.051, 0.058, 16, 36
    rings = []
    for k in range(rev_segs + 1):
        theta = (k / rev_segs) * 2 * pi
        ring = []
        for s in range(prof_segs + 1):
            t = -pi * 0.63 + (pi * 1.26 * s) / prof_segs
            r = r_mid + cos(t) * r_rad
            wx = sin(t) * w_half
            if abs(s - prof_segs * 0.5) < 1.2:
                r -= 0.0014
            v = bm.verts.new(G(wx, cos(theta) * r, sin(theta) * r))
            ring.append(v)
        rings.append(ring)
    uv_layer = add_uv_layer(bm)
    for k in range(rev_segs):
        k2 = k + 1
        u0, u1 = (k / rev_segs) * 6.0, (k2 / rev_segs) * 6.0
        for s in range(prof_segs):
            v0, v1 = s / prof_segs, (s + 1) / prof_segs
            f = bm.faces.new((rings[k][s], rings[k2][s], rings[k2][s + 1], rings[k][s + 1]))
            uvs = [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
            for loop, uv in zip(f.loops, uvs):
                loop[uv_layer].uv = uv
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    parts.append(new_mesh_obj(prefix + '_Tire', bm, mats['TireRubber'], col))

    # 2. Black semi-gloss hub motor center housing (matches black wheels in Image 1 & 5!)
    bm_hub = bmesh.new()
    bmesh.ops.create_cone(bm_hub, cap_ends=True, cap_tris=False, segments=36, radius1=0.097, radius2=0.097, depth=0.088)
    bmesh.ops.rotate(bm_hub, cent=(0, 0, 0), matrix=Matrix.Rotation(pi * 0.5, 3, 'Y'), verts=bm_hub.verts)
    hub = new_mesh_obj(prefix + '_HubMotor', bm_hub, mats['CarbonFrame'], col)
    add_bevel(hub, 0.005, 2)
    parts.append(hub)

    # Outer narrow alloy rim lip + black dish + 8 bright silver perimeter bolts + center alloy axle nut + valve stem
    for side in (-1, 1):
        parts.append(make_cyl_pts(f'{prefix}_RimRing{side}', (side * 0.044, 0, 0), (side * 0.049, 0, 0), 0.103, 0.098, mats['CarbonFrame'], col, 36))
        parts.append(make_cyl_pts(f'{prefix}_CenterBoss{side}', (side * 0.044, 0, 0), (side * 0.052, 0, 0), 0.036, 0.034, mats['CarbonFrame'], col, 18))
        parts.append(make_cyl_pts(f'{prefix}_AxleNut{side}', (side * 0.050, 0, 0), (side * 0.072, 0, 0), 0.020, 0.016, mats['AlloyMetal'], col, 12))
        for b in range(8):
            ba = (b / 8) * 2 * pi
            by, bz = cos(ba) * 0.082, sin(ba) * 0.082
            parts.append(make_cyl_pts(f'{prefix}_Bolt{side}_{b}', (side * 0.044, by, bz), (side * 0.051, by, bz), 0.0046, 0.0046, mats['AlloyMetal'], col, 8))
    parts.append(make_cyl_pts(prefix + '_ValveStem', (0.038, 0.092, 0.0), (0.048, 0.114, 0.004), 0.0035, 0.003, mats['AlloyMetal'], col, 8))

    # 3. Left stainless floating brake rotor with dark spider carrier & 6 carrier bolts
    parts.append(make_cyl_pts(prefix + '_BrakeDiscOuter', (-0.058, 0, 0), (-0.062, 0, 0), 0.077, 0.077, mats['AlloyMetal'], col, 32))
    parts.append(make_cyl_pts(prefix + '_BrakeSpider', (-0.057, 0, 0), (-0.063, 0, 0), 0.052, 0.052, mats['CarbonFrame'], col, 18))
    for k in range(6):
        ra = (k / 6) * 2 * pi
        ry, rz = cos(ra) * 0.045, sin(ra) * 0.045
        parts.append(make_cyl_pts(f'{prefix}_RotorRivet_{k}', (-0.056, ry, rz), (-0.064, ry, rz), 0.004, 0.004, mats['AlloyMetal'], col, 8))

    return join_group(prefix, parts, (0, 0, 0), world_loc=G(*axle_g))


def join_group(name, objs, location_g, world_loc=None):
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
    loc = world_loc if world_loc is not None else G(*location_g)
    if world_loc is not None:
        res.location = loc
    elif loc.length > 1e-6:
        for v in res.data.vertices:
            v.co -= loc
        res.location = loc
    return res


def build():
    clear_scene()
    mats = make_materials()
    col = bpy.context.scene.collection

    # === 1. CHASSIS SPRUNG ===
    chassis = []
    # Octagonal chamfered deck core + top non-slip deck pad + recessed lower side channels
    chassis.append(make_oct_plate('DeckMain', 0.274, 0.060, 0.675, 0.045, 0.055, (0, 0.178, 0.008), mats['CarbonFrame'], col, bevel=0.007))
    chassis.append(make_oct_plate('DeckTopPad', 0.240, 0.010, 0.630, 0.038, 0.046, (0, 0.214, 0.008), mats['TireRubber'], col, bevel=0.004))
    for sx in (-1, 1):
        chassis.append(make_box(f'SideRailUp{sx}', (0.014, 0.016, 0.575), (sx * 0.133, 0.203, 0.008), mats['CarbonFrame'], col, bevel=0.003))
        chassis.append(make_box(f'SideRailLo{sx}', (0.014, 0.016, 0.575), (sx * 0.133, 0.153, 0.008), mats['CarbonFrame'], col, bevel=0.003))
        for bz in (-0.255, 0.270):
            chassis.append(make_cyl_pts(f'DeckBolt{sx}_{bz}', (sx * 0.130, 0.178, bz), (sx * 0.143, 0.178, bz), 0.0075, 0.0075, mats['AlloyMetal'], col, 10))

    # Tucked side kickstand neatly stowed along underside left rail
    chassis.append(make_cyl_pts('KickstandArm', (-0.112, 0.136, 0.020), (-0.128, 0.126, 0.210), 0.0075, 0.006, mats['CarbonFrame'], col, 10))
    chassis.append(make_cyl_pts('KickstandFoot', (-0.126, 0.125, 0.200), (-0.136, 0.120, 0.232), 0.0115, 0.0115, mats['TireRubber'], col, 10))

    # Broad sculpted twin flattened oval goose-neck struts + lower brace forming clean triangular window
    for sx in (-1, 1):
        chassis.append(make_curve_tube(
            f'GooseNeckTop{sx}',
            [
                (sx * 0.056, 0.184, -0.295),
                (sx * 0.055, 0.244, -0.372),
                (sx * 0.050, 0.322, -0.436),
                (sx * 0.044, 0.372, -0.482),
            ],
            0.021,
            mats['CarbonFrame'],
            col,
            flat_x=0.72,
            flat_y=1.18,
        ))
        chassis.append(make_curve_tube(
            f'GooseNeckBot{sx}',
            [
                (sx * 0.052, 0.156, -0.305),
                (sx * 0.050, 0.232, -0.405),
                (sx * 0.044, 0.312, -0.484),
            ],
            0.014,
            mats['CarbonFrame'],
            col,
            flat_x=0.80,
            flat_y=1.12,
        ))
    # Forged headtube gusset & lower fork bearing sleeve
    chassis.append(make_cyl_pts('HeadtubeBlock', (0, 0.302, -0.492), (0, 0.408, -0.476), 0.036, 0.036, mats['CarbonFrame'], col, 20))
    chassis.append(make_box('DeckFrontBridge', (0.16, 0.056, 0.062), (0, 0.180, -0.308), mats['CarbonFrame'], col, bevel=0.008))

    # Elevated swept rear kicktail spoiler leaving clear window underneath for exposed dual coilovers
    bm_kt = bmesh.new()
    kt_prof = [
        (0.214, 0.275),
        (0.228, 0.280),
        (0.342, 0.440),
        (0.354, 0.474),
        (0.342, 0.482),
        (0.312, 0.448),
        (0.212, 0.320),
    ]
    vl_kt, vr_kt = [], []
    for py, pz in kt_prof:
        tk = max(0.0, min(1.0, (pz - 0.275) / (0.482 - 0.275)))
        hw = 0.122 + (0.088 - 0.122) * tk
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
    chassis.append(make_box('KicktailPad', (0.156, 0.008, 0.165), (0, 0.292, 0.376), mats['TireRubber'], col, bevel=0.003, rot_euler=(0.56, 0, 0)))

    # Visible dual rear coilover shocks connecting kicktail upper mount to rear deck shock ears
    for sx in (-1, 1):
        chassis.append(make_cyl_pts(f'RearShockShaft{sx}', (sx * 0.068, 0.312, 0.435), (sx * 0.068, 0.232, 0.358), 0.0115, 0.0135, mats['AlloyMetal'], col, 12))
        chassis.append(make_coil_spring(f'RearCoilSpring{sx}', (sx * 0.068, 0.305, 0.428), (sx * 0.068, 0.242, 0.368), 0.022, 0.0052, 5, mats['CarbonFrame'], col))
        chassis.append(make_box(f'RearPivotEar{sx}', (0.024, 0.036, 0.060), (sx * 0.072, 0.184, 0.340), mats['CarbonFrame'], col, bevel=0.004))

    chassis_obj = join_group('ChassisSprung', chassis, (0, 0, 0))

    # === 2. STEER SPRUNG ===
    steer = []
    steer_pivot = (0, 0, -0.485)
    # Ribbed PlayerPaint folding collar clamp + horizontal QR latch lever & bolt
    steer.append(make_cyl_pts('FoldingCollarPaint', (0, 0.408, -0.476), (0, 0.460, -0.470), 0.0335, 0.0315, mats['PlayerPaint'], col, 22))
    steer.append(make_box('FoldingLatchPaint', (0.028, 0.042, 0.036), (0.012, 0.434, -0.508), mats['PlayerPaint'], col, bevel=0.005))
    steer.append(make_cyl_pts('FoldingLeverKnob', (-0.016, 0.434, -0.508), (0.034, 0.434, -0.508), 0.007, 0.007, mats['AlloyMetal'], col, 10))

    # Sleek raked tapered steering stem (~9 deg rake) + upper clamp collar
    steer.append(make_cyl_pts('StemBaseSleeve', (0, 0.456, -0.470), (0, 0.515, -0.464), 0.027, 0.025, mats['CarbonFrame'], col, 18))
    steer.append(make_cyl_pts('StemPole', (0, 0.505, -0.465), (0, 1.215, -0.392), 0.022, 0.020, mats['CarbonFrame'], col, 20))
    steer.append(make_cyl_pts('StemTopRingPaint', (0, 1.186, -0.395), (0, 1.203, -0.393), 0.0235, 0.0235, mats['PlayerPaint'], col, 18))
    steer.append(make_box('BarClamp', (0.066, 0.044, 0.050), (0, 1.225, -0.392), mats['CarbonFrame'], col, bevel=0.006))

    # Gull-wing contoured riser handlebar + ergonomic grips + alloy inner collars + curved levers + cables
    steer.append(make_curve_tube(
        'HandleBarTube',
        [
            (-0.305, 1.230, -0.378),
            (-0.195, 1.231, -0.390),
            (-0.070, 1.226, -0.392),
            (0.0, 1.225, -0.392),
            (0.070, 1.226, -0.392),
            (0.195, 1.231, -0.390),
            (0.305, 1.230, -0.378),
        ],
        0.0135,
        mats['CarbonFrame'],
        col,
    ))
    for sx in (-1, 1):
        steer.append(make_cyl_pts(f'GripRubber{sx}', (sx * 0.205, 1.230, -0.388), (sx * 0.312, 1.230, -0.376), 0.0185, 0.0175, mats['TireRubber'], col, 16))
        steer.append(make_cyl_pts(f'GripCollar{sx}', (sx * 0.200, 1.230, -0.389), (sx * 0.212, 1.230, -0.388), 0.0205, 0.0205, mats['AlloyMetal'], col, 14))
        steer.append(make_cyl_pts(f'BrakeMount{sx}', (sx * 0.162, 1.230, -0.392), (sx * 0.194, 1.230, -0.390), 0.0195, 0.0195, mats['CarbonFrame'], col, 12))
        steer.append(make_curve_tube(
            f'BrakeLever{sx}',
            [
                (sx * 0.172, 1.217, -0.405),
                (sx * 0.212, 1.214, -0.432),
                (sx * 0.268, 1.213, -0.420),
            ],
            0.0055,
            mats['CarbonFrame'],
            col,
        ))
        steer.append(make_curve_tube(
            f'BrakeCable{sx}',
            [
                (sx * 0.168, 1.217, -0.415),
                (sx * 0.110, 1.135, -0.455),
                (sx * 0.022, 1.040, -0.418),
                (sx * 0.010, 0.960, -0.418),
            ],
            0.0042,
            mats['TireRubber'],
            col,
        ))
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

    # Left headlight/horn switch pod + Right digital round speedometer bezel + trigger throttle + UV-mapped SpeedoDial
    steer.append(make_box('LeftSwitchBox', (0.036, 0.032, 0.038), (-0.175, 1.227, -0.392), mats['CarbonFrame'], col, bevel=0.004))
    # Right digital speedometer round pod angled cleanly ~42 deg back toward rider eye line for clear POV readout
    steer.append(make_cyl_pts('SpeedoHousing', (0.128, 1.242, -0.406), (0.128, 1.268, -0.382), 0.032, 0.032, mats['CarbonFrame'], col, 24))
    steer.append(make_cyl_pts('SpeedoRimBezel', (0.128, 1.266, -0.384), (0.128, 1.270, -0.380), 0.0325, 0.030, mats['AlloyMetal'], col, 24))
    steer.append(make_uv_speedo_dial('SpeedoDial', (0.128, 1.242, -0.406), (0.128, 1.2705, -0.3795), 0.0272, mats['SpeedoDial'], col))
    steer.append(make_box('RightThrottleTrigger', (0.016, 0.026, 0.028), (0.156, 1.216, -0.390), mats['CarbonFrame'], col, bevel=0.003))

    # Lower-headtube U-bracket + CNC finned round projector headlight clearly above front mudguard
    steer.append(make_box('HeadBracket', (0.040, 0.022, 0.086), (0, 0.388, -0.525), mats['CarbonFrame'], col, bevel=0.004))
    steer.append(make_cyl_pts('HeadHousingRear', (0, 0.395, -0.535), (0, 0.395, -0.588), 0.034, 0.034, mats['CarbonFrame'], col, 22))
    steer.append(make_cyl_pts('HeadFinRing1', (0, 0.395, -0.546), (0, 0.395, -0.552), 0.036, 0.036, mats['CarbonFrame'], col, 22))
    steer.append(make_cyl_pts('HeadFinRing2', (0, 0.395, -0.562), (0, 0.395, -0.568), 0.036, 0.036, mats['CarbonFrame'], col, 22))
    steer.append(make_cyl_pts('HeadBezel', (0, 0.395, -0.586), (0, 0.395, -0.596), 0.033, 0.030, mats['AlloyMetal'], col, 22))
    steer.append(make_cyl_pts('HeadLensMesh', (0, 0.395, -0.593), (0, 0.395, -0.599), 0.0265, 0.0235, mats['HeadGlass'], col, 20))

    steer_sprung_obj = join_group('SteerSprung', steer, steer_pivot)

    # === 3. FRONT SWINGARM & MUDGUARD ===
    front_susp = []
    front_susp.append(make_box('FrontForkCrown', (0.168, 0.030, 0.056), (0, 0.286, -0.482), mats['CarbonFrame'], col, bevel=0.005))
    front_susp.append(make_cyl_pts('FrontCenterShockRod', (0, 0.296, -0.488), (0, 0.205, -0.538), 0.013, 0.015, mats['AlloyMetal'], col, 14))
    front_susp.append(make_coil_spring('FrontCenterCoil', (0, 0.286, -0.492), (0, 0.215, -0.534), 0.024, 0.0058, 5, mats['CarbonFrame'], col))

    for sx in (-1, 1):
        front_susp.extend(make_nanrobot_c_arm(
            f'FrontCArmPaint{sx}',
            sx * 0.090,
            0.032,
            (0.264, -0.462),
            (0.166, -0.593),
            0.044,
            0.032,
            True,
            mats['PlayerPaint'],
            col,
            mats['CarbonFrame'],
        ))
    front_susp.append(make_arch_fender('FrontMudguard', (0, 0.166, -0.593), 0.180, 0.190, 0.120, -0.35, 0.48, 16, mats['CarbonFrame'], col))
    front_susp.append(make_box('FrontCaliper', (0.024, 0.044, 0.036), (-0.060, 0.215, -0.535), mats['CarbonFrame'], col, bevel=0.004))

    front_susp_obj = join_group('FrontSwingarm', front_susp, steer_pivot)

    # === 4. REAR SWINGARM & MUDGUARD ===
    rear_susp = []
    rear_pivot = (0, 0, 0.593)
    for sx in (-1, 1):
        rear_susp.extend(make_nanrobot_c_arm(
            f'RearCArmPaint{sx}',
            sx * 0.090,
            0.032,
            (0.244, 0.365),
            (0.166, 0.593),
            0.043,
            0.032,
            False,
            mats['PlayerPaint'],
            col,
            mats['CarbonFrame'],
        ))
    rear_susp.append(make_arch_fender('RearMudguard', (0, 0.166, 0.593), 0.181, 0.194, 0.128, -0.30, 1.52, 22, mats['CarbonFrame'], col))
    for sx in (-1, 1):
        rear_susp.append(make_cyl_pts(f'RearFenderStay{sx}', (sx * 0.070, 0.184, 0.625), (sx * 0.060, 0.230, 0.724), 0.0055, 0.0055, mats['AlloyMetal'], col, 8))
    rear_susp.append(make_box('RearCaliper', (0.024, 0.044, 0.036), (-0.060, 0.215, 0.535), mats['CarbonFrame'], col, bevel=0.004))
    rear_susp.append(make_box('RearReflector', (0.048, 0.026, 0.012), (0, 0.188, 0.786), mats['BrakeTailRed'], col, bevel=0.003, rot_euler=(0.25, 0, 0)))

    rear_susp_obj = join_group('RearSwingarm', rear_susp, rear_pivot)

    # === 5. FRONT & REAR ROUNDED WHEELS + MATTE-BLACK SPLIT HUB MOTORS ===
    fw = build_rounded_wheel('FrontWheel', (0, 0.166, -0.593), mats, col)
    rw = build_rounded_wheel('RearWheel', (0, 0.166, 0.593), mats, col)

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
        export_texcoords=True,
        export_yup=True,
        export_materials='EXPORT',
    )
    tris = sum(len(o.data.polygons) for o in (chassis_obj, steer_sprung_obj, front_susp_obj, rear_susp_obj, fw, rw))
    print(f'Exported 1:1 scooter to {GLB_OUT} ({tris} polygons, {GLB_OUT.stat().st_size / 1024:.1f} KB)')


if __name__ == '__main__':
    build()
