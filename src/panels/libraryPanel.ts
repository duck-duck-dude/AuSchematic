import { boxOfPoints, primPoints } from '../geometry';
import type { SymbolDef } from '../model';
import { esc, symbolBodySvg } from '../render';
import { editor } from '../editor';
import { store } from '../store';
import { CATEGORY_ORDER } from '../symbols/library';

export function symbolThumb(def: SymbolDef, pad = 3): string {
  const pts = def.prims.flatMap(primPoints).concat(def.conns);
  const b = boxOfPoints(pts.length ? pts : [{ x: 0, y: 0 }]);
  const w = Math.max(b.x2 - b.x1, 6) + pad * 2;
  const h = Math.max(b.y2 - b.y1, 6) + pad * 2;
  const cx = (b.x1 + b.x2) / 2;
  const cy = (b.y1 + b.y2) / 2;
  return `<svg viewBox="${cx - w / 2} ${cy - h / 2} ${w} ${h}" preserveAspectRatio="xMidYMid meet">${symbolBodySvg(def)}</svg>`;
}

const open = new Set<string>(['Connections', 'Circuit breakers']);
/** While searching every matching category is open, except those closed during this search. */
const closedInSearch = new Set<string>();
let shownCats: string[] = [];

export function renderLibrary(): void {
  const list = document.getElementById('libList')!;
  const q = (document.getElementById('libSearch') as HTMLInputElement).value.trim().toLowerCase();
  const syms = store.allSymbols().filter((s) => !q || s.name.toLowerCase().includes(q) || s.category.toLowerCase().includes(q) || s.id.toLowerCase().includes(q));
  const cats = new Map<string, SymbolDef[]>();
  for (const s of syms) {
    if (!cats.has(s.category)) cats.set(s.category, []);
    cats.get(s.category)!.push(s);
  }
  const order = [...cats.keys()].sort((a, b) => {
    const ia = CATEGORY_ORDER.indexOf(a);
    const ib = CATEGORY_ORDER.indexOf(b);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b);
  });
  shownCats = order;
  const isOpen = (cat: string) => (q ? !closedInSearch.has(cat) : open.has(cat));
  (document.getElementById('libClear') as HTMLButtonElement).hidden = !q;
  const btn = document.getElementById('libCollapse') as HTMLButtonElement;
  const anyOpen = order.some(isOpen);
  btn.textContent = anyOpen ? 'Collapse all' : 'Expand all';
  btn.title = anyOpen ? 'Collapse all categories' : 'Expand all categories';
  const armed = editor.tool === 'place' ? editor.placing?.symbolId : undefined;
  list.innerHTML = order
    .map((cat) => {
      const items = cats
        .get(cat)!
        .map((s) => `<div class="libitem${armed === s.id ? ' armed' : ''}" draggable="true" data-sym="${esc(s.id)}" title="${esc(s.name)} — drag onto the sheet or click, then click to place">${symbolThumb(s)}<span>${esc(s.name)}</span></div>`)
        .join('');
      return `<details class="libcat" data-cat="${esc(cat)}" ${isOpen(cat) ? 'open' : ''}><summary>${esc(cat)} <small>(${cats.get(cat)!.length})</small></summary><div class="libgrid">${items}</div></details>`;
    })
    .join('') || '<p class="hint">No symbols match.</p>';
}

export function mountLibrary(): void {
  const list = document.getElementById('libList')!;
  const search = document.getElementById('libSearch') as HTMLInputElement;
  search.addEventListener('input', () => {
    closedInSearch.clear();
    renderLibrary();
  });
  const clear = () => {
    search.value = '';
    closedInSearch.clear();
    renderLibrary();
  };
  search.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && search.value) {
      e.stopPropagation();
      clear();
    }
  });
  document.getElementById('libClear')!.addEventListener('click', () => {
    clear();
    search.focus();
  });
  document.getElementById('libCollapse')!.addEventListener('click', () => {
    const searching = !!search.value.trim();
    const anyOpen = list.querySelector('details[open]') !== null;
    for (const cat of shownCats) {
      if (searching) anyOpen ? closedInSearch.add(cat) : closedInSearch.delete(cat);
      else anyOpen ? open.delete(cat) : open.add(cat);
    }
    renderLibrary();
  });
  list.addEventListener('toggle', (e) => {
    const d = e.target as HTMLDetailsElement;
    const cat = d.dataset.cat;
    if (!cat) return;
    if ((document.getElementById('libSearch') as HTMLInputElement).value.trim()) {
      if (d.open) closedInSearch.delete(cat);
      else closedInSearch.add(cat);
    } else if (d.open) open.add(cat);
    else open.delete(cat);
    const btn = document.getElementById('libCollapse')!;
    btn.textContent = list.querySelector('details[open]') ? 'Collapse all' : 'Expand all';
  }, true);
  list.addEventListener('dragstart', (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-sym]');
    if (!el || !e.dataTransfer) return;
    e.dataTransfer.setData('text/x-ausch-symbol', el.dataset.sym!);
    e.dataTransfer.effectAllowed = 'copy';
  });
  list.addEventListener('click', (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-sym]');
    if (!el) return;
    if (editor.tool === 'place' && editor.placing?.symbolId === el.dataset.sym) editor.setTool('select');
    else editor.armSymbol(el.dataset.sym!);
  });
  renderLibrary();
}
