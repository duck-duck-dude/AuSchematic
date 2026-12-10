// Schematic canvas: tools, snapping, selection, drag/move, pan/zoom.
import { angleOf, ArcDraft, distToSegment, moveSegment, nearestSegment, segmentShift, fractionNearest, arcPathD, arcPoint, boxInside, dist, itemBox, normBox, orthoCorner, round, simplifyPath, stretchWire, symbolConns, translateItem, type Box } from './geometry';
import { GRID, clone, sheetSize, snap, uid, type Item, type JumpItem, type Pt, type SymbolItem, type WireItem } from './model';
import { nextJump, nextJumpName } from './jumps';
import { borderSvg, gridSvg, itemSvg, SEL, symbolItemSvg } from './render';
import { store } from './store';
import { pageContentSvg } from './pages';
import { gridStep, keysFor, showGrid } from './settings';
import { defaultCableSize } from './standards';
import { openTextOptions } from './panels/textOptions';
import { nextCableNo, nextTag } from './tags';
import { toast } from './ui';
import { showMenu, type MenuEntry } from './contextMenu';
import { deviceMembers, groupIntoDevice, pruneDevices } from './devices';

export type AlignMode = 'left' | 'hcenter' | 'right' | 'top' | 'vcenter' | 'bottom';

export type Tool = 'select' | 'wire' | 'line' | 'polyline' | 'rect' | 'circle' | 'arc' | 'text' | 'cable' | 'jump' | 'location' | 'place';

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
  { id: 'arc', label: 'Arc', key: 'A', hint: 'Centre-point arc: click the centre, then the start point (sets the radius), then the end point. The arc follows the way you move round the centre. Hold Shift to snap the end to 15° steps.', icon: ic('<path d="M19 12a7 7 0 1 0-7 7"/><circle cx="12" cy="12" r="1.2" fill="#1d2330"/>') },
  { id: 'text', label: 'Text', key: 'T', hint: 'Click to place a text, then type it in the properties panel.', icon: ic('<path d="M5 6h14M12 6v13"/>') },
  { id: 'location', label: 'Location', key: 'O', hint: 'Location box: click two opposite corners around an enclosure, room or field area. Every device whose insertion point is inside the box is at that location (+CAB1 and so on); with nested or overlapping boxes the smallest box wins.', icon: ic('<rect x="3" y="5" width="18" height="15" stroke="#2b6a8a" stroke-dasharray="5 1.5 1 1.5"/><path d="M5 9h6" stroke="#2b6a8a" stroke-width="2.2"/>') },
  { id: 'jump', label: 'Jump', key: 'J', hint: 'Jump point: click to place one where a wire leaves, then another with the same name where it carries on (same sheet or another). Clicking a jump point goes to its partner; Shift+click selects it without jumping.', icon: ic('<path d="M3 12h8" stroke="#0a2a8a"/><path d="M11 8l5 4-5 4z" fill="#0a2a8a" stroke="#0a2a8a"/><path d="M19 7v10" stroke-dasharray="2 2"/>') },
  { id: 'cable', label: 'Cable', key: 'K', hint: 'Cable tag: click two points to draw the cable line across the wires it carries. Set cable no., size and type in the properties.', icon: ic('<path d="M7 4v16M12 4v16M17 4v16" stroke="#0a2a8a"/><path d="M3 16L21 8" stroke="#5f3dc4"/>') },
];

