// A small right-click menu, shared by the schematic and the symbol creator.
import { esc } from './render';

export type MenuEntry =
  | { label: string; hint?: string; action?: () => void; disabled?: boolean; danger?: boolean; sub?: MenuEntry[] }
  | 'sep';

let el: HTMLElement | null = null;

export function closeMenu(): void {
  el?.remove();
  el = null;
}

function entriesHtml(entries: MenuEntry[], path: string): string {
  return entries
    .map((e, i) => {
      if (e === 'sep') return '<div class="cm-sep"></div>';
      const id = path ? `${path}.${i}` : String(i);
      const cls = ['cm-item', e.disabled ? 'disabled' : '', e.danger ? 'danger' : '', e.sub ? 'has-sub' : ''].filter(Boolean).join(' ');
      const sub = e.sub ? `<div class="cm-sub">${entriesHtml(e.sub, id)}</div>` : '';
      return `<div class="${cls}" data-mi="${id}" role="menuitem"><span>${esc(e.label)}</span>${e.hint ? `<kbd>${esc(e.hint)}</kbd>` : e.sub ? '<span class="cm-arrow">▸</span>' : ''}${sub}</div>`;
    })
    .join('');
}

function find(entries: MenuEntry[], id: string): MenuEntry | undefined {
  let list = entries;
  let found: MenuEntry | undefined;
  for (const part of id.split('.')) {
    found = list[Number(part)];
    if (!found || found === 'sep') return undefined;
    list = found.sub ?? [];
  }
  return found;
}

export function showMenu(x: number, y: number, entries: MenuEntry[]): void {
  closeMenu();
  const m = document.createElement('div');
  m.className = 'ctxmenu';
  m.setAttribute('role', 'menu');
  m.innerHTML = entriesHtml(entries, '');
  document.body.appendChild(m);
  el = m;
  const r = m.getBoundingClientRect();
  m.style.left = `${Math.min(x, window.innerWidth - r.width - 4)}px`;
  m.style.top = `${Math.min(y, window.innerHeight - r.height - 4)}px`;
  if (x + r.width + 180 > window.innerWidth) m.classList.add('subs-left');
  m.addEventListener('mousedown', (e) => e.stopPropagation());
  m.addEventListener('contextmenu', (e) => e.preventDefault());
  m.addEventListener('click', (e) => {
    const id = (e.target as HTMLElement).closest<HTMLElement>('[data-mi]')?.dataset.mi;
    if (!id) return;
    const entry = find(entries, id);
    if (!entry || entry === 'sep' || entry.disabled || entry.sub) return;
    e.stopPropagation();
    closeMenu();
    entry.action?.();
  });
}

window.addEventListener('mousedown', closeMenu);
window.addEventListener('blur', closeMenu);
window.addEventListener('resize', closeMenu);
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && el) {
    closeMenu();
    e.stopImmediatePropagation();
  }
}, true);
