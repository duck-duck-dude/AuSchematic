// "Project Overview" tab: page organizer, cable list and device list with CSV export.
// The project details and revision history it used to hold are in File > Info and File > Revisions;
// their HTML and actions live here and are used by the File menu.
import { serializeLibrary } from '../io';
import { printCmd } from '../fileops';
import { nextRevision, today, type SheetKind } from '../model';
import { KIND_LABEL, listPagesNeeded } from '../pages';
import { bomDeviceCsv, bomSummaryCsv, locationOfSymbol } from '../devices';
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
      rows.push({ sheetId: s.id, itemId: it.id, cells: [it.tag ?? '', locationOfSymbol(s, it)?.loc ?? '', def?.name ?? it.symbolId, (it.label ?? '').replace(/\n/g, ' '), `${i + 1}. ${s.name}`] });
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

/** CSV exports, shared with File > Export. */
export function exportCablesCsv(): void {
  download(`${safeFileName(store.project.name)} cable list.csv`, csv(CABLE_HEAD, cableRows()), 'text/csv');
}
export function exportDevicesCsv(): void {
  download(`${safeFileName(store.project.name)} device list.csv`, csv(DEVICE_HEAD, deviceRows()), 'text/csv');
}
export function exportBomSummaryCsv(): void {
  download(`${safeFileName(store.project.name)} BOM summary.csv`, bomSummaryCsv(store.project, (id) => store.symbol(id)), 'text/csv');
}

const CABLE_HEAD = ['Cable no.', 'Size', 'Type', 'Sheet'];
const DEVICE_HEAD = ['Tag', 'Location', 'Symbol', 'Function text', 'Sheet'];


export function exportSymbolLibrary(): void {
  download(`${safeFileName(store.project.name)} symbols.auschlib`, serializeLibrary(store.project.customSymbols));
}

/** File > Info: the project details. */
export function projectHtml(): string {
  const p = store.project;
  const devices = deviceRows();
  const cables = cableRows();
  return `<div class="panel">
      <h3>Project</h3>
      <div class="field"><label>Name</label><input data-proj="name" value="${esc(p.name)}"/></div>
      <div class="field"><label>Company</label><input data-proj="company" value="${esc(p.company ?? '')}"/></div>
      <div class="field"><label>Customer</label><input data-proj="customer" value="${esc(p.customer ?? '')}"/></div>
      <div class="field"><label>Site</label><input data-proj="site" value="${esc(p.site ?? '')}"/></div>
      <div class="field"><label>Description</label><textarea data-proj="description" rows="3" placeholder="Shown on title pages">${esc(p.description ?? '')}</textarea></div>
      <p class="hint">${p.sheets.length} sheet(s), ${devices.length} device(s), ${cables.length} cable(s), ${p.customSymbols.length} custom symbol(s).</p>
      <div class="btnrow"><button data-act="libExport" ${p.customSymbols.length ? '' : 'disabled'}>Export custom symbols</button></div>
    </div>`;
}

/** File > Revisions: the revision history. */
export function revisionsHtml(): string {
  const revs = store.project.revisions ?? [];
  const rows = revs
    .map((r, i) => ({ r, i }))
    .reverse()
    .map(
      ({ r, i }) => `<tr data-rev="${i}"${i === revs.length - 1 ? ' class="current"' : ''}>
        <td><input data-rev-field="rev" value="${esc(r.rev)}" style="width:56px"/></td>
        <td><input data-rev-field="date" type="date" value="${esc(r.date)}"/></td>
        <td style="width:50%"><input data-rev-field="description" value="${esc(r.description)}" placeholder="What changed"/></td>
        <td><input data-rev-field="by" value="${esc(r.by ?? '')}" style="width:90px"/></td>
        <td><input data-rev-field="checked" value="${esc(r.checked ?? '')}" style="width:90px"/></td>
        <td><button data-rev-act="del" class="danger" title="Delete this revision">✕</button></td>
      </tr>`,
    )
    .join('');
  return `<div class="panel wide organizer">
    <h3>Revisions <span style="float:right"><button data-rev-act="older" title="Add an earlier revision to the bottom of the history">+ Add older revision</button> <button class="primary" data-rev-act="new" title="Start the next revision and put it on every sheet's title block">Create new revision</button></span></h3>
    <p class="hint">Newest first. The latest revision is written into every sheet's title block, and the whole history is shown on title pages. Edit any field in place.</p>
    ${revs.length ? `<div class="tablewrap"><table class="report pages revs"><thead><tr><th>Rev</th><th>Date</th><th>Description</th><th>By</th><th>Checked</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>` : '<p class="hint">No revisions recorded yet. <b>Create new revision</b> records the current one.</p>'}
  </div>`;
}

