"""Export the CAD fit reference for the 65 mm wheels and top-loading holder."""

from math import cos, pi, sin, sqrt

import cadquery as cq

import generate as chassis
import mdd3a_stack
import skids

WHEEL_DIAMETER = skids.WHEEL_DIAMETER
TIRE_WIDTH = 24.0          # Provisional
FACE_TO_TIRE = 12.0        # User supplied, measured from the gearbox mounting face
HEX_ACROSS_FLATS = 12.0    # Provisional
CELL_LENGTH = 65.0
CELL_DIAMETER = 18.0
LIFT = 30.0


def cylinder(diameter, length, start, direction=(1, 0, 0)):
    return cq.Solid.makeCylinder(
        diameter / 2, length, cq.Vector(*start), cq.Vector(*direction)
    )


def holder_and_cells():
    deck_top = chassis.DECK_BOTTOM + chassis.DECK_THICKNESS
    path = chassis.HARDWARE / "battery-holder/battery-holder.step.txt"
    holder = cq.importers.importStep(str(path)).val()
    assert holder.isValid() and len(holder.Solids()) == 1
    bounds = holder.BoundingBox()
    assert all(abs(actual - expected) < 0.01 for actual, expected in
               zip((bounds.xlen, bounds.ylen, bounds.zlen), (76, 21, 20)))
    holders = [holder.translate((-38, y - 10.5, deck_top)) for y in chassis.CELL_HOLDER_ROWS]
    # The cavity floor in the source STEP is 2 mm above the mounting surface.
    cell_z = deck_top + 2 + CELL_DIAMETER / 2
    cells = [cylinder(CELL_DIAMETER, CELL_LENGTH, (-CELL_LENGTH / 2, y, cell_z))
             for y in chassis.CELL_HOLDER_ROWS]
    return holders, cells


def wheel_parts():
    """Right-side geometry. Mirror for the left wheel after building the bore."""
    x = chassis.BRACKET_FACE_X - chassis.bracket_design.FACE + FACE_TO_TIRE
    z = -chassis.bracket_design.SHAFT_Z
    rim_diameter = WHEEL_DIAMETER - 12
    tire = cylinder(WHEEL_DIAMETER, TIRE_WIDTH, (x, 0, z)).cut(
        cylinder(rim_diameter, TIRE_WIDTH, (x, 0, z))
    )
    rim = cylinder(rim_diameter, TIRE_WIDTH - 2, (x + 1, 0, z))
    for i in range(6):
        a = i * pi / 3
        rim = rim.cut(cylinder(10.5, TIRE_WIDTH, (x, 17 * cos(a), z + 17 * sin(a))))
    socket = (
        cq.Workplane("YZ", origin=(x, 0, z))
        .polygon(6, 2 * (HEX_ACROSS_FLATS + 0.25) / sqrt(3))
        .extrude(TIRE_WIDTH)
    ).val()
    rim = rim.cut(socket)
    coupling = (
        cq.Workplane("YZ", origin=(x, 0, z))
        .polygon(6, 2 * HEX_ACROSS_FLATS / sqrt(3))
        .extrude(15)
    ).val().cut(cylinder(6.1, 15, (x, 0, z)))
    return tire, rim, coupling


def installed_switch():
    switch = cq.importers.importStep(str(chassis.HARDWARE / "rocker/Rocker_B.step")).val()
    assert switch.isValid()
    return switch.rotate((0, 0, 0), (0, 1, 0), 90).translate(
        (chassis.ROCKER_X, 0, chassis.ROCKER_Z)
    )


def check_rocker_insertion(switch, panel):
    # Sample the rigid supplier model. Only the spring clips may cross the
    # retaining lands during insertion. The clips themselves do not flex in CAD.
    half_length = chassis.ROCKER_OPENING[0] / 2
    for travel in range(1, 27):
        collision = panel.intersect(switch.translate((travel, 0, 0)))
        for solid in collision.Solids():
            if solid.Volume() <= 0.001:
                continue
            bounds = solid.BoundingBox()
            assert (bounds.ymin >= half_length - 0.001 or
                    bounds.ymax <= -half_length + 0.001), (
                        f"Rocker body interference at {travel} mm insertion offset"
                    )