interface DragMove {
  type: 'move';
  start: Pt;
  orig: Map<string, Item>;
  rubber: { id: string; orig: Pt[]; ends: number[] }[];
  moved: boolean;
  /** A plain click on this jump point (no drag) goes to its partner. */
  jump?: string;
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
interface DragResize {
  type: 'resize';
  id: string;
  handle: string;
  orig: Item;
  moved: boolean;
}
interface DragWireLabel {
  type: 'wlabel';
  id: string;
  moved: boolean;
}
interface DragSegment {
  type: 'segment';
  id: string;
  k: number;
  orig: Pt[];
  start: Pt;
  rubber: { id: string; orig: Pt[]; ends: number[] }[];
  moved: boolean;
}
type Drag = DragMove | DragBox | DragPan | DragResize | DragWireLabel | DragSegment;

/** Grab handles of a resizable item: corners for boxes and circles, ends for arcs and lines. */
function resizeHandles(it: Item): { h: string; p: Pt }[] {
  switch (it.kind) {
    case 'rect':
    case 'location':
      return [
        { h: 'nw', p: { x: it.x, y: it.y } },
        { h: 'ne', p: { x: it.x + it.w, y: it.y } },
        { h: 'sw', p: { x: it.x, y: it.y + it.h } },
        { h: 'se', p: { x: it.x + it.w, y: it.y + it.h } },
      ];
    case 'circle':
      return [
        { h: 'nw', p: { x: it.cx - it.r, y: it.cy - it.r } },
        { h: 'ne', p: { x: it.cx + it.r, y: it.cy - it.r } },
        { h: 'sw', p: { x: it.cx - it.r, y: it.cy + it.r } },
        { h: 'se', p: { x: it.cx + it.r, y: it.cy + it.r } },
      ];
    case 'arc':
      return [
        { h: 'a1', p: arcPoint(it.cx, it.cy, it.r, it.a1) },
        { h: 'a2', p: arcPoint(it.cx, it.cy, it.r, it.a2) },
      ];
    case 'line':
      return it.pts.map((p, i) => ({ h: `p${i}`, p }));
    default:
      return [];
  }
}

const HANDLE_CURSOR: Record<string, string> = { nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize' };

/** The item resized so that the given handle sits at p. */
function resized(o: Item, handle: string, p: Pt): Item {
  const it = clone(o);
  if (it.kind === 'rect' || it.kind === 'location') {
    // the opposite corner stays put
    const fixed = { x: handle.includes('w') ? it.x + it.w : it.x, y: handle.includes('n') ? it.y + it.h : it.y };
    const b = normBox(fixed, p);
    it.x = b.x1;
    it.y = b.y1;
    it.w = Math.max(1, round(b.x2 - b.x1));
    it.h = Math.max(1, round(b.y2 - b.y1));
  } else if (it.kind === 'circle') {
    it.r = Math.max(1, round(snap(Math.max(Math.abs(p.x - it.cx), Math.abs(p.y - it.cy)), GRID / 4)));
  } else if (it.kind === 'arc') {
    if (p.x === it.cx && p.y === it.cy) return it;
    it.r = round(dist({ x: it.cx, y: it.cy }, p));
    const a = Math.round(angleOf({ x: it.cx, y: it.cy }, p) * 10) / 10;
    if (handle === 'a1') it.a1 = a;
    else it.a2 = a;
  } else if (it.kind === 'line') {
    it.pts[Number(handle.slice(1))] = { ...p };
  }
  return it;
}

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
  shiftDown = false;
  arcDraft = new ArcDraft();
  clipboard: Item[] = [];
  pasteCount = 0;
  private lastSheet = '';
  toolListeners: (() => void)[] = [];
  /** Set by main: show a symbol in the symbol creator (for the right-click menu). */
  openInSymbolEditor: (itemId: string) => void = () => {};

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
      else this.openContextMenu(e);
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
      else if (it.kind === 'jump') out.push({ x: it.x, y: it.y });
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
    const g = gridStep();
    return { x: snap(this.cursor.x, g), y: snap(this.cursor.y, g) };
  }

  // ---------- mouse ----------

  hitId(e: Event): string | null {
    const el = (e.target as Element).closest('[data-id]');
    return el && this.itemsLayer.contains(el) ? el.getAttribute('data-id') : null;
  }

