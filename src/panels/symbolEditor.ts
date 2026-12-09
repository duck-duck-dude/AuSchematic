// "Symbol creator" tab: draw custom symbols from lines, rectangles, circles,
// polylines and text, place connection points, and save them into the
// project library (they then appear in the schematic library panel).
import { dist } from '../geometry';
import { parseLibrary } from '../io';
import { clone, GRID, snap, uid, type Prim, type Pt, type SymbolDef } from '../model';
import { esc, primSvg, SEL } from '../render';
import { store } from '../store';
import { BUILTIN_SYMBOLS, CATEGORY_ORDER } from '../symbols/library';
import { toast } from '../ui';
import { symbolThumb } from './libraryPanel';

type STool = 'select' | 'line' | 'rect' | 'circle' | 'polyline' | 'text' | 'conn' | 'tagpos';
const FINE = 1.25; // drawing snap inside the symbol editor

const STOOLS: { id: STool; label: string; key: string }[] = [
  { id: 'select', label: 'Select', key: 'S' },
  { id: 'line', label: 'Line', key: 'L' },
  { id: 'polyline', label: 'Polyline', key: 'P' },
  { id: 'rect', label: 'Rect', key: 'B' },
  { id: 'circle', label: 'Circle', key: 'C' },
  { id: 'text', label: 'Text', key: 'T' },
  { id: 'conn', label: 'Conn. point', key: 'X' },
  { id: 'tagpos', label: 'Tag position', key: 'G' },
];

type Sel = { kind: 'prim' | 'conn'; idx: number } | null;

class SymbolEditor {
  root!: HTMLElement;
  def: SymbolDef | null = null;
  savedJson = '';
  tool: STool = 'select';
  sel: Sel = null;
  drawPts: Pt[] = [];
  cursor: Pt = { x: 0, y: 0 };
  view = { x: -40, y: -30, zoom: 8 };
  drag: { start: Pt; orig: SymbolDef; moved: boolean } | { pan: true; sx: number; sy: number; vx: number; vy: number } | null = null;
  svg: SVGSVGElement | null = null;

  mount(): void {
    this.root = document.getElementById('view-symbols')!;
    this.root.addEventListener('click', (e) => this.onClick(e));
    this.root.addEventListener('change', (e) => this.onChange(e));
    this.root.addEventListener('keydown', (e) => e.stopPropagation());
    window.addEventListener('mousemove', (e) => this.onMove(e));
    window.addEventListener('mouseup', () => this.onUp());
    this.render();
  }

  get dirty(): boolean {
    return !!this.def && JSON.stringify(this.def) !== this.savedJson;
  }

  edit(def: SymbolDef, isNew = false): void {
    if (this.dirty && !confirm('Discard unsaved changes to this symbol?')) return;
    this.def = clone(def);
    this.savedJson = isNew ? '' : JSON.stringify(def);
    this.sel = null;
    this.drawPts = [];
    this.render();
    this.fit();
  }

  newSymbol(from?: SymbolDef): void {
    const base: SymbolDef = from
      ? { ...clone(from), id: uid('u'), name: `${from.name} (custom)`, category: 'Custom', custom: true }
      : { id: uid('u'), name: 'New symbol', category: 'Custom', tagPrefix: 'X', prims: [], conns: [], tagPos: { x: 8, y: 5 }, custom: true };
    this.edit(base, true);
  }

  // ---------- rendering ----------

