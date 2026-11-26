# SpectraScale: spectra

Part of the LabScale family. Serve the repository and open `/spectrascale/`.

- Reads JCAMP-DX (XYDATA with AFFN, PAC, SQZ, DIF and DUP compression; XYPOINTS; several blocks per file; NMR Hz → ppm) and CSV/TXT with one x column and any number of spectra.
- Processing (applied to every spectrum in the overlay): x shift, absorbance ⇄ transmittance, nm ⇄ cm⁻¹, crop, baseline (asymmetric least squares, iterative polynomial, minimum), Savitzky–Golay smoothing, first/second derivative, normalisation (max, area, value at x).
- Overlay with stack offset, drag to zoom, difference spectrum, peak picking with FWHM, integration regions with relative integrals (e.g. NMR proton counts).
- Beer–Lambert calibration from a UV-Vis dilution series (absorbance at a chosen wavelength vs concentration, ε, unknowns).
- Export processed spectra (CSV), the active spectrum (JCAMP-DX), peak tables and figures (PNG/SVG).

URL shortcut: `?demo` (UV-Vis series, IR and ¹H NMR).

## Exports and controls
File ▸ PDF report (or the **PDF report** button, ⌘P) writes a paginated A4 report with vector figures, tables and checks. Every figure has PNG, SVG (vector figures) and PDF buttons. ⌘K searches all commands, ? lists shortcuts. View ▸ Show baseline (B) overlays the raw spectrum and the fitted baseline so you can check that the correction does not cut into broad bands. The report lists every processing step.