  onDown(e: MouseEvent): void {
    // Take keyboard focus off any panel field (e.g. the library search box),
    // so shortcuts such as Ctrl+A and Delete reach the drawing.
    const active = document.activeElement as HTMLElement | null;
    if (active && active !== document.body && !this.svg.contains(active)) active.blur();
    this.svg.focus?.({ preventScroll: true });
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
        // a wire label slides along its wire
        const wl = (e.target as Element).closest?.('.wlabel')?.getAttribute('data-wl');
        if (wl && !e.shiftKey && !e.ctrlKey) {
          store.selection = new Set([wl]);
          store.emit();
          this.drag = { type: 'wlabel', id: wl, moved: false };
          break;
        }
        const grab = this.handleAt(this.cursor);
        if (grab) {
          this.drag = { type: 'resize', id: grab.id, handle: grab.h, orig: clone(store.item(grab.id)!), moved: false };
          break;
        }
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
          const hit = store.item(id);
          // a lone wire: drag only the segment under the cursor
          if (hit?.kind === 'wire' && store.selection.size === 1 && !e.shiftKey && !e.ctrlKey && hit.pts.length > 1) this.startSegment(hit);
          else if (store.selection.has(id)) {
            this.startMove();
            if (hit?.kind === 'jump' && !e.shiftKey && !e.ctrlKey && this.drag?.type === 'move') this.drag.jump = id;
          }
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
      case 'location':
      case 'circle':
      case 'cable':
        if (!this.drawPts.length) this.drawPts = [p];
        else {
          this.drawPts.push(this.tool === 'line' ? this.constrain(p, e.shiftKey) : p);
          this.finishTwoPoint();
        }
        break;
      case 'arc':
        if (this.drawPts.length === 0) this.drawPts = [p];
        else if (this.drawPts.length === 1) {
          if (p.x === this.drawPts[0].x && p.y === this.drawPts[0].y) break;
          this.drawPts.push(p);
          this.arcDraft.begin(this.drawPts[0], p);
        } else {
          const [c, st] = this.drawPts;
          this.arcDraft.track(c, p);
          const a = this.arcDraft.result(c, st, p, e.shiftKey ? 15 : 0);
          this.drawPts = [];
          if (a.r > 0 && Math.abs(a.a1 - a.a2) > 0.05) {
            const it: Item = { id: uid(), kind: 'arc', ...a, r: round(a.r), sw: 0.35 };
            store.change(() => store.sheet.items.push(it));
          }
        }
        break;
      case 'jump': {
        const it: Item = { id: uid(), kind: 'jump', x: p.x, y: p.y, name: nextJumpName(store.project) };
        store.change(() => store.sheet.items.push(it));
        store.selection = new Set([it.id]);
        store.emit();
        focusProp('name');
        break;
      }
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
    this.shiftDown = e.shiftKey;
    this.updateSnap();
    if (this.drag?.type === 'move') this.continueMove();
    else if (this.drag?.type === 'resize') this.continueResize();
    else if (this.drag?.type === 'wlabel') this.continueWireLabel();
    else if (this.drag?.type === 'segment') this.continueSegment();
    else if (this.tool === 'select' && !this.drag) {
      const h = this.handleAt(this.cursor);
      this.svg.style.cursor = h ? (HANDLE_CURSOR[h.h] ?? 'move') : '';
    }
    else if (this.drag?.type === 'box') this.drag.cur = this.cursor;
    this.drawOverlay();
    this.updateStatus();
  }

  onUp(e: MouseEvent): void {
    const d = this.drag;
    this.drag = null;
    this.svg.classList.remove('panning');
    if (!d) return;
    if ((d.type === 'move' || d.type === 'resize' || d.type === 'wlabel' || d.type === 'segment') && d.moved) store.afterChange();
    if (d.type === 'move' && !d.moved && d.jump) this.followJump(d.jump);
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
      case 'location': {
        const bx = normBox(a, b);
        it = { id: uid(), kind: 'location', x: bx.x1, y: bx.y1, w: bx.x2 - bx.x1, h: bx.y2 - bx.y1, loc: nextLocation(store.project) };
        break;
      }
      case 'cable':
        it = { id: uid(), kind: 'cable', pts: [a, b], cableNo: nextCableNo(store.project), size: defaultCableSize(store.project), type: '' };
        break;
      default:
        return;
    }
    store.change(() => store.sheet.items.push(it));
    if (it.kind === 'cable' || it.kind === 'location') {
      store.selection = new Set([it.id]);
      store.emit();
      focusProp(it.kind === 'cable' ? 'size' : 'loc');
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
      if (it.kind === 'jump') conns.add(`${it.x},${it.y}`);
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
    this.drag = { type: 'move', start: { x: snap(this.cursor.x, gridStep()), y: snap(this.cursor.y, gridStep()) }, orig, rubber, moved: false };
  }

