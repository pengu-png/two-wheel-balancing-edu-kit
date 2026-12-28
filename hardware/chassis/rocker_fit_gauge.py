"""Print a small rocker aperture gauge before revising the full side panel."""

import generate as chassis

OPENINGS = ((27.0, 22.4), (28.5, 22.4), chassis.ROCKER_OPENING)
CENTERS = (-39.0, 0.0, 39.0)
THICKNESS = 4.0


def main():
    gauge = chassis.block(116, 34, 0, THICKNESS).edges("|Z").fillet(2)
    for index, (x, (length, width)) in enumerate(zip(CENTERS, OPENINGS), 1):
        gauge = gauge.cut(chassis.block(length, width, -1, THICKNESS + 1, x=x))
        gauge = gauge.cut(chassis.block(*chassis.ROCKER_REAR_RELIEF, chassis.ROCKER_SEAT,
                                        THICKNESS + 1, x=x))
        marks = [(x + (j - (index - 1) / 2) * 3, -14.2) for j in range(index)]
        gauge = gauge.cut(chassis.bores(marks, 1.8, -1, THICKNESS + 1))
    chassis.export_part("rocker-fit-gauge", gauge.val())


if __name__ == "__main__":
    main()
