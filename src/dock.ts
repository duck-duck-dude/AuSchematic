// Docking side panels. Each side of the schematic view holds up to two
// stacked groups; a group with more than one panel shows a tab selector.
// Panels can be dragged by their header or tab to the other side, into a
// group as a tab, above/below a group to stack, or anywhere else to float.
// The layout is kept in browser localStorage.

export type PanelId = 'pages' | 'library' | 'props';
type SideName = 'left' | 'right';
interface Group { panels: PanelId[]; active: PanelId; size: number }
interface Side { width: number; groups: Group[] }
interface Float { id: PanelId; x: number; y: number; w: number; h: number }
interface Layout { left: Side; right: Side; floating: Float[] }

const KEY = 'auschematic.layout';
const PANELS: Record<PanelId, { title: string; el: string }> = {
  pages: { title: 'Pages', el: 'pageNav' },
  library: { title: 'Symbols', el: 'libraryPanel' },
  props: { title: 'Properties', el: 'props' },
};
const IDS = Object.keys(PANELS) as PanelId[];
const MIN_W = 180;
const MAX_W = 600;
const MAX_GROUPS = 2;

function defaultLayout(): Layout {
  return {
    left: { width: 260, groups: [{ panels: ['pages'], active: 'pages', size: 0.35 }, { panels: ['library'], active: 'library', size: 0.65 }] },
    right: { width: 280, groups: [{ panels: ['props'], active: 'props', size: 1 }] },
    floating: [],
  };
}

/** Accept a stored layout only if every panel appears exactly once. */
function valid(l: Layout): boolean {
  try {
    const seen: string[] = [];
    for (const s of [l.left, l.right]) {
      if (typeof s.width !== 'number' || !Array.isArray(s.groups) || s.groups.length > MAX_GROUPS) return false;
      for (const g of s.groups) {
        if (!g.panels.length || !g.panels.includes(g.active)) return false;
        seen.push(...g.panels);
      }
    }
    seen.push(...l.floating.map((f) => f.id));
    return seen.length === IDS.length && IDS.every((id) => seen.includes(id));
  } catch {
    return false;
  }
}

function load(): Layout {
  try {
    const l = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Layout;
    if (l && valid(l)) return l;
  } catch {
    /* fall through */
  }
  return defaultLayout();
}

let layout: Layout = load();
const save = (): void => localStorage.setItem(KEY, JSON.stringify(layout));
const clampW = (w: number): number => Math.max(MIN_W, Math.min(MAX_W, Math.round(w)));
const panelEl = (id: PanelId): HTMLElement => document.getElementById(PANELS[id].el)!;

/** Take a panel out of wherever it is now and drop groups left empty. */
function detach(id: PanelId): void {
  for (const side of [layout.left, layout.right]) {
    for (const g of side.groups) {
      const i = g.panels.indexOf(id);
      if (i < 0) continue;
      g.panels.splice(i, 1);
      if (g.active === id) g.active = g.panels[Math.max(0, i - 1)];
    }
    const before = side.groups.length;
    side.groups = side.groups.filter((g) => g.panels.length);
    if (side.groups.length !== before) side.groups.forEach((g) => (g.size = 1 / side.groups.length));
  }
  layout.floating = layout.floating.filter((f) => f.id !== id);
}

type Target =
  | { kind: 'tab'; side: SideName; group: number }
  | { kind: 'stack'; side: SideName; at: 0 | 1 }
  | { kind: 'side'; side: SideName }
  | { kind: 'float'; x: number; y: number };

function groupsWithout(side: SideName, id: PanelId): number {
  return layout[side].groups.filter((g) => !(g.panels.length === 1 && g.panels[0] === id)).length;
}

function place(id: PanelId, t: Target): void {
  const prevFloat = layout.floating.find((f) => f.id === id);
  // remember where the target group is before detaching shifts indexes
  let groupRef: Group | undefined;
  if (t.kind === 'tab') groupRef = layout[t.side].groups[t.group];
  detach(id);
  if (t.kind === 'float') {
    const w = prevFloat?.w ?? 300;
    const h = prevFloat?.h ?? 420;
    layout.floating.push({ id, x: Math.max(0, t.x - 40), y: Math.max(48, t.y - 12), w, h });
  } else if (t.kind === 'tab' && groupRef && groupRef.panels.length) {
    groupRef.panels.push(id);
    groupRef.active = id;
  } else {
    const side = layout[t.side];
    if (side.groups.length >= MAX_GROUPS) {
      const g = side.groups[side.groups.length - 1];
      g.panels.push(id);
      g.active = id;
    } else {
      const g: Group = { panels: [id], active: id, size: 0.5 };
      if (t.kind === 'stack' && t.at === 0) side.groups.unshift(g);
      else side.groups.push(g);
      side.groups.forEach((x) => (x.size = 1 / side.groups.length));
    }
  }
  save();
  render();
}