  render(): void {
    const customs = store.project.customSymbols;
    const d = this.def;
    const cats = [...new Set([...CATEGORY_ORDER, ...store.allSymbols().map((s) => s.category)])];
    this.root.innerHTML = `
      <div class="symlist">
        <h3>Custom symbols</h3>
        <div class="btnrow"><button class="primary" data-act="new">New symbol</button><button data-act="import">Import…</button></div>
        <div class="field" style="grid-template-columns:1fr"><select data-act="fromBuiltin"><option value="">Start from a built-in symbol…</option>${BUILTIN_SYMBOLS.map((s) => `<option value="${s.id}">${esc(s.category)}: ${esc(s.name)}</option>`).join('')}</select></div>
        ${customs.length ? customs.map((s) => `<div class="row${d?.id === s.id ? ' active' : ''}" data-edit="${s.id}">${symbolThumb(s, 2)}<span>${esc(s.name)}<br/><small>${esc(s.category)}</small></span></div>`).join('') : '<p class="hint">No custom symbols yet. Click <b>New symbol</b>, or start from a built-in one and change it.</p>'}
      </div>
      <div class="symedit">
        ${d ? `<div class="toolbar">${STOOLS.map((t) => `<button data-tool="${t.id}" class="${this.tool === t.id ? 'active' : ''}" title="${t.label} (${t.key})">${t.label}<small>${t.key}</small></button>`).join('')}<button data-act="fit">Fit</button></div>
        <svg class="symcanvas" id="symCanvas" xmlns="http://www.w3.org/2000/svg"></svg>` : '<div class="empty"><h3>Symbol creator</h3><p>Pick a custom symbol on the left, or create a new one.</p></div>'}
      </div>
      <aside class="right">${d ? this.propsHtml(d, cats) : '<p class="hint">Custom symbols are saved inside the project file and appear in the schematic library under their category.</p>'}</aside>`;
    this.svg = this.root.querySelector('#symCanvas');
    if (this.svg) {
      this.svg.addEventListener('mousedown', (e) => this.onDown(e));
      this.svg.addEventListener('dblclick', () => this.finishPoly());
      this.svg.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        if (this.drawPts.length) this.finishPoly();
        else this.setTool('select');
      });
      this.svg.addEventListener('wheel', (e) => {
        e.preventDefault();
        this.zoomAt(Math.exp(-e.deltaY * 0.0015), this.toWorld(e));
      }, { passive: false });
      this.applyView();
      this.draw();
    }
  }

  propsHtml(d: SymbolDef, cats: string[]): string {
    const selPrim = this.sel?.kind === 'prim' ? d.prims[this.sel.idx] : undefined;
    const selConn = this.sel?.kind === 'conn' ? d.conns[this.sel.idx] : undefined;
    let selHtml = '<p class="hint">Select a shape or connection point to edit it.</p>';
    if (selPrim) {
      const fillable = selPrim.t === 'rect' || selPrim.t === 'circle' || selPrim.t === 'poly';
      selHtml = `<p><b>${selPrim.t === 'poly' ? 'polyline' : selPrim.t}</b></p>
        ${fillable ? `<div class="field"><label>Filled</label><input type="checkbox" data-prim="fill" ${(selPrim as { fill?: boolean }).fill ? 'checked' : ''}/></div>` : ''}
        ${selPrim.t === 'poly' ? `<div class="field"><label>Closed</label><input type="checkbox" data-prim="closed" ${selPrim.closed ? 'checked' : ''}/></div>` : ''}
        ${selPrim.t === 'line' ? `<div class="field"><label>Dashed</label><input type="checkbox" data-prim="dash" ${selPrim.dash ? 'checked' : ''}/></div>` : ''}
        ${selPrim.t === 'text' ? `<div class="field"><label>Text</label><input data-prim="text" value="${esc(selPrim.text)}"/></div><div class="field"><label>Height</label><input type="number" step="0.5" data-prim="size" value="${selPrim.size ?? 3.5}"/></div>` : ''}
        <div class="btnrow"><button class="danger" data-act="delSel">Delete</button></div>`;
    } else if (selConn) {
      selHtml = `<p><b>Connection point</b> at ${selConn.x}, ${selConn.y}</p>
        <div class="field"><label>Name</label><input data-conn="name" value="${esc(selConn.name ?? '')}" placeholder="e.g. 1, 2, A1"/></div>
        <div class="btnrow"><button class="danger" data-act="delSel">Delete</button></div>`;
    }
    return `<h3>Symbol ${this.dirty ? '<small style="color:#e8590c">• unsaved</small>' : ''}</h3>
      <div class="field"><label>Name</label><input data-def="name" value="${esc(d.name)}"/></div>
      <div class="field"><label>Category</label><input data-def="category" list="dl-cats" value="${esc(d.category)}"/></div>
      <datalist id="dl-cats">${cats.map((c) => `<option value="${esc(c)}">`).join('')}</datalist>
      <div class="field"><label>Tag prefix</label><input data-def="tagPrefix" value="${esc(d.tagPrefix ?? '')}" placeholder="e.g. Q, K, F"/></div>
      <div class="field"><label>Junction</label><input type="checkbox" data-def="junction" ${d.junction ? 'checked' : ''} title="Junctions get no device tag"/></div>
      <div class="btnrow"><button class="primary" data-act="save">Save to library</button>${store.project.customSymbols.some((s) => s.id === d.id) ? '<button class="danger" data-act="delete">Delete symbol</button>' : ''}</div>
      <p class="hint">${d.prims.length} shapes, ${d.conns.length} connection points. Wires snap to connection points, which always sit on the 5 mm grid. The cross marks the insertion point.</p>
      <h4>Selection</h4>${selHtml}
      <h4>Tool</h4><p class="hint">${this.toolHint()}</p>`;
  }

  toolHint(): string {
    switch (this.tool) {
      case 'select': return 'Click a shape or connection point to select it; drag to move. Delete removes it.';
      case 'line': return 'Click start and end. Shift keeps it horizontal or vertical.';
      case 'polyline': return 'Click each point; double-click or right-click to finish.';
      case 'rect': return 'Click two opposite corners.';
      case 'circle': return 'Click the centre, then the radius.';
      case 'text': return 'Click to place a text.';
      case 'conn': return 'Click to add a connection point (snaps to the 5 mm grid).';
      case 'tagpos': return 'Click where the device tag (e.g. -Q1) should appear.';
    }
  }

  setTool(t: STool): void {
    this.tool = t;
    this.drawPts = [];
    this.render();
  }

  applyView(): void {
    if (!this.svg) return;
    const r = this.svg.getBoundingClientRect();
    if (!r.width) return;
    this.svg.setAttribute('viewBox', `${this.view.x} ${this.view.y} ${r.width / this.view.zoom} ${r.height / this.view.zoom}`);
  }

  fit(): void {
    requestAnimationFrame(() => {
      if (!this.svg || !this.def) return;
      const r = this.svg.getBoundingClientRect();
      if (!r.width) return;
      const zoom = Math.min(r.width / 80, r.height / 60);
      this.view = { zoom, x: -r.width / zoom / 2 + 10, y: -r.height / zoom / 2 + 12 };
      this.applyView();
      this.draw();
    });
  }

  zoomAt(f: number, at: Pt): void {
    const z = Math.min(60, Math.max(2, this.view.zoom * f));
    this.view.x = at.x - (at.x - this.view.x) * (this.view.zoom / z);
    this.view.y = at.y - (at.y - this.view.y) * (this.view.zoom / z);
    this.view.zoom = z;
    this.applyView();
    this.draw();
  }

  toWorld(e: { clientX: number; clientY: number }): Pt {
    const r = this.svg!.getBoundingClientRect();
    return { x: this.view.x + (e.clientX - r.left) / this.view.zoom, y: this.view.y + (e.clientY - r.top) / this.view.zoom };
  }

  snapped(step = FINE): Pt {
    return { x: snap(this.cursor.x, step), y: snap(this.cursor.y, step) };
  }

  draw(): void {
    if (!this.svg || !this.def) return;
    const d = this.def;
    const z = this.view.zoom;
    const r = this.svg.getBoundingClientRect();
    const x0 = Math.floor(this.view.x / GRID) * GRID;
    const y0 = Math.floor(this.view.y / GRID) * GRID;
    const x1 = this.view.x + r.width / z;
    const y1 = this.view.y + r.height / z;
    const g: string[] = [];
    for (let x = x0; x <= x1; x += FINE) g.push(`<line x1="${x}" y1="${y0}" x2="${x}" y2="${y1}" stroke="${Math.abs(x % GRID) < 0.01 ? '#cfd6e4' : '#eef1f6'}" stroke-width="${1 / z}"/>`);
    for (let y = y0; y <= y1; y += FINE) g.push(`<line x1="${x0}" y1="${y}" x2="${x1}" y2="${y}" stroke="${Math.abs(y % GRID) < 0.01 ? '#cfd6e4' : '#eef1f6'}" stroke-width="${1 / z}"/>`);
    g.push(`<path d="M -3 0 H 3 M 0 -3 V 3" stroke="#c92a2a" stroke-width="${1.5 / z}"/>`);
    const prims = d.prims.map((p, i) => {
      const sel = this.sel?.kind === 'prim' && this.sel.idx === i;
      return `<g data-prim="${i}"><g class="hit">${p.t === 'text' ? '' : primSvg(p, 'transparent', Math.max(2, 10 / z))}</g>${primSvg(p, sel ? SEL : '#111')}</g>`;
    });
    const conns = d.conns.map((c, i) => {
      const sel = this.sel?.kind === 'conn' && this.sel.idx === i;
      return `<g data-conn="${i}"><circle cx="${c.x}" cy="${c.y}" r="${Math.max(0.8, 5 / z)}" fill="${sel ? SEL : '#2b8a3e'}" fill-opacity="0.35" stroke="${sel ? SEL : '#2b8a3e'}" stroke-width="${1.5 / z}"/>${c.name ? `<text x="${c.x + 1.2}" y="${c.y - 1}" font-size="2" fill="#2b8a3e" font-family="Arial">${esc(c.name)}</text>` : ''}</g>`;
    });
    const tp = d.tagPos ?? { x: 6, y: 0 };
    const tag = d.junction ? '' : `<text x="${tp.x}" y="${tp.y}" font-size="3" fill="#868e96" font-family="Arial" pointer-events="none">-${esc(d.tagPrefix ?? '')}1</text>`;
    // preview of the shape being drawn
    const p = this.snapped();
    const last = this.drawPts[this.drawPts.length - 1];
    const ghost = `stroke="${SEL}" stroke-width="0.35" fill="none"`;
    let prev = '';
    if (last) {
      if (this.tool === 'line') prev = `<line x1="${last.x}" y1="${last.y}" x2="${p.x}" y2="${p.y}" ${ghost}/>`;
      if (this.tool === 'polyline') prev = `<polyline points="${[...this.drawPts, p].map((q) => `${q.x},${q.y}`).join(' ')}" ${ghost}/>`;
      if (this.tool === 'rect') prev = `<rect x="${Math.min(last.x, p.x)}" y="${Math.min(last.y, p.y)}" width="${Math.abs(p.x - last.x)}" height="${Math.abs(p.y - last.y)}" ${ghost}/>`;
      if (this.tool === 'circle') prev = `<circle cx="${last.x}" cy="${last.y}" r="${dist(last, p)}" ${ghost}/>`;
    }
    const cp = this.tool === 'conn' ? this.snapped(GRID) : p;
    const cross = this.tool !== 'select' ? `<path d="M ${cp.x - 6 / z} ${cp.y} H ${cp.x + 6 / z} M ${cp.x} ${cp.y - 6 / z} V ${cp.y + 6 / z}" stroke="#555" stroke-width="${1 / z}"/>` : '';
    this.svg.innerHTML = `<g>${g.join('')}</g><g>${prims.join('')}</g>${tag}<g>${conns.join('')}</g>${prev}${cross}`;
  }

  // ---------- interaction ----------

  onDown(e: MouseEvent): void {
    if (!this.def) return;
    if (e.button === 1) {
      e.preventDefault();
      this.drag = { pan: true, sx: e.clientX, sy: e.clientY, vx: this.view.x, vy: this.view.y };
      return;
    }
    if (e.button !== 0) return;
    this.cursor = this.toWorld(e);
    const p = this.snapped();
    const d = this.def;
    switch (this.tool) {
      case 'select': {
        const t = e.target as Element;
        const conn = t.closest('[data-conn]');
        const prim = t.closest('[data-prim]');
        if (conn) this.sel = { kind: 'conn', idx: Number(conn.getAttribute('data-conn')) };
        else if (prim) this.sel = { kind: 'prim', idx: Number(prim.getAttribute('data-prim')) };
        else this.sel = null;
        if (this.sel) this.drag = { start: this.cursor, orig: clone(d), moved: false };
        this.render();
        return;
      }
      case 'conn': {
        const c = this.snapped(GRID);
        if (!d.conns.some((q) => q.x === c.x && q.y === c.y)) d.conns.push({ ...c, name: String(d.conns.length + 1) });
        break;
      }
      case 'tagpos':
        d.tagPos = p;
        break;
      case 'text': {
        const text = prompt('Text', 'A');
        if (text) d.prims.push({ t: 'text', x: p.x, y: p.y, text, size: 3.5, anchor: 'middle' });
        break;
      }
      case 'polyline':
        this.drawPts.push(p);
        this.draw();
        return;
      default:
        if (!this.drawPts.length) {
          this.drawPts = [p];
          this.draw();
          return;
        }
        this.finishTwo(e.shiftKey ? this.ortho(this.drawPts[0], p) : p);
    }
    this.render();
  }

  ortho(a: Pt, p: Pt): Pt {
    return Math.abs(p.x - a.x) > Math.abs(p.y - a.y) ? { x: p.x, y: a.y } : { x: a.x, y: p.y };
  }

  finishTwo(b: Pt): void {
    const a = this.drawPts[0];
    this.drawPts = [];
    if (!this.def || (a.x === b.x && a.y === b.y)) return;
    let prim: Prim | null = null;
    if (this.tool === 'line') prim = { t: 'line', x1: a.x, y1: a.y, x2: b.x, y2: b.y };
    if (this.tool === 'rect') prim = { t: 'rect', x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) };
    if (this.tool === 'circle') prim = { t: 'circle', cx: a.x, cy: a.y, r: Math.max(0.5, snap(dist(a, b), FINE / 2)) };
    if (prim) this.def.prims.push(prim);
  }

  finishPoly(): void {
    if (!this.def || this.tool !== 'polyline') return;
    const pts = this.drawPts.filter((p, i, arr) => i === 0 || p.x !== arr[i - 1].x || p.y !== arr[i - 1].y);
    this.drawPts = [];
    if (pts.length >= 2) this.def.prims.push({ t: 'poly', pts: pts.flatMap((p) => [p.x, p.y]) });
    this.render();
  }

  onMove(e: MouseEvent): void {
    if (!this.svg || !this.svg.isConnected || !this.root.classList.contains('active')) return;
    if (this.drag && 'pan' in this.drag) {
      this.view.x = this.drag.vx - (e.clientX - this.drag.sx) / this.view.zoom;
      this.view.y = this.drag.vy - (e.clientY - this.drag.sy) / this.view.zoom;
      this.applyView();
      this.draw();
      return;
    }
    this.cursor = this.toWorld(e);
    if (this.drag && this.sel && this.def) {
      const step = this.sel.kind === 'conn' ? GRID : FINE;
      const dx = snap(this.cursor.x - this.drag.start.x, step);
      const dy = snap(this.cursor.y - this.drag.start.y, step);
      if (dx || dy) this.drag.moved = true;
      if (this.sel.kind === 'conn') {
        const o = this.drag.orig.conns[this.sel.idx];
        this.def.conns[this.sel.idx] = { ...o, x: snap(o.x + dx, GRID), y: snap(o.y + dy, GRID) };
      } else {
        this.def.prims[this.sel.idx] = movePrim(this.drag.orig.prims[this.sel.idx], dx, dy);
      }
    }
    this.draw();
  }

  onUp(): void {
    const d = this.drag;
    this.drag = null;
    if (d && 'moved' in d && d.moved) this.render();
  }

  onKey(e: KeyboardEvent): boolean {
    if (!this.def) return false;
    const k = e.key.toLowerCase();
    if (e.key === 'Delete' || e.key === 'Backspace') {
      this.deleteSel();
      return true;
    }
    if (e.key === 'Escape') {
      if (this.drawPts.length) this.tool === 'polyline' ? this.finishPoly() : ((this.drawPts = []), this.draw());
      else this.setTool('select');
      return true;
    }
    if (e.key === 'Enter') {
      this.finishPoly();
      return true;
    }
    if (e.ctrlKey || e.metaKey) {
      if (k === 's') {
        this.save();
        return true;
      }
      return false;
    }
    const t = STOOLS.find((s) => s.key.toLowerCase() === k);
    if (t) {
      this.setTool(t.id);
      return true;
    }
    return false;
  }

  deleteSel(): void {
    if (!this.def || !this.sel) return;
    if (this.sel.kind === 'prim') this.def.prims.splice(this.sel.idx, 1);
    else this.def.conns.splice(this.sel.idx, 1);
    this.sel = null;
    this.render();
  }

  save(): void {
    const d = this.def;
    if (!d) return;
    if (!d.name.trim()) return toast('Give the symbol a name first', true);
    if (!d.prims.length) return toast('Draw something first', true);
    if (!d.conns.length && !confirm('This symbol has no connection points, so wires cannot snap to it. Save anyway?')) return;
    d.custom = true;
    d.category = d.category.trim() || 'Custom';
    const copy = clone(d);
    store.change((p) => {
      const i = p.customSymbols.findIndex((s) => s.id === copy.id);
      if (i >= 0) p.customSymbols[i] = copy;
      else p.customSymbols.push(copy);
    });
    this.savedJson = JSON.stringify(d);
    toast(`Saved "${d.name}" to the project library`);
    this.render();
  }

  // ---------- panel events ----------

  onClick(e: MouseEvent): void {
    const t = e.target as HTMLElement;
    const tool = t.closest<HTMLElement>('[data-tool]')?.dataset.tool as STool | undefined;
    if (tool) return this.setTool(tool);
    const editId = t.closest<HTMLElement>('[data-edit]')?.dataset.edit;
    if (editId) {
      const s = store.project.customSymbols.find((x) => x.id === editId);
      if (s) this.edit(s);
      return;
    }
    const act = t.closest<HTMLElement>('[data-act]')?.dataset.act;
    if (act === 'new') this.newSymbol();
    if (act === 'fit') this.fit();
    if (act === 'save') this.save();
    if (act === 'delSel') this.deleteSel();
    if (act === 'import') this.importLib();
    if (act === 'delete' && this.def) {
      const id = this.def.id;
      const used = store.project.sheets.reduce((n, s) => n + s.items.filter((i) => i.kind === 'symbol' && i.symbolId === id).length, 0);
      if (!confirm(used ? `This symbol is used ${used} time(s) in the drawing. Those will show as missing. Delete anyway?` : `Delete "${this.def.name}"?`)) return;
      store.change((p) => (p.customSymbols = p.customSymbols.filter((s) => s.id !== id)));
      this.def = null;
      this.savedJson = '';
      this.render();
    }
  }

  onChange(e: Event): void {
    const t = e.target as HTMLInputElement;
    if (t.dataset.act === 'fromBuiltin') {
      const src = BUILTIN_SYMBOLS.find((s) => s.id === t.value);
      if (src) this.newSymbol(src);
      return;
    }
    const d = this.def;
    if (!d) return;
    const defKey = t.dataset.def;
    if (defKey === 'junction') d.junction = t.checked || undefined;
    else if (defKey) (d as unknown as Record<string, string>)[defKey] = t.value;
    const primKey = t.dataset.prim;
    if (primKey && this.sel?.kind === 'prim') {
      const p = d.prims[this.sel.idx] as unknown as Record<string, unknown>;
      if (primKey === 'text') p.text = t.value;
      else if (primKey === 'size') p.size = Number(t.value) || 3.5;
      else p[primKey] = t.checked || undefined;
    }
    if (t.dataset.conn && this.sel?.kind === 'conn') d.conns[this.sel.idx].name = t.value || undefined;
    this.render();
  }

  importLib(): void {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.auschlib,.json';
    input.onchange = async () => {
      const f = input.files?.[0];
      if (!f) return;
      try {
        const defs = parseLibrary(await f.text());
        store.change((p) => {
          for (const d of defs) {
            const i = p.customSymbols.findIndex((s) => s.id === d.id);
            if (i >= 0) p.customSymbols[i] = d;
            else p.customSymbols.push(d);
          }
        });
        toast(`Imported ${defs.length} symbol(s)`);
        this.render();
      } catch (err) {
        toast((err as Error).message, true);
      }
    };
    input.click();
  }
}

export function movePrim(p: Prim, dx: number, dy: number): Prim {
  switch (p.t) {
    case 'line':
      return { ...p, x1: p.x1 + dx, y1: p.y1 + dy, x2: p.x2 + dx, y2: p.y2 + dy };
    case 'rect':
      return { ...p, x: p.x + dx, y: p.y + dy };
    case 'circle':
      return { ...p, cx: p.cx + dx, cy: p.cy + dy };
    case 'poly':
      return { ...p, pts: p.pts.map((v, i) => v + (i % 2 ? dy : dx)) };
    case 'text':
      return { ...p, x: p.x + dx, y: p.y + dy };
    case 'path':
      return p; // built-in arcs: kept in place
  }
}

export const symbolEditor = new SymbolEditor();
