// Serialisation of the .ausch project format (pretty-printed JSON).
// Pure functions only, so they can be unit tested without a DOM.
import { FORMAT_ID, FORMAT_VERSION, PAPER, type Item, type Project, type Sheet, type SymbolDef } from './model';

export class FormatError extends Error {}

export function serializeProject(p: Project): string {
  const out: Project = { ...p, format: FORMAT_ID, version: FORMAT_VERSION };
  return JSON.stringify(out, null, 2) + '\n';
}

const ITEM_KINDS = new Set(['symbol', 'wire', 'line', 'polyline', 'rect', 'circle', 'text', 'cable']);

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function checkItem(it: unknown, where: string): Item {
  if (!isObj(it)) throw new FormatError(`${where}: item is not an object`);
  if (typeof it.id !== 'string') throw new FormatError(`${where}: item has no id`);
  if (typeof it.kind !== 'string' || !ITEM_KINDS.has(it.kind)) throw new FormatError(`${where}: unknown item kind "${String(it.kind)}"`);
  if (it.kind === 'symbol' && typeof it.symbolId !== 'string') throw new FormatError(`${where}: symbol item without symbolId`);
  if ((it.kind === 'wire' || it.kind === 'polyline' || it.kind === 'line' || it.kind === 'cable') && !Array.isArray(it.pts))
    throw new FormatError(`${where}: ${it.kind} without pts`);
  if (it.kind === 'cable') {
    it.cableNo = typeof it.cableNo === 'string' ? it.cableNo : '';
    it.size = typeof it.size === 'string' ? it.size : '';
  }
  if (it.kind === 'symbol' && ![0, 90, 180, 270].includes(it.rot as number)) it.rot = 0;
  return it as unknown as Item;
}

function checkSheet(s: unknown, i: number): Sheet {
  if (!isObj(s)) throw new FormatError(`sheet ${i + 1} is not an object`);
  if (typeof s.id !== 'string') throw new FormatError(`sheet ${i + 1} has no id`);
  if (!Array.isArray(s.items)) throw new FormatError(`sheet ${i + 1} has no items list`);
  const sheet = s as unknown as Sheet;
  if (!(sheet.paper in PAPER)) sheet.paper = 'A3';
  if (typeof sheet.name !== 'string') sheet.name = `Sheet ${i + 1}`;
  if (typeof sheet.border !== 'boolean') sheet.border = true;
  sheet.titleBlock = {
    title: '',
    drawingNo: '',
    revision: '',
    drawnBy: '',
    checkedBy: '',
    date: '',
    ...(isObj(s.titleBlock) ? (s.titleBlock as object) : {}),
  };
  sheet.items = s.items.map((it, j) => checkItem(it, `sheet "${sheet.name}" item ${j + 1}`));
  return sheet;
}

function checkSymbol(d: unknown, i: number): SymbolDef {
  if (!isObj(d) || typeof d.id !== 'string' || !Array.isArray(d.prims) || !Array.isArray(d.conns))
    throw new FormatError(`custom symbol ${i + 1} is malformed`);
  const def = d as unknown as SymbolDef;
  def.custom = true;
  def.category = def.category || 'Custom';
  def.name = def.name || def.id;
  return def;
}

/** Parse and validate a project file. Throws FormatError with a readable message. */
export function parseProject(text: string): Project {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (e) {
    throw new FormatError(`Not valid JSON: ${(e as Error).message}`);
  }
  if (!isObj(raw)) throw new FormatError('File does not contain a project object');
  if (raw.format !== FORMAT_ID) throw new FormatError('This is not an AuSchematic project (missing "format": "auschematic")');
  const version = typeof raw.version === 'number' ? raw.version : 0;
  if (version > FORMAT_VERSION) throw new FormatError(`Project was saved by a newer version (format ${version}); this build reads up to ${FORMAT_VERSION}`);
  if (!Array.isArray(raw.sheets) || raw.sheets.length === 0) throw new FormatError('Project has no sheets');
  return {
    format: FORMAT_ID,
    version: FORMAT_VERSION,
    name: typeof raw.name === 'string' ? raw.name : 'Untitled project',
    company: typeof raw.company === 'string' ? raw.company : undefined,
    sheets: raw.sheets.map(checkSheet),
    customSymbols: Array.isArray(raw.customSymbols) ? raw.customSymbols.map(checkSymbol) : [],
  };
}

/** Standalone symbol library file (for sharing custom symbols between projects). */
export function serializeLibrary(defs: SymbolDef[]): string {
  return JSON.stringify({ format: 'auschematic-symbols', version: 1, symbols: defs }, null, 2) + '\n';
}

export function parseLibrary(text: string): SymbolDef[] {
  const raw = JSON.parse(text);
  if (!isObj(raw) || raw.format !== 'auschematic-symbols' || !Array.isArray(raw.symbols)) throw new FormatError('Not an AuSchematic symbol library file');
  return raw.symbols.map(checkSymbol);
}
