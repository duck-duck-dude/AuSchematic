// Devices and the bill of materials. A device is every symbol that carries the
// same tag (a contactor coil and its contacts all read -K1). Its parts live in
// project.devices under that tag. Pure functions: no DOM, so they are unit tested.
import type { LocationItem, Part, Project, Sheet, SymbolDef, SymbolItem } from './model';

export function symbolItems(p: Project): { item: SymbolItem; sheetIndex: number }[] {
  const out: { item: SymbolItem; sheetIndex: number }[] = [];
  p.sheets.forEach((s, i) => s.items.forEach((it) => it.kind === 'symbol' && out.push({ item: it, sheetIndex: i })));
  return out;
}

/** All symbols that belong to the device with this tag. */
export function deviceMembers(p: Project, tag: string | undefined): SymbolItem[] {
  if (!tag) return [];
  return symbolItems(p).filter((s) => s.item.tag === tag).map((s) => s.item);
}

export function getParts(p: Project, tag: string | undefined): Part[] {
  return (tag && p.devices?.[tag]?.parts) || [];
}

export function setParts(p: Project, tag: string, parts: Part[]): void {
  p.devices ??= {};
  if (parts.length) p.devices[tag] = { parts };
  else delete p.devices[tag];
}

/** Move (or merge) the parts filed under one tag to another. */
function moveParts(p: Project, from: string, to: string): void {
  if (!from || !to || from === to || !p.devices?.[from]) return;
  setParts(p, to, [...getParts(p, to), ...getParts(p, from)]);
  delete p.devices[from];
}

/**
 * Change the tag of one symbol. If it was the last symbol of its old device,
 * the old device's parts travel with it.
 */
export function retagSymbol(p: Project, it: SymbolItem, newTag: string): void {
  const old = it.tag ?? '';
  it.tag = newTag || undefined;
  if (old && newTag && deviceMembers(p, old).length === 0) moveParts(p, old, newTag);
}

/** Rename a whole device: every symbol with the old tag, and its parts. */
export function renameDevice(p: Project, oldTag: string, newTag: string): number {
  if (!oldTag || !newTag || oldTag === newTag) return 0;
  const members = deviceMembers(p, oldTag);
  members.forEach((m) => (m.tag = newTag));
  moveParts(p, oldTag, newTag);
  return members.length;
}

/** Put symbols into one device by giving them all the same tag; parts of devices that empty out are merged in. */
export function groupIntoDevice(p: Project, items: SymbolItem[], tag: string): void {
  if (!tag) return;
  const oldTags = new Set(items.map((i) => i.tag).filter((t): t is string => !!t && t !== tag));
  items.forEach((i) => (i.tag = tag));
  for (const t of oldTags) if (deviceMembers(p, t).length === 0) moveParts(p, t, tag);
}

/** Drop part lists whose tag no longer appears on any symbol. */
export function pruneDevices(p: Project): void {
  if (!p.devices) return;
  const used = new Set(symbolItems(p).map((s) => s.item.tag));
  for (const t of Object.keys(p.devices)) if (!used.has(t)) delete p.devices[t];
}

// ---------------- Locations ----------------

/**
 * The location box a symbol sits in: the box containing the symbol's
 * insertion point; where boxes nest or overlap, the smallest one wins.
 */
export function locationOfSymbol(sheet: Sheet, it: SymbolItem): LocationItem | undefined {
  let best: LocationItem | undefined;
  for (const b of sheet.items) {
    if (b.kind !== 'location' || !b.loc) continue;
    if (it.x < b.x || it.x > b.x + b.w || it.y < b.y || it.y > b.y + b.h) continue;
    if (!best || b.w * b.h < best.w * best.h) best = b;
  }
  return best;
}

/** Location designation per symbol id ("" when outside every box). */
export function symbolLocations(p: Project): Map<string, string> {
  const out = new Map<string, string>();
  for (const s of p.sheets) for (const it of s.items) if (it.kind === 'symbol') out.set(it.id, locationOfSymbol(s, it)?.loc ?? '');
  return out;
}

/** Location(s) of a device: its symbols' locations, joined when they differ. */
export function deviceLocation(p: Project, tag: string, locs = symbolLocations(p)): string {
  const set = [...new Set(deviceMembers(p, tag).map((m) => locs.get(m.id) ?? '').filter(Boolean))];
  return set.sort().join(', ');
}

