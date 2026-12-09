// SVG rendering of symbols, items, sheet border and title block.
import { transformPoint } from './geometry';
import { GRID, sheetSize, type Item, type Prim, type Project, type Sheet, type SymbolDef, type SymbolItem } from './model';

export const INK = '#111';
export const WIRE = '#0a2a8a';
export const SEL = '#e8590c';

export function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

const n = (v: number) => String(Math.round(v * 1000) / 1000);

/** Render one primitive. Text is handled separately so it can stay upright. */
export function primSvg(p: Prim, color = INK, baseWidth = 0.35): string {
  switch (p.t) {
    case 'line': {
      const dash = p.dash ? ` stroke-dasharray="1.5 1"` : '';
      return `<line x1="${n(p.x1)}" y1="${n(p.y1)}" x2="${n(p.x2)}" y2="${n(p.y2)}" stroke="${color}" stroke-width="${n(p.w ?? baseWidth)}"${dash}/>`;
    }
    case 'rect': {
      const dash = p.dash ? ` stroke-dasharray="1.5 1"` : '';
      return `<rect x="${n(p.x)}" y="${n(p.y)}" width="${n(p.w)}" height="${n(p.h)}" fill="${p.fill ? color : 'none'}" stroke="${color}" stroke-width="${n(p.sw ?? baseWidth)}"${dash}/>`;
    }
    case 'circle':
      return `<circle cx="${n(p.cx)}" cy="${n(p.cy)}" r="${n(p.r)}" fill="${p.fill ? color : 'none'}" stroke="${color}" stroke-width="${n(p.sw ?? baseWidth)}"/>`;
    case 'poly': {
      const pts = [];
      for (let i = 0; i + 1 < p.pts.length; i += 2) pts.push(`${n(p.pts[i])},${n(p.pts[i + 1])}`);
      const tag = p.closed ? 'polygon' : 'polyline';
      return `<${tag} points="${pts.join(' ')}" fill="${p.fill ? color : 'none'}" stroke="${color}" stroke-width="${n(p.sw ?? baseWidth)}" stroke-linejoin="round"/>`;
    }
    case 'path':
      return `<path d="${esc(p.d)}" fill="${p.fill ? color : 'none'}" stroke="${color}" stroke-width="${n(p.sw ?? baseWidth)}" stroke-linejoin="round"/>`;
    case 'text':
      return textSvg(p.x, p.y, p.text, p.size ?? 3.5, p.anchor ?? 'middle', color);
  }
}

export function textSvg(x: number, y: number, text: string, size: number, anchor: string, color = INK, extra = ''): string {
  const lines = text.split('\n');
  const tspans = lines.map((l, i) => `<tspan x="${n(x)}" dy="${i === 0 ? 0 : n(size * 1.2)}">${esc(l)}</tspan>`).join('');
  return `<text x="${n(x)}" y="${n(y)}" font-size="${n(size)}" text-anchor="${anchor}" fill="${color}" font-family="Arial, Helvetica, sans-serif"${extra}>${tspans}</text>`;
}

/** A symbol drawn at the origin, for previews (library thumbnails, editor). */
export function symbolBodySvg(def: SymbolDef, color = INK): string {
  return def.prims.map((p) => primSvg(p, color)).join('');
}