/** Move a panel to the other side (or onto a side when floating). */
function sendTo(id: PanelId, side: SideName): void {
  place(id, { kind: 'side', side });
}

export function resetLayout(): void {
  layout = defaultLayout();
  save();
  render();
}

const headButtons = (id: PanelId, side: SideName | 'float'): string => {
  const btn = (to: SideName, glyph: string) => `<button class="dk-btn" data-send="${id}" data-to="${to}" title="Dock on the ${to}">${glyph}</button>`;
  const float = side === 'float' ? '' : `<button class="dk-btn" data-float="${id}" title="Undock (float)">⧉</button>`;
  if (side === 'left') return float + btn('right', '⇥');
  if (side === 'right') return btn('left', '⇤') + float;
  return btn('left', '⇤') + btn('right', '⇥');
};

function renderSide(name: SideName): void {
  const side = layout[name];
  const dock = document.getElementById(name === 'left' ? 'dockLeft' : 'dockRight')!;
  const split = document.getElementById(name === 'left' ? 'splitLeft' : 'splitRight')!;
  const store = document.getElementById('panelStore')!;
  const empty = side.groups.length === 0;
  dock.hidden = empty;
  split.hidden = empty;
  dock.style.width = `${side.width}px`;
  // park panels before rebuilding so their DOM (and state) survives
  dock.querySelectorAll<HTMLElement>('.dock-panel').forEach((p) => store.appendChild(p));
  dock.innerHTML = '';
  side.groups.forEach((g, gi) => {
    if (gi > 0) {
      const hs = document.createElement('div');
      hs.className = 'dock-hsplit';
      hs.dataset.side = name;
      hs.title = 'Drag to resize';
      dock.appendChild(hs);
    }
    const box = document.createElement('div');
    box.className = 'dock-group';
    box.dataset.side = name;
    box.dataset.group = String(gi);
    box.style.flex = side.groups.length > 1 ? `${g.size} 1 0` : '1 1 0';
    const head =
      g.panels.length > 1
        ? `<div class="dock-tabs">${g.panels
            .map((p) => `<div class="dock-tab${p === g.active ? ' active' : ''}" data-panel="${p}" title="Drag to move this panel">${PANELS[p].title}</div>`)
            .join('')}<span class="dk-sp"></span>${headButtons(g.active, name)}</div>`
        : `<div class="dock-head" data-panel="${g.panels[0]}" title="Drag to move this panel"><span>${PANELS[g.panels[0]].title}</span><span class="dk-sp"></span>${headButtons(g.panels[0], name)}</div>`;
    box.innerHTML = `${head}<div class="dock-body"></div>`;
    box.querySelector('.dock-body')!.appendChild(panelEl(g.active));
    dock.appendChild(box);
  });
}

function renderFloats(): void {
  const host = document.getElementById('view-schematic')!;
  const store = document.getElementById('panelStore')!;
  host.querySelectorAll<HTMLElement>('.dock-float').forEach((w) => {
    w.querySelectorAll<HTMLElement>('.dock-panel').forEach((p) => store.appendChild(p));
    w.remove();
  });
  for (const f of layout.floating) {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    f.w = Math.max(MIN_W, Math.min(f.w, vw - 20));
    f.h = Math.max(160, Math.min(f.h, vh - 60));
    f.x = Math.max(0, Math.min(f.x, vw - 80));
    f.y = Math.max(44, Math.min(f.y, vh - 40));
    const w = document.createElement('div');
    w.className = 'floatwin dock-float';
    w.dataset.float = f.id;
    Object.assign(w.style, { left: `${f.x}px`, top: `${f.y}px`, width: `${f.w}px`, height: `${f.h}px`, right: 'auto' });
    w.innerHTML = `<div class="fw-head dock-head" data-panel="${f.id}" title="Drag to move; drop on a side or panel to dock"><span>${PANELS[f.id].title}</span><span class="dk-sp"></span>${headButtons(f.id, 'float')}</div><div class="dock-body"></div>`;
    w.querySelector('.dock-body')!.appendChild(panelEl(f.id));
    host.appendChild(w);
    new ResizeObserver(() => {
      if (!w.isConnected) return;
      const r = w.getBoundingClientRect();
      if (Math.abs(r.width - f.w) > 1 || Math.abs(r.height - f.h) > 1) {
        f.w = Math.round(r.width);
        f.h = Math.round(r.height);
        save();
      }
    }).observe(w);
  }
}

