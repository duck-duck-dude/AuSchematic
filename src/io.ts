// Serialisation of the .ausch project format (pretty-printed JSON).
// Pure functions only, so they can be unit tested without a DOM.
import { FORMAT_ID, FORMAT_VERSION, PAPER, type DeviceInfo, type Item, type Part, type Project, type Sheet, type SymbolDef } from './model';

export class FormatError extends Error {}

export function serializeProject(p: Project): string {
  const out: Project = { ...p, format: FORMAT_ID, version: FORMAT_VERSION };
  return JSON.stringify(out, null, 2) + '\n';
}

const ITEM_KINDS = new Set(['location', 'symbol', 'wire', 'line', 'polyline', 'rect', 'circle', 'arc', 'text', 'cable', 'jump']);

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
  if (it.kind === 'location') {
    for (const k of ['x', 'y', 'w', 'h']) if (typeof it[k] !== 'number') throw new FormatError(`${where}: location box without ${k}`);
    it.loc = typeof it.loc === 'string' ? it.loc : '';
  }
  if (it.kind === 'jump') {
    for (const k of ['x', 'y']) if (typeof it[k] !== 'number') throw new FormatError(`${where}: jump point without ${k}`);
    it.name = typeof it.name === 'string' ? it.name : '';
    if (![0, 90, 180, 270].includes(it.rot as number)) delete it.rot;
  }
  if (it.kind === 'arc') {
    for (const k of ['cx', 'cy', 'r', 'a1', 'a2']) if (typeof it[k] !== 'number') throw new FormatError(`${where}: arc without ${k}`);
  }
  if (it.kind === 'symbol' && it.rating !== undefined && typeof it.rating !== 'string') delete it.rating;
  if (it.kind === 'cable') {
    it.cableNo = typeof it.cableNo === 'string' ? it.cableNo : '';
    it.size = typeof it.size === 'string' ? it.size : '';
  }
  if (it.kind === 'symbol' && ![0, 90, 180, 270].includes(it.rot as number)) it.rot = 0;
  if (it.kind === 'symbol' && it.pinLabels !== undefined) {
    if (!isObj(it.pinLabels)) delete it.pinLabels;
    else for (const [k, v] of Object.entries(it.pinLabels)) if (typeof v !== 'string' || v === '') delete (it.pinLabels as Record<string, unknown>)[k];
  }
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
  if (sheet.kind !== undefined && !['schematic', 'title', 'bom', 'cables'].includes(sheet.kind)) delete sheet.kind;
  if (sheet.kind === 'schematic') delete sheet.kind;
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
    description: typeof raw.description === 'string' ? raw.description : undefined,
    customer: typeof raw.customer === 'string' ? raw.customer : undefined,
    site: typeof raw.site === 'string' ? raw.site : undefined,
    revisions: Array.isArray(raw.revisions)
      ? raw.revisions.filter(isObj).map((r) => ({
          rev: String(r.rev ?? ''),
          date: String(r.date ?? ''),
          description: String(r.description ?? ''),
          ...(r.by ? { by: String(r.by) } : {}),
          ...(r.checked ? { checked: String(r.checked) } : {}),
        }))
      : undefined,
    sheets: raw.sheets.map(checkSheet),
    customSymbols: Array.isArray(raw.customSymbols) ? raw.customSymbols.map(checkSymbol) : [],
    devices: checkDevices(raw.devices),
    standards: checkStandards(raw.standards),
  };
}

function checkStandards(raw: unknown): Project['standards'] {
  if (!isObj(raw)) return undefined;
  const out: NonNullable<Project['standards']> = {};
  if (raw.sizes === 'mm2' || raw.sizes === 'awg') out.sizes = raw.sizes;
  if (raw.colours === 'iec' || raw.colours === 'us') out.colours = raw.colours;
  if (raw.paper === 'iso' || raw.paper === 'ansi') out.paper = raw.paper;
  return Object.keys(out).length ? out : undefined;
}

function checkDevices(raw: unknown): Record<string, DeviceInfo> {
  const out: Record<string, DeviceInfo> = {};
  if (!isObj(raw)) return out;
  for (const [tag, d] of Object.entries(raw)) {
    if (!isObj(d) || !Array.isArray(d.parts)) continue;
    const parts: Part[] = d.parts.filter(isObj).map((p) => ({
      manufacturer: typeof p.manufacturer === 'string' ? p.manufacturer : '',
      partNo: typeof p.partNo === 'string' ? p.partNo : '',
      ...(typeof p.description === 'string' && p.description ? { description: p.description } : {}),
      qty: typeof p.qty === 'number' && Number.isFinite(p.qty) && p.qty > 0 ? p.qty : 1,
    }));
    if (parts.length) out[tag] = { parts };
  }
  return out;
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
