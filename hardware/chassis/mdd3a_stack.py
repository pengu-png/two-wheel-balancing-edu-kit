"""Mechanical 18 mm MDD3A stack, using the Cytron supplier STEP."""

import cadquery as cq

import generate as chassis

CARRIER_TOP = 18.51
STANDOFF = 6.4
FLY_LEAD_HEIGHT = 3.0
DRIVER_X = 37.205
DRIVER_Y = 6.098


def driver_board():
    source = chassis.HARDWARE / "pcb/stepfile/Cytron-MDD3A.step"
    imported = cq.importers.importStep(str(source)).val()
    assert imported.isValid()
    # OEM PCB underside is Y=0. The four centers are at +/-18.288 and
    # +/-21.59 in the OEM board plane. Rotate them onto U3's hole pattern.
    return imported.rotate((0, 0, 0), (1, 1, 1), 120).translate(
        (DRIVER_X, DRIVER_Y, CARRIER_TOP + STANDOFF)
    )


def carrier_with_low_profile_connection():
    original = chassis.installed_pcb()
    keep, header = [], []
    for solid in original.Solids():
        bounds = solid.BoundingBox()
        if (abs(bounds.xmin - 15.02) < 0.08 and abs(bounds.xmax - 17.56) < 0.08
                and abs(bounds.ylen - 15.24) < 0.12 and abs(bounds.zmax - 26.91) < 0.12):
            header.append(solid)
        else:
            keep.append(solid)
    assert len(header) == 1, "Expected one tall six-pin U3 header in the carrier PCB STEP"
    bounds = header[0].BoundingBox()
    pigtail = chassis.block(bounds.xlen, bounds.ylen, CARRIER_TOP, CARRIER_TOP + FLY_LEAD_HEIGHT,
                            (bounds.xmin + bounds.xmax) / 2, (bounds.ymin + bounds.ymax) / 2).val()
    return cq.Compound.makeCompound(keep), pigtail


def standoffs():
    """Reference envelopes for M2.5 insulating spacers with measured 6.4 mm stack."""
    for dx in (-21.59, 21.59):
        for dy in (-18.288, 18.288):
            point = [(DRIVER_X + dx, DRIVER_Y + dy)]
            spacer = chassis.bores(point, 5.2, CARRIER_TOP, CARRIER_TOP + STANDOFF)
            yield spacer.cut(chassis.bores(point, 2.8, CARRIER_TOP - 1,
                                           CARRIER_TOP + STANDOFF + 1)).val()
