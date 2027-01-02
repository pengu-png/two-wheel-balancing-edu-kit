# BalanceLab top-loading chassis

The fixed 3×18650 holder mounts on the upper deck with the cells facing up. The PCB mounts component-side up underneath that deck. The existing Cytron brackets hang from the bottom of the PCB carrier, with the shafts facing outward. The shaft centers are 34 mm below the carrier underside. All dimensions are in millimetres.

| File | Print quantity | Purpose |
|---|---:|---|
| [PCB carrier STL](PCB-carrier.stl) · [STEP](PCB-carrier.step) | 1 | Main 182 × 84 mm chassis plate, lower guard, motor and skid mounts, and PCB supports |
| [Battery deck STL](battery-deck.stl) · [STEP](battery-deck.step) | 1 | Open top-loading deck with integrated posts, mounting slots and cable openings |
| [Rocker side panel STL](rocker-side-panel.stl) · [STEP](rocker-side-panel.step) | 1 | Bolt-on right side rocker mount |
| [PCB edge clip STL](PCB-edge-clip.stl) · [STEP](PCB-edge-clip.step) | 4 | Removable PCB retainers |
| [SPG30E-GR56 bracket](../motor-bracket/SPG30E-GR56-bracket.stl) | 2 | Existing single-motor brackets |
| [Bolt-on skid STL](bolt-on-skid.stl) · [STEP](bolt-on-skid.step) | 4 | Identical part for both sides and both ends |
| [Skid pad STL](skid-pad.stl) · [STEP](skid-pad.step) | 4 | Replaceable 3 mm TPU pad or a template for matching rubber pads |
| [Assembly STEP](BalanceLab-chassis-assembly.step) | — | Installed CAD with the PCB, both brackets and both motor references |

Slice at 100% scale. Every exported STL is already oriented flat on its print bed face and prints without supports:

- `PCB-carrier.stl`: underside flat on the bed.
- `battery-deck.stl`: upside-down so the four flared posts rise straight up from the flat deck.
- `PCB-edge-clip.stl`: upside-down (top flat face on the bed) so the clamping lip prints with zero overhang.
- `rocker-side-panel.stl`: flat outer face on the bed.
- `bolt-on-skid.stl`: mounting flange flat on the bed.
- `skid-pad.stl`: flat on the bed (TPU 95A recommended, or use as a cutting template for 3 mm rubber).
- `SPG30E-GR56-bracket.stl`: wheel-side face flat on the bed.

### Recommended slicer settings

| Part group | Material | Layer height | Perimeters / walls | Infill |
|---|---|---:|---:|---:|
| Motor brackets (×2), bolt-on skids (×4) | PETG or PLA+ | 0.20 mm | 4–5 | 35–40% gyroid |
| PCB carrier, battery deck, rocker panel | PETG or PLA+ | 0.20 mm | 3–4 | 25–30% gyroid |
| PCB edge clips (×4) | PETG or PLA+ | 0.16–0.20 mm | 4 | 100% (small solid) |
| Skid pads (×4) | TPU 95A | 0.20 mm | 3 | 100% |

*Motor screw warning:* the bracket face is `6 mm` thick and Cytron specifies **`3.2 mm` max thread depth** into the gearbox. Use **M3 × 8 mm** screws (add a thin washer if your bolts run long); `M3 × 10 mm` screws can damage the internal gears.

*Recent structural/printability polish:* thickened PCB alignment ribs (`1.2 → 1.5 mm`), added flared stress-relief collars at both ends of the deck posts (`Ø19 mm` at the deck, `Ø16 mm` at the carrier), narrowed the rocker mounting foot (`51 → 46 mm`) with `5 mm` side ribs to clear the collars, flipped `PCB-edge-clip.stl` upside-down to eliminate the lip overhang, added a triangular tip-over gusset to each bolt-on skid, and added a full-width inner corner chamfer on the motor bracket.

## Assembly and wiring

