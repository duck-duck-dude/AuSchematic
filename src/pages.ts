// Generated pages: title page (with contents), bill of materials and cable
// list. Long lists run on over consecutive pages of the same kind.
import { bomByDevice, bomSummary } from './devices';
import { sheetSize, type Project, type Sheet, type SheetKind, type SymbolDef } from './model';
import { borderSvg, frameOf, INK, itemSvg, textSvg } from './render';

type Lookup = (id: string) => SymbolDef | undefined;

interface Col {
  head: string;
  w: number; // share of the table width
  align?: 'start' | 'end';
}

export const KIND_LABEL: Record<SheetKind, string> = { schematic: 'Schematic', title: 'Title page', bom: 'Bill of materials', cables: 'Cable list' };

const ROW_H = 6;
const FONT = 3;
const HEAD_SPACE = 16; // page heading above the table

function tableSpec(p: Project, s: Sheet, lookup: Lookup): { title: string; cols: Col[]; rows: string[][] } {
  const spec = rawSpec(p, s, lookup);
  if (s.kind === 'bom' && s.bomSort) {
    const col = spec.cols.findIndex((c) => c.head === ({ manufacturer: 'Manufacturer', partNo: 'Part no.', location: 'Location' } as const)[s.bomSort!]);
    const tagCol = Math.max(0, spec.cols.findIndex((c) => c.head === 'Tag'));
    const cmp = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });
    if (col >= 0) spec.rows.sort((a, b) => cmp(a[col], b[col]) || cmp(a[tagCol], b[tagCol]));
  }
  return spec;
}

function rawSpec(p: Project, s: Sheet, lookup: Lookup): { title: string; cols: Col[]; rows: string[][] } {
  if (s.kind === 'bom' && s.bomLayout === 'summary') {
    return {
      title: 'Bill of materials, totals per part',
      cols: [{ head: 'Manufacturer', w: 2 }, { head: 'Part no.', w: 2 }, { head: 'Description', w: 3.5 }, { head: 'Qty', w: 0.7, align: 'end' }, { head: 'Used by', w: 3 }],
      rows: bomSummary(p, lookup).map((r) => [r.manufacturer, r.partNo, r.description, String(r.qty), r.tags]),
    };
  }
  if (s.kind === 'bom') {
    return {
      title: 'Bill of materials',
      cols: [{ head: 'Location', w: 1.1 }, { head: 'Tag', w: 1 }, { head: 'Manufacturer', w: 1.9 }, { head: 'Part no.', w: 2 }, { head: 'Description', w: 3.2 }, { head: 'Qty', w: 0.6, align: 'end' }, { head: 'Function text', w: 2.4 }, { head: 'Sheet', w: 0.9 }],
      rows: bomByDevice(p, lookup, false).map((r) => [r.location, r.tag, r.manufacturer, r.partNo, r.description, String(r.qty), r.functionText, r.sheets]),
    };
  }
  const rows: string[][] = [];
  p.sheets.forEach((sh, i) => {
    for (const it of sh.items) if (it.kind === 'cable') rows.push([it.cableNo, it.size, it.type ?? '', String(i + 1)]);
  });
  rows.sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true }));
  return { title: 'Cable list', cols: [{ head: 'Cable no.', w: 1.5 }, { head: 'Size', w: 2 }, { head: 'Type', w: 3 }, { head: 'Sheet', w: 0.8 }], rows };
}

function rowsPerPage(s: Sheet): number {
  const f = frameOf(s);
  return Math.max(1, Math.floor((f.tbTop - 4 - (f.iy + HEAD_SPACE) - ROW_H) / ROW_H));
}

/** Pages of the same list (BOM layout counts as its own list) in project order. */
function sameList(p: Project, s: Sheet): Sheet[] {
  return p.sheets.filter((x) => x.kind === s.kind && (s.kind !== 'bom' || (x.bomLayout ?? 'device') === (s.bomLayout ?? 'device')));
}

/** How many pages a list needs, and how many it has. For the page organizer. */
export function listPagesNeeded(p: Project, s: Sheet, lookup: Lookup): { needed: number; have: number } {
  const rows = tableSpec(p, s, lookup).rows.length;
  return { needed: Math.max(1, Math.ceil(rows / rowsPerPage(s))), have: sameList(p, s).length };
}