export function symbolItemSvg(it: SymbolItem, def: SymbolDef | undefined, selected: boolean, showConns: boolean): string {
  const color = selected ? SEL : INK;
  if (!def) {
    return `<g data-id="${it.id}"><rect x="${it.x - 5}" y="${it.y - 5}" width="10" height="10" fill="#fdd" stroke="red" stroke-width="0.3"/>${textSvg(it.x, it.y + 9, `missing: ${it.symbolId}`, 2.5, 'middle', 'red')}</g>`;
  }
  const tf = `translate(${n(it.x)} ${n(it.y)}) rotate(${it.rot}) scale(${it.mirror ? -1 : 1} 1)`;
  const shapes = def.prims.filter((p) => p.t !== 'text').map((p) => primSvg(p, color, def.junction ? 0.5 : 0.35));
  // Texts keep reading left-to-right, whatever the rotation.
  const texts = def.prims
    .filter((p): p is Extract<Prim, { t: 'text' }> => p.t === 'text')
    .map((p) => {
      const at = transformPoint(it, { x: p.x, y: p.y });
      return textSvg(at.x, at.y, p.text, p.size ?? 3.5, p.anchor ?? 'middle', color);
    });
  let tag = '';
  const label = [it.tag, it.label].filter(Boolean).join('\n');
  if (label) {
    const tp = def.tagPos ?? { x: 6, y: 0 };
    const at = transformPoint(it, tp);
    const anchor = at.x < it.x - 0.01 ? 'end' : 'start';
    tag = textSvg(at.x, at.y, label, 3, anchor, selected ? SEL : '#333', ' class="tag"');
  }
  let conns = '';
  if (showConns) {
    conns = def.conns
      .map((c) => {
        const p = transformPoint(it, c);
        return `<circle class="conn" cx="${n(p.x)}" cy="${n(p.y)}" r="0.8" fill="none" stroke="#2b8a3e" stroke-width="0.25"/>`;
      })
      .join('');
  }
  // invisible hit area so thin symbols are easy to grab
  const hit = def.prims.length
    ? `<g class="hit">${def.prims.filter((p) => p.t !== 'text').map((p) => primSvg(p, 'transparent', 3)).join('')}</g>`
    : '';
  return `<g data-id="${it.id}" class="item symbol${selected ? ' selected' : ''}"><g transform="${tf}">${hit}${shapes.join('')}</g>${texts.join('')}${tag}${conns}</g>`;
}

function strokeAttrs(color: string, sw: number, dash?: boolean): string {
  return `fill="none" stroke="${color}" stroke-width="${n(sw)}" stroke-linejoin="round" stroke-linecap="round"${dash ? ' stroke-dasharray="2 1.2"' : ''}`;
}

function ptsAttr(pts: { x: number; y: number }[]): string {
  return pts.map((p) => `${n(p.x)},${n(p.y)}`).join(' ');
}

export function cableLabel(it: Extract<Item, { kind: 'cable' }>): string {
  const lines = [it.cableNo || '-W?', it.size, it.type].filter((s): s is string => !!s && s.trim() !== '');
  return lines.join('\n');
}

export function itemSvg(it: Item, project: Project, symbolLookup: (id: string) => SymbolDef | undefined, selected: boolean, showConns = false): string {
  const c = (dflt: string, own?: string) => (selected ? SEL : own || dflt);
  const hit = (inner: string) => `<g class="hit">${inner}</g>`;
  void project;
  switch (it.kind) {
    case 'symbol':
      return symbolItemSvg(it, symbolLookup(it.symbolId), selected, showConns);
    case 'wire': {
      const pts = ptsAttr(it.pts);
      const ends = showConns
        ? [it.pts[0], it.pts[it.pts.length - 1]].map((p) => `<circle cx="${n(p.x)}" cy="${n(p.y)}" r="0.6" fill="#2b8a3e"/>`).join('')
        : '';
      return `<g data-id="${it.id}" class="item wire">${hit(`<polyline points="${pts}" ${strokeAttrs('transparent', 3)}/>`)}<polyline points="${pts}" ${strokeAttrs(c(WIRE, it.color), 0.35)}/>${ends}</g>`;
    }
    case 'line':
    case 'polyline': {
      const pts = ptsAttr(it.pts);
      return `<g data-id="${it.id}" class="item ${it.kind}">${hit(`<polyline points="${pts}" ${strokeAttrs('transparent', 3)}/>`)}<polyline points="${pts}" ${strokeAttrs(c(INK, it.color), it.sw ?? 0.35, it.dash)}/></g>`;
    }
    case 'rect': {
      const r = `x="${n(it.x)}" y="${n(it.y)}" width="${n(it.w)}" height="${n(it.h)}"`;
      return `<g data-id="${it.id}" class="item rect">${hit(`<rect ${r} ${strokeAttrs('transparent', 3)}/>`)}<rect ${r} ${strokeAttrs(c(INK, it.color), it.sw ?? 0.35, it.dash)}/></g>`;
    }
    case 'circle': {
      const r = `cx="${n(it.cx)}" cy="${n(it.cy)}" r="${n(it.r)}"`;
      return `<g data-id="${it.id}" class="item circle">${hit(`<circle ${r} ${strokeAttrs('transparent', 3)}/>`)}<circle ${r} ${strokeAttrs(c(INK, it.color), it.sw ?? 0.35, it.dash)}/></g>`;
    }
    case 'text':
      return `<g data-id="${it.id}" class="item text">${textSvg(it.x, it.y, it.text || ' ', it.size ?? 3.5, 'start', c(INK, it.color))}</g>`;
    case 'cable': {
      const [a, b] = it.pts;
      const color = c('#5f3dc4');
      const lx = b.x + (it.labelDx ?? 1.5);
      const ly = b.y + (it.labelDy ?? -1);
      const text = cableLabel(it);
      const lines = text.split('\n');
      const w = Math.max(...lines.map((l) => l.length)) * 2.8 * 0.6 + 2;
      const h = lines.length * 2.8 * 1.2 + 0.6;
      const box = `<rect x="${n(lx - 0.8)}" y="${n(ly - 2.9)}" width="${n(w)}" height="${n(h)}" fill="#fff" stroke="${color}" stroke-width="0.25" rx="0.6"/>`;
      return `<g data-id="${it.id}" class="item cable">${hit(`<line x1="${n(a.x)}" y1="${n(a.y)}" x2="${n(b.x)}" y2="${n(b.y)}" stroke="transparent" stroke-width="3"/>`)}<line x1="${n(a.x)}" y1="${n(a.y)}" x2="${n(b.x)}" y2="${n(b.y)}" stroke="${color}" stroke-width="0.35"/>${box}${textSvg(lx, ly, text, 2.8, 'start', color, ' font-weight="600"')}</g>`;
    }
  }
}

