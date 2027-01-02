# BalanceLab print checklist

Use the STL files at **100% scale in millimetres**. Keep the exported orientation and use your printer's slicer profile. Allow extra bed space for a brim if you use one. The largest footprint is the PCB carrier at **182 × 84 mm**, and the tallest print is the battery deck at **50 mm**.

| File | Quantity | Bed orientation |
|---|---:|---|
| `PCB-carrier.stl` | 1 | Underside down |
| `battery-deck.stl` | 1 | Deck top down, posts pointing up |
| `rocker-side-panel.stl` | 1 | Outer face down |
| `PCB-edge-clip.stl` | 4 | Flat top down |
| `SPG30E-GR56-bracket.stl` | 2 | Wheel-side face down |
| `bolt-on-skid.stl` | 4 | Mounting flange down |
| `skid-pad.stl` | 4 optional | Flat, in TPU. Alternatively cut four 12 × 9 × 3 mm rubber pads. |

Use your known PETG or PLA+ profile for the rigid parts. Start at 0.20 mm layer height with four to five walls for the motor brackets and skids. Check the motor-bracket slots and rocker opening in layer preview before deciding whether to add local support.

Print one motor bracket and, for the rocker, try the three-dot opening of `rocker-fit-gauge.stl` before printing the panel. It is 32.0 × 22.0 mm, matching the revised panel throat. The modeled bezel is 32 mm long. Verify that the actual bezel sits flush and both clips hold. The wheels, battery holders, cells, electronics, rocker switch, standoffs, and fasteners are assembly hardware. The pack contains 13 rigid assembly pieces, four optional pads, and the optional rocker fit gauge.