function clip(text: string, width: number, size: number): string {
  const max = Math.max(1, Math.floor(width / (size * 0.56)));
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function listSvg(p: Project, s: Sheet, lookup: Lookup): string {
  const f = frameOf(s);
  const { title, cols, rows } = tableSpec(p, s, lookup);
  const per = rowsPerPage(s);
  const pages = sameList(p, s);
  const idx = pages.findIndex((x) => x.id === s.id);
  const chunk = rows.slice(idx * per, idx * per + per);
  const total = Math.max(1, Math.ceil(rows.length / per));
  const x0 = f.ix + 6;
  const tw = f.iw - 12;
  const unit = tw / cols.reduce((a, c) => a + c.w, 0);
  const out: string[] = [];
  out.push(textSvg(x0, f.iy + 10, title, 6, 'start', INK, ' font-weight="700"'));
  out.push(textSvg(x0 + tw, f.iy + 10, `Page ${idx + 1} of ${Math.max(total, pages.length)}`, 3, 'end', '#555'));
  let y = f.iy + HEAD_SPACE;
  const line = (yy: number, w = 0.25) => `<line x1="${x0}" y1="${yy}" x2="${x0 + tw}" y2="${yy}" stroke="${INK}" stroke-width="${w}"/>`;
  out.push(`<rect x="${x0}" y="${y}" width="${tw}" height="${ROW_H}" fill="#e9ecf2"/>`, line(y, 0.5));
  const cell = (row: string[], yy: number, bold = false) => {
    let x = x0;
    cols.forEach((c, i) => {
      const w = c.w * unit;
      const tx = c.align === 'end' ? x + w - 1.5 : x + 1.5;
      out.push(textSvg(tx, yy + ROW_H - 1.8, clip(row[i] ?? '', w - 3, FONT), FONT, c.align ?? 'start', INK, bold ? ' font-weight="700"' : ''));
      x += w;
    });
  };
  cell(cols.map((c) => c.head), y, true);
  y += ROW_H;
  out.push(line(y, 0.5));
  chunk.forEach((r, i) => {
    if (i % 2) out.push(`<rect x="${x0}" y="${y}" width="${tw}" height="${ROW_H}" fill="#f6f7f9"/>`);
    cell(r, y);
    y += ROW_H;
    out.push(line(y));
  });
  // column rules
  let x = x0;
  const top = f.iy + HEAD_SPACE;
  for (const c of cols.slice(0, -1)) {
    x += c.w * unit;
    out.push(`<line x1="${x}" y1="${top}" x2="${x}" y2="${y}" stroke="${INK}" stroke-width="0.18"/>`);
  }
  out.push(`<rect x="${x0}" y="${top}" width="${tw}" height="${y - top}" fill="none" stroke="${INK}" stroke-width="0.5"/>`);
  if (!rows.length && idx === 0) out.push(textSvg(x0 + 2, y + 7, s.kind === 'bom' ? 'No parts assigned yet: select a symbol and add parts in the properties panel.' : 'No cables yet.', 3, 'start', '#888'));
  const left = rows.length - (idx + 1) * per;
  if (left > 0 && idx === pages.length - 1) {
    out.push(textSvg(x0, y + 7, `${left} more line${left === 1 ? '' : 's'} do not fit: add another ${KIND_LABEL[s.kind!].toLowerCase()} page in the page organizer.`, 3, 'start', '#b42318'));
  } else if (left > 0) out.push(textSvg(x0 + tw, y + 7, 'Continued on the next page', 3, 'end', '#555'));
  return out.join('');
}

function titleSvg(p: Project, s: Sheet): string {
  const f = frameOf(s);
  const { w } = sheetSize(s);
  const cx = f.ix + f.iw / 2;
  const out: string[] = [];
  const top = f.iy + (f.tbTop - f.iy) * 0.18;
  out.push(textSvg(cx, top, p.name, 12, 'middle', INK, ' font-weight="700"'));
  let y = top + 11;
  if (s.titleBlock.title && s.titleBlock.title !== 'Title page') {
    out.push(textSvg(cx, y, s.titleBlock.title, 6, 'middle'));
    y += 9;
  }
  if (p.description) {
    const lines = p.description.split('\n').slice(0, 4);
    out.push(textSvg(cx, y, lines.join('\n'), 4, 'middle', '#333'));
    y += lines.length * 4.8 + 4;
  }
  const facts = [['Customer', p.customer], ['Site', p.site], ['Company', p.company], ['Drawing no.', s.titleBlock.drawingNo], ['Revision', s.titleBlock.revision], ['Date', s.titleBlock.date]].filter((r): r is [string, string] => !!r[1]);
  y += 4;
  for (const [k, v] of facts) {
    out.push(textSvg(cx - 2, y, k, 3.5, 'end', '#666'), textSvg(cx + 2, y, v, 3.5, 'start'));
    y += 5.5;
  }
  // contents (left) and revision history (right)
  y += 8;
  const revs = [...(p.revisions ?? [])].reverse();
  const margin = Math.max(10, (w - 30) * 0.08);
  const x0 = f.ix + margin;
  const full = f.iw - 2 * margin;
  const gap = 12;
  const cw = revs.length ? (full - gap) * 0.5 : full;
  const rx = x0 + cw + gap;
  const rw = full - cw - gap;
  const startY = y;
  out.push(textSvg(x0, y, 'Contents', 5, 'start', INK, ' font-weight="700"'));
  y += 4;
  const maxRows = Math.max(0, Math.floor((f.tbTop - 6 - y) / 5));
  const rows = p.sheets.map((sh, i) => [String(i + 1), sh.titleBlock.title || sh.name, KIND_LABEL[sh.kind ?? 'schematic'], sh.titleBlock.drawingNo]);
  const shown = rows.length > maxRows ? rows.slice(0, Math.max(0, maxRows - 1)) : rows;
  for (const r of shown) {
    y += 5;
    out.push(textSvg(x0 + 6, y, r[0], 3.2, 'end'), textSvg(x0 + 9, y, clip(r[1], cw * 0.52, 3.2), 3.2, 'start'), textSvg(x0 + cw * 0.62, y, clip(r[2], cw * 0.2, 3.2), 3.2, 'start', '#555'), textSvg(x0 + cw, y, clip(r[3], cw * 0.17, 3.2), 3.2, 'end', '#555'));
    out.push(`<line x1="${x0}" y1="${y + 1.4}" x2="${x0 + cw}" y2="${y + 1.4}" stroke="#ccc" stroke-width="0.18"/>`);
  }
  if (shown.length < rows.length) out.push(textSvg(x0 + 9, y + 5, `… and ${rows.length - shown.length} more pages`, 3.2, 'start', '#555'));
  if (revs.length) {
    let ry = startY;
    out.push(textSvg(rx, ry, 'Revisions', 5, 'start', INK, ' font-weight="700"'));
    ry += 4;
    const cols = [0, 0.12, 0.34, 0.82];
    const head = ['Rev', 'Date', 'Description', 'By'];
    ry += 5;
    head.forEach((h, k) => out.push(textSvg(rx + rw * cols[k], ry, h, 3, 'start', '#555', ' font-weight="700"')));
    out.push(`<line x1="${rx}" y1="${ry + 1.4}" x2="${rx + rw}" y2="${ry + 1.4}" stroke="${INK}" stroke-width="0.3"/>`);
    const maxRev = Math.max(0, Math.floor((f.tbTop - 6 - ry) / 5));
    const shownRevs = revs.length > maxRev ? revs.slice(0, Math.max(0, maxRev - 1)) : revs;
    for (const r of shownRevs) {
      ry += 5;
      const cells = [r.rev, r.date, r.description, [r.by, r.checked].filter(Boolean).join(' / ')];
      cells.forEach((c, k) => {
        const width = rw * ((cols[k + 1] ?? 1) - cols[k]) - 1.5;
        out.push(textSvg(rx + rw * cols[k], ry, clip(c, width, 3.2), 3.2, 'start', k === 0 ? INK : '#222', k === 0 ? ' font-weight="700"' : ''));
      });
      out.push(`<line x1="${rx}" y1="${ry + 1.4}" x2="${rx + rw}" y2="${ry + 1.4}" stroke="#ccc" stroke-width="0.18"/>`);
    }
    if (shownRevs.length < revs.length) out.push(textSvg(rx, ry + 5, `… and ${revs.length - shownRevs.length} earlier revisions`, 3.2, 'start', '#555'));
  }
  return out.join('');
}

/** The generated part of a page (empty for schematic sheets). */
export function pageContentSvg(p: Project, s: Sheet, lookup: Lookup): string {
  if (s.kind === 'title') return titleSvg(p, s);
  if (s.kind === 'bom' || s.kind === 'cables') return listSvg(p, s, lookup);
  return '';
}

/** Full sheet as a standalone SVG document (export / print). */
/** The page as a standalone SVG. border: false leaves out the frame, zones and title block. */
export function sheetSvgDocument(sheet: Sheet, project: Project, lookup: Lookup, opts: { border?: boolean } = {}): string {
  const { w, h } = sheetSize(sheet);
  const body = sheet.items.map((it) => itemSvg(it, project, lookup, false)).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}">${opts.border === false ? `<rect x="0" y="0" width="${w}" height="${h}" fill="#fff"/>` : borderSvg(sheet, project)}${pageContentSvg(project, sheet, lookup)}${body}</svg>`;
  // strip the editor-only hit areas
  return svg.replace(/<g class="hit">.*?<\/g>(?=<)/g, '');
}


