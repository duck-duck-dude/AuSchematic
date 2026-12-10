// "Parts" tab: every BOM line item in one table. Double-click a cell to edit it.
import { bomDeviceCsv, bomSummary, bomSummaryCsv, deviceLocation, deviceMembers, getParts, renameDevice, setParts, symbolItems, symbolLocations } from '../devices';
import type { Part } from '../model';
import { esc } from '../render';
import { store } from '../store';
import { download, safeFileName } from '../ui';

type Field = 'manufacturer' | 'partNo' | 'description' | 'qty';
const FIELDS: Field[] = ['manufacturer', 'partNo', 'description', 'qty'];

let filter = '';
let showEmpty = true;
let highlight = '';
let editing: { tag: string; idx: number; field: Field | 'tag' } | null = null;
let goToSymbol: (sheetId: string, itemId: string) => void = () => {};

interface Dev {
  tag: string;
  location: string;
  symbols: string[];
  text: string;
  sheets: number[];
  first: { sheet: string; item: string };
}

function devices(): Dev[] {
  const map = new Map<string, Dev>();
  for (const { item, sheetIndex } of symbolItems(store.project)) {
    const def = store.symbol(item.symbolId);
    if (!item.tag || def?.junction) continue;
    let d = map.get(item.tag);
    if (!d) map.set(item.tag, (d = { tag: item.tag, location: '', symbols: [], text: '', sheets: [], first: { sheet: store.project.sheets[sheetIndex].id, item: item.id } }));
    const name = def?.name ?? item.symbolId;
    if (!d.symbols.includes(name)) d.symbols.push(name);
    if (item.label && !d.text) d.text = item.label.replace(/\n/g, ' ');
    if (!d.sheets.includes(sheetIndex + 1)) d.sheets.push(sheetIndex + 1);
  }
  const locs = symbolLocations(store.project);
  for (const d of map.values()) d.location = deviceLocation(store.project, d.tag, locs);
  return [...map.values()].sort((a, b) => a.tag.localeCompare(b.tag, undefined, { numeric: true }));
}

function cell(tag: string, idx: number, field: Field, value: string, placeholder = ''): string {
  const isEditing = editing && editing.tag === tag && editing.idx === idx && editing.field === field;
  const content = isEditing
    ? `<input class="cellin" data-cell-input="1" ${field === 'qty' ? 'type="number" min="1" step="1"' : ''} value="${esc(value)}"${field === 'manufacturer' ? ' list="dl-mfr-parts"' : ''}/>`
    : value
      ? esc(value)
      : `<span class="ph">${esc(placeholder)}</span>`;
  return `<td class="editable${field === 'qty' ? ' num' : ''}" data-tag="${esc(tag)}" data-idx="${idx}" data-field="${field}" title="Double-click to edit">${content}</td>`;
}