export function render(): void {
  // keep focus inside a panel that is about to move
  renderSide('left');
  renderSide('right');
  renderFloats();
}

// ---------------------------------------------------------------- dragging

let drop: HTMLElement | null = null;
let ghost: HTMLElement | null = null;

function edgeSide(x: number): SideName | null {
  const wrap = document.getElementById('view-schematic')!.getBoundingClientRect();
  if (x < wrap.left + 48) return 'left';
  if (x > wrap.right - 48) return 'right';
  return null;
}

function targetAt(id: PanelId, x: number, y: number): { t: Target; rect?: DOMRect } {
  const under = document.elementsFromPoint(x, y);
  const groupEl = under.map((e) => (e as HTMLElement).closest?.('.dock-group') as HTMLElement | null).find(Boolean);
  if (groupEl) {
    const side = groupEl.dataset.side as SideName;
    const gi = Number(groupEl.dataset.group);
    const g = layout[side].groups[gi];
    const r = groupEl.getBoundingClientRect();
    const rel = (y - r.top) / r.height;
    const canStack = groupsWithout(side, id) < MAX_GROUPS && !(g.panels.length === 1 && g.panels[0] === id);
    if (canStack && rel < 0.3) return { t: { kind: 'stack', side, at: 0 }, rect: new DOMRect(r.left, r.top, r.width, r.height / 2) };
    if (canStack && rel > 0.7) return { t: { kind: 'stack', side, at: 1 }, rect: new DOMRect(r.left, r.top + r.height / 2, r.width, r.height / 2) };
    if (g.panels.length === 1 && g.panels[0] === id) return { t: { kind: 'tab', side, group: gi } };
    return { t: { kind: 'tab', side, group: gi }, rect: r };
  }
  const edge = edgeSide(x);
  if (edge) {
    const view = document.getElementById('view-schematic')!.getBoundingClientRect();
    const w = layout[edge].width;
    return { t: { kind: 'side', side: edge }, rect: new DOMRect(edge === 'left' ? view.left : view.right - w, view.top, w, view.height) };
  }
  return { t: { kind: 'float', x, y } };
}

