# Cytron SPG30E-GR56 motor bracket

Print one `SPG30E-GR56-bracket.stl` at 100% scale in millimetres. The STL has the wheel-side face on the print bed so the motor holes print along the build axis. Check the two horizontal chassis slots in the slicer preview and use local support there if needed. Fit the motor, coupler and wheel by hand with power disconnected before printing the second bracket.

| File | Use |
|---|---|
| `SPG30E-GR56-bracket.stl` | Fit-test print |
| `SPG30E-GR56-bracket.step` | Solid CAD in installed orientation |
| `SPG30E-GR56-motor-reference.step` | Gearbox, motor and encoder envelope, shaft boss and D-shaft |
| `SPG30E-GR56-bracket-assembly.step` | Mated bracket and motor with two M3 × 8 screw envelopes to show access and engagement |
| `generate.py` | Parametric source. Run with Python and CadQuery 2.8 to regenerate the files. |

## Dimensions and fit

- The bracket is 56 mm wide, 37 mm deep and 46 mm high installed, with a 6 mm face and base. The output shaft center is 34 mm above the bracket underside. Two gussets reinforce the face outside the gearbox envelope.
- The 37 mm gearbox face has a 31 mm mounting circle, with the shaft 7 mm off-center. The angular locations follow the front view of Cytron's drawing. The bracket uses Ø3.4 mm holes and a Ø12.8 mm opening for the Ø12 mm boss. The drawing specifies a 24 mm gearbox, 47 mm motor/encoder body, 6 mm boss projection and 15 mm shaft beyond the boss. The motor reference models these external interfaces with simplified screw bores and rear housing. [Cytron dimension drawing](https://static.cytron.io/image/catalog/products/V-SPG30/v-spg30-dimension-spg30e-v2.png)
- The two chassis slots are 4.5 × 10.5 mm, on 46 mm centers across the foot. Their centers sit 28 mm behind the wheel-side face. The same bracket can face outward on either side of the robot when the chassis uses matching foot locations.
- The illustrated M3 × 8 screws give 2 mm nominal engagement through the 6 mm face without washers. Verify the depth and engagement on your gearbox before tightening. The motor CAD represents the threaded bores with minor-diameter cylinders. The screw envelopes represent the major diameter, so they overlap the reference bore walls in CAD.
- Check that the gearbox face seats flush, the boss clears the opening, and the screws enter by hand. Fit the 6 mm-bore coupler, verify that its set screw lands on the shaft flat, and rotate the wheel by hand to check tire and fastener clearance. The print and motor model have not been physically fit-tested or load-tested.

## Remaining assembly models

The [PCB STEP](../pcb/stepfile/project.step) and [rocker-switch STEP](../rocker/Rocker_B.step) already exist and can be imported alongside the motor assembly. Confirm the PCB export against the board being installed. The reconstructed motor and bracket share their installed coordinate system so the motor can replace the reference assembly directly in chassis CAD.

The battery holder, wheel, and brass coupling still need measured geometry for a dimensional assembly. For the holder, capture its overall dimensions, underside attachment points and wire exit. For the wheel and coupling, capture the selected wheel diameter, tire width, the mating hex across flats and insertion depth, and the installed distance from the gearbox mounting face to the inner tire sidewall. Those values set the battery tray and the track-width clearance. [Battery holder](https://synacorp.my/v3/en/power-sockets/340-3x18650-battery-holder.html) · [Wheel listing](https://shopee.com.my/65mm-85mm-130mm-High-Friction-Wheel-Grip-Rubber-Tayar-Tyre-Rim-DC-Motor-Hex-Coupling-RC-Sumo-Robot-Robotics-Car-Chassis-i.33091591.1333722476) · [Coupling listing](https://shopee.com.my/Brass-Coupling-Hexagon-for-Motor-Shaft-to-Wheel-2-3-3.17-4-5-6-8-mm-i.126211897.3042831322)