  startSegment(w: WireItem): void {
    const k = nearestSegment(w.pts, this.cursor);
    const last = w.pts.length - 1;
    const a = w.pts[k];
    const b = w.pts[k + 1];
    // other wires ending on the dragged segment follow it, except at this wire's own fixed ends
    const fixed = (p: Pt) => (k === 0 && p.x === a.x && p.y === a.y) || (k + 1 === last && p.x === b.x && p.y === b.y);
    const rubber: DragSegment['rubber'] = [];
    for (const it of store.sheet.items) {
      if (it.kind !== 'wire' || it.id === w.id) continue;
      const ends: number[] = [];
      const l = it.pts.length - 1;
      for (const i of l > 0 ? [0, l] : [0]) {
        const p = it.pts[i];
        if (distToSegment(p, a, b) < 1e-6 && !fixed(p)) ends.push(i);
      }
      if (ends.length) rubber.push({ id: it.id, orig: clone(it.pts), ends });
    }
    const g = gridStep();
    this.drag = { type: 'segment', id: w.id, k, orig: clone(w.pts), start: { x: snap(this.cursor.x, g), y: snap(this.cursor.y, g) }, rubber, moved: false };
  }

  continueSegment(): void {
    const d = this.drag as DragSegment;
    const g = gridStep();
    const sh = segmentShift(d.orig, d.k, snap(this.cursor.x, g) - d.start.x, snap(this.cursor.y, g) - d.start.y);
    if (!d.moved) {
      if (!sh.x && !sh.y) return;
      store.checkpoint();
      d.moved = true;
    }
    const items = store.sheet.items;
    const w = items.find((i) => i.id === d.id) as WireItem | undefined;
    if (!w) return;
    w.pts = moveSegment(d.orig, d.k, sh.x, sh.y);
    for (const r of d.rubber) {
      const o = items.find((i) => i.id === r.id) as WireItem | undefined;
      if (o) o.pts = stretchWire(r.orig, r.ends, sh.x, sh.y);
    }
    this.renderItems();
  }

  /** Go to the next jump point with the same name and select it. */
  followJump(id: string): void {
    const it = store.item(id);
    if (it?.kind !== 'jump') return;
    const r = nextJump(store.project, it);
    if (!r) {
      toast(`No other jump point is named "${it.name}" yet`);
      return;
    }
    if (r.sheetId !== store.sheetId) store.setSheet(r.sheetId);
    store.selection = new Set([r.item.id]);
    store.emit();
    toast(`Jump ${r.item.name}: page ${r.page}, ${r.sheetName}`);
  }

  /** The resize handle of the single selected item under p, if any. */
  handleAt(p: Pt): { id: string; h: string } | null {
    if (store.selection.size !== 1) return null;
    const id = [...store.selection][0];
    const it = store.item(id);
    if (!it) return null;
    const tol = 5 / this.view.zoom;
    const hit = resizeHandles(it).find((q) => Math.abs(q.p.x - p.x) <= tol && Math.abs(q.p.y - p.y) <= tol);
    return hit ? { id, h: hit.h } : null;
  }

  continueWireLabel(): void {
    const d = this.drag as DragWireLabel;
    const w = store.item(d.id);
    if (!w || w.kind !== 'wire') return;
    const t = fractionNearest(w.pts, this.cursor);
    if (t === (w.labelT ?? 0.5)) return;
    if (!d.moved) {
      store.checkpoint();
      d.moved = true;
    }
    w.labelT = t;
    this.renderItems();
  }

  continueResize(): void {
    const d = this.drag as DragResize;
    const p = this.snapped();
    const next = resized(d.orig, d.handle, p);
    if (!d.moved) {
      if (JSON.stringify(next) === JSON.stringify(d.orig)) return;
      store.checkpoint();
      d.moved = true;
    }
    const items = store.sheet.items;
    const i = items.findIndex((x) => x.id === d.id);
    if (i >= 0) items[i] = next;
    this.renderItems();
  }

  continueMove(): void {
    const d = this.drag as DragMove;
    const dx = snap(this.cursor.x, gridStep()) - d.start.x;
    const dy = snap(this.cursor.y, gridStep()) - d.start.y;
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
    store.change((p) => {
      store.sheet.items = store.sheet.items.filter((i) => !ids.has(i.id));
      pruneDevices(p);
    });
  }