/** Sheets showing revision `from` in their title block now show `to`. */
function retitleRevision(from: string, to: string): void {
  for (const s of store.project.sheets) if (s.titleBlock.revision === from || (!s.titleBlock.revision && !from)) s.titleBlock.revision = to;
}

export function revisionAction(act: string, idx: number): void {
  const p = store.project;
  const revs = p.revisions ?? [];
  const latest = revs[revs.length - 1];
  if (act === 'new') {
    const sheetRev = store.sheet.titleBlock.revision || 'A';
    const rev = latest ? nextRevision(latest.rev) : sheetRev;
    const by = store.sheet.titleBlock.drawnBy;
    store.change((pr) => {
      pr.revisions = [...revs, { rev, date: today(), description: latest ? '' : 'First issue', ...(by ? { by } : {}) }];
      for (const s of pr.sheets) {
        s.titleBlock.revision = rev;
        s.titleBlock.date = today();
      }
    });
    focusRevDescription(revs.length);
  } else if (act === 'older') {
    store.change((pr) => {
      pr.revisions = [{ rev: '', date: '', description: '' }, ...revs];
    });
    focusRevDescription(0, 'rev');
  } else if (act === 'del') {
    const r = revs[idx];
    if (!r || !confirm(`Delete revision ${r.rev || '(blank)'}${r.description ? ` "${r.description}"` : ''}?`)) return;
    store.change((pr) => {
      pr.revisions = revs.filter((_, i) => i !== idx);
      const nowLatest = pr.revisions[pr.revisions.length - 1];
      if (idx === revs.length - 1 && nowLatest) retitleRevision(r.rev, nowLatest.rev);
      if (!pr.revisions.length) delete pr.revisions;
    });
  }
}

function focusRevDescription(idx: number, field = 'description'): void {
  requestAnimationFrame(() => {
    const f = document.querySelector<HTMLInputElement>(`#backstage tr[data-rev="${idx}"] input[data-rev-field="${field}"]`);
    f?.focus();
    f?.select();
  });
}

function organizerHtml(): string {
  const p = store.project;
  const lookup = (id: string) => store.symbol(id);
  const warned = new Set<string>();
  const rows = p.sheets
    .map((s, i) => {
      const kind = s.kind ?? 'schematic';
      let extra = '';
      if (kind === 'bom') {
        extra = `<select data-page-field="bomLayout" title="BOM layout"><option value="device"${s.bomLayout !== 'summary' ? ' selected' : ''}>Per device</option><option value="summary"${s.bomLayout === 'summary' ? ' selected' : ''}>Totals per part</option></select>
          <select data-page-field="bomSort" title="Sort BOM lines by"><option value="tag">by tag</option><option value="manufacturer"${s.bomSort === 'manufacturer' ? ' selected' : ''}>by manufacturer</option><option value="partNo"${s.bomSort === 'partNo' ? ' selected' : ''}>by part no.</option><option value="location"${s.bomSort === 'location' ? ' selected' : ''}>by location</option></select>`;
      }
      if (kind === 'bom' || kind === 'cables') {
        const key = `${kind}:${s.bomLayout ?? ''}`;
        const { needed, have } = listPagesNeeded(p, s, lookup);
        if (needed > have && !warned.has(key)) {
          warned.add(key);
          extra += ` <span class="warn" title="The list runs past its last page">needs ${needed} pages <button data-page-act="fill" data-kind="${kind}">Add ${needed - have}</button></span>`;
        }
      }
      return `<tr draggable="true" data-page="${s.id}"${s.id === store.sheetId ? ' class="current"' : ''}>
        <td class="grip" title="Drag to reorder">⠿</td><td>${i + 1}</td>
        <td><span class="kind kind-${kind}">${esc(KIND_LABEL[kind])}</span></td>
        <td><input data-page-field="name" value="${esc(s.name)}" title="Tab name"/></td>
        <td><input data-page-field="title" value="${esc(s.titleBlock.title)}" title="Title in the title block"/></td>
        <td class="nowrap">${extra}</td>
        <td class="nowrap"><button data-page-act="up" ${i === 0 ? 'disabled' : ''} title="Move up">↑</button><button data-page-act="down" ${i === p.sheets.length - 1 ? 'disabled' : ''} title="Move down">↓</button><button data-page-act="open" title="Open this page">Open</button><button data-page-act="del" class="danger" ${p.sheets.length < 2 ? 'disabled' : ''} title="Delete page">✕</button></td>
      </tr>`;
    })
    .join('');
  return `<div class="panel wide organizer">
      <h3>Pages <span style="float:right"><button data-act="print">Print / PDF all pages</button></span></h3>
      <p class="hint">Drag rows (or use ↑ ↓) to set the page order used by the page navigator, printing and PDF. BOM and cable list pages are filled in from the project and run on over several pages when needed.</p>
      <div class="tablewrap"><table class="report pages"><thead><tr><th></th><th>#</th><th>Type</th><th>Tab name</th><th>Title</th><th>Options</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>
      <div class="btnrow"><button data-page-add="title">+ Title page</button><button data-page-add="schematic">+ Schematic sheet</button><button data-page-add="bom">+ BOM page</button><button data-page-add="cables">+ Cable list page</button></div>
    </div>`;
}