// ---------------- Bill of materials ----------------

export interface BomDeviceRow {
  tag: string;
  location: string;
  symbols: string;
  functionText: string;
  manufacturer: string;
  partNo: string;
  description: string;
  qty: number;
  sheets: string;
}

export interface BomSummaryRow {
  manufacturer: string;
  partNo: string;
  description: string;
  qty: number;
  tags: string;
}

const byTag = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });

/** One row per part per device; devices without parts get one row with blank part fields. */
export function bomByDevice(p: Project, lookup: (id: string) => SymbolDef | undefined, includeUnassigned = true): BomDeviceRow[] {
  const devs = new Map<string, { symbols: Set<string>; text: string[]; sheets: Set<number> }>();
  for (const { item, sheetIndex } of symbolItems(p)) {
    const def = lookup(item.symbolId);
    if (!item.tag || def?.junction) continue;
    let d = devs.get(item.tag);
    if (!d) devs.set(item.tag, (d = { symbols: new Set(), text: [], sheets: new Set() }));
    d.symbols.add(def?.name ?? item.symbolId);
    if (item.label) d.text.push(item.label.replace(/\n/g, ' '));
    d.sheets.add(sheetIndex + 1);
  }
  const rows: BomDeviceRow[] = [];
  const locs = symbolLocations(p);
  for (const tag of [...devs.keys()].sort(byTag)) {
    const d = devs.get(tag)!;
    const base = { tag, location: deviceLocation(p, tag, locs), symbols: [...d.symbols].join('; '), functionText: [...new Set(d.text)].join('; '), sheets: [...d.sheets].sort((a, b) => a - b).join(', ') };
    const parts = getParts(p, tag);
    if (!parts.length) {
      if (includeUnassigned) rows.push({ ...base, manufacturer: '', partNo: '', description: '', qty: 0 });
      continue;
    }
    for (const pt of parts) rows.push({ ...base, manufacturer: pt.manufacturer, partNo: pt.partNo, description: pt.description ?? '', qty: pt.qty });
  }
  return rows;
}

/** Parts totalled by manufacturer and part number across the project. */
export function bomSummary(p: Project, lookup: (id: string) => SymbolDef | undefined): BomSummaryRow[] {
  const map = new Map<string, BomSummaryRow & { tagList: string[] }>();
  for (const r of bomByDevice(p, lookup, false)) {
    if (!r.partNo && !r.manufacturer) continue;
    const key = `${r.manufacturer.trim().toLowerCase()}\u0000${r.partNo.trim().toLowerCase()}`;
    let s = map.get(key);
    if (!s) map.set(key, (s = { manufacturer: r.manufacturer, partNo: r.partNo, description: r.description, qty: 0, tags: '', tagList: [] }));
    s.qty += r.qty;
    if (!s.description) s.description = r.description;
    if (!s.tagList.includes(r.tag)) s.tagList.push(r.tag);
  }
  return [...map.values()]
    .map(({ tagList, ...s }) => ({ ...s, tags: tagList.join(', ') }))
    .sort((a, b) => a.manufacturer.localeCompare(b.manufacturer) || byTag(a.partNo, b.partNo));
}

export function csv(rows: (string | number)[][]): string {
  const q = (v: string | number) => {
    const s = String(v);
    return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return '﻿' + rows.map((r) => r.map(q).join(',')).join('\r\n') + '\r\n';
}

export const BOM_DEVICE_HEAD = ['Location', 'Tag', 'Symbol(s)', 'Function text', 'Manufacturer', 'Part no.', 'Description', 'Qty', 'Sheet(s)'];
export const BOM_SUMMARY_HEAD = ['Manufacturer', 'Part no.', 'Description', 'Total qty', 'Used by'];

export function bomDeviceCsv(p: Project, lookup: (id: string) => SymbolDef | undefined): string {
  return csv([BOM_DEVICE_HEAD, ...bomByDevice(p, lookup).map((r) => [r.location, r.tag, r.symbols, r.functionText, r.manufacturer, r.partNo, r.description, r.qty || '', r.sheets])]);
}

export function bomSummaryCsv(p: Project, lookup: (id: string) => SymbolDef | undefined): string {
  return csv([BOM_SUMMARY_HEAD, ...bomSummary(p, lookup).map((r) => [r.manufacturer, r.partNo, r.description, r.qty, r.tags])]);
}