def cable_envelope(points, diameter):
    """Solid corridor for mechanical checks. Hard turns only mark routing waypoints."""
    waypoints = list(map(lambda point: cq.Vector(*point), points))
    radius = diameter / 2
    segments = []
    for start, end in zip(waypoints, waypoints[1:]):
        offset = end - start
        segments.append(cq.Solid.makeCylinder(radius, offset.Length, start, offset))
    bends = [cq.Solid.makeSphere(radius, point, angleDegrees1=-90) for point in waypoints]
    return segments[0].fuse(*segments[1:], *bends).clean()


def harness_routes():
    x = chassis.BATTERY_FEED_X
    deck_top = chassis.DECK_BOTTOM + chassis.DECK_THICKNESS
    lead_z = deck_top + 4
    split_z = chassis.DECK_BOTTOM - 7
    return [
        ("holder_front_lead_envelope", [(40, -23, lead_z), (x, -23, lead_z), (x, -3, lead_z)], 2.2),
        ("holder_middle_lead_envelope", [(40, 0, lead_z), (x, 0, lead_z)], 2.2),
        ("holder_rear_lead_envelope", [(40, 23, lead_z), (x, 23, lead_z), (x, 3, lead_z)], 2.2),
        ("pack_bundle_through_tied_feed", [(x, 0, lead_z), (x, 0, split_z)], 4.0),
        ("switch_terminal_approach", [(x, 0, split_z), (60, -4, split_z),
                                      (71, -4, split_z), (74, 0, chassis.ROCKER_Z + 4)], 3.0),
        ("J3_connector_approach", [(x, 0, split_z), (49, -11, split_z - 2), (50, -24, 35),
                                   (50, -32, 31), (44, -33, 26), (43, -31, 24)], 3.5),
    ]


