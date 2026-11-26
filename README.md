# LabScale

**labscale.org** – LabScale is the family of ten browser tools. Start page: `index.html` (animated landing page), **GraphScale** (data analysis and graphing workbench, icon `graphscale.svg`): `app.html`, legal pages: `imprint.html`. Single-file offline build: `labscale-standalone.html` (run `python3 build.py`).

The start page presents the whole family under the headline "Raw data in, usable results out." GraphScale is described below; the other nine tools live in their own folders, each with its own README:

- **DNAScale** (`dnascale/`): Sanger traces, alignments, contig assembly and sequence analysis.
- **QualityScale** (`qualityscale/`): quality control for sequencing reads (FASTQ / FASTA), flow-cell maps, trim advisor and sample comparison.
- **MoleculeScale** (`moleculescale/`): 3D editor and viewer for molecules, proteins and crystals.
- **DocScale** (`docscale/`): editor for lab books, reports and papers (LaTeX / Markdown, live preview, many export formats).
- **AssayScale** (`assayscale/`): plate layouts, ELISA / plate-reader standard curves (4PL, 5PL, weighting, LLOQ/ULOQ) and qPCR relative quantification with melt curves.
- **GelScale** (`gelscale/`): lanes, bands, ladder sizing and loading-control-normalised densitometry for gels and western blots, with an analysis log.
- **FlowScale** (`flowscale/`): FCS files, compensation, density plots, hierarchical gating and population statistics across samples.
- **SpectraScale** (`spectrascale/`): UV-Vis, IR, Raman, NMR and MS spectra (JCAMP-DX, CSV), baselines, smoothing, peaks, integrals and Beer–Lambert calibration.
- **CalcScale** (`calcscale/`): everyday lab calculators (molarity, dilutions, buffers, formula weight, nucleic acid and protein concentration, centrifuge, cell counts).

The five newer tools share the design tokens and helpers in `kit/`. All ten tools share the top-bar shell (`kit/shell.js`: tool switcher, settings with light/dark mode) and follow `STYLEGUIDE.md`; the living style guide is `kit/styleguide.html`.

## GraphScale

A browser-based data analysis and graphing workbench for scientists and engineers (formerly called LabScale, the name the whole family now carries). No build step, no dependencies: open `app.html` in a browser.

## Features

**Workbook** – multiple sheets, virtual-scrolling grid (thousands of rows), long name / units / comment header rows, column designations (X, Y, Z, Err, Label), range selection, copy/paste to and from Excel, row masking, command line (`C = sin(A)*B + i`), set-values and fill-series dialogs, transforms (cumsum, diff, rank, z-score…), sort, transpose, undo/redo, autosave, CSV/TXT/Excel import (drag & drop too), project save/load, CSV export.

**Graphs** – line, scatter, line+symbol, area, column, horizontal bar, stacked column, histogram (with normal overlay), box chart, pie, polar, heatmap, contour, 3D scatter, 3D surface, 3D wireframe. Error bars, dual Y axes, log / ln / reciprocal scales, spline and step connectors, waterfall offset, reference lines, text notes, legends, colormaps. Pan, wheel-zoom, zoom-box, data reader tooltip, 3D rotate, PNG export / copy.

**Statistics** – descriptive, normality + Q-Q data, one-sample / two-sample (Welch, pooled) / paired t-tests, one-way ANOVA with Bonferroni post-hoc, Mann–Whitney, Kruskal–Wallis, chi-square independence, Pearson / Spearman correlation matrices.

**Fitting** – linear regression with confidence and prediction bands, polynomial regression, multiple linear regression, nonlinear fit (14 built-in functions plus custom expressions) with parameter standard errors, confidence limits, correlation, R², reduced χ².

**Peaks & baseline** – peak finder (prominence, FWHM, area), multi-peak Gaussian / Lorentzian fit, baseline correction (iterative polynomial, endpoints, rolling minimum).

**Signal processing** – smoothing (adjacent average, Savitzky–Golay, Gaussian, median, LOESS), FFT with windows, FIR low/high/band-pass/stop filters, differentiate, integrate, interpolate (linear/spline), normalize.

**Multivariate** – frequency counts, PCA, k-means, XYZ-to-matrix IDW gridding.

Results go into a Results Log that can be exported as an HTML report.

## Added in round 2

Vector PDF export and printing for every graph, live recalculation, multi-panel graphs, more graph types (bubble, violin, radar, Q-Q, CDF, density), two-way ANOVA with Tukey HSD, logistic regression with ROC, Kaplan–Meier, global fitting, Butterworth filters, spectrograms, scripting and batch runs. See `FEATURES.md` for the full list including what is still missing.

## Round 3

Date/time columns and date axes, repeated-measures / Welch / Dunnett tests, standard curves with unknowns, dose–response EC50 with curve comparison, SVG export, multi-layer Y axes, and shareable single-file projects.

**Single-file build:** run `python3 build.py` to produce `labscale-standalone.html` (the whole app in one file, no folders needed). Use *Share (.html)* in that file to export a copy with your project embedded — the recipient just double-clicks it.

## Files

- `js/math.js` – numerics (distributions, linear algebra, FFT, splines, Levenberg–Marquardt)
- `js/analysis.js`, `js/analysis2.js` – analysis library
- `js/pdf.js` – vector PDF writer and print helpers
- `js/svg.js` – SVG export
- `build.py` – bundles everything into `labscale-standalone.html`
- `js/chart.js` – canvas chart engine
- `js/app.js` – project state, grid, column operations, plotting, I/O
- `js/ui.js` – ribbon, dialogs, properties panel, results log
- `js/samples.js` – demo datasets

Everything runs in the browser and nothing is sent to any server. The Excel reader (SheetJS) and the Python console (Pyodide) are bundled in `vendor/` and loaded from the same site on first use. They are not part of the single-file `labscale-standalone.html`, where Excel import and the Python console are unavailable.


## Legal
© LabScale