1. Bolt the two inverted motor brackets under the carrier, shafts out. The four carrier bores align with the bracket slots. Start with four M4 × 20 mm bolts, washers and locknuts, and verify engagement and motor clearance with your hardware. The bracket wheel-side faces are nominally 182 mm apart. The motor envelopes leave 28 mm between their rear faces. Route the encoder leads through that gap with room for their connectors and bends.
2. Seat the PCB on the support pads. Rotate the four clips so the lips face the PCB, and snug them with M3 × 25 mm hardware and insulating washers where needed. The PCB input is the repository's 132 × 64 mm STEP export. Check the actual populated board against it, particularly module heights, underside pins and plug access. The modeled board has 1.8 mm minimum clearance from the main carrier plate and 13.6 mm from its tallest modeled part to the main deck underside.
3. Bolt the upper deck to the carrier through the four hollow posts using M4 through-bolts, washers and locknuts. M4 × 65 mm is the starting length for the 57 mm stack. Verify thread engagement with the actual washers and locknuts. The four bolts release the deck for PCB service.
4. Mount three single-cell housings open side up. Each uses the pair of 14 × 5.5 mm slots centered 30 mm apart along the cell axis. The three rows are spaced 23 mm apart, leaving 2 mm between the 21 mm-wide housings. CAD checks confirm clearance for nominal M3 screw shanks at the centered position and with ±3 mm longitudinal and ±1 mm transverse offsets together. The holder STEP has plain bores in a 2 mm floor. Fastener heads must sit flush with or below the cell seat. Verify the actual recess or use retention that leaves the seat clear.
5. Bolt the rocker side panel under the right deck wing with two M3 through-bolts on 34 mm centers. The foot and deck together are 11 mm thick. The front opening is 32.0 × 22.0 mm and the rear relief is 34.0 × 25.6 mm. Try the three-dot opening of the [rocker fit gauge](rocker-fit-gauge.stl) before printing the panel. At 32 mm the long sides have zero nominal overlap with the STEP model's bezel. Verify that the physical switch seats flush and both clips retain it before using it on the robot.
6. Route the three holder leads from their ends to the right-side pass-through. The narrow slots beside it accept a strain-relief tie. Keep a service loop and accessible disconnect under the deck. The CAD shows the switch branch crossing above the MDD3A before dropping outboard of it, and a separate approach to PCB battery connector J3. The paths are cable envelopes with no pin assignment, connector dimensions, wire gauge or pack topology implied.

## Fit checks before powered use

With power disconnected, spin both wheels by hand and check clearance to the chassis, fasteners and wires. Verify wheel and coupler stand-off, cell removal with the wheels fitted, holder retention, connector access, and floor clearance as the robot tips. CAD checks cover solid geometry and modeled interfaces. Physical fit and chassis strength are unverified.