// ---------------- Border & title block ----------------

export function borderSvg(sheet: Sheet, project: Project): string {
  const { w, h } = sheetSize(sheet);
  const out: string[] = [];
  // paper
  out.push(`<rect x="0" y="0" width="${w}" height="${h}" fill="#fff" stroke="#bbb" stroke-width="0.3"/>`);
  if (!sheet.border) return out.join('');
  const m = 10; // outer frame margin
  const z = 5; // zone strip width
  const ox = m, oy = m, ow = w - 2 * m, oh = h - 2 * m;
  const ix = ox + z, iy = oy + z, iw = ow - 2 * z, ih = oh - 2 * z;
  out.push(`<rect x="${ox}" y="${oy}" width="${ow}" height="${oh}" fill="none" stroke="${INK}" stroke-width="0.5"/>`);
  out.push(`<rect x="${ix}" y="${iy}" width="${iw}" height="${ih}" fill="none" stroke="${INK}" stroke-width="0.7"/>`);
  const cols = Math.max(4, Math.round(iw / 40));
  const rows = Math.max(3, Math.round(ih / 45));
  const cw = iw / cols, rh = ih / rows;
  for (let i = 0; i < cols; i++) {
    const x = ix + i * cw;
    if (i > 0) out.push(`<line x1="${n(x)}" y1="${oy}" x2="${n(x)}" y2="${iy}" stroke="${INK}" stroke-width="0.25"/><line x1="${n(x)}" y1="${iy + ih}" x2="${n(x)}" y2="${oy + oh}" stroke="${INK}" stroke-width="0.25"/>`);
    out.push(textSvg(x + cw / 2, oy + 3.6, String(i + 1), 3, 'middle'));
    out.push(textSvg(x + cw / 2, iy + ih + 3.6, String(i + 1), 3, 'middle'));
  }
  for (let j = 0; j < rows; j++) {
    const y = iy + j * rh;
    if (j > 0) out.push(`<line x1="${ox}" y1="${n(y)}" x2="${ix}" y2="${n(y)}" stroke="${INK}" stroke-width="0.25"/><line x1="${ix + iw}" y1="${n(y)}" x2="${ox + ow}" y2="${n(y)}" stroke="${INK}" stroke-width="0.25"/>`);
    const letter = String.fromCharCode(65 + j);
    out.push(textSvg(ox + z / 2, y + rh / 2 + 1, letter, 3, 'middle'));
    out.push(textSvg(ix + iw + z / 2, y + rh / 2 + 1, letter, 3, 'middle'));
  }
  // title block, bottom right inside the inner frame
  const tb = sheet.titleBlock;
  const tw = Math.min(180, iw * 0.6), th = 32;
  const tx = ix + iw - tw, ty = iy + ih - th;
  const sheetNo = project.sheets.findIndex((s) => s.id === sheet.id) + 1;
  const line = (x1: number, y1: number, x2: number, y2: number) => `<line x1="${n(x1)}" y1="${n(y1)}" x2="${n(x2)}" y2="${n(y2)}" stroke="${INK}" stroke-width="0.35"/>`;
  out.push(`<rect x="${n(tx)}" y="${n(ty)}" width="${n(tw)}" height="${th}" fill="#fff" stroke="${INK}" stroke-width="0.7"/>`);
  const c1 = tx + tw * 0.62; // split between title and data columns
  const c2 = tx + tw * 0.81;
  out.push(line(c1, ty, c1, ty + th), line(tx, ty + 8, c1, ty + 8), line(c1, ty + 8, tx + tw, ty + 8), line(c1, ty + 16, tx + tw, ty + 16), line(c1, ty + 24, tx + tw, ty + 24), line(c2, ty, c2, ty + th));
  const cap = (x: number, y: number, s: string) => textSvg(x + 1, y + 2.4, s, 1.8, 'start', '#666');
  const val = (x: number, y: number, s: string, size = 3) => textSvg(x + 1.5, y + 6.4, s, size, 'start');
  out.push(cap(tx, ty, 'Project'), val(tx, ty, project.name, 3.2));
  out.push(cap(tx, ty + 8, 'Title'), textSvg(tx + 2, ty + 20, tb.title, 5, 'start', INK, ' font-weight="700"'));
  if (project.company) out.push(textSvg(tx + 2, ty + 29.5, project.company, 2.6, 'start', '#333'));
  out.push(cap(c1, ty, 'Drawing no.'), val(c1, ty, tb.drawingNo));
  out.push(cap(c2, ty, 'Rev'), val(c2, ty, tb.revision));
  out.push(cap(c1, ty + 8, 'Drawn'), val(c1, ty + 8, tb.drawnBy));
  out.push(cap(c2, ty + 8, 'Checked'), val(c2, ty + 8, tb.checkedBy));
  out.push(cap(c1, ty + 16, 'Date'), val(c1, ty + 16, tb.date));
  out.push(cap(c2, ty + 16, 'Paper'), val(c2, ty + 16, `${sheet.paper}`));
  out.push(cap(c1, ty + 24, 'Sheet'), val(c1, ty + 24, `${sheetNo} of ${project.sheets.length}`));
  out.push(cap(c2, ty + 24, 'Software'), val(c2, ty + 24, 'AuSchematic', 2.2));
  return out.join('');
}

export function gridSvg(sheet: Sheet): string {
  const { w, h } = sheetSize(sheet);
  return `<defs><pattern id="grid" width="${GRID}" height="${GRID}" patternUnits="userSpaceOnUse"><circle cx="0" cy="0" r="0.22" fill="#9aa"/></pattern><pattern id="grid4" width="${GRID * 4}" height="${GRID * 4}" patternUnits="userSpaceOnUse"><circle cx="0" cy="0" r="0.38" fill="#9aa"/></pattern></defs><rect class="gridlayer" x="0" y="0" width="${w}" height="${h}" fill="url(#grid)" pointer-events="none"/><rect class="gridlayer" x="0" y="0" width="${w}" height="${h}" fill="url(#grid4)" pointer-events="none"/>`;
}

/** Full sheet as a standalone SVG document (export / print). */
export function sheetSvgDocument(sheet: Sheet, project: Project, lookup: (id: string) => SymbolDef | undefined): string {
  const { w, h } = sheetSize(sheet);
  const body = sheet.items.map((it) => itemSvg(it, project, lookup, false)).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}">${borderSvg(sheet, project)}${body}</svg>`;
  // strip the editor-only hit areas
  return svg.replace(/<g class="hit">.*?<\/g>(?=<)/g, '');
}
