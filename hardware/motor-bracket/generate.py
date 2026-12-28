"""Regenerate the SPG30E-GR56 bracket and motor-fit models with CadQuery 2.8."""

from collections import Counter
from math import cos, radians, sin
from pathlib import Path
from struct import iter_unpack, unpack_from

import cadquery as cq

OUT = Path(__file__).resolve().parent
FACE = 6.0
BODY_Z = 27.0
SHAFT_Z = BODY_Z + 7.0
FOOT = 6.0
WIDTH = 56.0
DEPTH = 37.0
HEIGHT = 46.0
MOTOR_HOLE_DIAMETER = 3.4
BOSS_CLEARANCE_DIAMETER = 12.8
CHASSIS_SLOT_WIDTH = 4.5
CHASSIS_SLOT_LENGTH = 10.5
CHASSIS_SLOT_X = 23.0
CHASSIS_SLOT_Y = 28.0

# Cytron front view. Positions are read from the drawing's nine-hole pattern.
# The Ø31 pattern is centered on the gearbox, 7 mm below the output shaft.
HOLE_ANGLES = (0, 30, 60, 120, 150, 180, 240, 270, 300)
MOUNT_HOLES = tuple(
    (15.5 * cos(radians(angle)), BODY_Z + 15.5 * sin(radians(angle)))
    for angle in HOLE_ANGLES
)


def cylinder_y(diameter, length, x, y, z):
    return cq.Solid.makeCylinder(
        diameter / 2, length, cq.Vector(x, y, z), cq.Vector(0, 1, 0)
    )


def bracket():
    """As installed, +Y points into the robot and +Z points up."""
    foot = cq.Workplane("XY").box(WIDTH, DEPTH, FOOT).translate(
        (0, DEPTH / 2, FOOT / 2)
    )
    upright = cq.Workplane("XY").box(WIDTH, FACE, HEIGHT).translate(
        (0, FACE / 2, HEIGHT / 2)
    )
    part = foot.union(upright)

    # The ribs sit outside the 37 mm gearbox and leave the base slots exposed.
    for x in (-27.0, 22.0):
        rib = (
            cq.Workplane("YZ", origin=(x, 0, 0))
            .polyline([(5, 5), (20, 5), (5, 33)])
            .close()
            .extrude(5)
        )
        part = part.union(rib)

    # Full-width chamfered root along the inner foot-to-upright corner to resist
    # layer-line delamination when printed wheel-side down.
    root_chamfer = (
        cq.Workplane("YZ", origin=(-WIDTH / 2, 0, 0))
        .polyline([(FACE - 1, FOOT - 1), (FACE + 2.5, FOOT - 1), (FACE - 1, FOOT + 2.5)])
        .close()
        .extrude(WIDTH)
    )
    part = part.union(root_chamfer)

    part = part.cut(cylinder_y(BOSS_CLEARANCE_DIAMETER, FACE + 2, 0, -1, SHAFT_Z))
    for x, z in MOUNT_HOLES:
        part = part.cut(cylinder_y(MOTOR_HOLE_DIAMETER, FACE + 2, x, -1, z))

    slots = (
        cq.Workplane("XY", origin=(0, 0, -1))
        .pushPoints([(-CHASSIS_SLOT_X, CHASSIS_SLOT_Y), (CHASSIS_SLOT_X, CHASSIS_SLOT_Y)])
        .slot2D(CHASSIS_SLOT_LENGTH, CHASSIS_SLOT_WIDTH, 90)
        .extrude(FOOT + 2)
    )
    return part.cut(slots).val()


def motor_reference():
    """Exterior fit model. Holes are simplified, without modeled threads."""
    gearbox = cylinder_y(37, 24, 0, FACE, BODY_Z)
    for x, z in MOUNT_HOLES:
        gearbox = gearbox.cut(cylinder_y(2.5, 3.1, x, FACE - 0.1, z))

    motor_can = cylinder_y(35, 47, 0, FACE + 24, BODY_Z)
    boss = cylinder_y(12, 6, 0, FACE - 6, SHAFT_Z)
    shaft = cylinder_y(6, 15, 0, FACE - 21, SHAFT_Z)
    shaft_flat = cq.Solid.makeBox(2, 12, 8, cq.Vector(2.5, FACE - 21, SHAFT_Z - 4))
    shaft = shaft.cut(shaft_flat)
    return gearbox, motor_can, boss, shaft


def fit_screw(x, z):
    """Generic M3 × 8 head and shank envelope."""
    head = cylinder_y(5.5, 3, x, -3, z)
    shank = cylinder_y(3, 8, x, 0, z)
    return head.fuse(shank).clean()


def volume_of_overlap(part, other):
    return sum(solid.Volume() for solid in part.intersect(other).Solids())


def check_stl(file, solid):
    data = file.read_bytes()
    count, = unpack_from("<I", data, 80)
    assert len(data) == 84 + 50 * count
    edges = Counter()
    signed_volume = 0.0
    for triangle in iter_unpack("<12fH", data[84:]):
        a, b, c = (tuple(triangle[i:i + 3]) for i in (3, 6, 9))
        assert len({a, b, c}) == 3
        for u, v in ((a, b), (b, c), (c, a)):
            edges[u, v] += 1
        signed_volume += cq.Vector(*a).dot(cq.Vector(*b).cross(cq.Vector(*c))) / 6
    assert all(n == 1 and edges[v, u] == 1 for (u, v), n in edges.items())
    assert abs(signed_volume - solid.Volume()) < 0.001 * solid.Volume()
    return count


def main():
    mount = bracket()
    assert mount.isValid() and len(mount.Solids()) == 1
    motor_parts = motor_reference()
    assert all(part.isValid() and volume_of_overlap(mount, part) < 1e-6 for part in motor_parts)
    screws = [fit_screw(*MOUNT_HOLES[i]) for i in (0, 5)]
    assert all(volume_of_overlap(mount, screw) < 1e-6 for screw in screws)

    cq.exporters.export(mount, str(OUT / "SPG30E-GR56-bracket.step"))
    # Put the wheel-side face on the print bed. The motor holes then print vertically.
    print_solid = mount.rotate((0, 0, 0), (1, 0, 0), 90)
    stl_file = OUT / "SPG30E-GR56-bracket.stl"
    assert print_solid.exportStl(str(stl_file), tolerance=0.015, angularTolerance=0.08)
    print(f"Verified closed, oriented STL: {check_stl(stl_file, print_solid)} triangles")

    gray = cq.Color(0.65, 0.67, 0.70)
    motor = cq.Assembly(name="SPG30E-GR56_motor_reference")
    for shape, name, color in zip(
        motor_parts,
        ("gearbox", "motor_and_encoder_envelope", "shaft_boss", "D_shaft"),
        (gray, cq.Color(0.21, 0.23, 0.25), gray, gray),
    ):
        motor.add(shape, name=name, color=color)
    motor.export(str(OUT / "SPG30E-GR56-motor-reference.step"))

    assembly = cq.Assembly(name="SPG30E-GR56_bracket_fit")
    assembly.add(mount, name="printed_bracket", color=cq.Color(0.16, 0.43, 0.74))
    assembly.add(motor)
    for i, screw in enumerate(screws, start=1):
        assembly.add(screw, name=f"M3x8_screw_envelope_{i}", color=gray)
    assembly.export(str(OUT / "SPG30E-GR56-bracket-assembly.step"))


if __name__ == "__main__":
    main()
