// Core data model for AuSchematic.
// All coordinates are in millimetres on the sheet (SVG user units = mm).

export const FORMAT_ID = 'auschematic';
export const FORMAT_VERSION = 2;
export const GRID = 5; // snap grid in mm

export type Pt = { x: number; y: number };

// ---------- Symbol definitions (built-in and custom) ----------

export type Prim =
  | { t: 'line'; x1: number; y1: number; x2: number; y2: number; w?: number; dash?: boolean }
  | { t: 'rect'; x: number; y: number; w: number; h: number; fill?: boolean; sw?: number; dash?: boolean }
  | { t: 'circle'; cx: number; cy: number; r: number; fill?: boolean; sw?: number }
  /** Centre-point arc: angles in degrees, 0 = right, counter-clockwise from a1 to a2. */
  | { t: 'arc'; cx: number; cy: number; r: number; a1: number; a2: number; sw?: number }
  | { t: 'poly'; pts: number[]; closed?: boolean; fill?: boolean; sw?: number }
  | { t: 'path'; d: string; fill?: boolean; sw?: number }
  | { t: 'text'; x: number; y: number; text: string; size?: number; anchor?: 'start' | 'middle' | 'end' };

export interface ConnPoint {
  x: number;
  y: number;
  name?: string;
}

export interface SymbolDef {
  id: string;
  name: string;
  category: string;
  /** Prefix for the auto-generated device tag, e.g. "Q" gives -Q1, -Q2 ... */
  tagPrefix?: string;
  /** Primitives drawn relative to the symbol origin (0,0). */
  prims: Prim[];
  /** Connection points relative to the origin; wires snap to these. */
  conns: ConnPoint[];
  /** Where the device tag text sits, relative to origin. */
  tagPos?: Pt;
  /** Junction symbols have no tag and render a little bolder. */
  junction?: boolean;
  custom?: boolean;
  /**
   * The symbol takes a Rating line (ANSI device number, trip value, kVA ...).
   * The text is the hint shown in the properties panel.
   */
  rating?: string;
  /** Rating a new instance starts with, e.g. the ANSI number of a relay. */
  ratingDefault?: string;
}

/** Text primitives may contain this; it is replaced by the instance's rating. */
export const RATING_TOKEN = '{rating}';

// ---------- Sheet items ----------

interface ItemBase {
  id: string;
}

export interface SymbolItem extends ItemBase {
  kind: 'symbol';
  symbolId: string;
  x: number;
  y: number;
  rot: 0 | 90 | 180 | 270;
  mirror?: boolean;
  tag?: string;
  label?: string;
  /** Per-instance connection point labels, keyed by connection index. Override the symbol's own names. */
  pinLabels?: Record<string, string>;
  /** Hide connection point labels for this symbol. */
  hidePins?: boolean;
  /** Text options for the tag / function text: offset from its default place (mm), alignment, height. */
  tagDx?: number;
  tagDy?: number;
  tagAlign?: TextAlign;
  tagSize?: number;
  /** Rating line: ANSI device number, trip value, kVA rating ... */
  rating?: string;
}

/** A wire is an orthogonal polyline drawn by clicking corner points. */
export interface WireItem extends ItemBase {
  kind: 'wire';
  pts: Pt[];
  color?: string;
  /** Wire label: number, conductor size and colour code, e.g. 245, 12AWG, BK. */
  wireNo?: string;
  wireSize?: string;
  wireColor?: string;
  /** Where the label sits along the wire, 0 = start, 1 = end (default 0.5). */
  labelT?: number;
  /** Label angle in degrees (default 0). */
  labelRot?: number;
  /** Label text height in mm (default 2.5) and colour. */
  labelSize?: number;
  labelColor?: string;
  /** Line width in mm (default 0.35). */
  sw?: number;
  dash?: boolean;
}

export interface LineItem extends ItemBase {
  kind: 'line';
  pts: [Pt, Pt];
  sw?: number;
  color?: string;
  dash?: boolean;
}

