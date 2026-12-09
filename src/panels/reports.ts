// "Project & reports" tab: project info, cable list and device list with CSV export.
import { serializeLibrary } from '../io';
import { esc } from '../render';
import { store } from '../store';
import { download, safeFileName } from '../ui';

interface Row {
  sheetId: string;
  itemId: string;
  cells: string[];
}

function cableRows(): Row[] {
  const rows: Row[] = [];
  store.project.sheets.forEach((s, i) => {
    for (const it of s.items) if (it.kind === 'cable') rows.push({ sheetId: s.id, itemId: it.id, cells: [it.cableNo, it.size, it.type ?? '', `${i + 1}. ${s.name}`] });
  });
  return rows.sort((a, b) => a.cells[0].localeCompare(b.cells[0], undefined, { numeric: true }));
}

// A device tag repeats legitimately (coil and its contacts share -K1), so only cables are checked for duplicates.
function deviceRows(): Row[] {
  const rows: Row[] = [];
  store.project.sheets.forEach((s, i) => {
    for (const it of s.items) {
      if (it.kind !== 'symbol') continue;
      const def = store.symbol(it.symbolId);
      if (def?.junction) continue;
      rows.push({ sheetId: s.id, itemId: it.id, cells: [it.tag ?? '', def?.name ?? it.symbolId, (it.label ?? '').replace(/\n/g, ' '), `${i + 1}. ${s.name}`] });
    }
  });
  return rows.sort((a, b) => a.cells[0].localeCompare(b.cells[0], undefined, { numeric: true }));
}

function duplicates(rows: Row[]): Set<string> {
  const seen = new Map<string, number>();
  rows.forEach((r) => r.cells[0] && seen.set(r.cells[0], (seen.get(r.cells[0]) ?? 0) + 1));
  return new Set([...seen].filter(([, n]) => n > 1).map(([k]) => k));
}

function table(head: string[], rows: Row[], dup: Set<string>): string {
  if (!rows.length) return '<p class="hint">Nothing yet.</p>';
  return `<table class="report"><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows
    .map((r) => `<tr class="go" data-sheet="${r.sheetId}" data-item="${r.itemId}" title="Show on sheet">${r.cells.map((c, i) => `<td${i === 0 && dup.has(c) ? ' style="color:#b42318;font-weight:600" title="Duplicate"' : ''}>${esc(c)}</td>`).join('')}</tr>`)
    .join('')}</tbody></table>`;
}

function csv(head: string[], rows: Row[]): string {
  const q = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  return [head, ...rows.map((r) => r.cells)].map((r) => r.map(q).join(',')).join('\n') + '\n';
}

const CABLE_HEAD = ['Cable no.', 'Size', 'Type', 'Sheet'];
const DEVICE_HEAD = ['Tag', 'Symbol', 'Function text', 'Sheet'];

export function renderReports(): void {
  const el = document.getElementById('view-project')!;
  const cables = cableRows();
  const devices = deviceRows();
  const p = store.project;
  el.innerHTML = `
    <div class="panel">
      <h3>Project</h3>
      <div class="field"><label>Name</label><input data-proj="name" value="${esc(p.name)}"/></div>
      <div class="field"><label>Company</label><input data-proj="company" value="${esc(p.company ?? '')}"/></div>
      <p class="hint">${p.sheets.length} sheet(s), ${devices.length} device(s), ${cables.length} cable(s), ${p.customSymbols.length} custom symbol(s).</p>
      <div class="btnrow"><button data-act="libExport" ${p.customSymbols.length ? '' : 'disabled'}>Export custom symbols</button></div>
      <h3 style="margin-top:16px">Sheets</h3>
      <table class="report"><thead><tr><th>#</th><th>Tab</th><th>Title</th><th>Paper</th><th>Items</th></tr></thead><tbody>
      ${p.sheets.map((s, i) => `<tr class="go" data-sheet="${s.id}"><td>${i + 1}</td><td>${esc(s.name)}</td><td>${esc(s.titleBlock.title)}</td><td>${s.paper}${s.portrait ? ' P' : ''}</td><td>${s.items.length}</td></tr>`).join('')}
      </tbody></table>
    </div>
    <div class="panel wide">
      <h3>Cable list <button data-act="cablesCsv" style="float:right">Export CSV</button></h3>
      ${table(CABLE_HEAD, cables, duplicates(cables))}
    </div>
    <div class="panel wide">
      <h3>Device list <button data-act="devicesCsv" style="float:right">Export CSV</button></h3>
      ${table(DEVICE_HEAD, devices, new Set())}
    </div>`;
}

export function mountReports(goTo: (sheetId: string, itemId?: string) => void): void {
  const el = document.getElementById('view-project')!;
  el.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    const act = t.closest<HTMLElement>('[data-act]')?.dataset.act;
    const base = safeFileName(store.project.name);
    if (act === 'cablesCsv') download(`${base} cable list.csv`, csv(CABLE_HEAD, cableRows()), 'text/csv');
    if (act === 'devicesCsv') download(`${base} device list.csv`, csv(DEVICE_HEAD, deviceRows()), 'text/csv');
    if (act === 'libExport') download(`${base} symbols.auschlib`, serializeLibrary(store.project.customSymbols));
    const row = t.closest<HTMLElement>('tr[data-sheet]');
    if (row) goTo(row.dataset.sheet!, row.dataset.item);
  });
  el.addEventListener('change', (e) => {
    const t = e.target as HTMLInputElement;
    const key = t.dataset.proj as 'name' | 'company' | undefined;
    if (key) store.change((p) => (p[key] = t.value));
  });
}
