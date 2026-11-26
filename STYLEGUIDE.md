# LabScale style guide

How every LabScale web app looks and behaves. The living reference with real components is `kit/styleguide.html` (open it from the local server). New tools use `kit/kit.css`, `kit/kit.js`, `kit/pdf.js` and `kit/shell.js`; the older tools load `kit/shell.js` for the shared header pieces and keep their own CSS, which already uses the same tokens.

## 1. Principles

- **Raw data in, usable results out.** Every tool starts from a file or pasted data and ends in something you can publish: a figure, a table, a report.
- **Local first.** Nothing is uploaded, nothing is loaded from third parties (no CDN, no web fonts). Settings and sessions live in the browser's local storage.
- **One primary action per screen.** It is the only blue button in the top bar.
- **Show the numbers behind a result,** and flag problems (QC chips, warnings) where the result is shown.
- **English only.** Sentence case for every label. Never name other products or vendors.

## 2. Design tokens

| Token | Light | Dark | Use |
|---|---|---|---|
| `--bg` | `#eef0f4` | `#0e1218` | page background |
| `--panel` | `#ffffff` | `#171c25` | bars, cards, side panels |
| `--panel-2` | `#f6f7f9` | `#1d232e` | inputs, hover, table stripes |
| `--line` / `--line-2` | `#d9dde5` / `#c8cdd8` | `#2a313e` / `#394253` | borders |
| `--text` / `--text-2` / `--muted` | `#1c2230` / `#4a5367` / `#667085` | `#e6e9ef` / `#b4bccb` / `#8b94a5` | text levels |
| `--accent` | `#2563eb` | `#5b9bff` | primary buttons, selection, links (same blue as the landing page) |
| `--ok` / `--warn` / `--bad` | `#15803d` / `#c2410c` / `#d1344a` | `#4ade80` / `#fb923c` / `#ff6b81` | status, each with a `-soft` background |

- Type: system UI stack (`-apple-system, Segoe UI, Roboto, system-ui, sans-serif`), 13 px base, 12 px secondary, 11 px uppercase section labels. Monospace: `ui-monospace, SF Mono, Menlo, Consolas`.
- Radius: 10 px cards and dialogs, 7 px buttons and inputs, 99 px chips.
- Shadows: `--shadow-1` for cards, `--shadow-2` for menus, popovers and dialogs.
- Chart palette (`Kit.PAL`): blue, orange, green, magenta, violet, teal, amber, olive, purple, grey, in that order.
- Dark mode is a full token swap on `:root[data-theme="dark"]`. Never hard-code colours that must change with the theme.

## 3. Layout

```
┌ top bar 52 px ───────────────────────────────────────────────────────────────┐
│ [icon App ▾]  File Edit View … Help        Search ⌘K  Open  [Primary]  ?  ⚙ │
├ left panel 260 px ─┬ main (cards, 16 px padding) ────────┬ right panel 320 px ┤
│ inputs, settings   │ figures, tables                      │ details, stats     │
├────────────────────┴──────────────────────────────────────┴────────────────────┤
│ status bar 26–28 px: counts and state                  Imprint · Privacy      │
└───────────────────────────────────────────────────────────────────────────────┘
```

- Panels are optional; the main column scrolls on its own.
- Below 900 px width panels stack above the main column; the page then scrolls. No horizontal page scroll; wide tables and plates scroll inside their card.

## 4. Top bar (identical order in every tool)

1. **Tool switcher**: the tool's icon and name with a chevron. It opens the list of all LabScale tools and a link to the LabScale home page. There is no separate "back to LabScale" link anywhere in the bar.
2. **Menu bar or view tabs**: `File`, `Edit`, `View`, then tool-specific menus, `Help` last.
3. Spacer.
4. **Search commands** (`⌘K`), ghost button with label (label hidden on small screens).
5. Undo / redo icons where the tool supports them.
6. **Open** (secondary) and the **primary action** (blue): for example *PDF report*, *Align…*, *Optimise*.
7. Panel toggles (icon buttons) if the tool has collapsible panels.
8. **Help** (`?` icon): keyboard shortcuts and how the tool calculates.
9. **Settings** (gear icon), always last.

