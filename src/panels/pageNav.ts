// Page navigator: the project's pages in order, as a dockable side panel.
// Click to open, double-click to rename, drag to reorder.
import type { SheetKind } from '../model';
import { KIND_LABEL } from '../pages';
import { esc } from '../render';
import { store } from '../store';

let renaming = '';
let dragId = '';

export function renderPageNav(): void {
  const el = document.getElementById('pageNav');
  if (!el) return;
  const sheets = store.project.sheets;
  if (el.contains(document.activeElement) && document.activeElement?.tagName === 'INPUT') return;
  el.innerHTML = `<div class="pn-list">${sheets
    .map((s, i) => {
      const kind = s.kind ?? 'schematic';
      const active = s.id === store.sheetId;
      const name = renaming === s.id ? `<input class="pn-rename" value="${esc(s.name)}"/>` : `<span class="pn-name">${esc(s.name)}</span>`;
      const sub = s.titleBlock.title && s.titleBlock.title !== s.name ? `<small>${esc(s.titleBlock.title)}</small>` : '';
      return `<div class="pn-row${active ? ' active' : ''}" draggable="${renaming === s.id ? 'false' : 'true'}" data-page="${s.id}" title="${esc(KIND_LABEL[kind])}: click to open, double-click to rename, drag to reorder">
        <span class="pn-no">${i + 1}</span><span class="pn-kind k-${kind}" title="${esc(KIND_LABEL[kind])}"></span>
        <span class="pn-text">${name}${sub}</span>
        ${sheets.length > 1 ? `<button class="pn-del" data-del="${s.id}" title="Delete page">×</button>` : ''}
      </div>`;
    })
    .join('')}</div>
    <div class="pn-add">
      <button data-add="schematic" title="Add a schematic sheet">+ Sheet</button>
      <select data-add-kind title="Add a generated page"><option value="">+ Page…</option><option value="title">Title page</option><option value="bom">BOM page</option><option value="cables">Cable list page</option></select>
    </div>`;
  const inp = el.querySelector<HTMLInputElement>('.pn-rename');
  if (inp) {
    inp.focus();
    inp.select();
  }
  renderCurPage();
}

/** Current page and previous/next arrows in the status bar. */
function renderCurPage(): void {
  const el = document.getElementById('curPage');
  if (!el) return;
  const sheets = store.project.sheets;
  const i = sheets.findIndex((s) => s.id === store.sheetId);
  el.innerHTML = `<button data-step="-1" ${i <= 0 ? 'disabled' : ''} title="Previous page (Page Up)">◀</button><span>Page ${i + 1} of ${sheets.length}: <b>${esc(sheets[i]?.name ?? '')}</b></span><button data-step="1" ${i >= sheets.length - 1 ? 'disabled' : ''} title="Next page (Page Down)">▶</button>`;
}

export function stepPage(d: number): void {
  const sheets = store.project.sheets;
  const i = sheets.findIndex((s) => s.id === store.sheetId) + d;
  if (i >= 0 && i < sheets.length) store.setSheet(sheets[i].id);
}

function commitRename(input: HTMLInputElement): void {
  const id = renaming;
  renaming = '';
  const s = store.project.sheets.find((x) => x.id === id);
  const v = input.value.trim();
  input.blur();
  if (s && v && v !== s.name) store.change(() => (s.name = v));
  else renderPageNav();
}

export function mountPageNav(): void {
  const el = document.getElementById('pageNav')!;
  el.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    const del = t.closest<HTMLElement>('[data-del]')?.dataset.del;
    if (del) {
      const s = store.project.sheets.find((x) => x.id === del);
      if (s && confirm(`Delete "${s.name}"${s.items.length ? ' and everything on it' : ''}?`)) store.deleteSheet(del);
      return;
    }
    const add = t.closest<HTMLElement>('button[data-add]')?.dataset.add as SheetKind | undefined;
    if (add) return store.addSheet(add);
    const id = t.closest<HTMLElement>('[data-page]')?.dataset.page;
    if (id && id !== store.sheetId && !t.closest('input')) store.setSheet(id);
  });
  el.addEventListener('change', (e) => {
    const t = e.target as HTMLSelectElement;
    if (t.dataset.addKind !== undefined && t.value) store.addSheet(t.value as SheetKind);
  });
  el.addEventListener('dblclick', (e) => {
    const id = (e.target as HTMLElement).closest<HTMLElement>('[data-page]')?.dataset.page;
    if (!id) return;
    renaming = id;
    renderPageNav();
  });
  el.addEventListener('keydown', (e) => {
    const t = e.target as HTMLInputElement;
    if (!t.classList.contains('pn-rename')) return;
    e.stopPropagation();
    if (e.key === 'Enter') commitRename(t);
    if (e.key === 'Escape') {
      renaming = '';
      t.blur();
      renderPageNav();
    }
  });
  el.addEventListener('focusout', (e) => {
    const t = e.target as HTMLInputElement;
    if (t.classList.contains('pn-rename') && renaming) commitRename(t);
  });
  // drag to reorder
  el.addEventListener('dragstart', (e) => {
    const row = (e.target as HTMLElement).closest<HTMLElement>('[data-page]');
    if (!row) return;
    dragId = row.dataset.page!;
    e.dataTransfer!.effectAllowed = 'move';
    e.dataTransfer!.setData('text/x-ausch-page', dragId);
    row.classList.add('dragging');
  });
  el.addEventListener('dragover', (e) => {
    const row = (e.target as HTMLElement).closest<HTMLElement>('[data-page]');
    if (!dragId || !row) return;
    e.preventDefault();
    el.querySelectorAll('.drop-before, .drop-after').forEach((r) => r.classList.remove('drop-before', 'drop-after'));
    const r = row.getBoundingClientRect();
    row.classList.add(e.clientY < r.top + r.height / 2 ? 'drop-before' : 'drop-after');
  });
  el.addEventListener('drop', (e) => {
    const row = (e.target as HTMLElement).closest<HTMLElement>('[data-page]');
    if (!dragId || !row) return;
    e.preventDefault();
    const sheets = store.project.sheets;
    const from = sheets.findIndex((s) => s.id === dragId);
    let to = sheets.findIndex((s) => s.id === row.dataset.page);
    if (row.classList.contains('drop-after')) to++;
    if (from < to) to--;
    const id = dragId;
    dragId = '';
    store.moveSheet(id, to);
  });
  el.addEventListener('dragend', () => {
    dragId = '';
    renderPageNav();
  });
  document.getElementById('curPage')!.addEventListener('click', (e) => {
    const step = (e.target as HTMLElement).closest<HTMLElement>('[data-step]')?.dataset.step;
    if (step) stepPage(Number(step));
  });
  store.subscribe(renderPageNav);
  renderPageNav();
}