function startDrag(id: PanelId, e: PointerEvent): void {
  const x0 = e.clientX;
  const y0 = e.clientY;
  let started = false;
  let current: Target | null = null;
  const move = (ev: PointerEvent): void => {
    if (!started) {
      if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return;
      started = true;
      document.body.classList.add('dock-dragging');
      ghost = document.createElement('div');
      ghost.className = 'dock-ghost';
      ghost.textContent = PANELS[id].title;
      drop = document.createElement('div');
      drop.className = 'dock-drop';
      document.body.append(ghost, drop);
    }
    ghost!.style.left = `${ev.clientX + 12}px`;
    ghost!.style.top = `${ev.clientY + 8}px`;
    const { t, rect } = targetAt(id, ev.clientX, ev.clientY);
    current = t;
    if (rect) {
      Object.assign(drop!.style, { display: 'block', left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px` });
      drop!.dataset.kind = t.kind;
    } else drop!.style.display = 'none';
    ghost!.dataset.kind = t.kind;
    ghost!.textContent = `${PANELS[id].title}${t.kind === 'float' ? ' (float)' : t.kind === 'tab' ? ' (add as tab)' : t.kind === 'stack' ? ' (stack)' : ` (dock ${t.side})`}`;
  };
  const up = (): void => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    document.body.classList.remove('dock-dragging');
    ghost?.remove();
    drop?.remove();
    ghost = drop = null;
    if (!started || !current) return;
    const t = current as Target;
    if (t.kind === 'tab') {
      const g = layout[t.side].groups[t.group];
      if (g.panels.length === 1 && g.panels[0] === id) return;
    }
    place(id, t);
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
}

/** Move a floating window by its header without docking it. */
function moveFloat(id: PanelId, e: PointerEvent): void {
  // dragging a floating window's header moves it; it docks only when dropped
  // on a side edge or onto a docked panel
  const f = layout.floating.find((x) => x.id === id)!;
  const win = document.querySelector<HTMLElement>(`.dock-float[data-float="${id}"]`)!;
  const dx = e.clientX - f.x;
  const dy = e.clientY - f.y;
  let docking: { t: Target; rect?: DOMRect } | null = null;
  drop = document.createElement('div');
  drop.className = 'dock-drop';
  document.body.appendChild(drop);
  win.style.pointerEvents = 'none';
  const move = (ev: PointerEvent): void => {
    f.x = ev.clientX - dx;
    f.y = Math.max(44, ev.clientY - dy);
    win.style.left = `${f.x}px`;
    win.style.top = `${f.y}px`;
    const r = targetAt(id, ev.clientX, ev.clientY);
    docking = r.t.kind === 'float' ? null : r;
    if (docking?.rect) Object.assign(drop!.style, { display: 'block', left: `${docking.rect.left}px`, top: `${docking.rect.top}px`, width: `${docking.rect.width}px`, height: `${docking.rect.height}px` });
    else drop!.style.display = 'none';
  };
  const up = (): void => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    win.style.pointerEvents = '';
    drop?.remove();
    drop = null;
    if (docking) place(id, docking.t);
    else save();
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
}

function resizeSide(name: SideName, e: PointerEvent): void {
  const start = layout[name].width;
  const x0 = e.clientX;
  const dock = document.getElementById(name === 'left' ? 'dockLeft' : 'dockRight')!;
  document.body.classList.add('dock-resizing');
  const move = (ev: PointerEvent): void => {
    const dx = ev.clientX - x0;
    layout[name].width = clampW(name === 'left' ? start + dx : start - dx);
    dock.style.width = `${layout[name].width}px`;
  };
  const up = (): void => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    document.body.classList.remove('dock-resizing');
    save();
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
}

function resizeStack(name: SideName, e: PointerEvent): void {
  const dock = document.getElementById(name === 'left' ? 'dockLeft' : 'dockRight')!;
  const boxes = [...dock.querySelectorAll<HTMLElement>('.dock-group')];
  if (boxes.length < 2) return;
  const top = boxes[0].getBoundingClientRect();
  const bot = boxes[1].getBoundingClientRect();
  const total = top.height + bot.height;
  const [g0, g1] = layout[name].groups;
  document.body.classList.add('dock-resizing-v');
  const move = (ev: PointerEvent): void => {
    const h0 = Math.max(80, Math.min(total - 80, ev.clientY - top.top));
    g0.size = h0 / total;
    g1.size = 1 - g0.size;
    boxes[0].style.flex = `${g0.size} 1 0`;
    boxes[1].style.flex = `${g1.size} 1 0`;
  };
  const up = (): void => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    document.body.classList.remove('dock-resizing-v');
    save();
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
  e.preventDefault();
}

export function mountDock(): void {
  const view = document.getElementById('view-schematic')!;
  view.addEventListener('pointerdown', (e) => {
    const t = e.target as HTMLElement;
    if (e.button !== 0) return;
    const split = t.closest<HTMLElement>('.dock-split');
    if (split) {
      e.preventDefault();
      return resizeSide(split.dataset.side as SideName, e);
    }
    const hs = t.closest<HTMLElement>('.dock-hsplit');
    if (hs) return resizeStack(hs.dataset.side as SideName, e);
    if (t.closest('button')) return;
    const handle = t.closest<HTMLElement>('.dock-head, .dock-tab');
    if (!handle) return;
    const id = handle.dataset.panel as PanelId;
    e.preventDefault();
    if (handle.closest('.dock-float')) return moveFloat(id, e);
    startDrag(id, e);
  });
  view.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    const send = t.closest<HTMLElement>('[data-send]');
    if (send) return sendTo(send.dataset.send as PanelId, send.dataset.to as SideName);
    const fl = t.closest<HTMLElement>('[data-float]');
    if (fl && fl.tagName === 'BUTTON') {
      const r = (fl.closest('.dock-group') as HTMLElement).getBoundingClientRect();
      return place(fl.dataset.float as PanelId, { kind: 'float', x: Math.min(r.right + 60, window.innerWidth - 340), y: r.top + 40 });
    }
    const tab = t.closest<HTMLElement>('.dock-tab');
    if (tab) {
      const box = tab.closest<HTMLElement>('.dock-group')!;
      const g = layout[box.dataset.side as SideName].groups[Number(box.dataset.group)];
      if (g.active !== tab.dataset.panel) {
        g.active = tab.dataset.panel as PanelId;
        save();
        render();
      }
    }
  });
  // stop canvas shortcuts and deselect behaviour leaking from floating panels
  view.addEventListener('mousedown', (e) => {
    if ((e.target as HTMLElement).closest('.dock-float')) e.stopPropagation();
  });
  window.addEventListener('resize', () => renderFloats());
  render();
}

/** Bring a panel into view (activating its tab) e.g. when it is needed. */
export function showPanel(id: PanelId): void {
  for (const side of [layout.left, layout.right])
    for (const g of side.groups)
      if (g.panels.includes(id) && g.active !== id) {
        g.active = id;
        save();
        render();
      }
}
