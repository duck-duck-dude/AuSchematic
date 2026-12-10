// "Symbol creator" tab: draw custom symbols from lines, rectangles, circles,
// polylines and text, place connection points, and save them into the
// project library (they then appear in the schematic library panel).
import { ArcDraft, arcPathD, boxOfPoints, dist, normBox, primPoints, translatePath, type Box } from '../geometry';
import { parseLibrary } from '../io';
import { clone, GRID, RATING_TOKEN, snap, uid, type Prim, type Pt, type SymbolDef } from '../model';
import { esc, primSvg, SEL } from '../render';
import { store } from '../store';
import { CATEGORY_ORDER } from '../symbols/library';
import { ask, toast } from '../ui';

type STool = 'select' | 'line' | 'rect' | 'circle' | 'arc' | 'polyline' | 'text' | 'conn' | 'tagpos';
const FINE = 1.25; // drawing snap inside the symbol editor

const STOOLS: { id: STool; label: string; key: string }[] = [
  { id: 'select', label: 'Select', key: 'S' },
  { id: 'line', label: 'Line', key: 'L' },
  { id: 'polyline', label: 'Polyline', key: 'P' },
  { id: 'rect', label: 'Rect', key: 'B' },
  { id: 'circle', label: 'Circle', key: 'C' },
  { id: 'arc', label: 'Arc', key: 'A' },
  { id: 'text', label: 'Text', key: 'T' },
  { id: 'conn', label: 'Conn. point', key: 'X' },
  { id: 'tagpos', label: 'Tag position', key: 'G' },
];

/** Selection keys: "p3" is prims[3], "c1" is conns[1]. */
type SelKey = string;
const pk = (i: number): SelKey => `p${i}`;
const ck = (i: number): SelKey => `c${i}`;

class SymbolEditor {
  root!: HTMLElement;
  def: SymbolDef | null = null;
  savedJson = '';
  tool: STool = 'select';
  sel = new Set<SelKey>();
  /** Sheet symbols to switch to this definition when it is first saved (Open in symbol editor). */
  linkItems: string[] = [];
  drawPts: Pt[] = [];
  arcDraft = new ArcDraft();
  shiftDown = false;
  /** The category field shows a text box for a new category name. */
  newCat = false;
  cursor: Pt = { x: 0, y: 0 };
  view = { x: -40, y: -30, zoom: 8 };
  drag:
    | { start: Pt; orig: SymbolDef; moved: boolean }
    | { pan: true; sx: number; sy: number; vx: number; vy: number }
    | { box: true; start: Pt; cur: Pt; additive: boolean }
    | null = null;
  svg: SVGSVGElement | null = null;
  /** Set by main: show / hide the symbol creator tab. */
  onShow: () => void = () => {};
  onHide: () => void = () => {};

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

  /**
   * Ask what to do with unsaved changes before the open symbol goes away.
   * Resolves true when it is fine to go on (saved or discarded).
   */
  async settle(action: string): Promise<boolean> {
    if (!this.dirty || !this.def) return true;
    const isNew = !store.project.customSymbols.some((s) => s.id === this.def!.id);
    const v = await ask(
      `Save "${this.def.name}"?`,
      `${isNew ? 'This symbol has not been saved to the library yet.' : 'This symbol has unsaved changes.'} Save it before you ${action}?`,
      [
        { label: 'Save', value: 'save', kind: 'primary' },
        { label: "Don't save", value: 'discard', kind: 'danger' },
        { label: 'Cancel', value: '' },
      ],
    );
    if (v === 'save') return this.save();
    return v === 'discard';
  }

  /** Close the symbol creator tab, asking to save first. */
  async close(): Promise<boolean> {
    if (!(await this.settle('close the symbol creator'))) return false;
    this.def = null;
    this.savedJson = '';
    this.linkItems = [];
    this.drawPts = [];
    this.sel = new Set();
    this.render();
    this.onHide();
    return true;
  }

