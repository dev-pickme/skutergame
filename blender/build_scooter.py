"""
Generate the ultra-detailed 1:1 electric scooter in Blender 5.3.1 matching:
  - Image 1: Dualtron-style swept forged front suspension fork, leading C-swingarm with machined pocket & reflector badge,
             coiled front harness wire, horizontal front ducktail + lower mud flap, exposed cooling fins & deck hex plate
  - Image 2: Separated rear monoshock assembly (zero clipping with tire & body), long sculpted rear swingarm with pivot
             lug & chrome nuts, wide bolted rear fender stay, wraparound red body taillight integrated under kicktail lip
  - Tires  : Cylindrical UV-mapped pneumatic sport tires + black hub motors + 10 perimeter Allen bolts + floating rotors + valve stems
  - Wiring : Braided upper stem cables, coiled front cable harness, rear hub cable loop, hydraulic hose clamps
  - Hardware: Exposed Allen/hex bolts on deck plates, clamps, swingarm pivots, axle locknuts, fender stays & rotors

Exported articulated glTF nodes (game axes: +X right, +Y up, -Z forward, +Z back):
  - `ChassisSprung` : Chamfered deck, cooling fins, front/rear corner accents, bolt plates, goose-neck, kicktail, `TaillightBody`
  - `SteerSprung`   : Folding collar (`PlayerPaint`), raked stem, cables, gull-wing bar, grips, UV-mapped `SpeedoDial`, finned headlight, forged `FrontUpperFork`
  - `FrontShock`    : Front coil spring & damper piston separating crown from lower suspension
  - `FrontSwingarm` : Image-1 leading front swingarm (`PlayerPaint` + machined recess + reflector), front ducktail + mud flap, caliper
  - `RearShock`     : Separate central vertical rear monoshock assembly (`RearMonoshock`) pinned at top mount (0, 0.325, 0.365)
  - `RearSwingarm`  : Image-2 sculpted rear swingarm (`PlayerPaint` + machined slot + central monoshock cross-bridge), bolted mudguard stay & `RearMudguard`
  - `FrontWheel`    : `(0, 0.166, -0.635)` UV-treaded tire, hub motor, 10 perimeter bolts, axle nut, valve stem, floating rotor
  - `RearWheel`     : `(0, 0.166, +0.650)` UV-treaded tire, hub motor, 10 perimeter bolts, axle nut, valve stem, floating rotor
"""

import bpy
import bmesh
from math import sin, cos, pi, atan2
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
        'PlayerPaint': ensure_mat('PlayerPaint', (0.28, 0.72, 0.44), roughness=0.28, metallic=0.42),
        'CarbonFrame': ensure_mat('CarbonFrame', (0.042, 0.046, 0.056), roughness=0.38, metallic=0.40),
        'AlloyMetal': ensure_mat('AlloyMetal', (0.72, 0.76, 0.81), roughness=0.20, metallic=0.90),
        'TireRubber': ensure_mat('TireRubber', (0.025, 0.028, 0.036), roughness=0.84, metallic=0.02),
        'HeadGlass': ensure_mat('HeadGlass', (0.86, 0.92, 1.0), roughness=0.08, metallic=0.1, emission=(0.86, 0.92, 1.0), emission_strength=0.4),
        'SpeedoDial': ensure_mat('SpeedoDial', (0.03, 0.08, 0.14), roughness=0.12, metallic=0.15, emission=(0.15, 0.65, 0.55), emission_strength=0.8),
        'BrakeTailRed': ensure_mat('BrakeTailRed', (0.72, 0.03, 0.03), roughness=0.18, metallic=0.12, emission=(0.78, 0.02, 0.02), emission_strength=0.9),
        'AccentWhite': ensure_mat('AccentWhite', (0.86, 0.88, 0.91), roughness=0.26, metallic=0.25),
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


def add_bevel(obj, width=0.0035, segments=2):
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


def make_oct_plate(name, w, h, length, ch_x, ch_z, center_g, mat, col, bevel=0.005):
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
    length = max(1e-6, d.length)
    mid = (a + b) * 0.5
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=cap, cap_tris=False, segments=segs, radius1=r0, radius2=r1, depth=length)
    q = d.normalized().to_track_quat('Z', 'Y').to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=Matrix.Translation(mid) @ q, verts=bm.verts)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return new_mesh_obj(name, bm, mat, col)


def make_hex_bolt(name, p_base_g, dir_g, head_r, head_len, mat, col):
    """6-sided flanged Allen bolt protruding cleanly along dir_g."""
    a = G(*p_base_g)
    d = (G(*dir_g)).normalized()
    b = a + d * head_len
    mid = (a + b) * 0.5
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=6, radius1=head_r, radius2=head_r * 0.92, depth=head_len)
    q = d.to_track_quat('Z', 'Y').to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=Matrix.Translation(mid) @ q, verts=bm.verts)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return new_mesh_obj(name, bm, mat, col)


def make_curve_tube(name, pts_g, radius, mat, col, ring_segs=10, bevel_res=2, flat_x=1.0, flat_y=1.0):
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


