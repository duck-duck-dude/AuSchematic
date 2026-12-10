# AuSchematic file format (`.ausch`, version 2)

A project is a single UTF-8 JSON file, pretty-printed with two-space indents,
so it can be read, diffed and edited by hand. All coordinates and sizes are in
millimetres; the origin is the top-left corner of the sheet and Y grows
downwards. Wires snap to a 5 mm grid.

```jsonc
{
  "format": "auschematic",       // required, identifies the file
  "version": 2,                  // format version (1 files still open)
  "name": "Demo substation",     // project name (title block)
  "company": "Example Co.",      // optional (title block)
  "description": "…",            // optional, shown on title pages, with "customer" and "site"
  "revisions": [                 // optional revision history, oldest first
    { "rev": "A", "date": "2026-12-09", "description": "First issue", "by": "BS", "checked": "" }
  ],
  "sheets": [ /* Sheet */ ],
  "customSymbols": [ /* SymbolDef */ ],
  "standards": { "sizes": "awg", "colours": "us", "paper": "ansi" }, // optional (File > Standards); default mm2 / iec / iso
  "devices": {                   // optional: parts for the bill of materials, keyed by device tag
    "-Q1": { "parts": [
      { "manufacturer": "Schneider", "partNo": "LV429630", "description": "NSX100F", "qty": 1 },
      { "manufacturer": "Schneider", "partNo": "LV429387", "description": "Aux contact OF", "qty": 1 }
    ] }
  }
}
```

All symbols that share a tag form one device, so the parts of `-K1` belong to
its coil and contacts together.

## Sheet

```jsonc
{
  "id": "sh1",
  "name": "MV single-line",      // tab name
  "kind": "bom",                 // optional: title | bom | cables (generated pages); default schematic
  "bomLayout": "device",         // BOM pages: device | summary
  "bomSort": "manufacturer",     // BOM pages, optional: manufacturer | partNo (default tag)
  "paper": "A3",                 // A4 | A3 | A2 | A1 | ANSI A | ANSI B | ANSI C | ANSI D
  "portrait": false,             // optional, default landscape
  "border": true,                // draw frame, zones and title block
  "titleBlock": { "title": "", "drawingNo": "", "revision": "", "drawnBy": "", "checkedBy": "", "date": "" },
  "items": [ /* Item */ ]
}
```

The order of `sheets` is the page order.

## Items

Every item has a unique `id` and a `kind`.

| kind | fields |
| --- | --- |
| `symbol` | `symbolId`, `x`, `y`, `rot` (0/90/180/270), `mirror?`, `tag?` (e.g. `-Q1`), `label?` (function text, `\n` for new lines), `pinLabels?` (connection point labels by index, e.g. `{ "0": "L1" }`), `hidePins?`, `tagDx?`/`tagDy?`/`tagAlign?`/`tagSize?` (text options), `rating?` (Rating line: ANSI number, trip value, kVA ...; absent = the symbol's `ratingDefault`, `""` = none) |
| `wire` | `pts`: list of `{x, y}` corners (right angles), `color?`, `sw?` (line width, default 0.35), `dash?`, wire label: `wireNo?`, `wireSize?`, `wireColor?`, `labelT?` (0–1 along the wire, default 0.5), `labelRot?` (degrees), `labelSize?` (mm, default 2.5), `labelColor?` |
| `line` | `pts`: two points, `sw?` line width, `color?`, `dash?` |
| `polyline` | `pts`, `sw?`, `color?`, `dash?` |
| `rect` | `x`, `y`, `w`, `h`, `sw?`, `color?`, `dash?` |
| `circle` | `cx`, `cy`, `r`, `sw?`, `color?`, `dash?` |
| `arc` | `cx`, `cy`, `r`, `a1`, `a2` (degrees, 0 = right, counter-clockwise from `a1` to `a2`), `sw?`, `color?`, `dash?` |
| `text` | `x`, `y`, `text`, `size?` (mm), `color?`, `align?` (`start`/`middle`/`end`) |
| `location` | `x`, `y`, `w`, `h`, `loc` (e.g. `+CAB1`), `description?`, `color?`: location box; symbols whose insertion point is inside are at that location (smallest box wins) |
| `cable` | `pts`: two points of the cable line, `cableNo`, `size`, `type?`, `labelDx?`, `labelDy?` |
| `jump` | `x`, `y` (connection point), `name`, `rot?` (0 right, 90 up, 180 left, 270 down), `color?`: jump point; jump points with the same name are joined |

`symbolId` refers to a built-in symbol (for example `cb.3p`, `tr.dyn`,
`tl.recloser`) or to the `id` of an entry in `customSymbols`.

## Symbol definitions

Custom symbols (and the built-in ones in `src/symbols/`) use the same shape:

```jsonc
{
  "id": "u1",
  "name": "My device",
  "category": "Custom",
  "tagPrefix": "K",              // device tags become -K1, -K2 ...
  "junction": false,             // junctions get no device tag
  "tagPos": { "x": 8, "y": 5 },  // where the tag is drawn, relative to the origin
  "rating": "e.g. 16 A",         // optional: the symbol takes a Rating line; this is the hint
  "ratingDefault": "51",         // optional: rating a new instance shows until changed
  "conns": [ { "x": 0, "y": 0, "name": "A1" }, { "x": 0, "y": 20, "name": "A2" } ],
  "prims": [
    { "t": "line", "x1": 0, "y1": 0, "x2": 0, "y2": 5, "w": 0.35, "dash": false },
    { "t": "rect", "x": -5, "y": 5, "w": 10, "h": 10, "fill": false },
    { "t": "circle", "cx": 0, "cy": 10, "r": 3, "fill": false },
    { "t": "poly", "pts": [0, 0, 5, 5, 0, 10], "closed": false, "fill": false },
    { "t": "arc", "cx": 0, "cy": 10, "r": 4, "a1": 0, "a2": 180 },
    { "t": "path", "d": "M 0 0 A 2 2 0 0 1 0 4" },
    { "t": "text", "x": 0, "y": 11, "text": "I>", "size": 3.5, "anchor": "middle" }
  ]
}
```

A text primitive may contain `{rating}`; it is replaced by the instance's
rating (the generic ANSI relay draws its device number this way), and the
rating is then not repeated under the tag.

Connection points should sit on the 5 mm grid so wires meet them.

A custom symbol library exported on its own (`.auschlib`) is
`{ "format": "auschematic-symbols", "version": 1, "symbols": [ ... ] }`.

## Compatibility

Files with a higher `version` than the app supports are refused with a
message. Missing optional fields are filled with defaults when a file is
opened.
