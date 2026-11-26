# GelScale: gels and western blots

Part of the LabScale family. Serve the repository and open `/gelscale/`.

- Opens PNG, JPEG, WebP, BMP and uncompressed 8/16-bit greyscale TIFF. Band polarity (dark on light or bright on dark) is detected and can be switched.
- Lanes are detected from the column profile or set by count; drag a lane to move it, drag an edge to resize, rename lanes in the left panel.
- Per-lane profile, rolling-ball style background (adjustable radius), band detection with a minimum height, bands grouped into rows across lanes.
- Ladder sizing (1 kb, 100 bp, protein 10–250 kDa) with a cubic fit of log size vs migration; no extrapolation beyond the ladder.
- Pick a target row (T) and a loading-control row (LC) to get normalised ratios relative to a reference lane. Saturated bands are flagged.
- Analysis log with the image's SHA-256 hash and every setting change; exported with the CSV, or on its own. Annotated PNG export.

URL shortcut: `?demo` (synthetic western blot).

## Exports and controls
File ▸ PDF report (or the **PDF report** button, ⌘P) writes a paginated A4 report with vector figures, tables and checks. Every figure has PNG, SVG (vector figures) and PDF buttons. ⌘K searches all commands, ? lists shortcuts. ⌘Z undoes lane changes. The report includes the annotated image, normalised intensities, all band rows, the ladder fit and the analysis log.