def make_coil_spring(name, p0_g, p1_g, coil_r=0.024, wire_r=0.006, turns=6, mat=None, col=None):
    a = Vector(p0_g)
    b = Vector(p1_g)
    axis = b - a
    length = axis.length
    u = axis.normalized()
    perp1 = Vector((1, 0, 0)) if abs(u.x) < 0.8 else Vector((0, 1, 0))
    n1 = u.cross(perp1).normalized()
    n2 = u.cross(n1).normalized()
    pts_g = []
    samples = turns * 12
    for i in range(samples + 1):
        t = i / samples
        ang = t * turns * 2 * pi
        pt = a + u * (t * length) + n1 * (cos(ang) * coil_r) + n2 * (sin(ang) * coil_r)
        pts_g.append((pt.x, pt.y, pt.z))
    return make_curve_tube(name, pts_g, wire_r, mat, col, ring_segs=8, bevel_res=1)


def make_coiled_wire_along(name, pts_g, coil_r=0.011, wire_r=0.0032, turns=14, mat=None, col=None):
    """Spiral corrugated protective loom/cable sleeve matching Image 1's iconic coiled front cable."""
    vecs = [Vector(p) for p in pts_g]
    sub = []
    # Uniformly interpolate centerline
    segs = 80
    for i in range(segs + 1):
        t = (i / segs) * (len(vecs) - 1)
        idx = min(len(vecs) - 2, int(t))
        u = t - idx
        p = vecs[idx].lerp(vecs[idx + 1], u)
        sub.append(p)
    coiled_pts = []
    for i, p in enumerate(sub):
        tan = (sub[min(len(sub) - 1, i + 1)] - sub[max(0, i - 1)]).normalized()
        up = Vector((1, 0, 0)) if abs(tan.x) < 0.8 else Vector((0, 0, 1))
        n1 = up.cross(tan).normalized()
        n2 = tan.cross(n1).normalized()
        ang = (i / segs) * turns * 2 * pi
        cp = p + n1 * (cos(ang) * coil_r) + n2 * (sin(ang) * coil_r)
        coiled_pts.append((cp.x, cp.y, cp.z))
    return make_curve_tube(name, coiled_pts, wire_r, mat, col, ring_segs=6, bevel_res=1)


def make_sculpted_arm(name, x_center, thickness, upper_yz, axle_yz, r_upper, r_axle, mat, col, groove_mat, bolt_mat, outer_reflector=None, lug_on_top=False):
    """Sculpted chamfered swingarm matching Image 1 (front leading) & Image 2 (rear) with recessed groove & exposed chrome pivot/axle bolts."""
    bm = bmesh.new()
    uy, uz = upper_yz
    ay, az = axle_yz
    p_u = Vector((uz, uy))
    p_a = Vector((az, ay))
    dv = p_a - p_u
    dir2 = dv.normalized()
    nrm2 = Vector((-dir2.y, dir2.x))

    pts = []
    n_arc = 12
    for i in range(n_arc + 1):
        a = pi * 0.50 + pi * (i / n_arc)
        pts.append(p_u + dir2 * (cos(a) * r_upper) + nrm2 * (sin(a) * r_upper))
    for t_side in (0.22, 0.48, 0.75):
        r_s = r_upper + (r_axle - r_upper) * t_side
        pts.append(p_u.lerp(p_a, t_side) - nrm2 * r_s)
    for i in range(n_arc + 1):
        a = -pi * 0.50 + pi * (i / n_arc)
        pts.append(p_a + dir2 * (cos(a) * r_axle) + nrm2 * (sin(a) * r_axle))
    for t_side in (0.75, 0.48, 0.22):
        r_s = r_upper + (r_axle - r_upper) * t_side
        pts.append(p_u.lerp(p_a, t_side) + nrm2 * r_s)

    ht = thickness * 0.5
    bevel_d = 0.0042
    bevel_in = 0.90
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
    side_sign = 1 if x_center > 0 else -1
    ox = x_center + side_sign * (ht + bevel_d + 0.001)

    # Recessed machined groove / reflector insert matching Image 1 white bar or Image 2 milled slot
    g_p0 = p_u.lerp(p_a, 0.28)
    g_p1 = p_u.lerp(p_a, 0.78)
    parts.append(make_cyl_pts(
        f'{name}_MilledChannel',
        (ox - side_sign * 0.002, g_p0.y, g_p0.x),
        (ox - side_sign * 0.002, g_p1.y, g_p1.x),
        r_axle * 0.36,
        r_axle * 0.32,
        groove_mat,
        col,
        12,
    ))
    if outer_reflector is not None:
        r_p0 = p_u.lerp(p_a, 0.34)
        r_p1 = p_u.lerp(p_a, 0.70)
        parts.append(make_cyl_pts(
            f'{name}_SideReflector',
            (ox, r_p0.y, r_p0.x),
            (ox, r_p1.y, r_p1.x),
            0.009,
            0.0085,
            outer_reflector,
            col,
            10,
        ))
        parts.append(make_cyl_pts(
            f'{name}_DotInsert',
            (ox, p_u.lerp(p_a, 0.22).y, p_u.lerp(p_a, 0.22).x),
            (ox + side_sign * 0.002, p_u.lerp(p_a, 0.22).y, p_u.lerp(p_a, 0.22).x),
            0.011,
            0.011,
            outer_reflector,
            col,
            12,
        ))

    # Gleaming exposed chrome pivot bolt + hex nut (Image 2 style)
    parts.append(make_cyl_pts(f'{name}_PivotWasher', (x_center - side_sign * (ht + 0.003), uy, uz), (ox + side_sign * 0.004, uy, uz), 0.018, 0.016, bolt_mat, col, 16))
    parts.append(make_hex_bolt(f'{name}_PivotHex', (ox + side_sign * 0.003, uy, uz), (side_sign, 0, 0), 0.012, 0.012, bolt_mat, col))

    # Dual eyehole lug tab above rear swingarm ahead of tire (exact Image 2 detail!)
    if lug_on_top:
        lp = p_u.lerp(p_a, 0.56) + nrm2 * (r_upper * 0.76)
        parts.append(make_box(f'{name}_WireLug', (0.012, 0.018, 0.044), (x_center, lp.y + 0.008, lp.x), mat, col, bevel=0.002))
        for lz in (-0.011, 0.011):
            parts.append(make_cyl_pts(f'{name}_LugBolt_{lz}', (x_center - 0.008, lp.y + 0.009, lp.x + lz), (x_center + 0.008, lp.y + 0.009, lp.x + lz), 0.0032, 0.0032, bolt_mat, col, 8))

    return parts