export function renderParts(): void {
  const el = document.getElementById('view-parts');
  if (!el) return;
  const q = filter.trim().toLowerCase();
  const devs = devices();
  const rows: string[] = [];
  let lines = 0;
  let missing = 0;
  for (const d of devs) {
    const parts = getParts(store.project, d.tag);
    if (!parts.length) missing++;
    const hay = [d.location, d.tag, d.symbols.join(' '), d.text, ...parts.flatMap((p) => [p.manufacturer, p.partNo, p.description ?? ''])].join(' ').toLowerCase();
    if (q && !hay.includes(q)) continue;
    if (!parts.length && !showEmpty) continue;
    const list: (Part | null)[] = parts.length ? parts : [null];
    list.forEach((p, i) => {
      if (p) lines++;
      const first = i === 0;
      const tagCell =
        editing && editing.field === 'tag' && editing.tag === d.tag && first
          ? `<td><input class="cellin" data-cell-input="1" value="${esc(d.tag)}"/></td>`
          : `<td class="tagcell${first ? '' : ' cont'}" ${first ? `data-tag="${esc(d.tag)}" data-field="tag" title="Double-click to rename the device"` : ''}>${first ? `<b>${esc(d.tag)}</b>` : ''}</td>`;
      rows.push(`<tr class="${first ? 'devstart' : ''}${highlight === d.tag ? ' hl' : ''}${p ? '' : ' empty'}" data-row-tag="${esc(d.tag)}">
        <td class="loccell" title="From the location box the device sits in">${first ? esc(d.location) : ''}</td>
        ${tagCell}
        <td class="muted">${first ? esc(d.symbols.join('; ')) : ''}${first && d.text ? `<br/><small>${esc(d.text)}</small>` : ''}</td>
        ${cell(d.tag, i, 'manufacturer', p?.manufacturer ?? '', p ? '' : 'double-click to add a part')}
        ${cell(d.tag, i, 'partNo', p?.partNo ?? '')}
        ${cell(d.tag, i, 'description', p?.description ?? '')}
        ${cell(d.tag, i, 'qty', p ? String(p.qty) : '')}
        <td class="muted">${first ? d.sheets.join(', ') : ''}</td>
        <td class="acts">${first ? `<button data-pact="show" data-sheet="${d.first.sheet}" data-item="${d.first.item}" title="Show on sheet">Show</button><button data-pact="add" data-tag="${esc(d.tag)}" title="Add a part to this device">+ Part</button>` : ''}${p ? `<button class="danger" data-pact="del" data-tag="${esc(d.tag)}" data-idx="${i}" title="Remove this part">✕</button>` : ''}</td>
      </tr>`);
    });
  }
  const sum = bomSummary(store.project, (id) => store.symbol(id));
  const mfrs = [...new Set(Object.values(store.project.devices ?? {}).flatMap((d) => d.parts.map((p) => p.manufacturer)).filter(Boolean))].sort();
  el.innerHTML = `<div class="panel wide partspanel">
      <h3>Parts <span style="float:right"><button data-pact="csv">Export BOM by device</button> <button data-pact="sumcsv">Export BOM summary</button></span></h3>
      <div class="partsbar"><input type="search" data-pfilter="1" placeholder="Filter by location, tag, symbol, manufacturer, part no.…" value="${esc(filter)}"/>
        <label><input type="checkbox" data-pempty="1" ${showEmpty ? 'checked' : ''}/> Show devices without parts</label>
        <span class="hint">${devs.length} devices, ${lines} part lines${missing ? `, ${missing} without parts` : ''}. Double-click a cell to edit it; Enter saves, Esc cancels, Tab moves to the next cell.</span></div>
      <div class="tablewrap"><table class="report partstable"><thead><tr><th>Location</th><th>Tag</th><th>Symbol(s) / function</th><th>Manufacturer</th><th>Part no.</th><th>Description</th><th class="num">Qty</th><th>Sheet</th><th></th></tr></thead><tbody>${rows.join('') || '<tr><td colspan="9" class="hint">Nothing matches.</td></tr>'}</tbody></table></div>
      <datalist id="dl-mfr-parts">${mfrs.map((m) => `<option value="${esc(m)}">`).join('')}</datalist>
    </div>
    <div class="panel wide partspanel">
      <h3>Totals per part</h3>
      ${sum.length ? `<table class="report"><thead><tr><th>Manufacturer</th><th>Part no.</th><th>Description</th><th class="num">Total qty</th><th>Used by</th></tr></thead><tbody>${sum.map((r) => `<tr><td>${esc(r.manufacturer)}</td><td>${esc(r.partNo)}</td><td>${esc(r.description)}</td><td class="num">${r.qty}</td><td>${esc(r.tags)}</td></tr>`).join('')}</tbody></table>` : '<p class="hint">No parts yet.</p>'}
    </div>`;
  const input = el.querySelector<HTMLInputElement>('[data-cell-input]');
  if (input) {
    input.focus();
    input.select();
  }
}

function commit(value: string): void {
  const e = editing;
  editing = null;
  if (!e) return;
  if (e.field === 'tag') {
    const next = value.trim();
    if (next && next !== e.tag) {
      if (deviceMembers(store.project, next).length && !confirm(`${next} already exists. Merge ${e.tag} into it?`)) return renderParts();
      store.change((p) => renameDevice(p, e.tag, next));
      highlight = next;
    }
    return renderParts();
  }
  const parts = getParts(store.project, e.tag).map((p) => ({ ...p }));
  const v = value.trim();
  if (!parts[e.idx]) {
    if (!v) return renderParts();
    parts.push({ manufacturer: '', partNo: '', qty: 1 });
  }
  const p = parts[e.idx];
  const old = e.field === 'qty' ? String(p.qty) : (p[e.field] ?? '');
  if (e.field === 'qty') p.qty = Math.max(1, Math.round(Number(v)) || 1);
  else if (e.field === 'description') p.description = v || undefined;
  else p[e.field] = v;
  if (String(e.field === 'qty' ? p.qty : (p[e.field] ?? '')) !== old || parts.length !== getParts(store.project, e.tag).length) store.change((pr) => setParts(pr, e.tag, parts));
  else renderParts();
}

