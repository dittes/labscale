# FlowScale: flow cytometry

Part of the LabScale family. Serve the repository and open `/flowscale/`.

- Reads FCS 2.0, 3.0 and 3.1 list-mode files (float, double, 8/16/32-bit integers with $PnR masks and $PnE log amplification). Writes FCS 3.1 for exported populations.
- Compensation from the file's $SPILLOVER / SPILL matrix, or a matrix entered by hand and applied to all samples.
- Density, dot and histogram plots; linear, log and arcsinh (biexponential-style, adjustable cofactor) scales.
- Gates: rectangle (R), polygon (P), quadrants (Q), histogram range (G). Gates form a population tree; double-click inside a gate to open that population. The same tree applies to every open sample.
- Statistics: count, % parent, % total per population and sample; median, mean and CV per channel. Export statistics (CSV), events (CSV or FCS) and gating templates (JSON).

URL shortcut: `?demo` (two synthetic blood samples with a ready-made gating tree).

## Exports and controls
File ▸ PDF report (or the **PDF report** button, ⌘P) writes a paginated A4 report with vector figures, tables and checks. Every figure has PNG, SVG (vector figures) and PDF buttons. ⌘K searches all commands, ? lists shortcuts. ⌘Z undoes gate changes; new populations are named in a dialog. The report shows one plot per parent population and axis pair with its gates, the population table across samples, channel statistics and gate definitions. The breadcrumb above the plot jumps to any parent population.