def main():
    lower, upper = chassis.carrier(), chassis.deck()
    pcb, pigtail = mdd3a_stack.carrier_with_low_profile_connection()
    driver = mdd3a_stack.driver_board()
    spacers = list(mdd3a_stack.standoffs())
    assembly = chassis.build_assembly(lower, upper, chassis.edge_clip(), pcb)
    panel = chassis.rocker_panel()
    chassis.checked_clearance(panel, upper, "rocker panel to deck")
    for x, y in chassis.ROCKER_PANEL_BOLTS:
        shank = chassis.bores([(x, y)], 3, chassis.DECK_BOTTOM - 6,
                              chassis.DECK_BOTTOM + chassis.DECK_THICKNESS + 1).val()
        chassis.checked_clearance(shank, panel, "rocker panel mounting bolt")
        chassis.checked_clearance(shank, upper, "rocker panel deck bolt")
    assembly.add(panel, name="bolt_on_rocker_side_panel", color=cq.Color(0.20, 0.48, 0.72))
    assembly.add(driver, name="MDD3A_Cytron_17_97mm_installed", color=cq.Color(0.18, 0.45, 0.27))
    assembly.add(pigtail, name="low_profile_U3_pigtail_3mm_envelope", color=cq.Color(0.34, 0.37, 0.41))
    for i, spacer in enumerate(spacers, 1):
        for obstacle in (pcb, driver, pigtail):
            chassis.checked_clearance(spacer, obstacle, f"MDD3A spacer {i}")
        assembly.add(spacer, name=f"MDD3A_6_4mm_insulating_spacer_{i}",
                     color=cq.Color(0.73, 0.75, 0.77))
    assembly.export(str(chassis.OUT / "BalanceLab-chassis-assembly.step"))
    assembly.name = "BalanceLab_65mm_full_assembly_fit_reference"
    holders, cells = holder_and_cells()
    rocker = installed_switch()
    for name, obstacle in (("deck", upper), ("panel", panel), ("PCB", pcb), ("MDD3A", driver)):
        chassis.checked_clearance(rocker, obstacle, f"rocker to {name}")
    check_rocker_insertion(rocker, panel)
    print("Rocker insertion checked: remaining nominal intersections are at the spring clips.")
    for name, obstacle in (("deck", upper), ("panel", panel), ("PCB", pcb), ("pigtail", pigtail)):
        chassis.checked_clearance(driver, obstacle, f"MDD3A to {name}")
    assembly.add(rocker, name="rocker_switch_source_STEP", color=cq.Color(0.28, 0.30, 0.34))
    routes = []
    for name, points, diameter in harness_routes():
        envelope = cable_envelope(points, diameter)
        assert envelope.isValid(), name
        for obstacle in (upper, lower, rocker, panel, pcb, driver, pigtail, *spacers, *holders):
            chassis.checked_clearance(envelope, obstacle, name)
        routes.append(envelope)
        color = cq.Color(0.97, 0.64, 0.18) if name.endswith("approach") else cq.Color(0.11, 0.68, 0.66)
        assembly.add(envelope, name=name, color=color)
    for i, (y, holder) in enumerate(zip(chassis.CELL_HOLDER_ROWS, holders), start=1):
        assembly.add(holder, name=f"single_cell_holder_{i}", color=cq.Color(0.18, 0.20, 0.24))
        chassis.checked_clearance(holder, upper, f"holder {i} to deck")
        for x in chassis.CELL_HOLDER_BOLT_X:
            shank = chassis.bores([(x, y)], 3, chassis.DECK_BOTTOM - 1,
                                  chassis.DECK_BOTTOM + chassis.DECK_THICKNESS + 2).val()
            chassis.checked_clearance(shank, upper, f"holder {i} mounting slot")
            chassis.checked_clearance(shank, holder, f"holder {i} mounting bore")
            for dx in (-3, 3):
                for dy in (-1, 1):
                    chassis.checked_clearance(shank.translate((dx, dy, 0)), upper,
                                              f"holder {i} mounting slot allowance")
    wheel_solids = []
    tire, rim, coupling = wheel_parts()
    for side in ("right", "left"):
        for part, kind, rgb in (
            (tire, "65mm_tire", (0.16, 0.17, 0.19)),
            (rim, "rim", (0.65, 0.70, 0.73)),
            (coupling, "hex_coupling", (0.75, 0.58, 0.31)),
        ):
            if side == "left":
                part = part.mirror("YZ")
            assert part.isValid()
            for obstacle in (lower, upper, panel, rocker, *holders, *routes):
                chassis.checked_clearance(part, obstacle, f"{side} {kind} fit")
            wheel_solids.append(part)
            assembly.add(part, name=f"{side}_{kind}_provisional_stack",
                         color=cq.Color(*rgb))
    # Keep structural skid checks independent of the rolling wheel contact.
    motor_hardware = [
        chassis.at_wheel(part, side)
        for side in (-1, 1)
        for part in (chassis.bracket_design.bracket(), *chassis.bracket_design.motor_reference())
    ]
    arms, pads = skids.add_to_assembly(
        assembly, lower, pcb,
        [upper, panel, rocker, driver, pigtail, *spacers, *holders, *routes, *motor_hardware, *wheel_solids],
    )
    for i, (y, cell) in enumerate(zip(chassis.CELL_HOLDER_ROWS, cells), start=1):
        assembly.add(cell, name=f"cell_{i}_nominal_18650", color=cq.Color(0.91, 0.43, 0.21))
        # Build from the nominal seat, not the tessellated shape bounds.
        seat = chassis.DECK_BOTTOM + chassis.DECK_THICKNESS + 2
        sweep = chassis.block(CELL_LENGTH, CELL_DIAMETER, seat, seat + CELL_DIAMETER + LIFT, y=y).val()
        for obstacle in (*holders, upper, panel, rocker, *routes, *wheel_solids, *arms, *pads,
                         *[other for other in cells if other is not cell]):
            chassis.checked_clearance(sweep, obstacle, f"cell {i} 30 mm lift")

    chassis.export_deck(upper)
    chassis.export_part("rocker-side-panel", panel,
                        panel.rotate((0, 0, 0), (0, 1, 0), 90).translate((0, 0, chassis.ROCKER_X)))
    protected = [lower, upper, pcb, panel, rocker, driver, pigtail, *spacers,
                 *motor_hardware, *holders, *routes, *cells]
    skids.verify_pitch_contact(arms, pads, protected, WHEEL_DIAMETER / 2,
                               -chassis.bracket_design.SHAFT_Z)
    step = chassis.OUT / "BalanceLab-full-assembly-65mm-fit-reference.step"
    assembly.export(str(step))
    imported = cq.importers.importStep(str(step)).val()
    assert imported.isValid()
    print(f"STEP reopened successfully with {len(imported.Solids())} solids.")
    print("All three nominal cells clear a 30 mm upward lift in the reference assembly.")


if __name__ == "__main__":
    main()
