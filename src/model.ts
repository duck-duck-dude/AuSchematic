// Core data model for AuSchematic.
// All coordinates are in millimetres on the sheet (SVG user units = mm).

export const FORMAT_ID = 'auschematic';
export const FORMAT_VERSION = 1;
export const GRID = 5; // snap grid in mm

export type Pt = { x: number; y: number };

// ---------- Symbol definitions (built-in and custom) ----------

export type Prim =
  | { t: 'line'; x1: number; y1: number; x2: number; y2: number; w?: number; dash?: boolean }
  | { t: 'rect'; x: number; y: number; w: number; h: number; fill?: boolean; sw?: number; dash?: boolean }
  | { t: 'circle'; cx: number; cy: number; r: number; fill?: boolean; sw?: number }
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
}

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
}

/** A wire is an orthogonal polyline drawn by clicking corner points. */
export interface WireItem extends ItemBase {
  kind: 'wire';
  pts: Pt[];
  color?: string;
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

export interface TextItem extends ItemBase {
  kind: 'text';
  x: number;
  y: number;
  text: string;
  size?: number;
  color?: string;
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

export type Item =
  | SymbolItem
  | WireItem
  | LineItem
  | PolylineItem
  | RectItem
  | CircleItem
  | TextItem
  | CableItem;

export type ItemKind = Item['kind'];

// ---------- Sheets & project ----------

export type PaperSize = 'A4' | 'A3' | 'A2' | 'A1';

export const PAPER: Record<PaperSize, { w: number; h: number }> = {
  A4: { w: 297, h: 210 },
  A3: { w: 420, h: 297 },
  A2: { w: 594, h: 420 },
  A1: { w: 841, h: 594 },
};

export interface TitleBlock {
  title: string;
  drawingNo: string;
  revision: string;
  drawnBy: string;
  checkedBy: string;
  date: string;
}

export interface Sheet {
  id: string;
  name: string;
  paper: PaperSize;
  portrait?: boolean;
  border: boolean;
  titleBlock: TitleBlock;
  items: Item[];
}

export interface Project {
  format: typeof FORMAT_ID;
  version: number;
  name: string;
  company?: string;
  sheets: Sheet[];
  customSymbols: SymbolDef[];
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

export function newSheet(n: number): Sheet {
  return {
    id: uid('s'),
    name: `Sheet ${n}`,
    paper: 'A3',
    border: true,
    titleBlock: {
      title: `Sheet ${n}`,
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