export interface PolylineItem extends ItemBase {
  kind: 'polyline';
  pts: Pt[];
  sw?: number;
  color?: string;
  dash?: boolean;
}

export interface RectItem extends ItemBase {
  kind: 'rect';
  x: number;
  y: number;
  w: number;
  h: number;
  sw?: number;
  color?: string;
  dash?: boolean;
}

export interface CircleItem extends ItemBase {
  kind: 'circle';
  cx: number;
  cy: number;
  r: number;
  sw?: number;
  color?: string;
  dash?: boolean;
}

/** Centre-point arc. Angles in degrees, 0 = right, counter-clockwise from a1 to a2. */
export interface ArcItem extends ItemBase {
  kind: 'arc';
  cx: number;
  cy: number;
  r: number;
  a1: number;
  a2: number;
  sw?: number;
  color?: string;
  dash?: boolean;
}

export interface TextItem extends ItemBase {
  kind: 'text';
  x: number;
  y: number;
  text: string;
  size?: number;
  color?: string;
  align?: TextAlign;
}

/**
 * Cable tag: drawn as a diagonal "cable definition" line across the wires it
 * groups (Eplan style) with a label holding cable number, size and type.
 */
export interface CableItem extends ItemBase {
  kind: 'cable';
  pts: [Pt, Pt];
  cableNo: string;
  size: string;
  type?: string;
  /** Label position relative to the second point. */
  labelDx?: number;
  labelDy?: number;
}

/**
 * Location box (Eplan-style "+" location designation): a dash-dot rectangle
 * standing for an enclosure, room, field position and so on. A device whose
 * insertion point lies inside it is at that location.
 */
export interface LocationItem extends ItemBase {
  kind: 'location';
  x: number;
  y: number;
  w: number;
  h: number;
  /** Location designation, e.g. "+CAB1". */
  loc: string;
  description?: string;
  color?: string;
}

/**
 * Jump point: the wire leaves here and carries on at every other jump point
 * with the same name (on this sheet or another). The point (x, y) is its
 * connection point; the arrow points in direction `rot` (0 right, 90 up,
 * 180 left, 270 down).
 */
export interface JumpItem extends ItemBase {
  kind: 'jump';
  x: number;
  y: number;
  name: string;
  rot?: 0 | 90 | 180 | 270;
  color?: string;
}

export type Item =
  | JumpItem
  | LocationItem
  | SymbolItem
  | WireItem
  | LineItem
  | PolylineItem
  | RectItem
  | CircleItem
  | ArcItem
  | TextItem
  | CableItem;

export type ItemKind = Item['kind'];

// ---------- Sheets & project ----------

export type PaperSize = 'A4' | 'A3' | 'A2' | 'A1' | 'ANSI A' | 'ANSI B' | 'ANSI C' | 'ANSI D';

export const PAPER: Record<PaperSize, { w: number; h: number }> = {
  A4: { w: 297, h: 210 },
  A3: { w: 420, h: 297 },
  A2: { w: 594, h: 420 },
  A1: { w: 841, h: 594 },
  // ANSI Y14.1: A 11×8.5 in, B 17×11 in, C 22×17 in, D 34×22 in
  'ANSI A': { w: 279.4, h: 215.9 },
  'ANSI B': { w: 431.8, h: 279.4 },
  'ANSI C': { w: 558.8, h: 431.8 },
  'ANSI D': { w: 863.6, h: 558.8 },
};

export interface TitleBlock {
  title: string;
  drawingNo: string;
  revision: string;
  drawnBy: string;
  checkedBy: string;
  date: string;
}

/** What a page is: a drawing, or a page generated from the project data. */
export type SheetKind = 'schematic' | 'title' | 'bom' | 'cables';

export type TextAlign = 'start' | 'middle' | 'end';