  async edit(def: SymbolDef, isNew = false): Promise<boolean> {
    if (this.def && this.def.id !== def.id && !(await this.settle(`open "${def.name}"`))) return false;
    if (this.def && this.def.id === def.id && !isNew) {
      this.onShow();
      return true;
    }
    this.def = clone(def);
    this.savedJson = isNew ? '' : JSON.stringify(def);
    this.sel = new Set();
    this.linkItems = [];
    this.drawPts = [];
    this.onShow();
    this.render();
    this.fit();
    return true;
  }

  /** Right-click "Open in symbol editor": edit a custom symbol, or start a custom copy of a built-in one. */
  async openFromItem(itemId: string): Promise<void> {
    const it = store.item(itemId);
    if (it?.kind !== 'symbol') return;
    const def = store.symbol(it.symbolId);
    if (!def) return;
    if (def.custom) await this.edit(def);
    else if (await this.newSymbol(def)) this.linkItems = [itemId];
  }

  /** The library was changed from File > Symbols: keep the open symbol in step. */
  libraryChanged(): void {
    if (!this.def) return;
    const saved = store.project.customSymbols.find((s) => s.id === this.def!.id);
    const wasClean = !this.dirty;
    if (!saved) {
      if (this.savedJson) {
        // deleted from the library while open
        this.def = null;
        this.savedJson = '';
        this.render();
        this.onHide();
      }
      return;
    }
    // renamed or recategorised in File > Symbols since it was opened or saved
    const before = this.savedJson ? (JSON.parse(this.savedJson) as SymbolDef) : undefined;
    if (before && (saved.name !== before.name || saved.category !== before.category)) {
      if (saved.name !== before.name) this.def.name = saved.name;
      if (saved.category !== before.category) this.def.category = saved.category;
      const b = { ...before, name: saved.name, category: saved.category };
      this.savedJson = wasClean ? JSON.stringify(this.def) : JSON.stringify(b);
      this.render();
    }
  }

  newSymbol(from?: SymbolDef): Promise<boolean> {
    const base: SymbolDef = from
      ? { ...clone(from), id: uid('u'), name: `${from.name} (custom)`, category: 'Custom', custom: true }
      : { id: uid('u'), name: 'New symbol', category: 'Custom', tagPrefix: 'X', prims: [], conns: [], tagPos: { x: 8, y: 5 }, custom: true };
    return this.edit(base, true);
  }

  // ---------- rendering ----------