def make_arch_fender(name, axle_g, inner_r, outer_r, width, ang0, ang1, segs, mat, col):
    cx, cy, cz = axle_g
    bm = bmesh.new()
    m = segs + 1
    out_pts, in_pts = [], []
    for i in range(m):
        a = ang0 + (ang1 - ang0) * (i / segs)
        out_pts.append((cy + cos(a) * outer_r, cz + sin(a) * outer_r))
        in_pts.append((cy + cos(a) * inner_r, cz + sin(a) * inner_r))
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
    bm = bmesh.new()
    segs = 32
    ctr = bm.verts.new((0, 0, 0))
    ring = [bm.verts.new((cos((s / segs) * 2 * pi) * radius, sin((s / segs) * 2 * pi) * radius, 0)) for s in range(segs)]
    for s in range(segs):
        bm.faces.new((ctr, ring[s], ring[(s + 1) % segs]))
    uv_layer = add_uv_layer(bm)
    for face in bm.faces:
        for loop in face.loops:
            vx, vy, _ = loop.vert.co
            loop[uv_layer].uv = (0.5 + vx / (2 * radius), 0.5 + vy / (2 * radius))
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
    """Image 1 & 2 detailed wheel: deep UV-treaded pneumatic tire, black split hub motor, 10 perimeter Allen bolts, chrome locknut, valve & vented rotor."""
    parts = []

    # 1. Deep rounded tubeless pneumatic tire with cylindrical UVs [u = theta*6, v = profile 0..1]
    bm = bmesh.new()
    r_mid, r_rad, w_half, prof_segs, rev_segs = 0.114, 0.052, 0.059, 18, 36
    rings = []
    for k in range(rev_segs + 1):
        theta = (k / rev_segs) * 2 * pi
        ring = []
        for s in range(prof_segs + 1):
            t = -pi * 0.64 + (pi * 1.28 * s) / prof_segs
            r = r_mid + cos(t) * r_rad
            wx = sin(t) * w_half
            if abs(s - prof_segs * 0.5) < 1.1:
                r -= 0.0018
            ring.append(bm.verts.new(G(wx, cos(theta) * r, sin(theta) * r)))
        rings.append(ring)
    uv_layer = add_uv_layer(bm)
    for k in range(rev_segs):
        u0, u1 = (k / rev_segs) * 6.0, ((k + 1) / rev_segs) * 6.0
        for s in range(prof_segs):
            v0, v1 = s / prof_segs, (s + 1) / prof_segs
            f = bm.faces.new((rings[k][s], rings[k + 1][s], rings[k + 1][s + 1], rings[k][s + 1]))
            for loop, uv in zip(f.loops, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]):
                loop[uv_layer].uv = uv
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    parts.append(new_mesh_obj(prefix + '_Tire', bm, mats['TireRubber'], col))

    # 2. Split aluminum rim flange (shiny outer rim bead like Image 1!) + dark recessed hub motor drum
    bm_hub = bmesh.new()
    bmesh.ops.create_cone(bm_hub, cap_ends=True, cap_tris=False, segments=36, radius1=0.095, radius2=0.095, depth=0.090)
    bmesh.ops.rotate(bm_hub, cent=(0, 0, 0), matrix=Matrix.Rotation(pi * 0.5, 3, 'Y'), verts=bm_hub.verts)
    hub = new_mesh_obj(prefix + '_HubMotor', bm_hub, mats['CarbonFrame'], col)
    add_bevel(hub, 0.004, 2)
    parts.append(hub)

    for side in (-1, 1):
        # Machined shiny silver outer rim lip ring + inner dark hub cover
        parts.append(make_cyl_pts(f'{prefix}_RimLip{side}', (side * 0.044, 0, 0), (side * 0.049, 0, 0), 0.106, 0.097, mats['AlloyMetal'], col, 36))
        parts.append(make_cyl_pts(f'{prefix}_HubDish{side}', (side * 0.047, 0, 0), (side * 0.052, 0, 0), 0.088, 0.084, mats['CarbonFrame'], col, 32))
        # Exposed chrome axle collar & locknut protruding outside swingarm outer face (exact Image 1 & 2 look!)
        parts.append(make_cyl_pts(f'{prefix}_AxleCollar{side}', (side * 0.052, 0, 0), (side * 0.106, 0, 0), 0.021, 0.019, mats['AlloyMetal'], col, 16))
        parts.append(make_hex_bolt(f'{prefix}_AxleNut{side}', (side * 0.106, 0, 0), (side, 0, 0), 0.0165, 0.014, mats['AlloyMetal'], col))
        parts.append(make_cyl_pts(f'{prefix}_AxleCap{side}', (side * 0.119, 0, 0), (side * 0.123, 0, 0), 0.011, 0.008, mats['AlloyMetal'], col, 14))
        # 10 exposed chrome hub perimeter Allen bolts + 6 inner rotor cover bolts
        for b in range(10):
            ba = (b / 10) * 2 * pi
            by, bz = cos(ba) * 0.080, sin(ba) * 0.080
            parts.append(make_hex_bolt(f'{prefix}_HubBolt{side}_{b}', (side * 0.051, by, bz), (side, 0, 0), 0.0042, 0.0055, mats['AlloyMetal'], col))
        for b in range(6):
            ba = (b / 6) * 2 * pi + 0.3
            by, bz = cos(ba) * 0.044, sin(ba) * 0.044
            parts.append(make_hex_bolt(f'{prefix}_InnerBolt{side}_{b}', (side * 0.051, by, bz), (side, 0, 0), 0.0036, 0.0045, mats['AlloyMetal'], col))
    parts.append(make_cyl_pts(prefix + '_ValveStem', (0.036, 0.088, 0.0), (0.046, 0.112, 0.004), 0.0036, 0.0030, mats['AlloyMetal'], col, 8))

    # 3. Left stainless floating brake rotor with dark spider carrier & 6 rivets
    parts.append(make_cyl_pts(prefix + '_BrakeDiscOuter', (-0.059, 0, 0), (-0.063, 0, 0), 0.078, 0.078, mats['AlloyMetal'], col, 32))
    parts.append(make_cyl_pts(prefix + '_BrakeSpider', (-0.058, 0, 0), (-0.064, 0, 0), 0.054, 0.054, mats['CarbonFrame'], col, 18))
    for k in range(6):
        ra = (k / 6) * 2 * pi
        ry, rz = cos(ra) * 0.046, sin(ra) * 0.046
        parts.append(make_hex_bolt(f'{prefix}_RotorRivet_{k}', (-0.063, ry, rz), (-1, 0, 0), 0.0042, 0.0045, mats['AlloyMetal'], col))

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

    # Reference coordinates:
    # steerZ = -0.485, frontAxleZ = -0.635 (r=0.166 -> back=-0.469), rearAxleZ = +0.650 (r=0.166 -> front=+0.484)
    steer_pivot = (0, 0, -0.485)
    front_axle = (0, 0.166, -0.635)
    rear_axle = (0, 0.166, 0.650)
    rear_pivot_arm = (0.215, 0.270)  # Rear swingarm forward pivot cleanly tucked under rear deck ear
    rear_shock_top = (0, 0.342, 0.372)  # Top mount attached cleanly under elevated kicktail ceiling!
    rear_shock_bot = (0, 0.198, 0.392)  # Lower cross-bridge mount on RearSwingarm!

    # === 1. CHASSIS SPRUNG (Deck, cooling fins, corner accents, bolts, goose-neck, kicktail & BODY-MOUNTED wraparound taillight) ===
    chassis = []
    # Main octagonal deck battery box (z: -0.30 .. +0.265, leaving full rear arch clear of RearSwingArm)
    chassis.append(make_oct_plate('DeckMain', 0.276, 0.062, 0.565, 0.044, 0.052, (0, 0.180, -0.017), mats['CarbonFrame'], col, bevel=0.007))
    chassis.append(make_oct_plate('DeckTopPad', 0.242, 0.010, 0.525, 0.036, 0.044, (0, 0.216, -0.017), mats['TireRubber'], col, bevel=0.004))

    # Image 1 front deck cooling-fin shroud & silver hex-bolted inspection plate + PlayerPaint corner chamfer trim!
    for sx in (-1, 1):
        chassis.append(make_box(f'SideRailUp{sx}', (0.014, 0.015, 0.470), (sx * 0.135, 0.204, -0.017), mats['CarbonFrame'], col, bevel=0.003))
        chassis.append(make_box(f'SideRailLo{sx}', (0.014, 0.015, 0.470), (sx * 0.135, 0.156, -0.017), mats['CarbonFrame'], col, bevel=0.003))
        # Front metallic bolted side inspection box + extruded radiator fins (matches Image 1 front-right deck detail!)
        chassis.append(make_box(f'DeckFrontPanel{sx}', (0.016, 0.048, 0.088), (sx * 0.132, 0.172, -0.220), mats['AlloyMetal'], col, bevel=0.003))
        for pbz in (-0.246, -0.194):
            chassis.append(make_hex_bolt(f'PanelBolt{sx}_{pbz}', (sx * 0.140, 0.172, pbz), (sx, 0, 0), 0.0045, 0.004, mats['AlloyMetal'], col))
        for fy in (0.154, 0.165, 0.176, 0.187):
            chassis.append(make_box(f'CoolingFin{sx}_{fy}', (0.012, 0.005, 0.115), (sx * 0.134, fy, -0.105), mats['CarbonFrame'], col, bevel=0.001))
        # Player-colored front & rear deck chamfered V-bezel accents
        chassis.append(make_box(f'FrontCornerAccent{sx}', (0.016, 0.020, 0.045), (sx * 0.133, 0.203, -0.258), mats['PlayerPaint'], col, bevel=0.003, rot_euler=(0.35, 0, 0)))
        chassis.append(make_box(f'RearCornerAccent{sx}', (0.016, 0.020, 0.040), (sx * 0.133, 0.203, 0.222), mats['PlayerPaint'], col, bevel=0.003, rot_euler=(-0.35, 0, 0)))
        for bz in (-0.275, -0.02, 0.215):
            chassis.append(make_hex_bolt(f'DeckBolt{sx}_{bz}', (sx * 0.141, 0.204, bz), (sx, 0, 0), 0.005, 0.005, mats['AlloyMetal'], col))

    # Tucked side kickstand cleanly under left deck
    chassis.append(make_cyl_pts('KickstandArm', (-0.112, 0.138, 0.020), (-0.128, 0.128, 0.205), 0.0075, 0.006, mats['CarbonFrame'], col, 10))
    chassis.append(make_cyl_pts('KickstandFoot', (-0.126, 0.127, 0.195), (-0.136, 0.122, 0.228), 0.0115, 0.0115, mats['TireRubber'], col, 10))

    # Heavy Dualtron-style twin forged goose-neck arms with milled pocket recesses (Image 1 upper right neck!)
    for sx in (-1, 1):
        chassis.append(make_curve_tube(
            f'GooseNeckBeam{sx}',
            [
                (sx * 0.056, 0.195, -0.280),
                (sx * 0.054, 0.278, -0.352),
                (sx * 0.048, 0.365, -0.432),
                (sx * 0.042, 0.422, -0.482),
            ],
            0.024,
            mats['CarbonFrame'],
            col,
            flat_x=0.68,
            flat_y=1.22,
        ))
        chassis.append(make_curve_tube(
            f'GooseNeckBrace{sx}',
            [
                (sx * 0.050, 0.160, -0.295),
                (sx * 0.048, 0.252, -0.388),
                (sx * 0.040, 0.335, -0.468),
            ],
            0.015,
            mats['CarbonFrame'],
            col,
            flat_x=0.75,
            flat_y=1.15,
        ))
        for gb_z, gb_y in ((-0.285, 0.205), (-0.435, 0.375)):
            chassis.append(make_hex_bolt(f'NeckBolt{sx}_{gb_z}', (sx * 0.068, gb_y, gb_z), (sx, 0, 0), 0.0055, 0.005, mats['AlloyMetal'], col))

    # Forged headtube triple-clamp bearing housing
    chassis.append(make_cyl_pts('HeadtubeBlock', (0, 0.335, -0.494), (0, 0.440, -0.478), 0.040, 0.039, mats['CarbonFrame'], col, 22))
    chassis.append(make_box('DeckFrontBridge', (0.16, 0.058, 0.064), (0, 0.184, -0.298), mats['CarbonFrame'], col, bevel=0.008))

    # Elevated swept rear kicktail arch (high roof y=0.380 giving ample bay for monoshock + body taillight cleanly ABOVE swingarm & wheel!)
    bm_kt = bmesh.new()
    kt_prof = [
        (0.214, 0.215),
        (0.236, 0.228),
        (0.352, 0.355),
        (0.382, 0.435),
        (0.366, 0.448),
        (0.338, 0.415),
        (0.320, 0.335),
        (0.222, 0.265),
    ]
    vl_kt, vr_kt = [], []
    for py, pz in kt_prof:
        tk = max(0.0, min(1.0, (pz - 0.215) / (0.448 - 0.215)))
        hw = 0.130 + (0.094 - 0.130) * tk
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
    chassis.append(make_box('KicktailPad', (0.162, 0.008, 0.165), (0, 0.308, 0.332), mats['TireRubber'], col, bevel=0.003, rot_euler=(0.62, 0, 0)))

    # BODY-ATTACHED recessed red LED taillight flush along kicktail underside lip (exact Image 2 position above monoshock!)
    chassis.append(make_box('TaillightRearBar', (0.172, 0.022, 0.026), (0, 0.354, 0.434), mats['BrakeTailRed'], col, bevel=0.004, rot_euler=(0.25, 0, 0)))
    for sx in (-1, 1):
        chassis.append(make_cyl_pts(
            f'TaillightSideStrip{sx}',
            (sx * 0.106, 0.275, 0.295),
            (sx * 0.084, 0.354, 0.434),
            0.009,
            0.011,
            mats['BrakeTailRed'],
            col,
            12,
        ))
        chassis.append(make_hex_bolt(f'KicktailBolt{sx}', (sx * 0.082, 0.368, 0.382), (0, 1, 0), 0.0055, 0.004, mats['AlloyMetal'], col))
        # Pivot boss ears at z=0.270 tucked inside rear swingarm forks
        chassis.append(make_box(f'RearSwingEar{sx}', (0.020, 0.036, 0.048), (sx * 0.064, 0.205, 0.270), mats['CarbonFrame'], col, bevel=0.004))

    # Central monoshock top clevis mount tucked cleanly under kicktail ceiling + rear frame wire
    chassis.append(make_box('MonoshockTopClevis', (0.058, 0.028, 0.052), rear_shock_top, mats['CarbonFrame'], col, bevel=0.004))
    chassis.append(make_curve_tube(
        'DeckRearWireLoop',
        [
            (-0.072, 0.165, 0.215),
            (-0.080, 0.132, 0.285),
            (-0.074, 0.155, 0.365),
            (-0.068, 0.205, 0.475),
        ],
        0.0042,
        mats['TireRubber'],
        col,
    ))

    chassis_obj = join_group('ChassisSprung', chassis, (0, 0, 0))

    # === 2. STEER SPRUNG (Forged Image-1 curved front fork, coiled wire harness, stem, bolts, UV SpeedoDial, headlight) ===
    steer = []
    # Dualtron-style anodized collar clamp + QR latch + triple-clamp bolts
    steer.append(make_cyl_pts('FoldingCollarPaint', (0, 0.436, -0.478), (0, 0.486, -0.472), 0.036, 0.034, mats['PlayerPaint'], col, 22))
    steer.append(make_box('FoldingLatchPaint', (0.030, 0.044, 0.036), (0.014, 0.460, -0.512), mats['PlayerPaint'], col, bevel=0.005))
    steer.append(make_hex_bolt('FoldingCollarBolt', (-0.018, 0.460, -0.512), (-1, 0, 0), 0.007, 0.054, mats['AlloyMetal'], col))

    # Sleek tapered steering stem + upper clamp + bolts
    steer.append(make_cyl_pts('StemBaseSleeve', (0, 0.484, -0.472), (0, 0.540, -0.466), 0.029, 0.027, mats['CarbonFrame'], col, 18))
    steer.append(make_cyl_pts('StemPole', (0, 0.530, -0.467), (0, 1.215, -0.392), 0.0225, 0.0205, mats['CarbonFrame'], col, 20))
    steer.append(make_cyl_pts('StemTopRingPaint', (0, 1.186, -0.395), (0, 1.203, -0.393), 0.024, 0.024, mats['PlayerPaint'], col, 18))
    steer.append(make_box('BarClamp', (0.068, 0.044, 0.052), (0, 1.225, -0.392), mats['CarbonFrame'], col, bevel=0.006))
    for cx in (-0.020, 0.020):
        for cz in (-0.408, -0.376):
            steer.append(make_hex_bolt(f'BarClampBolt_{cx}_{cz}', (cx, 1.246, cz), (0, 1, 0), 0.0042, 0.0035, mats['AlloyMetal'], col))

    # Lower headtube triple crown + Image-1 sweeping forged vertical/curved CNC fork blades down to front pivot (y=0.278, z=-0.445)
    steer.append(make_box('ForkSteerCrown', (0.194, 0.036, 0.088), (0, 0.405, -0.488), mats['CarbonFrame'], col, bevel=0.006))
    for sx in (-1, 1):
        # Swept Dualtron-style upper suspension fork blade (curves down & back from crown to front arm pivot!)
        steer.append(make_curve_tube(
            f'FrontUpperFork{sx}',
            [
                (sx * 0.082, 0.405, -0.492),
                (sx * 0.084, 0.355, -0.468),
                (sx * 0.086, 0.312, -0.452),
                (sx * 0.088, 0.278, -0.445),
            ],
            0.022,
            mats['CarbonFrame'],
            col,
            flat_x=0.62,
            flat_y=1.18,
        ))
        steer.append(make_hex_bolt(f'ForkCrownBolt{sx}', (sx * 0.092, 0.405, -0.492), (sx, 0, 0), 0.006, 0.005, mats['AlloyMetal'], col))
        # Iconic Image 1 upper spiral-wrapped wire harness routed clearly BEHIND the stem pole (z=-0.415)
        steer.append(make_coiled_wire_along(
            f'UpperCableSpiral{sx}',
            [(sx * 0.018, 0.575, -0.412), (sx * 0.018, 0.490, -0.420), (sx * 0.012, 0.422, -0.440)],
            coil_r=0.0085,
            wire_r=0.0026,
            turns=9,
            mat=mats['TireRubber'],
            col=col,
        ))
    # Front coiled cable drop inside Image 1 fork arch (iconic corrugated cable running behind headlight down toward fender/axle!)
    steer.append(make_coiled_wire_along(
        'FrontCoilHarness',
        [(0.010, 0.388, -0.505), (0.014, 0.335, -0.538), (0.018, 0.272, -0.558)],
        coil_r=0.0085,
        wire_r=0.0028,
        turns=13,
        mat=mats['TireRubber'],
        col=col,
    ))
    steer.append(make_curve_tube(
        'FrontCoreWire',
        [(0.010, 0.390, -0.504), (0.014, 0.335, -0.538), (0.018, 0.265, -0.562), (0.048, 0.215, -0.595)],
        0.0038,
        mats['TireRubber'],
        col,
    ))

    # Gull-wing handlebar, contoured grips, brake levers, cable clips & switch/throttle wiring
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
            [(sx * 0.172, 1.217, -0.405), (sx * 0.212, 1.214, -0.432), (sx * 0.268, 1.213, -0.420)],
            0.0055,
            mats['CarbonFrame'],
            col,
        ))
        steer.append(make_curve_tube(
            f'BrakeCable{sx}',
            [(sx * 0.168, 1.217, -0.415), (sx * 0.110, 1.135, -0.455), (sx * 0.024, 1.030, -0.418), (sx * 0.010, 0.945, -0.418)],
            0.0044,
            mats['TireRubber'],
            col,
        ))
        # Throttle / Switch secondary harness wiring joining into main grommet
        steer.append(make_curve_tube(
            f'AuxWire{sx}',
            [(sx * 0.155, 1.212, -0.398), (sx * 0.095, 1.120, -0.438), (sx * 0.016, 0.990, -0.414)],
            0.0032,
            mats['TireRubber'],
            col,
        ))
    # Stem wire guide clamp bands halfway down stem
    for cy, cz in ((0.96, -0.418), (0.64, -0.452)):
        steer.append(make_cyl_pts(f'WireClipRing_{cy}', (0, cy, cz), (0, cy + 0.016, cz + 0.002), 0.024, 0.024, mats['TireRubber'], col, 16))
        steer.append(make_hex_bolt(f'WireClipBolt_{cy}', (0, cy + 0.008, cz + 0.024), (0, 0, 1), 0.0035, 0.004, mats['AlloyMetal'], col))

    steer.append(make_curve_tube(
        'FrontHydraulicLine',
        [(-0.016, 0.645, -0.452), (-0.030, 0.460, -0.485), (-0.056, 0.340, -0.528), (-0.062, 0.230, -0.575)],
        0.0040,
        mats['TireRubber'],
        col,
    ))

    # Left switch box + UV-mapped right handlebar digital speedometer bezel
    steer.append(make_box('LeftSwitchBox', (0.036, 0.032, 0.038), (-0.175, 1.227, -0.392), mats['CarbonFrame'], col, bevel=0.004))
    steer.append(make_cyl_pts('SpeedoHousing', (0.128, 1.242, -0.406), (0.128, 1.268, -0.382), 0.032, 0.032, mats['CarbonFrame'], col, 24))
    steer.append(make_cyl_pts('SpeedoRimBezel', (0.128, 1.266, -0.384), (0.128, 1.270, -0.380), 0.0325, 0.030, mats['AlloyMetal'], col, 24))
    steer.append(make_uv_speedo_dial('SpeedoDial', (0.128, 1.242, -0.406), (0.128, 1.2705, -0.3795), 0.0272, mats['SpeedoDial'], col))
    steer.append(make_box('RightThrottleTrigger', (0.016, 0.026, 0.028), (0.156, 1.216, -0.390), mats['CarbonFrame'], col, bevel=0.003))

    # Lower-headtube U-bracket + CNC finned round projector headlight
    steer.append(make_box('HeadBracket', (0.042, 0.022, 0.088), (0, 0.395, -0.530), mats['CarbonFrame'], col, bevel=0.004))
    steer.append(make_cyl_pts('HeadHousingRear', (0, 0.402, -0.540), (0, 0.402, -0.594), 0.034, 0.034, mats['CarbonFrame'], col, 22))
    steer.append(make_cyl_pts('HeadFinRing1', (0, 0.402, -0.552), (0, 0.402, -0.558), 0.036, 0.036, mats['CarbonFrame'], col, 22))
    steer.append(make_cyl_pts('HeadFinRing2', (0, 0.402, -0.568), (0, 0.402, -0.574), 0.036, 0.036, mats['CarbonFrame'], col, 22))
    steer.append(make_cyl_pts('HeadBezel', (0, 0.402, -0.592), (0, 0.402, -0.602), 0.033, 0.030, mats['AlloyMetal'], col, 22))
    steer.append(make_cyl_pts('HeadLensMesh', (0, 0.402, -0.599), (0, 0.402, -0.605), 0.0265, 0.0235, mats['HeadGlass'], col, 20))

    steer_sprung_obj = join_group('SteerSprung', steer, steer_pivot)

    # === 3. FRONT SWINGARM (Image 1 leading suspension arms, horizontal ducktail + vertical mud flap, bolts, caliper) ===
    front_susp = []
    for sx in (-1, 1):
        front_susp.extend(make_sculpted_arm(
            f'FrontLeadingArm{sx}',
            sx * 0.092,
            0.028,
            (0.278, -0.445),
            (0.166, -0.635),
            0.036,
            0.028,
            mats['PlayerPaint'],
            col,
            mats['CarbonFrame'],
            mats['AlloyMetal'],
            outer_reflector=mats['AccentWhite'],
            lug_on_top=False,
        ))
    # Image 1 sharp horizontal front ducktail mudguard ABOVE tire + vertical lower spray flap BEHIND tire!
    front_susp.append(make_box('FrontDucktailGuard', (0.126, 0.014, 0.215), (0, 0.342, -0.628), mats['CarbonFrame'], col, bevel=0.004, rot_euler=(0.06, 0, 0)))
    front_susp.append(make_box('FrontRearSplashFlap', (0.116, 0.165, 0.014), (0, 0.195, -0.442), mats['TireRubber'], col, bevel=0.003, rot_euler=(-0.18, 0, 0)))
    front_susp.append(make_box('FrontCaliper', (0.024, 0.044, 0.036), (-0.062, 0.220, -0.578), mats['CarbonFrame'], col, bevel=0.004))
    for cbz in (-0.562, -0.594):
        front_susp.append(make_hex_bolt(f'FrontCaliperBolt_{cbz}', (-0.074, 0.220, cbz), (-1, 0, 0), 0.0038, 0.004, mats['AlloyMetal'], col))

    front_susp_obj = join_group('FrontSwingarm', front_susp, steer_pivot)

    # === 4. SEPARATE REAR MONOSHOCK (Image 2 thick central vertical coil + damper pinned cleanly at rear_shock_top) ===
    rear_shock = []
    rear_shock.append(make_cyl_pts('MonoshockBody', (0, 0.336, 0.372), (0, 0.214, 0.390), 0.021, 0.021, mats['CarbonFrame'], col, 18))
    rear_shock.append(make_cyl_pts('MonoshockShaft', (0, 0.224, 0.388), (0, 0.198, 0.392), 0.012, 0.012, mats['AlloyMetal'], col, 14))
    rear_shock.append(make_cyl_pts('MonoshockPerchTop', (0, 0.338, 0.372), (0, 0.324, 0.374), 0.044, 0.044, mats['AlloyMetal'], col, 20))
    rear_shock.append(make_cyl_pts('MonoshockPerchBot', (0, 0.216, 0.389), (0, 0.206, 0.391), 0.042, 0.042, mats['CarbonFrame'], col, 20))
    rear_shock.append(make_coil_spring('MonoshockSpringCoil', (0, 0.326, 0.374), (0, 0.214, 0.390), coil_r=0.039, wire_r=0.0090, turns=6, mat=mats['CarbonFrame'], col=col))
    rear_shock.append(make_hex_bolt('MonoshockPinBolt', (-0.032, 0.342, 0.372), (-1, 0, 0), 0.0065, 0.064, mats['AlloyMetal'], col))

    rear_shock_obj = join_group('RearShock', rear_shock, rear_shock_top)

    # === 5. REAR SWINGARM + BOLTED STAY + HUGGER MUDGUARD (Image 2 separated swingarm & fender!) ===
    rear_susp = []
    for sx in (-1, 1):
        rear_susp.extend(make_sculpted_arm(
            f'RearSwingArm{sx}',
            sx * 0.092,
            0.030,
            rear_pivot_arm,
            (0.166, 0.650),
            0.038,
            0.032,
            mats['PlayerPaint'],
            col,
            mats['CarbonFrame'],
            mats['AlloyMetal'],
            outer_reflector=None,
            lug_on_top=True,
        ))
        # Wide anodized flat strap rear fender bracket connecting axle collar cleanly UP-BACK to mudguard bolts (Image 2!)
        rear_susp.append(make_curve_tube(
            f'RearFenderBracket{sx}',
            [(sx * 0.088, 0.166, 0.650), (sx * 0.078, 0.208, 0.720), (sx * 0.072, 0.244, 0.805)],
            0.028,
            mats['CarbonFrame'],
            col,
            flat_x=0.18,
            flat_y=1.05,
        ))
        for bx, by, bz in ((sx * 0.079, 0.242, 0.778), (sx * 0.079, 0.228, 0.800)):
            rear_susp.append(make_hex_bolt(f'FenderBolt{sx}_{bz}', (bx, by, bz), (sx, 0, 0), 0.0048, 0.0055, mats['AlloyMetal'], col))

    # Central monoshock bottom cross-bridge uniting left & right rear swingarms cleanly ahead of tire!
    rear_susp.append(make_box('RearShockCrossBridge', (0.175, 0.032, 0.056), rear_shock_bot, mats['CarbonFrame'], col, bevel=0.004))
    rear_susp.append(make_hex_bolt('RearShockBotBolt', (-0.032, 0.198, 0.392), (-1, 0, 0), 0.006, 0.064, mats['AlloyMetal'], col))

    # Curved solid rear mudguard (spakbor) cleanly wrapping rear tire (zero contact with kicktail/shock)
    rear_susp.append(make_arch_fender('RearMudguard', rear_axle, 0.184, 0.197, 0.130, -0.35, 1.56, 22, mats['CarbonFrame'], col))
    rear_susp.append(make_box('RearCaliper', (0.024, 0.044, 0.036), (-0.062, 0.220, 0.592), mats['CarbonFrame'], col, bevel=0.004))
    for cbz in (0.576, 0.608):
        rear_susp.append(make_hex_bolt(f'RearCaliperBolt_{cbz}', (-0.074, 0.220, cbz), (-1, 0, 0), 0.0038, 0.004, mats['AlloyMetal'], col))

    rear_susp_obj = join_group('RearSwingarm', rear_susp, (0, 0, 0.650))

    # === 6. FRONT & REAR WHEELS ===
    fw = build_rounded_wheel('FrontWheel', front_axle, mats, col)
    rw = build_rounded_wheel('RearWheel', rear_axle, mats, col)

    bpy.ops.wm.save_as_mainfile(filepath=str(BLEND_OUT))
    bpy.ops.object.select_all(action='DESELECT')
    export_objs = (chassis_obj, steer_sprung_obj, front_susp_obj, rear_shock_obj, rear_susp_obj, fw, rw)
    for o in export_objs:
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
    tris = sum(len(o.data.polygons) for o in export_objs)
    print(f'Exported Dualtron/Monoshock scooter to {GLB_OUT} ({tris} polygons, {GLB_OUT.stat().st_size / 1024:.1f} KB)')


if __name__ == '__main__':
    build()
