"""Export the stacked BalanceLab chassis using CadQuery 2.8."""

from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path

import cadquery as cq

OUT = Path(__file__).resolve().parent
HARDWARE = OUT.parent
spec = spec_from_file_location("bracket_design", HARDWARE / "motor-bracket/generate.py")
bracket_design = module_from_spec(spec)
spec.loader.exec_module(bracket_design)

BRACKET_FACE_X = 91.0
CARRIER_THICKNESS = 7.0
PCB_BOTTOM = 17.0
DECK_BOTTOM = 51.0
DECK_THICKNESS = 6.0
ROCKER_X = 103.0
ROCKER_Z = 34.0
ROCKER_SEAT = 1.4
ROCKER_OPENING = (32.0, 22.0)
ROCKER_REAR_RELIEF = (34.0, 25.6)
ROCKER_PANEL_BOLTS = [(78.0, -17.0), (78.0, 17.0)]
BATTERY_FEED_X = 47.0
CELL_HOLDER_ROWS = (-23.0, 0.0, 23.0)
CELL_HOLDER_BOLT_X = (-15.0, 15.0)
POST_CENTERS = [(x, y) for x in (-77, 77) for y in (-33, 33)]
CLIP_CENTERS = [(x, y) for x in (-56, 56) for y in (-37.5, 37.5)]
MOTOR_CENTERS = [
    (side * (BRACKET_FACE_X - bracket_design.CHASSIS_SLOT_Y), y)
    for side in (-1, 1)
    for y in (-bracket_design.CHASSIS_SLOT_X, bracket_design.CHASSIS_SLOT_X)
]
SKID_X = (-34.0, 34.0)
SKID_BOLT_OFFSETS = (-11.0, 11.0)
SKID_BOLT_Y = 34.0
SKID_BOLT_CENTERS = [(x + dx, side * SKID_BOLT_Y)
                     for x in SKID_X for dx in SKID_BOLT_OFFSETS for side in (-1, 1)]


def block(width, depth, low, high, x=0, y=0):
    return cq.Workplane("XY").box(width, depth, high - low).translate(
        (x, y, (low + high) / 2)
    )


def bores(points, diameter, low, high):
    return (
        cq.Workplane("XY", origin=(0, 0, low))
        .pushPoints(points).circle(diameter / 2).extrude(high - low)
    )


def slots(points, length, width, low, high, angle=0):
    return (
        cq.Workplane("XY", origin=(0, 0, low))
        .pushPoints(points).slot2D(length, width, angle).extrude(high - low)
    )


def carrier():
    plate = block(2 * BRACKET_FACE_X, 84, 0, CARRIER_THICKNESS).edges("|Z").fillet(4)
    for x, y in CLIP_CENTERS:
        # A narrow pad supports the bare PCB edge and the removable clamp.
        side = 1 if y > 0 else -1
        plate = plate.union(block(10, 11, 6, PCB_BOTTOM, x, side * 35.5))
        # Thicken alignment ribs to 1.5 mm while clearing both the PCB (±32.0 mm)
        # and the edge-clip foot (±33.75 mm).
        plate = plate.union(block(10, 1.5, PCB_BOTTOM - 1, PCB_BOTTOM + 1.5, x, side * 32.95))
    for x in (-67.5, 67.5):
        plate = plate.union(block(2, 12, 6, PCB_BOTTOM + 1.5, x))

    plate = plate.cut(bores(POST_CENTERS + MOTOR_CENTERS + SKID_BOLT_CENTERS, 4.5, -1, 8))
    plate = plate.cut(bores(CLIP_CENTERS, 3.4, -1, PCB_BOTTOM + 1))
    # Encoder and motor leads pass up near the middle, clear of the wheel faces.
    plate = plate.cut(slots([(0, 0)], 20, 10, -1, 8))
    plate = plate.cut(bores([(-13, 0), (13, 0)], 3.4, -1, 8))
    return plate.val()