  render(): void {
    const d = this.def;
    const cats = [...new Set([...CATEGORY_ORDER, ...store.allSymbols().map((s) => s.category)])];
    this.root.innerHTML = `
      <div class="symedit">
        ${d ? `<div class="toolbar">${STOOLS.map((t) => `<button data-tool="${t.id}" class="${this.tool === t.id ? 'active' : ''}" title="${t.label} (${t.key})">${t.label}<small>${t.key}</small></button>`).join('')}<button data-act="fit">Fit</button></div>
        <svg class="symcanvas" id="symCanvas" xmlns="http://www.w3.org/2000/svg"></svg>` : '<div class="empty"><h3>Symbol creator</h3><p>Manage custom symbols under <b>File &gt; Symbols</b>.</p></div>'}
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
    this.updateTab();
  }

  /** Tab caption: the symbol's name, with a dot while unsaved. */
  updateTab(): void {
    const lab = document.querySelector('#symTab .tablabel');
    if (lab) lab.textContent = this.def ? `Symbol: ${this.def.name || 'unnamed'}${this.dirty ? ' •' : ''}` : 'Symbol creator';
  }

  propsHtml(d: SymbolDef, cats: string[]): string {
    const one = this.sel.size === 1 ? [...this.sel][0] : '';
    const selPrim = one.startsWith('p') ? d.prims[Number(one.slice(1))] : undefined;
    const selConn = one.startsWith('c') ? d.conns[Number(one.slice(1))] : undefined;
    let selHtml = '<p class="hint">Select a shape or connection point to edit it. Drag on empty space to select several; Ctrl+A selects everything.</p>';
    if (this.sel.size > 1) {
      const np = [...this.sel].filter((k) => k.startsWith('p')).length;
      selHtml = `<p><b>${this.sel.size} selected</b> (${np} shape${np === 1 ? '' : 's'}, ${this.sel.size - np} connection point${this.sel.size - np === 1 ? '' : 's'})</p><p class="hint">Drag any of them to move them together, or press Delete.</p>
        <div class="btnrow"><button class="danger" data-act="delSel">Delete</button></div>`;
    } else if (selPrim) {
      const fillable = selPrim.t === 'rect' || selPrim.t === 'circle' || selPrim.t === 'poly';
      selHtml = `<p><b>${selPrim.t === 'poly' ? 'polyline' : selPrim.t}</b></p>
        ${fillable ? `<div class="field"><label>Filled</label><input type="checkbox" data-prim="fill" ${(selPrim as { fill?: boolean }).fill ? 'checked' : ''}/></div>` : ''}
        ${selPrim.t === 'poly' ? `<div class="field"><label>Closed</label><input type="checkbox" data-prim="closed" ${selPrim.closed ? 'checked' : ''}/></div>` : ''}
        ${selPrim.t === 'arc' ? `<div class="field"><label>Radius</label><input type="number" step="0.5" data-prim="r" value="${selPrim.r}"/></div><div class="field"><label>Start angle (°)</label><input type="number" step="15" data-prim="a1" value="${selPrim.a1}" title="0° points right; angles run counter-clockwise"/></div><div class="field"><label>End angle (°)</label><input type="number" step="15" data-prim="a2" value="${selPrim.a2}"/></div>` : ''}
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
      <div class="field"><label>Category</label><select data-def="categorySel" title="Where the symbol appears in the library">${[...new Set([...cats, d.category])]
        .map((c) => `<option value="${esc(c)}" ${!this.newCat && c === d.category ? 'selected' : ''}>${esc(c)}</option>`)
        .join('')}<option value="__new__" ${this.newCat ? 'selected' : ''}>New category…</option></select></div>
      ${this.newCat ? `<div class="field"><label>New category</label><input data-def="newCategory" placeholder="Type a name, then Enter"/></div>` : ''}
      <div class="field"><label>Tag prefix</label><input data-def="tagPrefix" value="${esc(d.tagPrefix ?? '')}" placeholder="e.g. Q, K, F"/></div>
      <div class="field"><label>Junction</label><input type="checkbox" data-def="junction" ${d.junction ? 'checked' : ''} title="Junctions get no device tag"/></div>
      <div class="field"><label>Rating line</label><input type="checkbox" data-def="hasRating" ${d.rating !== undefined ? 'checked' : ''} title="Instances get a Rating field (ANSI number, trip value, kVA ...), shown under the tag"/></div>
      ${d.rating !== undefined ? `<div class="field"><label>Rating hint</label><input data-def="rating" value="${esc(d.rating)}" placeholder="e.g. Trip rating, e.g. 16 A"/></div>
      <div class="field"><label>Default rating</label><input data-def="ratingDefault" value="${esc(d.ratingDefault ?? '')}" placeholder="e.g. 51"/></div>
      <p class="hint">A text containing <code>${RATING_TOKEN}</code> draws the rating inside the symbol instead of under the tag.</p>` : ''}
      <div class="btnrow"><button class="primary" data-act="save">Save to library</button>${store.project.customSymbols.some((s) => s.id === d.id) ? '<button class="danger" data-act="delete">Delete symbol</button>' : ''}</div>
      <p class="hint">${d.prims.length} shapes, ${d.conns.length} connection points. Wires snap to connection points, which always sit on the 5 mm grid. The cross marks the insertion point.</p>
      <h4>Selection</h4>${selHtml}
      <h4>Tool</h4><p class="hint">${this.toolHint()}</p>`;
  }

  toolHint(): string {
    switch (this.tool) {
      case 'select': return 'Click a shape or connection point to select it; Shift/Ctrl+click adds to the selection. Drag on empty space to select an area (left to right: fully inside; right to left: touching). Drag a selected item to move the selection. Delete removes it.';
      case 'line': return 'Click start and end. Shift keeps it horizontal or vertical.';
      case 'polyline': return 'Click each point; double-click or right-click to finish.';
      case 'rect': return 'Click two opposite corners.';
      case 'circle': return 'Click the centre, then the radius.';
      case 'text': return 'Click to place a text.';
      case 'conn': return 'Click to add a connection point (snaps to the 5 mm grid).';
      case 'arc': return 'Click the centre, then the start point (sets the radius), then the end point. The arc follows the way you move round the centre; Shift snaps the end to 15° steps.';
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
      const sel = this.sel.has(pk(i));
      return `<g data-prim="${i}"><g class="hit">${p.t === 'text' ? '' : primSvg(p, 'transparent', Math.max(2, 10 / z))}</g>${primSvg(p, sel ? SEL : '#111')}</g>`;
    });
    const conns = d.conns.map((c, i) => {
      const sel = this.sel.has(ck(i));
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
      if (this.tool === 'arc') {
        const c = this.drawPts[0];
        if (this.drawPts.length === 1) prev = `<circle cx="${c.x}" cy="${c.y}" r="${dist(c, p)}" ${ghost} stroke-dasharray="0.6 0.6" opacity="0.5"/>`;
        else {
          this.arcDraft.track(c, p);
          const a = this.arcDraft.result(c, this.drawPts[1], p, this.shiftDown ? 15 : 0);
          prev = `<path d="${arcPathD(a.cx, a.cy, a.r, a.a1, a.a2)}" ${ghost}/>`;
        }
        prev += `<circle cx="${c.x}" cy="${c.y}" r="${2 / z}" fill="${SEL}"/>`;
      }
    }
    const cp = this.tool === 'conn' ? this.snapped(GRID) : p;
    const cross = this.tool !== 'select' ? `<path d="M ${cp.x - 6 / z} ${cp.y} H ${cp.x + 6 / z} M ${cp.x} ${cp.y - 6 / z} V ${cp.y + 6 / z}" stroke="#555" stroke-width="${1 / z}"/>` : '';
    let box = '';
    if (this.drag && 'box' in this.drag) {
      const b = normBox(this.drag.start, this.drag.cur);
      const crossing = this.drag.cur.x < this.drag.start.x;
      box = `<rect x="${b.x1}" y="${b.y1}" width="${b.x2 - b.x1}" height="${b.y2 - b.y1}" fill="${crossing ? 'rgba(47,158,68,.08)' : 'rgba(10,42,138,.08)'}" stroke="${crossing ? '#2f9e44' : '#0a2a8a'}" stroke-width="${1 / z}"${crossing ? ` stroke-dasharray="${4 / z} ${3 / z}"` : ''}/>`;
    }
    this.svg.innerHTML = `<g>${g.join('')}</g><g>${prims.join('')}</g>${tag}<g>${conns.join('')}</g>${prev}${cross}${box}`;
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
        const key = conn ? ck(Number(conn.getAttribute('data-conn'))) : prim ? pk(Number(prim.getAttribute('data-prim'))) : '';
        const additive = e.shiftKey || e.ctrlKey || e.metaKey;
        if (key) {
          if (additive) {
            if (this.sel.has(key)) this.sel.delete(key);
            else this.sel.add(key);
          } else if (!this.sel.has(key)) this.sel = new Set([key]);
          if (this.sel.has(key)) this.drag = { start: this.cursor, orig: clone(d), moved: false };
          this.render();
        } else {
          if (!additive && this.sel.size) {
            this.sel = new Set();
            this.render();
          }
          this.drag = { box: true, start: this.cursor, cur: this.cursor, additive };
        }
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
      case 'arc': {
        if (this.drawPts.length === 0 || (this.drawPts.length === 1 && p.x === this.drawPts[0].x && p.y === this.drawPts[0].y)) {
          this.drawPts = [p];
          this.draw();
          return;
        }
        if (this.drawPts.length === 1) {
          this.drawPts.push(p);
          this.arcDraft.begin(this.drawPts[0], p);
          this.draw();
          return;
        }
        const [c, st] = this.drawPts;
        this.arcDraft.track(c, p);
        const a = this.arcDraft.result(c, st, p, e.shiftKey ? 15 : 0);
        this.drawPts = [];
        if (a.r > 0 && Math.abs(a.a1 - a.a2) > 0.05) d.prims.push({ t: 'arc', ...a, r: Math.round(a.r * 1000) / 1000 });
        break;
      }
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
    this.shiftDown = e.shiftKey;
    if (this.drag && 'box' in this.drag) this.drag.cur = this.cursor;
    else if (this.drag && 'moved' in this.drag && this.sel.size && this.def) {
      // connection points must stay on the 5 mm grid, so a selection holding one moves in 5 mm steps
      const step = [...this.sel].some((k) => k.startsWith('c')) ? GRID : FINE;
      const dx = snap(this.cursor.x - this.drag.start.x, step);
      const dy = snap(this.cursor.y - this.drag.start.y, step);
      if (dx || dy) this.drag.moved = true;
      for (const k of this.sel) {
        const i = Number(k.slice(1));
        if (k.startsWith('c')) {
          const o = this.drag.orig.conns[i];
          if (o) this.def.conns[i] = { ...o, x: snap(o.x + dx, GRID), y: snap(o.y + dy, GRID) };
        } else if (this.drag.orig.prims[i]) this.def.prims[i] = movePrim(this.drag.orig.prims[i], dx, dy);
      }
    }
    this.draw();
  }

  onUp(): void {
    const d = this.drag;
    this.drag = null;
    if (d && 'box' in d && this.def) {
      const box = normBox(d.start, d.cur);
      if (box.x2 - box.x1 > 0.3 || box.y2 - box.y1 > 0.3) {
        const crossing = d.cur.x < d.start.x; // right-to-left selects anything touched
        const hit = (b: Box) => (crossing ? b.x1 <= box.x2 && b.x2 >= box.x1 && b.y1 <= box.y2 && b.y2 >= box.y1 : b.x1 >= box.x1 && b.y1 >= box.y1 && b.x2 <= box.x2 && b.y2 <= box.y2);
        this.def.prims.forEach((p, i) => {
          const pts = primPoints(p);
          if (pts.length && hit(boxOfPoints(pts))) this.sel.add(pk(i));
        });
        this.def.conns.forEach((c, i) => hit({ x1: c.x, y1: c.y, x2: c.x, y2: c.y }) && this.sel.add(ck(i)));
      }
      this.render();
      return;
    }
    if (d && 'moved' in d && d.moved) this.render();
  }

  selectAll(): void {
    if (!this.def) return;
    this.setTool('select');
    this.sel = new Set([...this.def.prims.map((_, i) => pk(i)), ...this.def.conns.map((_, i) => ck(i))]);
    this.render();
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
      if (k === 'a') {
        this.selectAll();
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
    if (!this.def || !this.sel.size) return;
    const sel = this.sel;
    this.def.prims = this.def.prims.filter((_, i) => !sel.has(pk(i)));
    this.def.conns = this.def.conns.filter((_, i) => !sel.has(ck(i)));
    this.sel = new Set();
    this.render();
  }

  save(): boolean {
    const d = this.def;
    if (!d) return false;
    if (!d.name.trim()) {
      toast('Give the symbol a name first', true);
      return false;
    }
    if (!d.prims.length) {
      toast('Draw something first', true);
      return false;
    }
    if (!d.conns.length && !confirm('This symbol has no connection points, so wires cannot snap to it. Save anyway?')) return false;
    d.custom = true;
    d.category = d.category.trim() || 'Custom';
    const copy = clone(d);
    store.change((p) => {
      const i = p.customSymbols.findIndex((s) => s.id === copy.id);
      if (i >= 0) p.customSymbols[i] = copy;
      else p.customSymbols.push(copy);
    });
    this.savedJson = JSON.stringify(d);
    const link = this.linkItems;
    this.linkItems = [];
    const linked = store.project.sheets.flatMap((s) => s.items).filter((i) => i.kind === 'symbol' && link.includes(i.id));
    if (linked.length && confirm(`Use "${d.name}" for the symbol you opened it from on the sheet?`)) {
      store.change((p) => p.sheets.forEach((s) => s.items.forEach((i) => i.kind === 'symbol' && link.includes(i.id) && (i.symbolId = copy.id))));
    }
    toast(`Saved "${d.name}" to the project library`);
    this.render();
    return true;
  }

  // ---------- panel events ----------

  onClick(e: MouseEvent): void {
    const t = e.target as HTMLElement;
    const tool = t.closest<HTMLElement>('[data-tool]')?.dataset.tool as STool | undefined;
    if (tool) return this.setTool(tool);
    const act = t.closest<HTMLElement>('[data-act]')?.dataset.act;
    if (act === 'fit') this.fit();
    if (act === 'save') this.save();
    if (act === 'delSel') this.deleteSel();
    if (act === 'delete' && this.def) {
      const id = this.def.id;
      const used = store.project.sheets.reduce((n, s) => n + s.items.filter((i) => i.kind === 'symbol' && i.symbolId === id).length, 0);
      if (!confirm(used ? `This symbol is used ${used} time(s) in the drawing. Those will show as missing. Delete anyway?` : `Delete "${this.def.name}"?`)) return;
      this.savedJson = JSON.stringify(this.def);
      store.change((p) => (p.customSymbols = p.customSymbols.filter((s) => s.id !== id)));
      this.libraryChanged();
    }
  }

  onChange(e: Event): void {
    const t = e.target as HTMLInputElement;
    const d = this.def;
    if (!d) return;
    const defKey = t.dataset.def;
    if (defKey === 'junction') d.junction = t.checked || undefined;
    else if (defKey === 'categorySel') {
      this.newCat = t.value === '__new__';
      if (!this.newCat) d.category = t.value;
      this.render();
      if (this.newCat) this.root.querySelector<HTMLInputElement>('[data-def="newCategory"]')?.focus();
      return;
    } else if (defKey === 'newCategory') {
      const v = t.value.trim();
      if (!v) return;
      d.category = v;
      this.newCat = false;
    } else if (defKey === 'hasRating') {
      d.rating = t.checked ? (d.rating ?? 'Rating') : undefined;
      if (!t.checked) delete d.ratingDefault;
    } else if (defKey === 'ratingDefault') d.ratingDefault = t.value.trim() || undefined;
    else if (defKey) (d as unknown as Record<string, string>)[defKey] = t.value;
    const primKey = t.dataset.prim;
    const one = this.sel.size === 1 ? [...this.sel][0] : '';
    if (primKey && one.startsWith('p')) {
      const p = d.prims[Number(one.slice(1))] as unknown as Record<string, unknown>;
      if (primKey === 'text') p.text = t.value;
      else if (primKey === 'size') p.size = Number(t.value) || 3.5;
      else if (primKey === 'r' || primKey === 'a1' || primKey === 'a2') {
        const v = Number(t.value);
        if (Number.isFinite(v)) p[primKey] = primKey === 'r' ? Math.max(0.5, v) : ((v % 360) + 360) % 360;
      }
      else p[primKey] = t.checked || undefined;
    }
    if (t.dataset.conn && one.startsWith('c')) d.conns[Number(one.slice(1))].name = t.value || undefined;
    this.render();
  }

  /** Import custom symbols from a .auschlib file (File > Symbols). */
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
        this.libraryChanged();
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
    case 'arc':
      return { ...p, cx: p.cx + dx, cy: p.cy + dy };
    case 'poly':
      return { ...p, pts: p.pts.map((v, i) => v + (i % 2 ? dy : dx)) };
    case 'text':
      return { ...p, x: p.x + dx, y: p.y + dy };
    case 'path':
      return { ...p, d: translatePath(p.d, dx, dy) };
  }
}

export const symbolEditor = new SymbolEditor();