  rotateSelection(): void {
    if (this.tool === 'place' && this.placing) {
      this.placing.rot = ((this.placing.rot + 90) % 360) as SymbolItem['rot'];
      this.drawOverlay();
      return;
    }
    const syms = store.sheet.items.filter((i): i is SymbolItem => i.kind === 'symbol' && store.selection.has(i.id));
    const jumps = store.sheet.items.filter((i): i is JumpItem => i.kind === 'jump' && store.selection.has(i.id));
    if (!syms.length && !jumps.length) return;
    store.change(() => {
      syms.forEach((s) => (s.rot = ((s.rot + 90) % 360) as SymbolItem['rot']));
      jumps.forEach((j) => (j.rot = (((j.rot ?? 0) + 90) % 360) as JumpItem['rot']));
    });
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

  selectedSymbols(): SymbolItem[] {
    return store.sheet.items.filter((i): i is SymbolItem => i.kind === 'symbol' && store.selection.has(i.id));
  }

  /**
   * Line the selection up. Symbols align on their insertion point (which sits on
   * the grid and on the connection line), everything else on its outline.
   * Wires attached to moved symbols stretch along.
   */
  align(mode: AlignMode): void {
    const items = store.sheet.items.filter((i) => store.selection.has(i.id));
    if (items.length < 2) return;
    const horizontal = mode === 'left' || mode === 'hcenter' || mode === 'right';
    const ref = (it: Item): number => {
      if (it.kind === 'symbol') return horizontal ? it.x : it.y;
      const b = itemBox(it);
      if (mode === 'left') return b.x1;
      if (mode === 'right') return b.x2;
      if (mode === 'top') return b.y1;
      if (mode === 'bottom') return b.y2;
      return horizontal ? (b.x1 + b.x2) / 2 : (b.y1 + b.y2) / 2;
    };
    const vals = items.map(ref);
    let target: number;
    if (mode === 'left' || mode === 'top') target = Math.min(...vals);
    else if (mode === 'right' || mode === 'bottom') target = Math.max(...vals);
    else target = snap((Math.min(...vals) + Math.max(...vals)) / 2);
    const moves = new Map<string, Pt>();
    items.forEach((it, i) => {
      const d = round(target - vals[i]);
      if (d) moves.set(it.id, horizontal ? { x: d, y: 0 } : { x: 0, y: d });
    });
    if (!moves.size) return;
    store.change(() => this.moveWithWires(moves));
  }

  /** Move items by individual offsets; unselected wires ending on a moved symbol stretch to follow. */
  moveWithWires(moves: Map<string, Pt>): void {
    const items = store.sheet.items;
    const connMoves = new Map<string, Pt>();
    for (const it of items) {
      const m = moves.get(it.id);
      if (!m || it.kind !== 'symbol') continue;
      for (const c of symbolConns(it, store.symbol(it.symbolId))) connMoves.set(`${c.x},${c.y}`, m);
    }
    for (const it of items) {
      if (it.kind !== 'wire' || moves.has(it.id)) continue;
      const last = it.pts.length - 1;
      const m0 = connMoves.get(`${it.pts[0].x},${it.pts[0].y}`);
      const m1 = connMoves.get(`${it.pts[last].x},${it.pts[last].y}`);
      if (m0 && m1 && m0.x === m1.x && m0.y === m1.y) it.pts = stretchWire(it.pts, [0, last], m0.x, m0.y);
      else {
        if (m0) it.pts = stretchWire(it.pts, [0], m0.x, m0.y);
        const l = it.pts.length - 1;
        if (m1) it.pts = stretchWire(it.pts, [l], m1.x, m1.y);
      }
    }
    for (const it of items) {
      const m = moves.get(it.id);
      if (m) translateItem(it, m.x, m.y);
    }
  }

  /** Give the selected symbols one shared device tag, so they form one device. */
  groupSelection(): void {
    const syms = this.selectedSymbols().filter((s) => !store.symbol(s.symbolId)?.junction);
    if (syms.length < 2) return toast('Select two or more symbols to group them into one device', true);
    const tags = [...new Set(syms.map((s) => s.tag).filter((t): t is string => !!t))];
    const withParts = tags.find((t) => store.project.devices?.[t]?.parts.length);
    const tag = prompt(`Device tag for the ${syms.length} selected symbols${tags.length > 1 ? ` (now ${tags.join(', ')})` : ''}:`, withParts ?? tags[0] ?? '');
    if (!tag?.trim()) return;
    const ids = new Set(syms.map((s) => s.id));
    store.change((p) => {
      const items = p.sheets.flatMap((sh) => sh.items).filter((i): i is SymbolItem => i.kind === 'symbol' && ids.has(i.id));
      groupIntoDevice(p, items, tag.trim());
    });
    toast(`${syms.length} symbols now form device ${tag.trim()}`);
  }

  /** Take one symbol out of its device by giving it the next free tag. */
  ungroupSelection(): void {
    const syms = this.selectedSymbols();
    if (!syms.length) return;
    store.change((p) => {
      const taken: string[] = [];
      for (const s of syms) {
        if (deviceMembers(p, s.tag).length < 2) continue;
        const t = nextTag(p, store.symbol(s.symbolId)?.tagPrefix || 'X', taken);
        if (t) {
          s.tag = t;
          taken.push(t);
        }
      }
    });
  }

  openContextMenu(e: MouseEvent): void {
    const id = this.hitId(e);
    if (id && !store.selection.has(id)) {
      store.selection = new Set([id]);
      store.emit();
    }
    const sel = store.sheet.items.filter((i) => store.selection.has(i.id));
    const syms = this.selectedSymbols();
    const none = sel.length === 0;
    const clicked = id ? store.item(id) : undefined;
    const single = clicked?.kind === 'symbol' ? clicked : syms.length === 1 ? syms[0] : undefined;
    const inDevice = syms.some((s) => deviceMembers(store.project, s.tag).length > 1);
    const def = single && store.symbol(single.symbolId);
    const alignOff = sel.length < 2;
    const entries: MenuEntry[] = none
      ? [
          { label: 'Select all', hint: keysFor('selectAll'), action: () => this.selectAll() },
          { label: 'Paste', hint: keysFor('paste'), action: () => this.paste(), disabled: !this.clipboard.length },
          'sep',
          { label: 'Fit sheet', hint: keysFor('fit'), action: () => this.fit() },
        ]
      : [
          { label: 'Rotate 90°', hint: keysFor('rotate'), action: () => this.rotateSelection(), disabled: !syms.length },
          { label: 'Mirror', hint: keysFor('mirror'), action: () => this.mirrorSelection(), disabled: !syms.length },
          {
            label: 'Align',
            disabled: alignOff,
            sub: [
              { label: 'Left', action: () => this.align('left') },
              { label: 'Centres (vertical line)', action: () => this.align('hcenter') },
              { label: 'Right', action: () => this.align('right') },
              'sep',
              { label: 'Top', action: () => this.align('top') },
              { label: 'Middles (horizontal line)', action: () => this.align('vcenter') },
              { label: 'Bottom', action: () => this.align('bottom') },
            ],
          },
          'sep',
          { label: 'Text options…', hint: keysFor('textOptions'), action: () => openTextOptions(true), disabled: !(sel.length === 1 && ['symbol', 'text', 'cable'].includes(sel[0].kind)) },
          'sep',
          { label: 'Group into one device…', action: () => this.groupSelection(), disabled: syms.length < 2 },
          { label: 'Remove from device', action: () => this.ungroupSelection(), disabled: !inDevice },
          { label: def?.custom ? 'Open in symbol editor' : 'Open a copy in symbol editor', action: () => single && this.openInSymbolEditor(single.id), disabled: !single || !def },
          'sep',
          { label: 'Copy', hint: keysFor('copy'), action: () => this.copy() },
          { label: 'Duplicate', hint: keysFor('duplicate'), action: () => (this.copy(), this.paste()) },
          { label: 'Delete', hint: keysFor('delete'), action: () => this.deleteSelection(), danger: true },
        ];
    showMenu(e.clientX, e.clientY, entries);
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
    this.paper.innerHTML = borderSvg(sheet, store.project) + (sheet.kind && sheet.kind !== 'schematic' ? pageContentSvg(store.project, sheet, (id) => store.symbol(id)) : gridSvg(sheet, gridStep(), showGrid()));
    this.renderItems();
    this.drawOverlay();
    if (this.lastSheet !== sheet.id) {
      if (this.lastSheet) this.fit();
      this.lastSheet = sheet.id;
    }
  }

  renderItems(): void {
    const showConns = this.tool === 'wire' || this.tool === 'place' || this.tool === 'jump';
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
    // other symbols of the same device(s) as the selection, lightly marked
    const tags = new Set(this.selectedSymbols().map((s) => s.tag).filter(Boolean));
    if (tags.size) {
      for (const it of store.sheet.items) {
        if (it.kind !== 'symbol' || store.selection.has(it.id) || !tags.has(it.tag)) continue;
        const b = itemBox(it, store.symbol(it.symbolId));
        out.push(`<rect x="${b.x1 - 1.5}" y="${b.y1 - 1.5}" width="${b.x2 - b.x1 + 3}" height="${b.y2 - b.y1 + 3}" fill="rgba(232,89,12,.06)" stroke="${SEL}" stroke-opacity=".45" stroke-width="${sw}" rx="1"/>`);
      }
    }
    if (this.drag?.type === 'box') {
      const b = normBox(this.drag.start, this.drag.cur);
      const crossing = this.drag.cur.x < this.drag.start.x;
      out.push(`<rect x="${b.x1}" y="${b.y1}" width="${b.x2 - b.x1}" height="${b.y2 - b.y1}" fill="${crossing ? 'rgba(47,158,68,.08)' : 'rgba(10,42,138,.08)'}" stroke="${crossing ? '#2f9e44' : '#0a2a8a'}" stroke-width="${sw}"${crossing ? ` stroke-dasharray="${4 / z} ${3 / z}"` : ''}/>`);
    }
    // resize handles on a single selected box, circle, arc or line
    if (this.tool === 'select' && store.selection.size === 1 && this.drag?.type !== 'move') {
      const it = store.item([...store.selection][0]);
      if (it) {
        const hs = 3.2 / z;
        for (const q of resizeHandles(it)) out.push(`<rect x="${q.p.x - hs}" y="${q.p.y - hs}" width="${2 * hs}" height="${2 * hs}" fill="#fff" stroke="${SEL}" stroke-width="${1.2 / z}"/>`);
      }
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
    } else if ((this.tool === 'rect' || this.tool === 'location') && last) {
      const b = normBox(last, p);
      out.push(`<rect x="${b.x1}" y="${b.y1}" width="${b.x2 - b.x1}" height="${b.y2 - b.y1}" ${ghost}/>`);
    } else if (this.tool === 'circle' && last) {
      out.push(`<circle cx="${last.x}" cy="${last.y}" r="${Math.max(0.5, dist(last, p))}" ${ghost}/>`);
    } else if (this.tool === 'arc' && last) {
      const c = this.drawPts[0];
      if (this.drawPts.length === 1) {
        out.push(`<circle cx="${c.x}" cy="${c.y}" r="${Math.max(0.5, dist(c, p))}" ${ghost} stroke-dasharray="1 1" opacity="0.5"/><line x1="${c.x}" y1="${c.y}" x2="${p.x}" y2="${p.y}" ${ghost} stroke-dasharray="1 1"/>`);
      } else {
        this.arcDraft.track(c, p);
        const a = this.arcDraft.result(c, this.drawPts[1], p, this.shiftDown ? 15 : 0);
        const end = arcPoint(a.cx, a.cy, a.r, this.arcDraft.endAngle(a));
        out.push(`<path d="${arcPathD(a.cx, a.cy, a.r, a.a1, a.a2)}" ${ghost}/><line x1="${c.x}" y1="${c.y}" x2="${end.x}" y2="${end.y}" ${ghost} stroke-dasharray="1 1" opacity="0.6"/>`);
      }
      out.push(`<circle cx="${c.x}" cy="${c.y}" r="${2 / z}" fill="${SEL}"/>`);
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
    this.statusEl.innerHTML = `<span>X ${p.x.toFixed(gridStep() < 2.5 ? 2 : 1)}  Y ${p.y.toFixed(gridStep() < 2.5 ? 2 : 1)} mm</span><span>${Math.round((this.view.zoom / 3.78) * 100)}%</span><span>${store.sheet.items.length} items</span>`;
  }
}

function boxesTouch(a: Box, b: Box): boolean {
  return a.x1 <= b.x2 && a.x2 >= b.x1 && a.y1 <= b.y2 && a.y2 >= b.y1;
}

/** Next free location designation, +CAB1, +CAB2 ... */
function nextLocation(p: { sheets: { items: Item[] }[] }): string {
  let max = 0;
  for (const s of p.sheets) for (const it of s.items) {
    const m = it.kind === 'location' && /^\+CAB(\d+)$/.exec(it.loc);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `+CAB${max + 1}`;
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