/** Open the Parts tab with a device highlighted (from the properties panel). */
export function showDeviceParts(tag: string): void {
  highlight = tag;
  filter = '';
  renderParts();
  requestAnimationFrame(() => document.querySelector(`#view-parts tr[data-row-tag="${CSS.escape(tag)}"]`)?.scrollIntoView({ block: 'center' }));
}

export function mountParts(go: (sheetId: string, itemId: string) => void): void {
  goToSymbol = go;
  const el = document.getElementById('view-parts')!;
  el.addEventListener('dblclick', (e) => {
    const td = (e.target as HTMLElement).closest<HTMLElement>('td[data-field]');
    if (!td || td.querySelector('input')) return;
    editing = { tag: td.dataset.tag!, idx: Number(td.dataset.idx ?? 0), field: td.dataset.field as Field | 'tag' };
    highlight = editing.tag;
    renderParts();
  });
  el.addEventListener('keydown', (e) => {
    const t = e.target as HTMLInputElement;
    e.stopPropagation();
    if (!t.dataset.cellInput) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      commit(t.value);
    } else if (e.key === 'Escape') {
      editing = null;
      renderParts();
    } else if (e.key === 'Tab' && editing && editing.field !== 'tag') {
      // move to the next (or previous) cell of the same part line
      e.preventDefault();
      const cur = editing;
      const k = FIELDS.indexOf(cur.field as Field) + (e.shiftKey ? -1 : 1);
      commit(t.value);
      const exists = getParts(store.project, cur.tag)[cur.idx];
      if (exists && k >= 0 && k < FIELDS.length) {
        editing = { ...cur, field: FIELDS[k] };
        renderParts();
      }
    }
  });
  el.addEventListener('focusout', (e) => {
    const t = e.target as HTMLInputElement;
    if (t.dataset.cellInput && editing) setTimeout(() => editing && document.activeElement !== t && commit(t.value), 0);
  });
  el.addEventListener('input', (e) => {
    const t = e.target as HTMLInputElement;
    if (t.dataset.pfilter) {
      filter = t.value;
      renderParts();
      const f = el.querySelector<HTMLInputElement>('[data-pfilter]')!;
      f.focus();
      f.setSelectionRange(f.value.length, f.value.length);
    }
  });
  el.addEventListener('change', (e) => {
    const t = e.target as HTMLInputElement;
    if (t.dataset.pempty) {
      showEmpty = t.checked;
      renderParts();
    }
  });
  el.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-pact]');
    if (!b) return;
    const act = b.dataset.pact;
    const base = safeFileName(store.project.name);
    const lookup = (id: string) => store.symbol(id);
    if (act === 'csv') download(`${base} BOM.csv`, bomDeviceCsv(store.project, lookup), 'text/csv');
    if (act === 'sumcsv') download(`${base} BOM summary.csv`, bomSummaryCsv(store.project, lookup), 'text/csv');
    if (act === 'show') goToSymbol(b.dataset.sheet!, b.dataset.item!);
    const tag = b.dataset.tag;
    if (act === 'add' && tag) {
      const parts = getParts(store.project, tag);
      const prev = parts[parts.length - 1];
      highlight = tag;
      editing = { tag, idx: parts.length, field: prev ? 'partNo' : 'manufacturer' };
      if (prev) store.change((p) => setParts(p, tag, [...parts.map((x) => ({ ...x })), { manufacturer: prev.manufacturer, partNo: '', qty: 1 }]));
      else renderParts();
    }
    if (act === 'del' && tag) {
      const idx = Number(b.dataset.idx);
      const parts = getParts(store.project, tag);
      const pt = parts[idx];
      if (pt && confirm(`Remove ${pt.manufacturer} ${pt.partNo} from ${tag}?`)) store.change((p) => setParts(p, tag, parts.filter((_, i) => i !== idx)));
    }
  });
}
