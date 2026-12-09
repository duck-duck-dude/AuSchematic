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
- **IEC 60617-style symbol library, 182 symbols in 20 categories:** circuit
  breakers 1 to 4-pole (plain, thermal-magnetic, RCD/RCBO), switchgear
  (disconnectors, switch-disconnectors, contactors, earthing switches, HV
  breakers incl. withdrawable), transmission (recloser, sectionaliser, CTs,
  VTs), protective devices (fuses, drop-out fuse, surge arrester, earth fault
  indicator), protection relays (50/51, 50N, 67, 87, 21, 27, 59, 81, 79, 49,
  86), transformers (2- and 3-winding, Dyn, YNyn, auto, winding form,
  earthing/zigzag), control contacts (pushbuttons, e-stop, selector, key,
  limit, pressure, float, temperature, timer contacts), coils and relays,
  measuring instruments, signalling, terminals and connectors, cables, power
  sources, machines, semiconductors, passive components, converters and
  substation equipment (reactors, capacitor banks, NER, Petersen coil, line
  trap, CVT, ...).
- **Drag and drop** symbols from the library onto the sheet, or click one and
  click to place it repeatedly (`R` rotates, `M` mirrors while placing).
  Device tags are numbered automatically per letter (-Q1, -Q2, -K1 ...).
- **Drawing tools:** line, polyline, rectangle, circle and text, with line
  width, colour and dash options.
- **Cable tags:** the cable tool (`K`) draws a cable line across the wires it
  carries with a label for cable number, size and an optional type. Common
  sizes and types are suggested.
- **Tabs:** main tabs for the schematic, the symbol creator and project
  reports, and sheet tabs along the bottom (add, rename by double-click,
  duplicate, delete).
- **Custom symbol creator:** draw with lines, polylines, rectangles, circles
  and text, add named connection points and the tag position, or start from
  any built-in symbol and change it. Custom symbols are stored in the project
  and can be exported/imported as a library file.
- **Sheet border:** A4 to A1, landscape or portrait, with zone numbering and a
  title block (project, title, drawing number, revision, drawn/checked, date,
  sheet n of m).
- **Editable save format:** `.ausch` files are pretty-printed JSON; see
  [docs/FILE_FORMAT.md](docs/FILE_FORMAT.md).
- **Reports:** cable list and device list with CSV export; click a row to jump
  to it on its sheet.
- **Output:** export the current sheet as SVG, or print all sheets (choose
  "Save as PDF" in the print dialog for a PDF).
- Undo/redo, copy/paste, window and crossing selection, zoom and pan.

An example project is in [examples/demo-substation.ausch](examples/demo-substation.ausch):
open it with **Open…** or drop it onto the window.

## Keyboard shortcuts

| Key | Action |
| --- | --- |
| `S` / `Esc` | Select tool / cancel |
| `W` | Wire |
| `L`, `P`, `B`, `C`, `T` | Line, polyline, rectangle, circle, text |
| `K` | Cable tag |
| `R`, `M` | Rotate, mirror |
| `Del` | Delete selection |
| Arrow keys | Nudge selection by 5 mm |
| `Ctrl+C` / `Ctrl+V` / `Ctrl+D` / `Ctrl+X` | Copy / paste / duplicate / cut |
| `Ctrl+A` | Select all |
| `Ctrl+Z` / `Ctrl+Y` | Undo / redo |
| `Ctrl+S` / `Ctrl+O` | Save / open |
| `F` | Fit sheet to window |
| Wheel, middle-drag, `Space`+drag | Zoom, pan |

Drag from left to right for a window selection (items fully inside), from
right to left for a crossing selection (anything touched).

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
- `src/panels/` – library, properties, sheet tabs, symbol creator, reports

## Not in this version

Automatic wire numbering, cross-references between coils and contacts,
terminal strip and cable reports per core, and DXF/DWG import/export are not
built yet. The symbols are drawn after IEC 60617 conventions by hand, not
copied from the standard's official artwork.
