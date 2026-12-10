// SVG rendering of symbols, items, sheet border and title block.
import { arcPathD, boxOfPoints, jumpBox, pointAlong, primPoints, transformPoint } from './geometry';
import { jumpRefText } from './jumps';
import { formatWireSize, standards, type SizeUnit } from './standards';
import { GRID, RATING_TOKEN, sheetSize, type WireItem, type JumpItem, type Item, type Prim, type Project, type Sheet, type SymbolDef, type SymbolItem } from './model';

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
    case 'arc':
      return `<path d="${arcPathD(p.cx, p.cy, p.r, p.a1, p.a2)}" fill="none" stroke="${color}" stroke-width="${n(p.sw ?? baseWidth)}" stroke-linecap="round"/>`;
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
  return def.prims.map((p) => primSvg(p.t === 'text' ? { ...p, text: previewText(def, p.text) } : p, color)).join('');
}

export function symbolItemSvg(it: SymbolItem, def: SymbolDef | undefined, selected: boolean, showConns: boolean): string {
  const color = selected ? SEL : INK;
  if (!def) {
    return `<g data-id="${it.id}"><rect x="${it.x - 5}" y="${it.y - 5}" width="10" height="10" fill="#fdd" stroke="red" stroke-width="0.3"/>${textSvg(it.x, it.y + 9, `missing: ${it.symbolId}`, 2.5, 'middle', 'red')}</g>`;
  }
  const tf = `translate(${n(it.x)} ${n(it.y)}) rotate(${it.rot}) scale(${it.mirror ? -1 : 1} 1)`;
  const rating = symbolRating(it, def);
  const ratingInBody = def.prims.some((p) => p.t === 'text' && p.text.includes(RATING_TOKEN));
  const shapes = def.prims.filter((p) => p.t !== 'text').map((p) => primSvg(p, color, def.junction ? 0.5 : 0.35));
  // Texts keep reading left-to-right, whatever the rotation.
  const texts = def.prims
    .filter((p): p is Extract<Prim, { t: 'text' }> => p.t === 'text')
    .map((p) => {
      const at = transformPoint(it, { x: p.x, y: p.y });
      return textSvg(at.x, at.y, p.text.split(RATING_TOKEN).join(rating), p.size ?? 3.5, p.anchor ?? 'middle', color);
    });
  let tag = '';
  const label = [it.tag, it.label, ratingInBody ? '' : rating].filter(Boolean).join('\n');
  if (label) {
    const tp = def.tagPos ?? { x: 6, y: 0 };
    const at = transformPoint(it, tp);
    const anchor = it.tagAlign ?? (at.x < it.x - 0.01 ? 'end' : 'start');
    tag = textSvg(at.x + (it.tagDx ?? 0), at.y + (it.tagDy ?? 0), label, it.tagSize ?? 3, anchor, selected ? SEL : '#333', ' class="tag"');
  }
  let conns = pinLabelsSvg(it, def, color === SEL ? SEL : PIN);
  if (showConns) {
    conns += def.conns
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

const PIN = '#495057';

/** The rating shown for a symbol: its own, else the symbol's default. */
export function symbolRating(it: SymbolItem, def?: SymbolDef): string {
  return it.rating ?? def?.ratingDefault ?? '';
}

/** Symbol thumbnails show the default rating in place of the token. */
export function previewText(def: SymbolDef, text: string): string {
  return text.split(RATING_TOKEN).join(def.ratingDefault ?? '');
}

/** The label shown at connection point i: the instance's own label, else the symbol's pin name. */
export function pinLabel(it: SymbolItem, def: SymbolDef, i: number): string {
  const own = it.pinLabels?.[String(i)];
  if (own !== undefined) return own;
  return def.junction ? '' : def.conns[i]?.name ?? '';
}

/**
 * Connection point labels, drawn just inside the symbol beside the wire
 * (Eplan style), kept upright whatever the rotation.
 */
export function pinLabelsSvg(it: SymbolItem, def: SymbolDef, color = PIN): string {
  if (it.hidePins || !def.conns.length) return '';
  const local = def.prims.flatMap(primPoints).concat(def.conns);
  const b = boxOfPoints(local.length ? local : [{ x: 0, y: 0 }]);
  const centre = transformPoint(it, { x: (b.x1 + b.x2) / 2, y: (b.y1 + b.y2) / 2 });
  const out: string[] = [];
  def.conns.forEach((c, i) => {
    const text = pinLabel(it, def, i);
    if (!text) return;
    const p = transformPoint(it, c);
    const vx = p.x - centre.x;
    const vy = p.y - centre.y;
    let x: number, y: number, anchor: string;
    if (Math.abs(vy) >= Math.abs(vx)) {
      // wire leaves up or down: label to the left of the wire, inside the symbol
      x = p.x - 0.7;
      y = vy <= 0 ? p.y + 2.6 : p.y - 0.8;
      anchor = 'end';
    } else {
      // wire leaves sideways: label above the wire, inside the symbol
      x = vx < 0 ? p.x + 0.8 : p.x - 0.8;
      y = p.y - 0.8;
      anchor = vx < 0 ? 'start' : 'end';
    }
    out.push(textSvg(x, y, text, 2.2, anchor, color, ' class="pin"'));
  });
  return out.join('');
}

export const WIRE_LABEL = '#c92a2a';

/** The lines of a wire label: "245" and "#12 AWG BK". */
export function wireLabelLines(it: WireItem, unit: SizeUnit = 'mm2'): string[] {
  const no = (it.wireNo ?? '').trim().replace(/^#/, '');
  const spec = [formatWireSize(it.wireSize, unit), it.wireColor].map((s) => (s ?? '').trim()).filter(Boolean).join(' ');
  return [no, spec].filter(Boolean);
}

/**
 * Wire label: a tick across the wire and the text beside it, placed at
 * labelT along the wire. Above a horizontal run, to the right of a vertical
 * one; labelRot turns the text about the tick.
 */
function wireLabelSvg(it: WireItem, selected: boolean, unit: SizeUnit): string {
  const lines = wireLabelLines(it, unit);
  if (!lines.length || it.pts.length < 2) return '';
  const s = it.labelSize ?? 2.5;
  const color = selected ? SEL : it.labelColor || WIRE_LABEL;
  const { p, dx, dy } = pointAlong(it.pts, it.labelT ?? 0.5);
  const horizontal = Math.abs(dx) >= Math.abs(dy);
  const k = Math.max(1, s * 0.45);
  const tick = `<line x1="${n(p.x - k * 0.6)}" y1="${n(p.y - k)}" x2="${n(p.x + k * 0.6)}" y2="${n(p.y + k)}" stroke="${color}" stroke-width="${n(Math.max(0.25, s * 0.1))}"/>`;
  const lh = s * 1.2;
  // Along the wire: one line sits above and the second below, so the wire runs
  // between them. Across the wire: the text sits beside it, centred.
  const rot = ((it.labelRot ?? 0) % 360 + 360) % 360;
  const along = horizontal === (Math.round(rot / 90) % 2 === 0);
  const x0 = p.x + (along ? k * 0.6 + 0.4 : k * 0.6 + 0.8);
  const w = Math.max(...lines.map((l) => l.length)) * s * 0.62 + 0.6;
  const turn = rot ? ` transform="rotate(${n(-rot)} ${n(p.x)} ${n(p.y)})"` : '';
  let text: string;
  let top: number;
  let height: number;
  if (along) {
    const gap = Math.max(0.6, s * 0.3);
    const above = p.y - gap;
    top = above - s;
    text = textSvg(x0, above, lines[0], s, 'start', color);
    if (lines[1]) {
      const below = p.y + gap + s * 0.75;
      text += textSvg(x0, below, lines.slice(1).join('\n'), s, 'start', color);
      height = below - top + 0.4;
    } else height = s + 0.4;
  } else {
    const y0 = p.y + s * 0.35 - ((lines.length - 1) * lh) / 2;
    top = y0 - s;
    height = lines.length * lh + 0.2;
    text = textSvg(x0, y0, lines.join('\n'), s, 'start', color);
  }
  const grab = `<rect x="${n(x0 - 0.3)}" y="${n(top)}" width="${n(w)}" height="${n(height)}" fill="transparent" pointer-events="all"/>`;
  return `<g class="wlabel" data-wl="${it.id}">${tick}<g${turn}>${grab}${text}</g></g>`;
}

/** Jump point: an arrowhead on the connection point, its name, and the pages its partners are on. */
function jumpSvg(it: JumpItem, project: Project, selected: boolean, showConns: boolean): string {
  const ink = selected ? SEL : it.color || INK;
  const arrow = selected ? SEL : it.color || WIRE;
  const rot = it.rot ?? 0;
  const rad = (-rot * Math.PI) / 180;
  const at = (u: number, v: number) => ({ x: it.x + u * Math.cos(rad) - v * Math.sin(rad), y: it.y + u * Math.sin(rad) + v * Math.cos(rad) });
  const tri = [at(0, -1.4), at(3, 0), at(0, 1.4)].map((q) => `${n(q.x)},${n(q.y)}`).join(' ');
  const name = it.name || '?';
  const ref = jumpRefText(project, it);
  let texts: string;
  if (rot === 0 || rot === 180) {
    const x = rot === 0 ? it.x + 4.5 : it.x - 4.5;
    const anchor = rot === 0 ? 'start' : 'end';
    texts = textSvg(x, it.y + 1.2, name, 3.5, anchor, ink, ' font-weight="700"') + textSvg(x, it.y + 4.2, ref, 2.2, anchor, ink);
  } else if (rot === 90) {
    texts = textSvg(it.x, it.y - 8, name, 3.5, 'middle', ink, ' font-weight="700"') + textSvg(it.x, it.y - 4.2, ref, 2.2, 'middle', ink);
  } else {
    texts = textSvg(it.x, it.y + 7.3, name, 3.5, 'middle', ink, ' font-weight="700"') + textSvg(it.x, it.y + 10.3, ref, 2.2, 'middle', ink);
  }
  const b = jumpBox(it);
  const grab = `<rect x="${n(b.x1)}" y="${n(b.y1)}" width="${n(b.x2 - b.x1)}" height="${n(b.y2 - b.y1)}" fill="transparent" pointer-events="all"/>`;
  const dot = showConns ? `<circle cx="${n(it.x)}" cy="${n(it.y)}" r="0.6" fill="#2b8a3e"/>` : '';
  return `<g data-id="${it.id}" class="item jump" style="cursor:pointer">${grab}<polygon points="${tri}" fill="${arrow}" stroke="${arrow}" stroke-width="0.2" stroke-linejoin="round"/>${texts}${dot}</g>`;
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
  switch (it.kind) {
    case 'symbol':
      return symbolItemSvg(it, symbolLookup(it.symbolId), selected, showConns);
    case 'wire': {
      const pts = ptsAttr(it.pts);
      const ends = showConns
        ? [it.pts[0], it.pts[it.pts.length - 1]].map((p) => `<circle cx="${n(p.x)}" cy="${n(p.y)}" r="0.6" fill="#2b8a3e"/>`).join('')
        : '';
      return `<g data-id="${it.id}" class="item wire">${hit(`<polyline points="${pts}" ${strokeAttrs('transparent', 3)}/>`)}<polyline points="${pts}" ${strokeAttrs(c(WIRE, it.color), it.sw ?? 0.35, it.dash)}/>${wireLabelSvg(it, selected, standards(project).sizes)}${ends}</g>`;
    }
    case 'line':
    case 'polyline': {
      const pts = ptsAttr(it.pts);
      return `<g data-id="${it.id}" class="item ${it.kind}">${hit(`<polyline points="${pts}" ${strokeAttrs('transparent', 3)}/>`)}<polyline points="${pts}" ${strokeAttrs(c(INK, it.color), it.sw ?? 0.35, it.dash)}/></g>`;
    }
    case 'location': {
      const color = c('#2b6a8a', it.color);
      const r = `x="${n(it.x)}" y="${n(it.y)}" width="${n(it.w)}" height="${n(it.h)}"`;
      const label = [it.loc || '+?', it.description].filter(Boolean).join('  ');
      const lw = label.length * 3 * 0.6 + 3;
      const lab = `<rect x="${n(it.x)}" y="${n(it.y)}" width="${n(lw)}" height="5" fill="#fff" stroke="${color}" stroke-width="0.25"/>${textSvg(it.x + 1.5, it.y + 3.8, label, 3, 'start', color, ' font-weight="700"')}`;
      // only the outline and the label are clickable, so items inside stay easy to pick
      return `<g data-id="${it.id}" class="item location">${hit(`<rect ${r} fill="none" stroke="transparent" stroke-width="3"/><rect x="${n(it.x)}" y="${n(it.y)}" width="${n(lw)}" height="5" fill="transparent"/>`)}<rect ${r} fill="none" stroke="${color}" stroke-width="0.35" stroke-dasharray="6 1.2 0.8 1.2"/>${lab}</g>`;
    }
    case 'rect': {
      const r = `x="${n(it.x)}" y="${n(it.y)}" width="${n(it.w)}" height="${n(it.h)}"`;
      return `<g data-id="${it.id}" class="item rect">${hit(`<rect ${r} ${strokeAttrs('transparent', 3)}/>`)}<rect ${r} ${strokeAttrs(c(INK, it.color), it.sw ?? 0.35, it.dash)}/></g>`;
    }
    case 'circle': {
      const r = `cx="${n(it.cx)}" cy="${n(it.cy)}" r="${n(it.r)}"`;
      return `<g data-id="${it.id}" class="item circle">${hit(`<circle ${r} ${strokeAttrs('transparent', 3)}/>`)}<circle ${r} ${strokeAttrs(c(INK, it.color), it.sw ?? 0.35, it.dash)}/></g>`;
    }
    case 'arc': {
      const d = `d="${arcPathD(it.cx, it.cy, it.r, it.a1, it.a2)}"`;
      return `<g data-id="${it.id}" class="item arc">${hit(`<path ${d} ${strokeAttrs('transparent', 3)}/>`)}<path ${d} ${strokeAttrs(c(INK, it.color), it.sw ?? 0.35, it.dash)}/></g>`;
    }
    case 'text':
      return `<g data-id="${it.id}" class="item text">${textSvg(it.x, it.y, it.text || ' ', it.size ?? 3.5, it.align ?? 'start', c(INK, it.color))}</g>`;
    case 'jump':
      return jumpSvg(it, project, selected, showConns);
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

/** The drawing area inside the frame, and where the title block starts. */
export function frameOf(sheet: Sheet): { ix: number; iy: number; iw: number; ih: number; tbTop: number; tbLeft: number } {
  const { w, h } = sheetSize(sheet);
  if (!sheet.border) return { ix: 10, iy: 10, iw: w - 20, ih: h - 20, tbTop: h - 10, tbLeft: w - 10 };
  const ix = 15, iy = 15, iw = w - 30, ih = h - 30;
  const tw = Math.min(180, iw * 0.6);
  return { ix, iy, iw, ih, tbTop: iy + ih - 32, tbLeft: ix + iw - tw };
}

/** The zone grid of a bordered sheet: columns numbered 1.. left to right, rows lettered A.. top to bottom. */
export function zoneGrid(sheet: Sheet): { ix: number; iy: number; iw: number; ih: number; cols: number; rows: number } {
  const { w, h } = sheetSize(sheet);
  const ix = 15, iy = 15, iw = w - 30, ih = h - 30;
  return { ix, iy, iw, ih, cols: Math.max(4, Math.round(iw / 40)), rows: Math.max(3, Math.round(ih / 45)) };
}

/** Grid location of a point, e.g. "C4" (row letter, column number); '' on a sheet without a border. */
export function zoneOf(sheet: Sheet, x: number, y: number): string {
  if (!sheet.border) return '';
  const g = zoneGrid(sheet);
  const c = Math.min(g.cols - 1, Math.max(0, Math.floor(((x - g.ix) / g.iw) * g.cols)));
  const r = Math.min(g.rows - 1, Math.max(0, Math.floor(((y - g.iy) / g.ih) * g.rows)));
  return `${String.fromCharCode(65 + r)}${c + 1}`;
}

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
  const { cols, rows } = zoneGrid(sheet);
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

export function gridSvg(sheet: Sheet, step = GRID, show = true): string {
  if (!show) return '';
  const { w, h } = sheetSize(sheet);
  // with a finer snap grid, faint dots mark the fine steps under the usual 5 mm dots
  const fine =
    step < GRID
      ? `<defs><pattern id="gridf" width="${step}" height="${step}" patternUnits="userSpaceOnUse"><circle cx="0" cy="0" r="${step < 1.25 ? 0.07 : 0.12}" fill="#b9c2c2"/></pattern></defs><rect class="gridlayer" x="0" y="0" width="${w}" height="${h}" fill="url(#gridf)" pointer-events="none"/>`
      : '';
  return `${fine}<defs><pattern id="grid" width="${GRID}" height="${GRID}" patternUnits="userSpaceOnUse"><circle cx="0" cy="0" r="0.22" fill="#9aa"/></pattern><pattern id="grid4" width="${GRID * 4}" height="${GRID * 4}" patternUnits="userSpaceOnUse"><circle cx="0" cy="0" r="0.38" fill="#9aa"/></pattern></defs><rect class="gridlayer" x="0" y="0" width="${w}" height="${h}" fill="url(#grid)" pointer-events="none"/><rect class="gridlayer" x="0" y="0" width="${w}" height="${h}" fill="url(#grid4)" pointer-events="none"/>`;
}
