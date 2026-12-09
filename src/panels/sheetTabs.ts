import { esc } from '../render';
import { store } from '../store';

export function renderSheetTabs(): void {
  const el = document.getElementById('sheetTabs')!;
  const many = store.project.sheets.length > 1;
  el.innerHTML =
    store.project.sheets
      .map((s, i) => {
        const active = s.id === store.sheetId;
        return `<div class="sheettab${active ? ' active' : ''}" data-sheet="${s.id}" title="Double-click to rename">${i + 1}. ${esc(s.name)}${active && many ? `<button class="x" data-del="${s.id}" title="Delete sheet">×</button>` : ''}</div>`;
      })
      .join('') + `<div class="sheettab add" data-add="1" title="Add sheet">+ Sheet</div>`;
}

export function mountSheetTabs(): void {
  const el = document.getElementById('sheetTabs')!;
  el.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    const del = t.closest<HTMLElement>('[data-del]')?.dataset.del;
    if (del) {
      const s = store.project.sheets.find((x) => x.id === del);
      if (s && confirm(`Delete "${s.name}" and everything on it?`)) store.deleteSheet(del);
      return;
    }
    if (t.closest('[data-add]')) {
      store.addSheet();
      return;
    }
    const id = t.closest<HTMLElement>('[data-sheet]')?.dataset.sheet;
    if (id && id !== store.sheetId) store.setSheet(id);
  });
  el.addEventListener('dblclick', (e) => {
    const id = (e.target as HTMLElement).closest<HTMLElement>('[data-sheet]')?.dataset.sheet;
    const s = id && store.project.sheets.find((x) => x.id === id);
    if (!s) return;
    const name = prompt('Sheet name', s.name);
    if (name && name.trim()) store.change(() => (s.name = name.trim()));
  });
  store.subscribe(renderSheetTabs);
  renderSheetTabs();
}
