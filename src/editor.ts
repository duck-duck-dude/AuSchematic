// Schematic canvas: tools, snapping, selection, drag/move, pan/zoom.
import { boxInside, dist, itemBox, normBox, orthoCorner, round, simplifyPath, stretchWire, symbolConns, translateItem, type Box } from './geometry';
import { GRID, clone, sheetSize, snap, uid, type Item, type Pt, type SymbolItem, type WireItem } from './model';
import { borderSvg, gridSvg, itemSvg, SEL, symbolItemSvg } from './render';
import { store } from './store';
import { nextCableNo, nextTag } from './tags';
import { toast } from './ui';

export type Tool = 'select' | 'wire' | 'line' | 'polyline' | 'rect' | 'circle' | 'text' | 'cable' | 'place';

interface ToolInfo {
  id: Tool;
  label: string;
  key: string;
  hint: string;
  icon: string;
}

const ic = (body: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="#1d2330" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

export const TOOLS: ToolInfo[] = [
  { id: 'select', label: 'Select', key: 'S', hint: 'Click to select, drag to move. Drag left→right for window select, right→left for crossing select. Middle-drag or Space-drag to pan.', icon: ic('<path d="M5 3l14 8-6 1.5L10 19z"/>') },
  { id: 'wire', label: 'Wire', key: 'W', hint: 'Click to start, click to add each corner (right angles). Double-click, right-click or Enter to finish. Clicking a connection point ends the wire.', icon: ic('<path d="M4 18h6V6h10" stroke="#0a2a8a"/><circle cx="4" cy="18" r="1.5" fill="#0a2a8a"/><circle cx="20" cy="6" r="1.5" fill="#0a2a8a"/>') },
  { id: 'line', label: 'Line', key: 'L', hint: 'Click start and end point. Hold Shift for horizontal/vertical.', icon: ic('<path d="M4 20L20 4"/>') },
  { id: 'polyline', label: 'Polyline', key: 'P', hint: 'Click each point. Double-click, right-click or Enter to finish.', icon: ic('<path d="M3 18l5-9 6 6 7-11"/>') },
  { id: 'rect', label: 'Rect', key: 'B', hint: 'Click two opposite corners.', icon: ic('<rect x="4" y="6" width="16" height="12"/>') },
  { id: 'circle', label: 'Circle', key: 'C', hint: 'Click the centre, then click to set the radius.', icon: ic('<circle cx="12" cy="12" r="8"/>') },
  { id: 'text', label: 'Text', key: 'T', hint: 'Click to place a text, then type it in the properties panel.', icon: ic('<path d="M5 6h14M12 6v13"/>') },
  { id: 'cable', label: 'Cable', key: 'K', hint: 'Cable tag: click two points to draw the cable line across the wires it carries. Set cable no., size and type in the properties.', icon: ic('<path d="M7 4v16M12 4v16M17 4v16" stroke="#0a2a8a"/><path d="M3 16L21 8" stroke="#5f3dc4"/>') },
];

interface DragMove {
  type: 'move';
  start: Pt;
  orig: Map<string, Item>;
  rubber: { id: string; orig: Pt[]; ends: number[] }[];
  moved: boolean;
}
interface DragBox {
  type: 'box';
  start: Pt;
  cur: Pt;
  additive: boolean;
}
interface DragPan {
  type: 'pan';
  sx: number;
  sy: number;
  vx: number;
  vy: number;
}
type Drag = DragMove | DragBox | DragPan;

class Editor {
  svg!: SVGSVGElement;
  paper!: SVGGElement;
  itemsLayer!: SVGGElement;
  overlay!: SVGGElement;
  statusEl!: HTMLElement;

  tool: Tool = 'select';
  placing: { symbolId: string; rot: SymbolItem['rot']; mirror: boolean } | null = null;
  drawPts: Pt[] = [];
  cursor: Pt = { x: 0, y: 0 };
  snapTarget: Pt | null = null;
  drag: Drag | null = null;
  view = { x: 0, y: 0, zoom: 2 };
  spaceDown = false;
  clipboard: Item[] = [];
  pasteCount = 0;
  private lastSheet = '';
  toolListeners: (() => void)[] = [];

  onToolChange(): void {
    this.toolListeners.forEach((f) => f());
  }

  mount(): void {
    this.svg = document.getElementById('canvas') as unknown as SVGSVGElement;
    this.paper = document.getElementById('paperLayer') as unknown as SVGGElement;
    this.itemsLayer = document.getElementById('itemLayer') as unknown as SVGGElement;
    this.overlay = document.getElementById('overlayLayer') as unknown as SVGGElement;
    this.statusEl = document.getElementById('status')!;

    this.svg.addEventListener('mousedown', (e) => this.onDown(e));
    window.addEventListener('mousemove', (e) => this.onMove(e));
    window.addEventListener('mouseup', (e) => this.onUp(e));
    this.svg.addEventListener('dblclick', (e) => this.onDbl(e));
    this.svg.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (this.drawPts.length) this.finishPath();
      else if (this.tool !== 'select') this.setTool('select');
    });
    this.svg.addEventListener('wheel', (e) => this.onWheel(e), { passive: false });
    new ResizeObserver(() => this.applyView()).observe(this.svg);

    const wrap = document.getElementById('canvasWrap')!;
    wrap.addEventListener('dragover', (e) => {
      if (!e.dataTransfer?.types.includes('text/x-ausch-symbol')) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      this.cursor = this.toWorld(e);
      this.updateSnap();
      this.drawOverlay(true);
    });
    wrap.addEventListener('dragleave', () => this.drawOverlay());
    wrap.addEventListener('drop', (e) => {
      const id = e.dataTransfer?.getData('text/x-ausch-symbol');
      if (!id) return;
      e.preventDefault();
      this.cursor = this.toWorld(e);
      this.updateSnap();
      const rot = this.placing?.symbolId === id ? this.placing.rot : 0;
      const mirror = this.placing?.symbolId === id ? this.placing.mirror : false;
      this.addSymbol(id, this.snapped(), rot, mirror);
      this.drawOverlay();
    });

    store.subscribe(() => this.render());
    this.render();
    this.fit();
  }

  // ---------- view ----------

  toWorld(e: { clientX: number; clientY: number }): Pt {
    const r = this.svg.getBoundingClientRect();
    return { x: this.view.x + (e.clientX - r.left) / this.view.zoom, y: this.view.y + (e.clientY - r.top) / this.view.zoom };
  }

  applyView(): void {
    const r = this.svg.getBoundingClientRect();
    if (!r.width) return;
    this.svg.setAttribute('viewBox', `${this.view.x} ${this.view.y} ${r.width / this.view.zoom} ${r.height / this.view.zoom}`);
    this.updateStatus();
  }

  fit(): void {
    const r = this.svg.getBoundingClientRect();
    const { w, h } = sheetSize(store.sheet);
    if (!r.width || !r.height) {
      requestAnimationFrame(() => this.fit());
      return;
    }
    const zoom = Math.min((r.width - 40) / w, (r.height - 40) / h);
    this.view = { zoom, x: w / 2 - r.width / zoom / 2, y: h / 2 - r.height / zoom / 2 };
    this.applyView();
  }

  zoomAt(factor: number, at?: Pt): void {
    const r = this.svg.getBoundingClientRect();
    const c = at ?? { x: this.view.x + r.width / this.view.zoom / 2, y: this.view.y + r.height / this.view.zoom / 2 };
    const z = Math.min(40, Math.max(0.3, this.view.zoom * factor));
    this.view.x = c.x - (c.x - this.view.x) * (this.view.zoom / z);
    this.view.y = c.y - (c.y - this.view.y) * (this.view.zoom / z);
    this.view.zoom = z;
    this.applyView();
  }

  onWheel(e: WheelEvent): void {
    e.preventDefault();
    if (e.ctrlKey || !e.shiftKey) {
      this.zoomAt(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), this.toWorld(e));
    } else {
      this.view.x += e.deltaY / this.view.zoom;
      this.applyView();
    }
  }

  // ---------- tools ----------

  setTool(t: Tool): void {
    if (this.drawPts.length) this.finishPath();
    this.tool = t;
    if (t !== 'place') this.placing = null;
    this.drawPts = [];
    this.svg.classList.toggle('tool-select', t === 'select');
    this.render();
    this.onToolChange();
  }

  armSymbol(symbolId: string): void {
    this.setTool('place');
    this.placing = { symbolId, rot: 0, mirror: false };
    this.onToolChange();
    this.drawOverlay();
  }

  hint(): string {
    if (this.tool === 'place') {
      const d = this.placing && store.symbol(this.placing.symbolId);
      return `Placing ${d?.name ?? ''}: click to place, R rotate, M mirror, Esc to stop.`;
    }
    return TOOLS.find((t) => t.id === this.tool)?.hint ?? '';
  }

  // ---------- snapping ----------

  /** Connection points and wire ends that the cursor can snap to. */
  snapCandidates(excludeIds: Set<string> = new Set()): Pt[] {
    const out: Pt[] = [];
    for (const it of store.sheet.items) {
      if (excludeIds.has(it.id)) continue;
      if (it.kind === 'symbol') out.push(...symbolConns(it, store.symbol(it.symbolId)));
      else if (it.kind === 'wire') out.push(...it.pts);
    }
    return out;
  }

  updateSnap(): void {
    this.snapTarget = null;
    if (this.tool === 'select' && !this.drag) return;
    const radius = Math.max(1.5, 9 / this.view.zoom);
    let best = radius;
    if (this.tool === 'wire' || this.tool === 'place' || this.tool === 'line' || this.tool === 'polyline') {
      for (const p of this.snapCandidates()) {
        const d = dist(p, this.cursor);
        if (d < best) {
          best = d;
          this.snapTarget = p;
        }
      }
    }
  }

  snapped(): Pt {
    if (this.snapTarget) return { ...this.snapTarget };
    return { x: snap(this.cursor.x), y: snap(this.cursor.y) };
  }

  // ---------- mouse ----------

  hitId(e: Event): string | null {
    const el = (e.target as Element).closest('[data-id]');
    return el && this.itemsLayer.contains(el) ? el.getAttribute('data-id') : null;
  }

  onDown(e: MouseEvent): void {
    this.svg.focus?.();
    if (e.button === 1 || (e.button === 0 && this.spaceDown)) {
      e.preventDefault();
      this.drag = { type: 'pan', sx: e.clientX, sy: e.clientY, vx: this.view.x, vy: this.view.y };
      this.svg.classList.add('panning');
      return;
    }
    if (e.button !== 0) return;
    this.cursor = this.toWorld(e);
    this.updateSnap();
    const p = this.snapped();

    switch (this.tool) {
      case 'select': {
        const id = this.hitId(e);
        if (id) {
          if (e.shiftKey || e.ctrlKey) {
            if (store.selection.has(id)) store.selection.delete(id);
            else store.selection.add(id);
          } else if (!store.selection.has(id)) {
            store.selection.clear();
            store.selection.add(id);
          }
          store.emit();
          if (store.selection.has(id)) this.startMove();
        } else {
          if (!e.shiftKey && !e.ctrlKey && store.selection.size) {
            store.selection.clear();
            store.emit();
          }
          this.drag = { type: 'box', start: this.cursor, cur: this.cursor, additive: e.shiftKey || e.ctrlKey };
        }
        break;
      }
      case 'place':
        if (this.placing) this.addSymbol(this.placing.symbolId, p, this.placing.rot, this.placing.mirror);
        break;
      case 'wire': {
        if (!this.drawPts.length) {
          this.drawPts = [p];
        } else {
          this.drawPts.push(...this.orthoRoute(this.drawPts[this.drawPts.length - 1], p));
          // landing on a connection point / wire end finishes the wire
          if (this.snapTarget && this.drawPts.length > 1) {
            this.finishPath();
            return;
          }
        }
        break;
      }
      case 'polyline':
        this.drawPts.push(this.constrain(p, e.shiftKey));
        break;
      case 'line':
      case 'rect':
      case 'circle':
      case 'cable':
        if (!this.drawPts.length) this.drawPts = [p];
        else {
          this.drawPts.push(this.tool === 'line' ? this.constrain(p, e.shiftKey) : p);
          this.finishTwoPoint();
        }
        break;
      case 'text': {
        const it: Item = { id: uid(), kind: 'text', x: p.x, y: p.y, text: 'Text', size: 3.5 };
        store.change((pr) => pr.sheets.find((s) => s.id === store.sheetId)!.items.push(it));
        store.selection = new Set([it.id]);
        this.setTool('select');
        focusProp('text');
        break;
      }
    }
    this.drawOverlay();
  }

  onMove(e: MouseEvent): void {
    if (this.drag?.type === 'pan') {
      this.view.x = this.drag.vx - (e.clientX - this.drag.sx) / this.view.zoom;
      this.view.y = this.drag.vy - (e.clientY - this.drag.sy) / this.view.zoom;
      this.applyView();
      return;
    }
    if (!this.svg.isConnected || !(this.svg.parentElement?.offsetParent)) return;
    this.cursor = this.toWorld(e);
    this.updateSnap();
    if (this.drag?.type === 'move') this.continueMove();
    else if (this.drag?.type === 'box') this.drag.cur = this.cursor;
    this.drawOverlay();
    this.updateStatus();
  }

  onUp(e: MouseEvent): void {
    const d = this.drag;
    this.drag = null;
    this.svg.classList.remove('panning');
    if (!d) return;
    if (d.type === 'move' && d.moved) store.afterChange();
    if (d.type === 'box') {
      const box = normBox(d.start, this.toWorld(e));
      if (box.x2 - box.x1 > 0.5 || box.y2 - box.y1 > 0.5) {
        const crossing = d.cur.x < d.start.x; // right-to-left = crossing select
        for (const it of store.sheet.items) {
          const b = itemBox(it, it.kind === 'symbol' ? store.symbol(it.symbolId) : undefined);
          if (crossing ? boxesTouch(b, box) : boxInside(b, box)) store.selection.add(it.id);
        }
      }
      store.emit();
    }
    this.drawOverlay();
  }

  onDbl(e: MouseEvent): void {
    if ((this.tool === 'wire' || this.tool === 'polyline') && this.drawPts.length) {
      this.finishPath();
      return;
    }
    if (this.tool === 'select') {
      const id = this.hitId(e);
      const it = id && store.item(id);
      if (it && it.kind === 'symbol') focusProp('tag');
      if (it && it.kind === 'cable') focusProp('cableNo');
      if (it && it.kind === 'text') focusProp('text');
    }
  }

  // ---------- path helpers ----------

  constrain(p: Pt, shift: boolean): Pt {
    const last = this.drawPts[this.drawPts.length - 1];
    if (!shift || !last) return p;
    return Math.abs(p.x - last.x) > Math.abs(p.y - last.y) ? { x: p.x, y: last.y } : { x: last.x, y: p.y };
  }

  /** Points to add when the wire goes from a to b at right angles. */
  orthoRoute(a: Pt, b: Pt): Pt[] {
    const pts = this.drawPts;
    let horizontalFirst: boolean;
    if (pts.length >= 2) {
      const prev = pts[pts.length - 2];
      horizontalFirst = prev.x === a.x; // last segment vertical → turn horizontal
    } else {
      horizontalFirst = Math.abs(b.x - a.x) >= Math.abs(b.y - a.y);
    }
    const c = orthoCorner(a, b, horizontalFirst);
    return c ? [c, b] : [b];
  }

  finishPath(): void {
    const pts = simplifyPath(this.drawPts);
    this.drawPts = [];
    if (pts.length >= 2) {
      const it: Item = this.tool === 'wire' ? { id: uid(), kind: 'wire', pts } : { id: uid(), kind: 'polyline', pts, sw: 0.35 };
      store.change(() => store.sheet.items.push(it));
    }
    this.drawOverlay();
  }

  finishTwoPoint(): void {
    const [a, b] = this.drawPts;
    this.drawPts = [];
    if (a.x === b.x && a.y === b.y) return;
    let it: Item;
    switch (this.tool) {
      case 'line':
        it = { id: uid(), kind: 'line', pts: [a, b], sw: 0.35 };
        break;
      case 'rect': {
        const bx = normBox(a, b);
        it = { id: uid(), kind: 'rect', x: bx.x1, y: bx.y1, w: bx.x2 - bx.x1, h: bx.y2 - bx.y1, sw: 0.35 };
        break;
      }
      case 'circle':
        it = { id: uid(), kind: 'circle', cx: a.x, cy: a.y, r: round(Math.max(1, snap(dist(a, b), GRID / 4))), sw: 0.35 };
        break;
      case 'cable':
        it = { id: uid(), kind: 'cable', pts: [a, b], cableNo: nextCableNo(store.project), size: '3x2.5 mm²', type: '' };
        break;
      default:
        return;
    }
    store.change(() => store.sheet.items.push(it));
    if (it.kind === 'cable') {
      store.selection = new Set([it.id]);
      store.emit();
      focusProp('size');
    }
  }

  addSymbol(symbolId: string, p: Pt, rot: SymbolItem['rot'], mirror: boolean): void {
    const def = store.symbol(symbolId);
    if (!def) return;
    const it: SymbolItem = { id: uid(), kind: 'symbol', symbolId, x: p.x, y: p.y, rot, mirror: mirror || undefined };
    if (!def.junction) it.tag = nextTag(store.project, def.tagPrefix);
    store.change(() => store.sheet.items.push(it));
  }

  // ---------- moving ----------

  startMove(): void {
    const orig = new Map<string, Item>();
    const conns = new Set<string>();
    for (const id of store.selection) {
      const it = store.item(id);
      if (!it) continue;
      orig.set(id, clone(it));
      if (it.kind === 'symbol') for (const c of symbolConns(it, store.symbol(it.symbolId))) conns.add(`${c.x},${c.y}`);
    }
    // wires not being moved whose ends sit on a moved symbol stretch along
    const rubber: DragMove['rubber'] = [];
    for (const it of store.sheet.items) {
      if (it.kind !== 'wire' || store.selection.has(it.id)) continue;
      const ends: number[] = [];
      if (conns.has(`${it.pts[0].x},${it.pts[0].y}`)) ends.push(0);
      const last = it.pts.length - 1;
      if (conns.has(`${it.pts[last].x},${it.pts[last].y}`)) ends.push(last);
      if (ends.length) rubber.push({ id: it.id, orig: clone(it.pts), ends });
    }
    this.drag = { type: 'move', start: { x: snap(this.cursor.x), y: snap(this.cursor.y) }, orig, rubber, moved: false };
  }

  continueMove(): void {
    const d = this.drag as DragMove;
    const dx = snap(this.cursor.x) - d.start.x;
    const dy = snap(this.cursor.y) - d.start.y;
    if (!d.moved) {
      if (dx === 0 && dy === 0) return;
      store.checkpoint();
      d.moved = true;
    }
    const items = store.sheet.items;
    for (let i = 0; i < items.length; i++) {
      const o = d.orig.get(items[i].id);
      if (!o) continue;
      const moved = clone(o);
      translateItem(moved, dx, dy);
      items[i] = moved;
    }
    for (const r of d.rubber) {
      const w = items.find((i) => i.id === r.id) as WireItem | undefined;
      if (w) w.pts = stretchWire(r.orig, r.ends, dx, dy);
    }
    this.renderItems();
  }

  // ---------- commands ----------

  deleteSelection(): void {
    if (!store.selection.size) return;
    const ids = new Set(store.selection);
    store.selection.clear();
    store.change(() => {
      store.sheet.items = store.sheet.items.filter((i) => !ids.has(i.id));
    });
  }

  rotateSelection(): void {
    if (this.tool === 'place' && this.placing) {
      this.placing.rot = ((this.placing.rot + 90) % 360) as SymbolItem['rot'];
      this.drawOverlay();
      return;
    }
    const syms = store.sheet.items.filter((i): i is SymbolItem => i.kind === 'symbol' && store.selection.has(i.id));
    if (!syms.length) return;
    store.change(() => syms.forEach((s) => (s.rot = ((s.rot + 90) % 360) as SymbolItem['rot'])));
  }

  mirrorSelection(): void {
    if (this.tool === 'place' && this.placing) {
      this.placing.mirror = !this.placing.mirror;
      this.drawOverlay();
      return;
    }
    const syms = store.sheet.items.filter((i): i is SymbolItem => i.kind === 'symbol' && store.selection.has(i.id));
    if (!syms.length) return;
    store.change(() => syms.forEach((s) => (s.mirror = !s.mirror || undefined)));
  }

  nudge(dx: number, dy: number): void {
    if (!store.selection.size) return;
    store.change(() => store.sheet.items.forEach((i) => store.selection.has(i.id) && translateItem(i, dx, dy)));
  }

  selectAll(): void {
    store.selection = new Set(store.sheet.items.map((i) => i.id));
    store.emit();
  }

  copy(): void {
    this.clipboard = store.sheet.items.filter((i) => store.selection.has(i.id)).map(clone);
    this.pasteCount = 0;
    if (this.clipboard.length) toast(`Copied ${this.clipboard.length} item(s)`);
  }

  paste(): void {
    if (!this.clipboard.length) return;
    this.pasteCount++;
    const off = GRID * 2 * this.pasteCount;
    const taken: string[] = [];
    const cables: string[] = [];
    const fresh = this.clipboard.map((src) => {
      const it = clone(src);
      it.id = uid();
      translateItem(it, off, off);
      if (it.kind === 'symbol' && it.tag) {
        const def = store.symbol(it.symbolId);
        const t = nextTag(store.project, def?.tagPrefix, taken);
        if (t) {
          it.tag = t;
          taken.push(t);
        }
      }
      if (it.kind === 'cable') {
        it.cableNo = nextCableNo(store.project, cables);
        cables.push(it.cableNo);
      }
      return it;
    });
    store.change(() => store.sheet.items.push(...fresh));
    store.selection = new Set(fresh.map((i) => i.id));
    store.emit();
  }

  cancel(): void {
    if (this.drawPts.length) {
      if (this.tool === 'wire' || this.tool === 'polyline') this.finishPath();
      this.drawPts = [];
      this.drawOverlay();
    } else if (this.tool !== 'select') {
      this.setTool('select');
    } else if (store.selection.size) {
      store.selection.clear();
      store.emit();
    }
  }

  // ---------- rendering ----------

  render(): void {
    if (!this.svg) return;
    const sheet = store.sheet;
    this.paper.innerHTML = borderSvg(sheet, store.project) + gridSvg(sheet);
    this.renderItems();
    this.drawOverlay();
    if (this.lastSheet !== sheet.id) {
      if (this.lastSheet) this.fit();
      this.lastSheet = sheet.id;
    }
  }

  renderItems(): void {
    const showConns = this.tool === 'wire' || this.tool === 'place';
    this.itemsLayer.innerHTML = store.sheet.items
      .map((it) => itemSvg(it, store.project, (id) => store.symbol(id), store.selection.has(it.id), showConns || (store.selection.has(it.id) && it.kind === 'symbol')))
      .join('');
  }

  drawOverlay(dragPreview = false): void {
    if (!this.overlay) return;
    const out: string[] = [];
    const z = this.view.zoom;
    const p = this.snapped();
    const sw = 1.2 / z;
    // selection boxes
    for (const id of store.selection) {
      const it = store.item(id);
      if (!it) continue;
      const b = itemBox(it, it.kind === 'symbol' ? store.symbol(it.symbolId) : undefined);
      out.push(`<rect x="${b.x1 - 1}" y="${b.y1 - 1}" width="${b.x2 - b.x1 + 2}" height="${b.y2 - b.y1 + 2}" fill="none" stroke="${SEL}" stroke-width="${sw}" stroke-dasharray="${3 / z} ${2 / z}"/>`);
    }
    if (this.drag?.type === 'box') {
      const b = normBox(this.drag.start, this.drag.cur);
      const crossing = this.drag.cur.x < this.drag.start.x;
      out.push(`<rect x="${b.x1}" y="${b.y1}" width="${b.x2 - b.x1}" height="${b.y2 - b.y1}" fill="${crossing ? 'rgba(47,158,68,.08)' : 'rgba(10,42,138,.08)'}" stroke="${crossing ? '#2f9e44' : '#0a2a8a'}" stroke-width="${sw}"${crossing ? ` stroke-dasharray="${4 / z} ${3 / z}"` : ''}/>`);
    }
    // previews
    const last = this.drawPts[this.drawPts.length - 1];
    const ghost = 'stroke="#e8590c" stroke-width="0.35" fill="none" opacity="0.85"';
    if (this.tool === 'wire' && last) {
      const pts = [...this.drawPts, ...this.orthoRoute(last, p)];
      out.push(`<polyline points="${pts.map((q) => `${q.x},${q.y}`).join(' ')}" ${ghost}/>`);
    } else if (this.tool === 'polyline' && last) {
      out.push(`<polyline points="${[...this.drawPts, p].map((q) => `${q.x},${q.y}`).join(' ')}" ${ghost}/>`);
    } else if ((this.tool === 'line' || this.tool === 'cable') && last) {
      out.push(`<line x1="${last.x}" y1="${last.y}" x2="${p.x}" y2="${p.y}" ${ghost}/>`);
    } else if (this.tool === 'rect' && last) {
      const b = normBox(last, p);
      out.push(`<rect x="${b.x1}" y="${b.y1}" width="${b.x2 - b.x1}" height="${b.y2 - b.y1}" ${ghost}/>`);
    } else if (this.tool === 'circle' && last) {
      out.push(`<circle cx="${last.x}" cy="${last.y}" r="${Math.max(0.5, dist(last, p))}" ${ghost}/>`);
    }
    if (this.tool === 'place' && this.placing) {
      const def = store.symbol(this.placing.symbolId);
      const ghostItem: SymbolItem = { id: 'ghost', kind: 'symbol', symbolId: this.placing.symbolId, x: p.x, y: p.y, rot: this.placing.rot, mirror: this.placing.mirror };
      out.push(`<g opacity="0.6" pointer-events="none">${symbolItemSvg(ghostItem, def, true, true)}</g>`);
    }
    if (dragPreview) {
      out.push(`<circle cx="${p.x}" cy="${p.y}" r="${3 / z}" fill="${SEL}"/>`);
    }
    // snap marker + crosshair
    if (this.tool !== 'select') {
      if (this.snapTarget) out.push(`<rect x="${p.x - 4 / z}" y="${p.y - 4 / z}" width="${8 / z}" height="${8 / z}" fill="none" stroke="#2f9e44" stroke-width="${1.5 / z}"/>`);
      else out.push(`<path d="M ${p.x - 5 / z} ${p.y} H ${p.x + 5 / z} M ${p.x} ${p.y - 5 / z} V ${p.y + 5 / z}" stroke="#555" stroke-width="${1 / z}"/>`);
    }
    this.overlay.innerHTML = out.join('');
  }

  updateStatus(): void {
    if (!this.statusEl) return;
    const p = this.snapped();
    this.statusEl.innerHTML = `<span>X ${p.x.toFixed(1)}  Y ${p.y.toFixed(1)} mm</span><span>${Math.round((this.view.zoom / 3.78) * 100)}%</span><span>${store.sheet.items.length} items</span>`;
  }
}

function boxesTouch(a: Box, b: Box): boolean {
  return a.x1 <= b.x2 && a.x2 >= b.x1 && a.y1 <= b.y2 && a.y2 >= b.y1;
}

/** Ask the properties panel to focus a field once it re-renders. */
export function focusProp(name: string): void {
  requestAnimationFrame(() => {
    const el = document.querySelector<HTMLInputElement>(`#props [name="${name}"]`);
    if (el) {
      el.focus();
      el.select?.();
    }
  });
}

export const editor = new Editor();