## 5. Settings

The gear opens one popover with the same sections in every tool:

- **Appearance**: System, Light, Dark. Stored once for all tools (`labscale.settings` in local storage), so switching in one tool switches all.
- **Motion**: Reduce motion (stops transitions and animations).
- **Tool settings**: a button to the tool's own settings when it has any (workspace and report format in GraphScale, editor settings in DocScale, thresholds in QualityScale).
- **Data on this device**: what the tool stores in this browser, and a button to delete it (with confirmation).

Theme toggles do not appear in the top bar.

## 6. Menus

- **File**: Open…, Paste…, demo data; separator; PDF report, exports (CSV, images, native formats); separator; save / open session.
- **Edit**: Undo, then selection and rename / delete commands.
- **Help**: how the tool works; separator; Keyboard shortcuts, Search commands; separator; Imprint, Privacy.
- Labels that open a dialog or file picker end with "…". Shortcuts are shown right-aligned in the menu.
- Contextual actions live in a right-click or a visible ⋯ menu on the object.

## 7. Components

- **Buttons**: primary (one per bar), secondary (bordered), ghost (toolbar), icon (ghost, always with `title` and `aria-label`), small (`.sm`) inside cards.
- **Segmented control** for 2–5 exclusive views or modes.
- **Cards** hold one figure or one table with a title row; figure cards end the title row with PNG, SVG, PDF buttons.
- **Chips** for states: `ok` (green), `warn` (orange), `bad` (red), neutral.
- **Flags**: tinted rows for QC messages, worst first.
- **Dialogs**: `Kit.dlg` / `Kit.ask` (never `alert`, `confirm` or `prompt`). Title, body, Cancel + primary button on the right. Esc closes.
- **Toasts** for confirmations that need no action (2–3 s, bottom centre).
- **Empty state**: tool icon, headline in the form "X in, Y out.", one or two sentences, primary button for the demo, secondary for Open / Paste, supported formats as a note.
- **Status bar**: what is loaded and its size on the left, Imprint and Privacy on the right.

## 8. Figures and exports

- Axes always carry quantity and unit, for example "Concentration (pg/mL)".
- Every figure exports as PNG, SVG (vector figures) and PDF. Every tool has a **PDF report** (`⌘P`): A4, light colours, title, subtitle with the date, tables that repeat their header, page numbers.
- CSV exports include units in the header and the settings used.

## 9. Keyboard

| Key | Action |
|---|---|
| ⌘K / Ctrl+K | Search commands |
| ? | Keyboard shortcuts |
| ⌘O / Ctrl+O | Open files |
| ⌘P / Ctrl+P | PDF report |
| ⌘Z / ⇧⌘Z | Undo / redo |
| Esc | Close menus and dialogs, cancel the current tool |

Shortcuts never fire while the user types in a field (`Kit.typing`).

## 10. Writing

- Sentence case, short labels, verbs for actions ("Export results (CSV)").
- Units with a space: "5 µL", "37 °C"; percent with a space: "12 %".
- Numbers: up to four significant digits in the interface, full precision in exports.
- Warnings say what happened and what to do: "Samples above ULOQ need a higher dilution."

## 11. Accessibility

- Contrast at least 4.5 : 1 for text in both themes.
- Every icon button has a `title` and `aria-label`; menus and the switcher work with the keyboard (arrows, Enter, Esc).
- Visible focus outline (accent colour). Respect reduced motion (system setting or LabScale setting).

## 12. Checklist for a new tool

- [ ] Uses `kit.css`, `kit.js`, `pdf.js`, `shell.js`; `Kit.init` with `report`, `menus`, `keys`.
- [ ] Empty state with demo, `?demo` URL shortcut.
- [ ] File menu order, Help menu from `Kit.init`, PDF report, figure buttons.
- [ ] Listed in the tool registry in `kit/shell.js` and on the landing page.
- [ ] Works at 375 px width, in light and dark, with no console errors.