def deck():
    roof_z = DECK_BOTTOM + DECK_THICKNESS
    part = block(170, 84, DECK_BOTTOM, roof_z).edges("|Z").fillet(4)
    for x, y in POST_CENTERS:
        post = bores([(x, y)], 13, CARRIER_THICKNESS, DECK_BOTTOM + 1)
        # Flared collars reduce stress concentration at the deck and carrier joints.
        # makeCone tapers from bottom radius to top radius; invert so Ø19 meets the deck.
        deck_collar = cq.Solid.makeCone(
            6.5, 9.5, 7.0, cq.Vector(x, y, DECK_BOTTOM - 7.0), cq.Vector(0, 0, 1)
        )
        carrier_collar = cq.Solid.makeCone(
            8.0, 6.5, 3.0, cq.Vector(x, y, CARRIER_THICKNESS), cq.Vector(0, 0, 1)
        )
        part = part.union(post).union(deck_collar).union(carrier_collar)
    part = part.cut(bores(POST_CENTERS, 4.5, CARRIER_THICKNESS - 1, roof_z + 1))

    # The single-cell STEP has a 30 mm longitudinal bolt pitch. Leave 2 mm
    # between adjacent 21 mm housings and allow for hole and print variation.
    holder_centers = [(x, y) for x in CELL_HOLDER_BOLT_X for y in CELL_HOLDER_ROWS]
    part = part.cut(slots(holder_centers, 14, 5.5, DECK_BOTTOM - 1, roof_z + 1))
    # The photo shows two floor holes in the outer bays. Their actual pitch
    # is unknown, so the centerline pair is only for trial-fitting that holder.
    part = part.cut(slots([(0, -23), (0, 23)], 19, 5.5, DECK_BOTTOM - 1, roof_z + 1, 90))
    part = part.cut(slots([(-59, 0), (BATTERY_FEED_X, 0)],
                          16, 9, DECK_BOTTOM - 1, roof_z + 1, 90))
    part = part.cut(slots([(BATTERY_FEED_X, -12), (BATTERY_FEED_X, 12)],
                          8, 2.8, DECK_BOTTOM - 1, roof_z + 1))
    part = part.cut(bores(ROCKER_PANEL_BOLTS, 3.4, DECK_BOTTOM - 1, roof_z + 1))
    # Aux slots accept a separate switch plate or a laced strain-relief tie.
    part = part.cut(slots([(x, y) for x in (-17, 17) for y in (-35, 35)],
                          16, 3.5, DECK_BOTTOM - 1, roof_z + 1))
    return part.val()


def rocker_panel():
    # Foot depth 46 mm (±23.0 mm) clears the Ø19 mm flared deck post collars (±23.5 mm)
    # while keeping 6.0 mm edge distance to the M3 bolts at Y = ±17.0 mm.
    foot = block(31, 46, DECK_BOTTOM - 5, DECK_BOTTOM, x=ROCKER_X - 15.5)
    upright = block(4, 51, 17, DECK_BOTTOM, x=ROCKER_X - 2)
    panel = foot.union(upright)
    # Continuous corner fillet rib outside the rear switch relief (±17.0 mm)
    # and flush with the 46 mm foot (±23.0 mm).
    for y in (-23.0, 18.0):
        rib = (
            cq.Workplane("XZ", origin=(0, y + 5, 0))
            .polyline([(76, 47), (101, 47), (101, 25)])
            .close().extrude(5)
        )
        panel = panel.union(rib)
    length, width = ROCKER_OPENING
    panel = panel.cut(block(6, length, ROCKER_Z - width / 2, ROCKER_Z + width / 2,
                            x=ROCKER_X - 2))
    # Keep the mouth at the requested dimensions and retain the bezel ledge.
    # Extend the rear relief into the marked lip without thinning the bolt seats.
    rear_start = ROCKER_X - 12
    rear_end = ROCKER_X - ROCKER_SEAT
    rear_length, rear_width = ROCKER_REAR_RELIEF
    panel = panel.cut(block(rear_end - rear_start, rear_length,
                            ROCKER_Z - rear_width / 2, ROCKER_Z + rear_width / 2,
                            x=(rear_start + rear_end) / 2))
    return panel.cut(bores(ROCKER_PANEL_BOLTS, 3.4, DECK_BOTTOM - 7, DECK_BOTTOM + 1)).val()


def edge_clip():
    foot = block(9.5, 7.5, 0, 5)
    lip = block(9.5, 4.5, 1.65, 5, y=-5.8)
    return foot.union(lip).cut(bores([(0, 0)], 3.4, -1, 6)).val()


def at_wheel(shape, side):
    # The bracket foot is overhead, with the shaft below and pointing outward.
    hung = shape.rotate((0, 0, 0), (0, 1, 0), 180)
    hung = hung.rotate((0, 0, 0), (0, 0, 1), side * 90)
    return hung.translate((side * BRACKET_FACE_X, 0, 0))