export interface Sheet {
  id: string;
  name: string;
  /** Default 'schematic'. Title, BOM and cable list pages are generated; items drawn on them are kept too. */
  kind?: SheetKind;
  /** BOM pages: one line per part per device (default) or totals per part number. */
  bomLayout?: 'device' | 'summary';
  /** BOM pages: line order (default by tag). */
  bomSort?: 'manufacturer' | 'partNo' | 'location';
  paper: PaperSize;
  portrait?: boolean;
  border: boolean;
  titleBlock: TitleBlock;
  items: Item[];
}

/** One orderable part of a device (bill of materials line). */
export interface Part {
  manufacturer: string;
  partNo: string;
  description?: string;
  qty: number;
}

/**
 * Device data, keyed by device tag in Project.devices. Every symbol carrying
 * the same tag (coil, contacts, ...) belongs to the same device.
 */
export interface DeviceInfo {
  parts: Part[];
}

/** One entry in the project's revision history. */
export interface Revision {
  rev: string;
  date: string;
  description: string;
  by?: string;
  checked?: string;
}

export interface Project {
  format: typeof FORMAT_ID;
  version: number;
  name: string;
  company?: string;
  /** Shown on title pages. */
  description?: string;
  customer?: string;
  site?: string;
  /** Revision history, oldest first. Shown on title pages. */
  revisions?: Revision[];
  sheets: Sheet[];
  customSymbols: SymbolDef[];
  /** Device data (parts for the BOM), keyed by device tag such as "-Q1". */
  devices?: Record<string, DeviceInfo>;
  /** File > Standards: sizes in mm² or AWG, colour codes, paper family. Absent = IEC. */
  standards?: { sizes?: 'mm2' | 'awg'; colours?: 'iec' | 'us'; paper?: 'iso' | 'ansi' };
}

// ---------- Helpers ----------

let idCounter = 0;
export function uid(prefix = 'i'): string {
  idCounter = (idCounter + 1) % 1e6;
  return `${prefix}${Date.now().toString(36)}${idCounter.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export function today(): string {
  return new Date().toISOString().slice(0, 10);
}

export function newSheet(n: number, kind: SheetKind = 'schematic'): Sheet {
  const names: Record<SheetKind, string> = { schematic: `Sheet ${n}`, title: 'Title page', bom: 'Bill of materials', cables: 'Cable list' };
  return {
    id: uid('s'),
    name: names[kind],
    ...(kind === 'schematic' ? {} : { kind }),
    paper: 'A3',
    border: true,
    titleBlock: {
      title: kind === 'schematic' ? `Sheet ${n}` : names[kind],
      drawingNo: '',
      revision: 'A',
      drawnBy: '',
      checkedBy: '',
      date: today(),
    },
    items: [],
  };
}

export function newProject(name = 'Untitled project'): Project {
  return {
    format: FORMAT_ID,
    version: FORMAT_VERSION,
    name,
    sheets: [newSheet(1)],
    customSymbols: [],
    devices: {},
  };
}

export function sheetSize(s: Sheet): { w: number; h: number } {
  const p = PAPER[s.paper];
  return s.portrait ? { w: p.h, h: p.w } : p;
}

export function snap(v: number, g = GRID): number {
  return Math.round(v / g) * g;
}

export function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v));
}

/** The revision after this one: A → B, Z → AA, 3 → 4, P1 → P2. */
export function nextRevision(rev: string): string {
  const r = rev.trim();
  if (!r) return 'A';
  const m = /^(.*?)(\d+)$/.exec(r);
  if (m) return `${m[1]}${Number(m[2]) + 1}`;
  if (/^[A-Z]+$/.test(r)) {
    const chars = r.split('');
    let i = chars.length - 1;
    while (i >= 0 && chars[i] === 'Z') chars[i--] = 'A';
    if (i < 0) chars.unshift('A');
    else chars[i] = String.fromCharCode(chars[i].charCodeAt(0) + 1);
    return chars.join('');
  }
  if (/^[a-z]+$/.test(r)) return nextRevision(r.toUpperCase()).toLowerCase();
  return `${r}.1`;
}
