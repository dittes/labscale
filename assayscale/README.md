# AssayScale: plate assays and qPCR

Part of the LabScale family. Static files, no build step: serve the repository (`python3 -m http.server 8765`) and open `/assayscale/`. Shared styles and helpers come from `../kit/`.

## Plate assays
- 96, 384, 48 and 24-well plates. Drag to select wells (click a row letter or column number for a whole row/column, Shift adds), then mark them as standards (series dialog: top concentration, dilution factor, direction), unknowns (name prefix, replicates, dilution), blanks or controls. Double-click a well to edit it.
- Paste readings as the reader's grid (with or without A–H / 1–12 labels) or as a well/value list; CSV files work too.
- Standard curve models: 4PL, 5PL, linear, log-linear, log-log, quadratic; weighting none, 1/y, 1/y². Optional blank subtraction.
- Back-calculated standards with recovery (80–120 %) and CV checks, LLOQ/ULOQ, LOD (blank + 3 SD), sample concentrations × dilution with range flags.

## qPCR
- Paste or open instrument result tables (Sample, Target, Cq/Ct, optional Well, Task, Quantity, Group; "Undetermined" = no amplification) or RDML files.
- Technical-replicate means, efficiency from standard wells (E = 10^(−1/slope)), one or more reference genes (geometric mean), ΔΔCq (Livak) or efficiency-corrected (Pfaffl) relative quantities, biological groups with Welch t-tests on the log scale.
- QC: noisy replicates, undetermined wells, late Cq, NTC amplification, unstable references (geNorm M).
- Melt curves: −dF/dT, Tm per well, extra products flagged.

URL shortcuts: `?demo` (ELISA), `?demo=qpcr`.

## Exports and controls
File ▸ PDF report (or the **PDF report** button, ⌘P) writes a paginated A4 report with vector figures, tables and checks. Every figure has PNG, SVG (vector figures) and PDF buttons. ⌘K searches all commands, ? lists shortcuts. ⌘Z undoes plate edits. Plate ▸ Exclude selected wells leaves outlier wells out of the fit and the sample means (they stay visible, struck through, and are listed in the report).