def export_part(name, shape, print_shape=None):
    assert shape.isValid() and len(shape.Solids()) == 1, name
    step = OUT / f"{name}.step"
    stl = OUT / f"{name}.stl"
    cq.exporters.export(shape, str(step))
    imported = cq.importers.importStep(str(step)).val()
    assert imported.isValid() and abs(imported.Volume() - shape.Volume()) < 0.01, name
    print_shape = shape if print_shape is None else print_shape
    assert abs(print_shape.BoundingBox().zmin) < 1e-6
    assert print_shape.exportStl(str(stl), tolerance=0.015, angularTolerance=0.08)
    print(f"{name}: {bracket_design.check_stl(stl, print_shape)} closed triangles")


def checked_clearance(a, b, description):
    overlap = bracket_design.volume_of_overlap(a, b)
    assert overlap < 0.001, f"{description}: {overlap:.3f} mm³ of overlap"


def export_deck(upper):
    upper_on_bed = upper.rotate((0, 0, 0), (1, 0, 0), 180).translate(
        (0, 0, DECK_BOTTOM + DECK_THICKNESS)
    )
    export_part("battery-deck", upper, upper_on_bed)


def installed_pcb():
    original_pcb = cq.importers.importStep(str(HARDWARE / "pcb/stepfile/project.step")).val()
    bounds = original_pcb.BoundingBox()
    assert abs(bounds.xlen - 132) < 0.01 and abs(bounds.ylen - 64) < 0.01
    return original_pcb.translate((-(bounds.xmin + bounds.xmax) / 2,
                                   -(bounds.ymin + bounds.ymax) / 2, PCB_BOTTOM))


def build_assembly(lower, upper, clip, pcb=None):
    pcb = installed_pcb() if pcb is None else pcb
    checked_clearance(lower, pcb, "carrier to PCB")
    checked_clearance(upper, pcb, "battery deck to PCB")
    checked_clearance(lower, upper, "carrier to battery deck")

    assembled = cq.Assembly(name="BalanceLab_stacked_chassis")
    assembled.add(lower, name="lower_PCB_carrier", color=cq.Color(0.17, 0.39, 0.64))
    assembled.add(upper, name="upper_battery_deck", color=cq.Color(0.20, 0.48, 0.72))
    assembled.add(pcb, name="repository_PCB_STEP", color=cq.Color(0.13, 0.43, 0.27))
    for index, (x, y) in enumerate(CLIP_CENTERS, 1):
        oriented = clip if y > 0 else clip.rotate((0, 0, 0), (0, 0, 1), 180)
        installed = oriented.translate((x, y, PCB_BOTTOM))
        checked_clearance(installed, pcb, f"clip {index} to PCB")
        checked_clearance(installed, lower, f"clip {index} to PCB carrier")
        assembled.add(installed, name=f"edge_clip_{index}", color=cq.Color(0.66, 0.72, 0.76))

    mount = bracket_design.bracket()
    motors = []
    for side, name in ((-1, "left"), (1, "right")):
        installed = at_wheel(mount, side)
        checked_clearance(installed, lower, f"{name} bracket to carrier")
        # The center of each through-hole must map into its respective existing slot.
        for x, y in MOTOR_CENTERS:
            if x * side > 0:
                check_bolt = bores([(x, y)], 4.0, -bracket_design.FOOT - 1, 8).val()
                checked_clearance(installed, check_bolt, f"{name} bracket bolt")
                checked_clearance(lower, check_bolt, f"{name} carrier bolt")
        assembled.add(installed, name=f"{name}_printed_motor_bracket",
                      color=cq.Color(0.26, 0.30, 0.34))
        for shape, feature in zip(bracket_design.motor_reference(),
                                  ("gearbox", "motor_can", "boss", "shaft")):
            motor_solid = at_wheel(shape, side)
            checked_clearance(motor_solid, lower, f"{name} {feature} to carrier")
            motors.append((side, motor_solid))
            assembled.add(motor_solid, name=f"{name}_{feature}",
                          color=cq.Color(0.56, 0.59, 0.62))
    for left_side, left in motors[:4]:
        for right_side, right in motors[4:]:
            assert left_side != right_side
            checked_clearance(left, right, "opposed motor envelopes")

    return assembled


def main():
    lower, upper, clip = carrier(), deck(), edge_clip()
    export_part("PCB-carrier", lower)
    export_deck(upper)
    # Print upside-down so the top face sits flat on the bed with no mid-air lip overhang.
    clip_on_bed = clip.rotate((0, 0, 0), (1, 0, 0), 180).translate((0, 0, 5))
    export_part("PCB-edge-clip", clip, clip_on_bed)
    build_assembly(lower, upper, clip).export(str(OUT / "BalanceLab-chassis-assembly.step"))
    print("PCB, carrier, deck, clamps and bracket interfaces checked in CAD.")


if __name__ == "__main__":
    main()
