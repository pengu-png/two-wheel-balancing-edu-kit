"""Bolt-on tip skids and a rigid-floor pitch-contact check."""

from math import cos, degrees, pi, radians, sin

import cadquery as cq

import generate as chassis

FLANGE_THICKNESS = 7.0
PAD_THICKNESS = 3.0
PAD_BOTTOM = -39.0
WHEEL_DIAMETER = 65.0
TIP_ANGLE = radians(40)
AXLE_Z = -chassis.bracket_design.SHAFT_Z
PAD_FORE_END = (WHEEL_DIAMETER / 2 + (PAD_BOTTOM - AXLE_Z) * cos(TIP_ANGLE)) / sin(TIP_ANGLE)


def skid():
    flange = chassis.block(34, 15, -FLANGE_THICKNESS, 0, y=33.5)
    arm = (
        cq.Workplane("YZ", origin=(-6, 0, 0))
        .polyline([(27, -6), (41, -6), (PAD_FORE_END + 2, -32),
                   (PAD_FORE_END, -36), (PAD_FORE_END - 9, -36), (PAD_FORE_END - 13, -32)])
        .close().extrude(12)
    )
    # Triangular gusset at the flange-to-arm joint for 40° tip-over impact strength.
    gusset = (
        cq.Workplane("YZ", origin=(-6, 0, 0))
        .polyline([(27, -FLANGE_THICKNESS), (27, -14), (31, -FLANGE_THICKNESS)])
        .close().extrude(12)
    )
    bores = chassis.bores([(x, chassis.SKID_BOLT_Y) for x in chassis.SKID_BOLT_OFFSETS],
                          4.5, -FLANGE_THICKNESS - 1, 1)
    return flange.union(arm).union(gusset).cut(bores).val()


def pad():
    return chassis.block(12, 9, PAD_BOTTOM, PAD_BOTTOM + PAD_THICKNESS,
                         y=PAD_FORE_END - 4.5).val()


def installed(part, x, side):
    if side < 0:
        part = part.mirror("XZ")
    return part.translate((x, 0, 0))


def add_to_assembly(assembly, chassis_carrier, pcb, obstacles):
    arms, pads = [], []
    washer_radius = 4.5
    for side, end in ((-1, "front"), (1, "rear")):
        for x, lateral in zip(chassis.SKID_X, ("left", "right")):
            name = f"{end}_{lateral}_skid"
            arm, sole = installed(skid(), x, side), installed(pad(), x, side)
            for obstacle in (chassis_carrier, pcb, *obstacles):
                chassis.checked_clearance(arm, obstacle, name)
                chassis.checked_clearance(sole, obstacle, f"{name} pad")
            chassis.checked_clearance(arm, sole, f"{name} pad seating")
            for offset in chassis.SKID_BOLT_OFFSETS:
                start = (x + offset, side * chassis.SKID_BOLT_Y)
                shank = chassis.bores([start], 4, -8, 8).val()
                chassis.checked_clearance(shank, arm, f"{name} bolt")
                chassis.checked_clearance(shank, chassis_carrier, f"{name} carrier hole")
                hardware = chassis.bores([start], 2 * washer_radius, 7, 13).val()
                chassis.checked_clearance(hardware, pcb, f"{name} washer and nut room")
                underside = chassis.bores([start], 2 * washer_radius, -11, -7).val()
                chassis.checked_clearance(underside, arm, f"{name} bolt head room")
            arms.append(arm)
            pads.append(sole)
            assembly.add(arm, name=name, color=cq.Color(0.21, 0.28, 0.37))
            assembly.add(sole, name=f"{name}_pad", color=cq.Color(0.95, 0.46, 0.18))
    return arms, pads


def verify_pitch_contact(arms, pads, protected, wheel_radius, axle_z):
    def points(shapes):
        return [(v.y, v.z - axle_z) for shape in shapes for v in shape.tessellate(0.12, 0.3)[0]]

    sole_points = points(pads)
    body_points = points([*arms, *protected])
    assert abs(wheel_radius - max(-z for _, z in sole_points) - 27.5) < 0.01
    for direction, end in ((-1, "front"), (1, "rear")):
        def reach(vertices, angle):
            s, c = sin(angle), cos(angle)
            return max(direction * y * s - z * c for y, z in vertices)

        low, high = 0, pi / 2
        assert reach(sole_points, low) < wheel_radius < reach(sole_points, high)
        for _ in range(24):
            mid = (low + high) / 2
            if reach(sole_points, mid) >= wheel_radius:
                high = mid
            else:
                low = mid
        assert abs(degrees(high - TIP_ANGLE)) < 0.01

        # Check the complete interval at <=0.25° spacing. Deduct a bound on
        # the maximum change between samples from the measured margin.
        samples = 128
        max_radius = max((y * y + z * z) ** 0.5 for y, z in body_points)
        error_bound = max_radius * high / (2 * samples) + 0.12
        margin = wheel_radius - max(reach(body_points, high * i / samples)
                                    for i in range(samples + 1))
        assert margin > error_bound, (end, margin, error_bound)
        print(f"{end} pad contacts at {degrees(high):.1f} deg; minimum non-wheel "
              f"clearance before contact is at least {margin - error_bound:.1f} mm.")


def export_parts():
    arm = skid()
    chassis.export_part("bolt-on-skid", arm, arm.rotate((0, 0, 0), (0, 1, 0), 180))
    sole = pad()
    chassis.export_part("skid-pad", sole, sole.translate((0, 0, -PAD_BOTTOM)))