The editable source is [generate.py](generate.py), run with Python and CadQuery 2.8. It reads the existing bracket source and PCB STEP in place. [Battery holder listing](https://synacorp.my/v3/en/power-sockets/340-3x18650-battery-holder.html)

## Full assembly fit reference

Open [BalanceLab-full-assembly-65mm-fit-reference.step](BalanceLab-full-assembly-65mm-fit-reference.step) to inspect the holders, cells, wheels, chassis, PCB, motors, [rocker switch](../rocker/Rocker_B.step), and separate cable-routing solids. You can move each cell upward independently along +Z in CAD. Run [full_assembly.py](full_assembly.py) to regenerate the deck and both assemblies.

| Interface | Dimensions and provenance |
|---|---|
| PCB | 132 × 64 mm verified against the current KiCad board outline and imported STEP. The physical board and any components omitted from the STEP still need comparison. |
| Motor | Cytron specifies Ø37 gearbox, Ø31 mounting pattern, 7 mm shaft offset, 24 mm gearbox length for GR56, 47 mm motor/encoder body, Ø12 × 6 mm boss and Ø6 × 15 mm shaft. The angular hole positions in the printable bracket were read from the front view of the drawing. [Cytron drawing](https://static.cytron.io/image/catalog/products/V-SPG30/v-spg30-dimension-spg30e-v2.png) |
| Wheels | User-selected Ø65 mm and user-supplied 12 mm from the gearbox mounting face to the inner tire sidewall. Tire width remains an assumed 24 mm. This gives 6 mm nominal clearance from the inner tire plane to the outer chassis face. |
| Couplers | The 6 mm bore variant matches the nominal motor shaft. The model uses a 12 mm hex across flats and a 15 mm insertion length as provisional geometry. Verify the mating wheel socket and actual axial stack. |
| Single-cell holders | Three copies of the supplied [holder STEP](../battery-holder/battery-holder.step.txt), each 76 × 21 × 20 mm with Ø3.2 mm mounting bores on 30 mm centers. A 65 × 18 mm nominal cell sits flush with the housing rim. |
| Photo-style holder | The photo shows a single molded three-cell holder with two visible mounting features in the outer bays. The two separate 19 × 5.5 mm slots near the deck centerline provide trial-fit adjustment for this arrangement. The photo has no scale or underside view, so their screw pitch and fit are unverified. |

All three nominal cells clear a 30 mm upward lift with the holders and wheels installed in CAD. Springs, contact tabs, screw heads and leads are absent from the holder STEP. A thin pull ribbon under each cell can help lift a flush-seated cell, especially the center one. Check spring release and finger access on the actual housing before relying on the CAD result. The tire width remains an estimate.

## Bolt-on tip skids

Print four identical skids with their mounting flanges on the print bed. Use the revised PCB carrier with eight Ø4.5 mm skid bores. Two skids mount under the front edge and two under the rear edge, with their tips pointing outward. The bolt pitch on each flange is 22 mm. Use two M4 through-bolts, washers and locking nuts per skid. M4 × 25 mm is a starting size for the 14 mm combined flange and carrier thickness. Verify engagement and PCB clearance with the actual fasteners.

Fit a 12 × 9 × 3 mm replaceable rubber or TPU pad to each flat tip. The 40° revision places the leading pad corner about 44.6 mm ahead of or behind the axle. With the nominal 65 mm wheels and uncompressed pads fitted, the pads contact at 40° of forward or backward pitch on a level, rigid floor. Upright pad-to-floor clearance is 27.5 mm. The installed skids clear the modeled wheels and battery lift path. Actual contact depends on tire compression, pad thickness and floor conditions. The check covers straight fore/aft pitch. Check both directions by hand with power disconnected before a powered trial. Impact strength and sideways falls remain untested.

## PCB module fit at 18 mm installed height

This check assumes both modules are above the carrier PCB and 18 mm includes headers and standoffs. The main deck underside is 32.49 mm above the PCB top, leaving 14.49 mm directly above an 18 mm stack.

- The ESP32-S3-DevKitC-1 envelope uses the 62.74 × 25.40 mm board outline at U1. It clears the rocker and cable routes. Allow for the actual USB plug and cable bend separately. [Espressif dimension drawing](https://dl.espressif.com/dl/schematics/PCB_ESP32-S3-DevKitC-1_V1.1_20220429.pdf)
- The [Cytron MDD3A STEP](../pcb/stepfile/Cytron-MDD3A.step) is aligned to U3's four mounting holes and sits above the PCB on a 6.4 mm insulating spacer stack, giving 17.97 mm installed height. Use M2.5 hardware suitable for the daughterboard's nominal 3 mm holes. Measure the actual spacer stack and keep bolt heads and washers clear of nearby components. [Cytron CAD archive](https://drive.google.com/file/d/16TQb1s-dpjgQMTYiInGsxoIRm4r-Xtv6/view)
- The assembly replaces the tall U3-area header model with a **3 mm maximum height envelope** for a directly soldered, side-exit insulated pigtail at the existing carrier pads. This is an assembly choice. The KiCad PCB layout and original PCB STEP still represent the earlier design. Verify continuity, pin mapping, insulation, strain relief and the actual soldered height before installing the driver. The full assembly includes the pigtail envelope and OEM driver. It leaves the exact cable and fastener details to the build.