/** A Project or Revisions field changed (File > Info, File > Revisions). */
export function applyProjectField(t: HTMLInputElement): void {
  const key = t.dataset.proj as 'name' | 'company' | 'customer' | 'site' | 'description' | undefined;
  if (key) store.change((p) => (p[key] = t.value));
  const rf = t.dataset.revField as 'rev' | 'date' | 'description' | 'by' | 'checked' | undefined;
  const ri = Number(t.closest<HTMLElement>('[data-rev]')?.dataset.rev);
  if (rf && store.project.revisions?.[ri]) {
    store.change((pr) => {
      const list = pr.revisions!;
      const r = list[ri];
      const old = r.rev;
      if (rf === 'by' || rf === 'checked') r[rf] = t.value.trim() || undefined;
      else r[rf] = rf === 'description' ? t.value : t.value.trim();
      // renaming the latest revision renames it on the title blocks too
      if (rf === 'rev' && ri === list.length - 1) retitleRevision(old, r.rev);
    });
  }
}

/** Set while a field edit is applied, so the tab isn't rebuilt while the user tabs to the next field. */
let hold = false;
let stale = false;
const isField = (n: Element | null) => !!n && ['INPUT', 'TEXTAREA', 'SELECT'].includes(n.tagName);

export function renderReports(): void {
  const el = document.getElementById('view-project')!;
  if (hold || (isField(document.activeElement) && el.contains(document.activeElement))) {
    stale = true;
    return;
  }
  stale = false;
  const cables = cableRows();
  const devices = deviceRows();
  el.innerHTML = `
    <p class="hint overview-note">Project details and revisions are under <b>File &gt; Info</b> and <b>File &gt; Revisions</b>.</p>
    ${organizerHtml()}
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
    if (act === 'bomCsv') download(`${base} BOM.csv`, bomDeviceCsv(store.project, (id) => store.symbol(id)), 'text/csv');
    if (act === 'bomSumCsv') download(`${base} BOM summary.csv`, bomSummaryCsv(store.project, (id) => store.symbol(id)), 'text/csv');
    if (act === 'libExport') download(`${base} symbols.auschlib`, serializeLibrary(store.project.customSymbols));
    if (act === 'print') printCmd();
    const ract = t.closest<HTMLElement>('[data-rev-act]')?.dataset.revAct;
    if (ract) {
      revisionAction(ract, Number(t.closest<HTMLElement>('[data-rev]')?.dataset.rev));
      return;
    }
    const add = t.closest<HTMLElement>('[data-page-add]')?.dataset.pageAdd as SheetKind | undefined;
    if (add) store.addSheet(add, false);
    const pact = t.closest<HTMLElement>('[data-page-act]')?.dataset.pageAct;
    const pid = t.closest<HTMLElement>('[data-page]')?.dataset.page;
    if (pact && pid) {
      const idx = store.project.sheets.findIndex((s) => s.id === pid);
      const sheet = store.project.sheets[idx];
      if (pact === 'up') store.moveSheet(pid, idx - 1);
      if (pact === 'down') store.moveSheet(pid, idx + 1);
      if (pact === 'open') goTo(pid);
      if (pact === 'del' && confirm(`Delete page "${sheet.name}"${sheet.items.length ? ' and everything drawn on it' : ''}?`)) store.deleteSheet(pid);
      if (pact === 'fill') {
        const { needed, have } = listPagesNeeded(store.project, sheet, (id) => store.symbol(id));
        // add the missing pages straight after the last page of this list
        const last = store.project.sheets.reduce((a, s, i) => (s.kind === sheet.kind && (s.bomLayout ?? '') === (sheet.bomLayout ?? '') ? i : a), idx);
        for (let k = 0; k < needed - have; k++) {
          store.addSheet(sheet.kind!, false, last + 1 + k);
          const added = store.project.sheets[last + 1 + k];
          added.bomLayout = sheet.bomLayout;
          added.bomSort = sheet.bomSort;
          added.name = sheet.name;
          added.titleBlock.title = sheet.titleBlock.title;
        }
        store.emit();
      }
      return;
    }
    const row = t.closest<HTMLElement>('tr[data-sheet]');
    if (row) goTo(row.dataset.sheet!, row.dataset.item);
  });
  // drag-and-drop reordering of the page list
  let dragId = '';
  el.addEventListener('dragstart', (e) => {
    const row = (e.target as HTMLElement).closest<HTMLElement>('tr[data-page]');
    if (!row || (e.target as HTMLElement).tagName === 'INPUT') return;
    dragId = row.dataset.page!;
    e.dataTransfer!.effectAllowed = 'move';
    e.dataTransfer!.setData('text/plain', dragId);
    row.classList.add('dragging');
  });
  el.addEventListener('dragover', (e) => {
    const row = (e.target as HTMLElement).closest<HTMLElement>('tr[data-page]');
    if (!dragId || !row) return;
    e.preventDefault();
    el.querySelectorAll('tr.drop-before, tr.drop-after').forEach((r) => r.classList.remove('drop-before', 'drop-after'));
    const r = row.getBoundingClientRect();
    row.classList.add(e.clientY < r.top + r.height / 2 ? 'drop-before' : 'drop-after');
  });
  el.addEventListener('drop', (e) => {
    const row = (e.target as HTMLElement).closest<HTMLElement>('tr[data-page]');
    if (!dragId || !row) return;
    e.preventDefault();
    const sheets = store.project.sheets;
    const from = sheets.findIndex((s) => s.id === dragId);
    let to = sheets.findIndex((s) => s.id === row.dataset.page);
    if (row.classList.contains('drop-after')) to++;
    if (from < to) to--;
    dragId = '';
    store.moveSheet(sheets[from].id, to);
  });
  el.addEventListener('dragend', () => {
    dragId = '';
    el.querySelectorAll('tr.dragging, tr.drop-before, tr.drop-after').forEach((r) => r.classList.remove('dragging', 'drop-before', 'drop-after'));
  });
  el.addEventListener('focusout', (e) => {
    const next = e.relatedTarget as Element | null;
    if (!(next && el.contains(next) && isField(next))) setTimeout(() => stale && renderReports(), 0);
  });
  el.addEventListener('change', (e) => {
    hold = true;
    try {
      onFieldChange(e);
    } finally {
      hold = false;
    }
    setTimeout(() => stale && renderReports(), 0);
  });
  const onFieldChange = (e: Event) => {
    const t = e.target as HTMLInputElement;
    const field = t.dataset.pageField;
    const pid = t.closest<HTMLElement>('[data-page]')?.dataset.page;
    const sheet = pid && store.project.sheets.find((s) => s.id === pid);
    if (field && sheet) {
      store.change(() => {
        if (field === 'name') sheet.name = t.value.trim() || sheet.name;
        if (field === 'title') sheet.titleBlock.title = t.value;
        if (field === 'bomLayout') sheet.bomLayout = t.value as 'device' | 'summary';
        if (field === 'bomSort') sheet.bomSort = t.value === 'tag' ? undefined : (t.value as 'manufacturer' | 'partNo' | 'location');
      });
    }
  };
  el.addEventListener('keydown', (e) => {
    const t = e.target as HTMLElement;
    if (e.key === 'Enter' && !e.shiftKey && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) {
      e.preventDefault();
      t.blur();
    }
  });
}
