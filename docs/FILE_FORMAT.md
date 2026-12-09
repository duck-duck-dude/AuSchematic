# AuSchematic file format (`.ausch`, version 1)

A project is a single UTF-8 JSON file, pretty-printed with two-space indents,
so it can be read, diffed and edited by hand. All coordinates and sizes are in
millimetres; the origin is the top-left corner of the sheet and Y grows
downwards. Wires snap to a 5 mm grid.

```jsonc
{
  "format": "auschematic",       // required, identifies the file
  "version": 1,                  // format version
  "name": "Demo substation",     // project name (title block)
  "company": "Example Co.",      // optional (title block)
  "sheets": [ /* Sheet */ ],
  "customSymbols": [ /* SymbolDef */ ]
}
```

## Sheet

```jsonc
{
  "id": "sh1",
  "name": "MV single-line",      // tab name
  "paper": "A3",                 // A4 | A3 | A2 | A1
  "portrait": false,             // optional, default landscape
  "border": true,                // draw frame, zones and title block
  "titleBlock": { "title": "", "drawingNo": "", "revision": "", "drawnBy": "", "checkedBy": "", "date": "" },
  "items": [ /* Item */ ]
}
```

## Items

Every item has a unique `id` and a `kind`.

| kind | fields |
| --- | --- |
| `symbol` | `symbolId`, `x`, `y`, `rot` (0/90/180/270), `mirror?`, `tag?` (e.g. `-Q1`), `label?` (function text, `\n` for new lines) |
| `wire` | `pts`: list of `{x, y}` corners (right angles), `color?` |
| `line` | `pts`: two points, `sw?` line width, `color?`, `dash?` |
| `polyline` | `pts`, `sw?`, `color?`, `dash?` |
| `rect` | `x`, `y`, `w`, `h`, `sw?`, `color?`, `dash?` |
| `circle` | `cx`, `cy`, `r`, `sw?`, `color?`, `dash?` |
| `text` | `x`, `y`, `text`, `size?` (mm), `color?` |
| `cable` | `pts`: two points of the cable line, `cableNo`, `size`, `type?`, `labelDx?`, `labelDy?` |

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
  "conns": [ { "x": 0, "y": 0, "name": "A1" }, { "x": 0, "y": 20, "name": "A2" } ],
  "prims": [
    { "t": "line", "x1": 0, "y1": 0, "x2": 0, "y2": 5, "w": 0.35, "dash": false },
    { "t": "rect", "x": -5, "y": 5, "w": 10, "h": 10, "fill": false },
    { "t": "circle", "cx": 0, "cy": 10, "r": 3, "fill": false },
    { "t": "poly", "pts": [0, 0, 5, 5, 0, 10], "closed": false, "fill": false },
    { "t": "path", "d": "M 0 0 A 2 2 0 0 1 0 4" },
    { "t": "text", "x": 0, "y": 11, "text": "I>", "size": 3.5, "anchor": "middle" }
  ]
}
```

Connection points should sit on the 5 mm grid so wires meet them.

A custom symbol library exported on its own (`.auschlib`) is
`{ "format": "auschematic-symbols", "version": 1, "symbols": [ ... ] }`.

## Compatibility

Files with a higher `version` than the app supports are refused with a
message. Missing optional fields are filled with defaults when a file is
opened.
