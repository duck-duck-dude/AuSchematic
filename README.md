# AuSchematic

Basic electrical schematic drafting in the browser, with an Eplan-like way of
working and none of the heavy add-ons. It runs as a small Docker container;
you open it in any modern browser.

## Run it

```sh
docker compose up -d --build
```

Then open <http://localhost:8080>. To stop it: `docker compose down`.

Without Compose:

```sh
docker build -t auschematic .
docker run -d -p 8080:8080 --name auschematic auschematic
```

The container is just nginx serving a static web app. Your drawings never
leave your machine: projects are saved as files through the browser, and the
current project is also autosaved in the browser's local storage.

## Features

- **Drawing by clicks, Eplan style.** The wire tool (`W`) draws right-angled
  wires: click to start, click each corner, and click a connection point (or
  double-click / right-click / Enter) to finish. Wires and the cursor snap to
  the 5 mm grid and to symbol connection points. Moving a symbol drags the
  wires attached to it along and keeps them square.
- **Junctions are symbols**, as in Eplan: right-angle corner, T-junction,
  cross junction, junction dot, crossing without connection, and multiplexed
  cable symbols (2/3/4/5/n-conductor single-line markers and "n wires into one
  cable" bundles), plus screened cable and twisted pair.
- **IEC 60617-style symbol library, 192 symbols in 20 categories:** circuit
  breakers 1 to 4-pole (plain, thermal-magnetic, RCD/RCBO), switchgear
  (disconnectors, switch-disconnectors, contactors, earthing switches, HV
  breakers incl. withdrawable), transmission (recloser, sectionaliser, CTs,
  VTs), protective devices (fuses, drop-out fuse, surge arrester, earth fault
  indicator), protection relays (50/51, 50N, 67, 87, 21, 27, 59, 81, 79, 49,
  86, 25, 32, 46, 50BF, 51V, 87T, 87B, 87L, plus a generic ANSI relay and a
  multifunction relay whose numbers you type in; every relay has an unnamed
  connection point on each of its four sides, labelled per instance as you
  like), transformers (2- and 3-winding, Dyn, YNyn, auto, winding form,
  earthing/zigzag), control contacts (pushbuttons, e-stop, selector, key,
  limit, pressure, float, temperature, timer contacts), coils and relays,
  measuring instruments, signalling, terminals and connectors, cables, power
  sources, machines, semiconductors, passive components, converters and
  substation equipment (reactors, capacitor banks, NER, Petersen coil, line
  trap, CVT, ...). The search box has a × to clear it (or press Esc), and
  **Collapse all / Expand all** folds the categories.
- **Rating line:** breakers, fuses, reclosers, relays, transformers, CTs/VTs,
  power supplies, converters, sources, machines and passive parts have a
  **Rating** field in the properties panel (trip value, ANSI device number,
  kVA, ratio ...), shown under the device tag. Protection relays start with
  their ANSI number (e.g. 50/51), which you can change or clear.
- **Drag and drop** symbols from the library onto the sheet, or click one and
  click to place it repeatedly (`R` rotates, `M` mirrors while placing).
  Device tags are numbered automatically per letter (-Q1, -Q2, -K1 ...).
- **Drawing tools:** line, polyline, rectangle, circle, centre-point arc
  (`A`: centre, start, end; the arc follows the way you move round the
  centre, Shift snaps to 15°) and text, with line width, colour and dash
  options. Select a rectangle, circle, arc, line or location box and drag its
  corner (or end) handles to resize it.
- **Cable tags:** the cable tool (`K`) draws a cable line across the wires it
  carries with a label for cable number, size and an optional type. Common
  sizes and types are suggested.
- **Tabs:** File, Project Overview, Parts and Schematic. The symbol creator
  opens in its own tab when you edit or create a symbol; close it with its ×
  (you are asked to save unsaved changes first).
- **Page navigator:** a Pages panel lists every page in order. Click to open,
  double-click to rename, drag to reorder, × to delete, and add sheets or
  generated pages at the bottom. Page Up / Page Down step through pages.
- **Docking side panels:** Pages, Symbols and Properties can be dragged by
  their header or tab. Drop one on the other side of the screen to dock it
  there, onto another panel to group them under tabs, onto the top or bottom
  of a panel to stack them (two per side at most), or anywhere else to float
  it. Drag the edge of a side to resize it, and the bar between stacked
  panels to share the height. The header buttons undock or move a panel
  across. The layout is remembered in the browser; Settings > Reset panel
  layout restores it.
- **Custom symbol creator:** draw with lines, polylines, rectangles, circles,
  arcs and text, pick a category from the list or add a new one, optionally
  give the symbol a Rating line (a text containing `{rating}` draws the
  rating inside the symbol), add named connection points and the tag position, or start from
  any built-in symbol and change it. Custom symbols are stored in the project
  and can be exported/imported as a library file. **File > Symbols** lists
  them: create, start from a built-in symbol, import, export, rename, change
  category, duplicate, edit and delete.
- **Sheet border:** A4 to A1, landscape or portrait, with zone numbering and a
  title block (project, title, drawing number, revision, drawn/checked, date,
  sheet n of m).
- **Editable save format:** `.ausch` files are pretty-printed JSON; see
  [docs/FILE_FORMAT.md](docs/FILE_FORMAT.md).
- **Devices and BOM:** every symbol with the same tag is one device (a coil
  and its contacts all read `-K1`). Right-click several symbols and choose
  **Group into one device** to give them one tag; **Remove from device** gives
  one its own tag again. Each device can have any number of parts, each with manufacturer,
  part number, description and quantity, edited in the Parts tab. **File > Export** (or the Parts tab) writes the BOM as
  CSV per device, or as a summary totalled by part number.
- **Connection point labels:** each symbol shows its connection point names on
  the sheet; override any of them per symbol in the properties panel, or turn
  them off with **Show conn. labels**.
- **Right-click menu:** rotate, mirror, align (left, right, top, bottom,
  centres), group/ungroup devices, open in the symbol editor, copy, duplicate,
  delete.
- **Reports:** cable list, BOM and device list with CSV export; click a row to
  jump to it on its sheet.
- **Page organizer** (Project Overview tab): add title pages, BOM pages
  (per device or totals per part, sorted by tag, manufacturer or part number)
  and cable list pages next to the schematic sheets, rename them, and drag
  them into order. That order drives the page navigator, printing and PDF. Title
  pages list the project details and a table of contents; long lists run on
  over consecutive pages of the same kind.
- **Text options** (button in the properties panel, right-click menu or
  `Ctrl+B`): edit a symbol's tag and function text, a text item or a cable
  label, nudge it or set exact offsets, change alignment and height. While
  the window is open the arrow keys move the text only. **Profiles** save a
  set of alignment, height and offset under a name (kept in this browser);
  pick one from the list to apply it, − deletes it, the disk icon saves one.
- **Jump points** (tool `J`): mark where a wire leaves and where it carries
  on, on the same sheet or another. Jump points with the same name belong
  together and show the page(s) of their partners (→ 3). Clicking one goes to
  the next partner; Shift+click selects it without jumping. Properties list
  the others with the same name, with Show buttons. `R` turns the arrow.
- **Location boxes** (tool `O`): draw a dash-dot box around an enclosure,
  room or field area and give it a location such as `+CAB1`. A device whose
  insertion point (the cross in the symbol creator) lies inside the box is at
  that location; with nested or overlapping boxes the smallest box wins. The
  location shows in the properties panel, the Parts tab, the device list, BOM
  pages (which can also sort by location) and the BOM export.
- **Revisions** (File > Revisions): **Create new revision** starts the
  next revision (A → B, P1 → P2), writes it into every sheet's title block and
  adds it to the history; edit, add or delete any revision, including older
  ones. Title pages show the history next to the contents.
- **Parts tab:** every BOM line item in one table, filterable. Double-click a
  cell (manufacturer, part number, description, quantity, or the tag to rename
  a device) to edit it; Enter saves, Esc cancels, Tab moves on. BOM CSV exports
  live here too.
- **Settings** (⚙ top right): dark mode for the interface (drawing sheets stay
  white) and a keyboard shortcut editor. Settings are kept in the browser.
- **File tab:** like the File menu in Word or Eplan, a full-page menu with
  Info (project name, company, customer, site and description), Revisions,
  New, Open, Save, Print / PDF and Export: the active page as a PNG or
  JPEG picture (96 to 300 dpi) or SVG, with or without the border and title
  block, and the BOM by device, BOM summary,
  cable list and device list as CSV. Esc or
  **← Back** returns to the drawing. Undo and redo sit as arrows beside the
  logo.
- **Saving:** **Save…** (File > Save, or Ctrl+S) always asks for the file name and folder (browser save
  dialog in Chrome and Edge; elsewhere a file-name prompt, then a download).
- **Output:** export the current sheet as SVG, or print all sheets (choose
  "Save as PDF" in the print dialog for a PDF).
- **Wires** can have their own colour, line width and dashing (Properties).
  Dragging a wire moves only the segment you grab (horizontal segments up or
  down, vertical ones sideways); its two ends stay on their connection points
  and wires ending on the segment follow.
- **Wire labels:** give a wire a number, conductor size and colour code in
  Properties and it shows a label (245 / #12 AWG BK) with a tick across the
  wire; running along the wire, the number sits above it and the size below.
  A bare size takes the unit from File > Standards (14 → #14 AWG, 2.5 →
  2.5 mm²); a size typed with a unit keeps it. Drag the label to slide it along the wire; set its angle, text height
  (2.5 mm by default) and colour in Properties.
- **Standards** (File > Standards): presets for IEC / Europe and US (NEC /
  ANSI), or set each one: conductor sizes in mm² or AWG/kcmil, IEC 60445 or
  NEC colour codes, ISO (A4–A1) or ANSI (A–D) paper. The size, colour, cable
  type and paper lists follow them; a button converts existing pages to the
  nearest paper size of the chosen family. Saved with the project.
- **Grid** (status bar, bottom right): snap step of 5, 2.5, 1.25, 1 or 0.5 mm,
  and a **Dots** checkbox to show or hide the grid. Both are remembered in the
  browser; arrow keys nudge by one grid step.
- Undo/redo, copy/paste, window and crossing selection, zoom and pan.

An example project is in [examples/demo-substation.ausch](examples/demo-substation.ausch):
open it with **File > Open** or drop it onto the window.

## Keyboard shortcuts

Defaults below; change them under ⚙ Settings.

| Key | Action |
| --- | --- |
| `S` / `Esc` | Select tool / cancel |
| `W` | Wire |
| `L`, `P`, `B`, `C`, `T` | Line, polyline, rectangle, circle, text |
| `K` | Cable tag |
| `O` | Location box |
| `R`, `M` | Rotate, mirror |
| `Del` | Delete selection |
| Arrow keys | Nudge selection by 5 mm |
| `Ctrl+C` / `Ctrl+V` / `Ctrl+D` / `Ctrl+X` | Copy / paste / duplicate / cut |
| `Ctrl+A` | Select everything on the sheet (or in the symbol creator) |
| `Ctrl+B` | Edit text (Text options) |
| `Ctrl+Z` / `Ctrl+Y` | Undo / redo |
| `Ctrl+S` / `Ctrl+O` | Save / open |
| `F` | Fit sheet to window |
| Wheel, middle-drag, `Space`+drag | Zoom, pan |

Drag from left to right for a window selection (items fully inside), from
right to left for a crossing selection (anything touched). The symbol creator
selects the same way. In the properties panel, `Enter` applies a field and
`Shift+Enter` starts a new line in multi-line fields such as function text.

## Development

```sh
npm install
npm run dev      # http://localhost:5173
npm test         # unit tests (file format, geometry, symbol library)
npm run build    # type-check and build into dist/
```

Stack: TypeScript and Vite, no UI framework; the drawing is plain SVG in
millimetres. Source layout:

- `src/model.ts` – data model; `src/io.ts` – file format
- `src/symbols/` – built-in symbol library
- `src/editor.ts` – schematic canvas, tools, snapping
- `src/render.ts` – SVG rendering, sheet border and title block
- `src/panels/` – library, properties, page navigator, symbol creator, reports

## Not in this version

Automatic wire numbering, cross-references between coils and contacts,
terminal strip and cable reports per core, and DXF/DWG import/export are not
built yet. The symbols are drawn after IEC 60617 conventions by hand, not
copied from the standard's official artwork.
