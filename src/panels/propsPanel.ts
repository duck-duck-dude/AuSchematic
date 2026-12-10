// Right-hand properties panel: edits the selection, or the sheet when nothing is selected.
import { editor } from '../editor';
import { type Item, type JumpItem, type Part, type Project, type Sheet, type SymbolItem } from '../model';
import { jumpPartners, jumpWhere } from '../jumps';
import { deviceMembers, getParts, locationOfSymbol, renameDevice, retagSymbol, setParts } from '../devices';
import { pinLabel, wireLabelLines } from '../render';
import { cableSizes, cableTypes, formatWireSize, paperOptions, standards, wireColours, wireSizes } from '../standards';
import { keysFor, onSettingsChange } from '../settings';
import { openTextOptions } from './textOptions';
import { esc } from '../render';
import { store } from '../store';


type Field =
  | { name: string; label: string; type: 'text' | 'number' | 'textarea'; value: string | number; list?: string; step?: number; placeholder?: string; title?: string }
  | { name: string; label: string; type: 'select'; value: string; options: [string, string][] }
  | { name: string; label: string; type: 'checkbox'; value: boolean };

function fieldHtml(f: Field): string {
  const id = `pf-${f.name}`;
  let input: string;
  if (f.type === 'select') {
    input = `<select id="${id}" name="${f.name}">${f.options.map(([v, l]) => `<option value="${esc(v)}" ${v === f.value ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  } else if (f.type === 'checkbox') {
    input = `<input type="checkbox" id="${id}" name="${f.name}" ${f.value ? 'checked' : ''}/>`;
  } else if (f.type === 'textarea') {
    input = `<textarea id="${id}" name="${f.name}">${esc(String(f.value))}</textarea>`;
  } else {
    input = `<input type="${f.type}" id="${id}" name="${f.name}" value="${esc(String(f.value))}" ${f.list ? `list="${f.list}"` : ''} ${f.step ? `step="${f.step}"` : ''}${f.placeholder ? ` placeholder="${esc(f.placeholder)}"` : ''}${f.title ? ` title="${esc(f.title)}"` : ''}/>`;
  }
  return `<div class="field"><label for="${id}">${esc(f.label)}</label>${input}</div>`;
}

const LINE_WIDTHS: [string, string][] = [['0.18', '0.18 mm'], ['0.25', '0.25 mm'], ['0.35', '0.35 mm'], ['0.5', '0.5 mm'], ['0.7', '0.7 mm'], ['1', '1.0 mm']];
const COLORS: [string, string][] = [['', 'Default'], ['#111111', 'Black'], ['#0a2a8a', 'Blue'], ['#c92a2a', 'Red'], ['#2b8a3e', 'Green'], ['#e67700', 'Orange'], ['#7048e8', 'Violet'], ['#868e96', 'Grey']];

function itemFields(it: Item): { title: string; fields: Field[] } {
  switch (it.kind) {
    case 'jump':
      return {
        title: 'Jump point',
        fields: [
          { name: 'name', label: 'Name', type: 'text', value: it.name, placeholder: 'e.g. A', title: 'Jump points with the same name are joined' },
          { name: 'rot', label: 'Direction', type: 'select', value: String(it.rot ?? 0), options: [['0', 'Right →'], ['90', 'Up ↑'], ['180', 'Left ←'], ['270', 'Down ↓']] },
          { name: 'color', label: 'Colour', type: 'select', value: it.color ?? '', options: COLORS },
        ],
      };
    case 'location':
      return {
        title: 'Location box',
        fields: [
          { name: 'loc', label: 'Location', type: 'text', value: it.loc },
          { name: 'description', label: 'Description', type: 'text', value: it.description ?? '' },
          { name: 'x', label: 'X (mm)', type: 'number', value: it.x, step: 5 },
          { name: 'y', label: 'Y (mm)', type: 'number', value: it.y, step: 5 },
          { name: 'w', label: 'Width (mm)', type: 'number', value: it.w, step: 5 },
          { name: 'h', label: 'Height (mm)', type: 'number', value: it.h, step: 5 },
          { name: 'color', label: 'Colour', type: 'select', value: it.color ?? '', options: COLORS },
        ],
      };
    case 'symbol': {
      const def = store.symbol(it.symbolId);
      return {
        title: def?.name ?? it.symbolId,
        fields: [
          { name: 'tag', label: 'Device tag', type: 'text', value: it.tag ?? '' },
          { name: 'label', label: 'Function text', type: 'textarea', value: it.label ?? '' },
          ...(def?.rating !== undefined || it.rating !== undefined
            ? [{ name: 'rating', label: 'Rating', type: 'text', value: it.rating ?? def?.ratingDefault ?? '', placeholder: def?.rating || 'e.g. 16 A', title: `${def?.rating ?? 'Rating'}. Shown as a line under the device tag${def?.ratingDefault ? `; the symbol's default is ${def.ratingDefault}` : ''}. Clear it to show nothing.` } as Field]
            : []),
          { name: 'rot', label: 'Rotation', type: 'select', value: String(it.rot), options: [['0', '0°'], ['90', '90°'], ['180', '180°'], ['270', '270°']] },
          { name: 'mirror', label: 'Mirrored', type: 'checkbox', value: !!it.mirror },
          { name: 'showPins', label: 'Show conn. labels', type: 'checkbox', value: !it.hidePins },
          { name: 'x', label: 'X (mm)', type: 'number', value: it.x, step: 5 },
          { name: 'y', label: 'Y (mm)', type: 'number', value: it.y, step: 5 },
        ],
      };
    }
    case 'cable':
      return {
        title: 'Cable tag',
        fields: [
          { name: 'cableNo', label: 'Cable no.', type: 'text', value: it.cableNo },
          { name: 'size', label: 'Cable size', type: 'text', value: it.size, list: 'dl-sizes' },
          { name: 'type', label: 'Type (optional)', type: 'text', value: it.type ?? '', list: 'dl-types' },
          { name: 'labelDx', label: 'Label offset X', type: 'number', value: it.labelDx ?? 1.5, step: 0.5 },
          { name: 'labelDy', label: 'Label offset Y', type: 'number', value: it.labelDy ?? -1, step: 0.5 },
        ],
      };
    case 'wire':
      return {
        title: 'Wire',
        fields: [
          { name: 'color', label: 'Colour', type: 'select', value: it.color ?? '', options: COLORS },
          { name: 'sw', label: 'Line width', type: 'select', value: String(it.sw ?? 0.35), options: LINE_WIDTHS },
          { name: 'dash', label: 'Dashed', type: 'checkbox', value: !!it.dash },
          { name: 'wireNo', label: 'Wire no.', type: 'text', value: it.wireNo ?? '', placeholder: 'e.g. 245', title: 'Shown on the wire label, above the size' },
          { name: 'wireSize', label: 'Size', type: 'text', value: it.wireSize ?? '', list: 'dl-wsizes', placeholder: standards(store.project).sizes === 'awg' ? 'e.g. 14 (shown as #14 AWG)' : 'e.g. 2.5 (shown as 2.5 mm²)', title: 'Conductor size. A plain number takes the unit from File > Standards' },
          { name: 'wireColor', label: 'Colour code', type: 'text', value: it.wireColor ?? '', list: 'dl-wcolours', placeholder: standards(store.project).colours === 'us' ? 'e.g. BK' : 'e.g. BN', title: 'Conductor colour code; the list follows File > Standards' },
          ...(wireLabelLines(it, standards(store.project).sizes).length
            ? ([
                { name: 'labelSize', label: 'Label height', type: 'number', value: it.labelSize ?? 2.5, step: 0.5, title: 'Text height of the wire label in mm' },
                { name: 'labelColor', label: 'Label colour', type: 'select', value: it.labelColor ?? '', options: [['', 'Red (default)'], ...COLORS.slice(1)] },
                { name: 'labelRot', label: 'Label angle', type: 'select', value: String(it.labelRot ?? 0), options: [['0', '0°'], ['90', '90°'], ['180', '180°'], ['270', '270°'], ['45', '45°'], ['315', '−45°']] },
              ] as Field[])
            : []),
        ],
      };
    case 'text':
      return {
        title: 'Text',
        fields: [
          { name: 'text', label: 'Text', type: 'textarea', value: it.text },
          { name: 'size', label: 'Height (mm)', type: 'number', value: it.size ?? 3.5, step: 0.5 },
          { name: 'color', label: 'Colour', type: 'select', value: it.color ?? '', options: COLORS },
        ],
      };
    case 'circle':
    case 'arc':
    case 'rect':
    case 'line':
    case 'polyline': {
      const fields: Field[] = [
        { name: 'sw', label: 'Line width', type: 'select', value: String(it.sw ?? 0.35), options: LINE_WIDTHS },
        { name: 'color', label: 'Colour', type: 'select', value: it.color ?? '', options: COLORS },
        { name: 'dash', label: 'Dashed', type: 'checkbox', value: !!it.dash },
      ];
      if (it.kind === 'circle') fields.push({ name: 'r', label: 'Radius (mm)', type: 'number', value: it.r, step: 1.25 });
      if (it.kind === 'arc')
        fields.push(
          { name: 'r', label: 'Radius (mm)', type: 'number', value: it.r, step: 1.25 },
          { name: 'a1', label: 'Start angle (°)', type: 'number', value: it.a1, step: 15, title: '0° points right; angles run counter-clockwise' },
          { name: 'a2', label: 'End angle (°)', type: 'number', value: it.a2, step: 15, title: 'The arc runs counter-clockwise from the start angle to the end angle' },
        );
      if (it.kind === 'rect') fields.push({ name: 'w', label: 'Width (mm)', type: 'number', value: it.w, step: 5 }, { name: 'h', label: 'Height (mm)', type: 'number', value: it.h, step: 5 });
      return { title: it.kind === 'arc' ? 'Arc' : it.kind[0].toUpperCase() + it.kind.slice(1), fields };
    }
  }
}

function sheetFields(s: Sheet, p: Project): Field[] {
  return [
    { name: 'project.name', label: 'Project', type: 'text', value: p.name },
    { name: 'project.company', label: 'Company', type: 'text', value: p.company ?? '' },
    { name: 'sheet.name', label: 'Page name', type: 'text', value: s.name },
    { name: 'sheet.paper', label: 'Paper', type: 'select', value: s.paper, options: paperOptions(p, s.paper).map((k) => [k, k]) },
    { name: 'sheet.portrait', label: 'Portrait', type: 'checkbox', value: !!s.portrait },
    { name: 'sheet.border', label: 'Border', type: 'checkbox', value: s.border },
    { name: 'tb.title', label: 'Title', type: 'text', value: s.titleBlock.title },
    { name: 'tb.drawingNo', label: 'Drawing no.', type: 'text', value: s.titleBlock.drawingNo },
    { name: 'tb.revision', label: 'Revision', type: 'text', value: s.titleBlock.revision },
    { name: 'tb.drawnBy', label: 'Drawn by', type: 'text', value: s.titleBlock.drawnBy },
    { name: 'tb.checkedBy', label: 'Checked by', type: 'text', value: s.titleBlock.checkedBy },
    { name: 'tb.date', label: 'Date', type: 'text', value: s.titleBlock.date },
  ];
}

/** Suggestion lists; they follow File > Standards. */
function datalists(): string {
  const p = store.project;
  const opts = (xs: string[]) => xs.map((s) => `<option value="${esc(s)}">`).join('');
  return `<datalist id="dl-sizes">${opts(cableSizes(p))}</datalist><datalist id="dl-types">${opts(cableTypes(p))}</datalist><datalist id="dl-wsizes">${wireSizes(p)
    .map((v) => `<option value="${esc(v)}">${esc(formatWireSize(v, standards(p).sizes))}</option>`)
    .join('')}</datalist><datalist id="dl-wcolours">${wireColours(p)
    .map(([c, m]) => `<option value="${esc(c)}">${esc(m)}</option>`)
    .join('')}</datalist>`;
}

function shortcutsHtml(): string {
  const k = (id: string) => keysFor(id);
  const kb = (id: string, label: string) => (k(id) ? `${k(id).split('+').map((x) => `<kbd>${esc(x)}</kbd>`).join('+')} ${label}` : '');
  const list = [
    ...['select', 'wire', 'line', 'polyline', 'rect', 'circle', 'arc', 'text', 'cable', 'jump', 'location'].map((t) => kb(`tool.${t}`, t === 'rect' ? 'rectangle' : t === 'cable' ? 'cable tag' : t === 'location' ? 'location box' : t === 'jump' ? 'jump point' : t)),
    kb('rotate', 'rotate'), kb('mirror', 'mirror'), kb('delete', 'delete'), kb('textOptions', 'edit text'), kb('selectAll', 'select all'),
    kb('copy', 'copy'), kb('paste', 'paste'), kb('duplicate', 'duplicate'), kb('undo', 'undo'), kb('redo', 'redo'), kb('fit', 'fit sheet'),
  ].filter(Boolean);
  return `<h4>Shortcuts</h4><p class="hint">${list.join(' · ')}<br/>arrows nudge · wheel zoom · middle-drag or <kbd>Space</kbd>+drag pan<br/>Change them under <b>⚙ Settings</b>.</p>`;
}

/** The other jump points with this name; click one to show it. */
function jumpExtrasHtml(it: JumpItem): string {
  const others = jumpPartners(store.project, it);
  const list = others
    .map((r) => `<li class="go" data-goto-sheet="${r.sheetId}" data-goto-item="${r.item.id}" title="Show it">${esc(r.item.name || '?')} <small>(${esc(jumpWhere(r))}, ${esc(r.sheetName)})</small> <button data-goto-sheet="${r.sheetId}" data-goto-item="${r.item.id}">Show</button></li>`)
    .join('');
  return `<h4>Same name (${others.length})</h4>${others.length ? `<ul class="members">${list}</ul>` : '<p class="hint">No other jump point has this name yet. Place another one with the same name (on this sheet or another) to join them.</p>'}
    <p class="hint">Clicking a jump point on the sheet goes to the next one with its name. Shift+click selects it without jumping.</p>`;
}

function membersHtml(it: SymbolItem): string {
  const where = new Map<string, string>();
  store.project.sheets.forEach((s, i) => s.items.forEach((x) => where.set(x.id, `${i + 1}. ${s.name}`)));
  const sheetOf = (id: string) => store.project.sheets.find((s) => s.items.some((x) => x.id === id))?.id ?? '';
  return deviceMembers(store.project, it.tag)
    .map((m) => {
      const name = store.symbol(m.symbolId)?.name ?? m.symbolId;
      const me = m.id === it.id;
      return `<li${me ? '' : ` class="go" data-goto-sheet="${sheetOf(m.id)}" data-goto-item="${m.id}" title="Show it"`}>${esc(name)} <small>(${esc(where.get(m.id) ?? '')})</small>${me ? ' <small>← this one</small>' : ''}</li>`;
    })
    .join('');
}

/** Device membership, parts (BOM) and connection point labels for one symbol. */
function symbolExtrasHtml(it: SymbolItem): string {
  const def = store.symbol(it.symbolId);
  let html = '';
  if (def && !def.junction) {
    const box = locationOfSymbol(store.sheet, it);
    html += `<div class="field"><label>Location</label><span class="locval">${box ? `<b>${esc(box.loc)}</b>${box.description ? ` <small>${esc(box.description)}</small>` : ''}` : '<span class="hint">none (not inside a location box)</span>'}</span></div>`;
  }
  if (def && !def.junction) {
    if (it.tag) {
      const members = deviceMembers(store.project, it.tag);
      const parts = getParts(store.project, it.tag);
      html += `<h4>Device ${esc(it.tag)}</h4>
        <p class="hint" style="margin:0">${members.length} symbol${members.length === 1 ? '' : 's'} in this device${members.length === 1 ? '. Right-click several symbols and choose <b>Group into one device</b> to add more.' : ':'}</p>
        ${members.length > 1 ? `<ul class="members">${membersHtml(it)}</ul>` : ''}
        <div class="btnrow"><button data-act="renameDevice" title="Change the tag of every symbol in this device">Rename device…</button>${members.length > 1 ? '<button data-act="ungroup" title="Give this symbol its own tag">Remove from device</button>' : ''}</div>
        <h4>Parts (BOM)</h4>
        ${parts.length ? `<ul class="members">${parts.map((p) => `<li>${p.qty > 1 ? `${p.qty} × ` : ''}${esc([p.manufacturer, p.partNo].filter(Boolean).join(' ') || '(blank part)')}${p.description ? ` <small>${esc(p.description)}</small>` : ''}</li>`).join('')}</ul>` : '<p class="hint" style="margin:0 0 6px">No parts yet.</p>'}
        <div class="btnrow"><button data-act="openParts" title="Edit manufacturers and part numbers in the Parts tab">Edit in Parts tab</button></div>`;
    } else {
      html += `<h4>Parts (BOM)</h4><p class="hint">Give this symbol a device tag to add manufacturer and part numbers.</p>`;
    }
  }
  if (def && def.conns.length) {
    html += `<h4>Connection points</h4><div class="pins">${def.conns
      .map((c, i) => `<span>${i + 1}</span><input data-pin="${i}" value="${esc(it.pinLabels?.[String(i)] ?? '')}" placeholder="${esc(c.name ?? (def.junction ? '' : 'label'))}" title="Label shown at this connection point${c.name ? ` (symbol default: ${esc(c.name)})` : ''}"/>`)
      .join('')}</div><p class="hint" style="margin-top:0">Shown on the sheet: ${esc(def.conns.map((_, i) => pinLabel(it, def, i) || '–').join(', '))}</p>`;
  }
  return html;
}

/** True while a field edit is applied, so the panel isn't rebuilt under the user's cursor. */
let holdRender = false;

export function renderProps(): void {
  if (holdRender) return;
  const el = document.getElementById('props')!;
  // don't rebuild while the user is typing in the panel
  if (el.contains(document.activeElement) && (document.activeElement as HTMLElement).tagName !== 'BUTTON' && el.dataset.sel === [...store.selection].join(',')) return;
  el.dataset.sel = [...store.selection].join(',');
  const sel = [...store.selection].map((id) => store.item(id)).filter((i): i is Item => !!i);
  const tool = `<p class="hint">${esc(editor.hint())}</p>`;
  if (sel.length === 0) {
    const kind = store.sheet.kind;
    const pageNote = kind && kind !== 'schematic' ? `<p class="hint">This is a generated ${kind === 'title' ? 'title page' : kind === 'bom' ? 'BOM page' : 'cable list page'}: its content comes from the project. Set the page order and options under <b>Project &amp; reports</b>. You can still draw on it.</p>` : '';
    el.innerHTML = `<h3>${kind && kind !== 'schematic' ? 'Page' : 'Sheet'} &amp; title block</h3>${pageNote}${sheetFields(store.sheet, store.project).map(fieldHtml).join('')}
      <div class="btnrow"><button data-act="dupSheet">Duplicate sheet</button><button data-act="fit">Fit to window</button></div>
      <h4>Current tool</h4>${tool}${shortcutsHtml()}`;
  } else if (sel.length === 1) {
    const { title, fields } = itemFields(sel[0]);
    el.innerHTML = `<h3>${esc(title)}</h3>${fields.map(fieldHtml).join('')}${datalists()}
      <div class="btnrow">${sel[0].kind === 'symbol' ? '<button data-act="rotate">Rotate</button><button data-act="mirror">Mirror</button>' : ''}${['symbol', 'text', 'cable'].includes(sel[0].kind) ? `<button data-act="textOpts" title="Edit, move and align the text${keysFor('textOptions') ? ` (${keysFor('textOptions')})` : ''}">Text options…</button>` : ''}<button data-act="dup">Duplicate</button><button data-act="delete" class="danger">Delete</button></div>
      ${sel[0].kind === 'symbol' ? symbolExtrasHtml(sel[0]) : ''}${sel[0].kind === 'jump' ? jumpExtrasHtml(sel[0]) : ''}
      <p class="hint">Enter applies a field; Shift+Enter starts a new line in multi-line fields.</p>
      <h4>Current tool</h4>${tool}`;
  } else {
    const kinds = new Map<string, number>();
    sel.forEach((i) => kinds.set(i.kind, (kinds.get(i.kind) ?? 0) + 1));
    el.innerHTML = `<h3>${sel.length} items selected</h3><p class="hint">${[...kinds].map(([k, n]) => `${n} × ${k}`).join(', ')}</p>
      <div class="btnrow"><button data-act="rotate">Rotate symbols</button><button data-act="dup">Duplicate</button><button data-act="delete" class="danger">Delete</button></div>
      <h4>Current tool</h4>${tool}`;
  }
}

function applyField(name: string, raw: string, checked: boolean): void {
  const sel = [...store.selection];
  if (sel.length === 0) {
    store.change((p) => {
      const s = p.sheets.find((x) => x.id === store.sheetId)!;
      const [scope, key] = name.split('.');
      if (scope === 'project') (p as unknown as Record<string, string>)[key] = raw;
      else if (scope === 'tb') (s.titleBlock as unknown as Record<string, string>)[key] = raw;
      else if (key === 'portrait' || key === 'border') (s as unknown as Record<string, boolean>)[key] = checked;
      else (s as unknown as Record<string, string>)[key] = raw;
    });
    if (name === 'sheet.paper' || name === 'sheet.portrait') editor.fit();
    return;
  }
  const it = store.item(sel[0]);
  if (!it) return;
  store.change(() => {
    const rec = it as unknown as Record<string, unknown>;
    const numeric = ['x', 'y', 'size', 'r', 'w', 'h', 'labelDx', 'labelDy', 'sw', 'a1', 'a2', 'labelSize', 'labelRot'];
    if (name === 'tag' && it.kind === 'symbol') retagSymbol(store.project, it, raw.trim());
    else if (name === 'loc' && it.kind === 'location') it.loc = raw.trim() && !raw.trim().startsWith('+') ? `+${raw.trim()}` : raw.trim();
    else if (name === 'description' && it.kind === 'location') it.description = raw.trim() || undefined;
    else if (name === 'showPins') rec.hidePins = checked ? undefined : true;
    else if (name === 'mirror' || name === 'dash') rec[name] = checked || undefined;
    else if (name === 'rot') rec.rot = Number(raw);
    else if (name === 'rating' && it.kind === 'symbol') {
      // keep following the symbol's default until the user types something else
      const def = store.symbol(it.symbolId);
      const v = raw.trim();
      it.rating = v === (def?.ratingDefault ?? '') ? undefined : v;
    } else if ((name === 'a1' || name === 'a2') && it.kind === 'arc') {
      const v = Number(raw);
      if (Number.isFinite(v)) it[name] = ((v % 360) + 360) % 360;
    }
    else if (name === 'size' && it.kind === 'cable') rec.size = raw;
    else if (numeric.includes(name)) {
      const v = Number(raw);
      if (Number.isFinite(v)) rec[name] = v;
    } else if (name === 'color' || name === 'labelColor') rec[name] = raw || undefined;
    else if ((name === 'wireNo' || name === 'wireSize' || name === 'wireColor') && it.kind === 'wire') it[name] = raw.trim() || undefined;
    else rec[name] = raw;
  });
}

let openParts: (tag: string) => void = () => {};
/** Set by main: switch to the Parts tab with a device highlighted. */
export function setPartsOpener(f: (tag: string) => void): void {
  openParts = f;
}

function selectedSymbol(): SymbolItem | undefined {
  const sel = [...store.selection];
  const it = sel.length === 1 ? store.item(sel[0]) : undefined;
  return it?.kind === 'symbol' ? it : undefined;
}

/** Part rows and connection point labels. */
function applyExtra(t: HTMLInputElement): void {
  const it = selectedSymbol();
  if (!it) return;
  if (t.dataset.pin !== undefined) {
    const key = t.dataset.pin;
    const v = t.value.trim();
    store.change(() => {
      const labels = { ...(it.pinLabels ?? {}) };
      if (v) labels[key] = v;
      else delete labels[key];
      it.pinLabels = Object.keys(labels).length ? labels : undefined;
    });
    return;
  }
  const idx = Number(t.closest<HTMLElement>('[data-part]')?.dataset.part);
  const tag = it.tag;
  if (!tag || !Number.isInteger(idx)) return;
  const field = t.dataset.pf as keyof Part;
  store.change((p) => {
    const parts = getParts(p, tag).map((x) => ({ ...x }));
    const part = parts[idx];
    if (!part) return;
    if (field === 'qty') part.qty = Math.max(1, Math.round(Number(t.value)) || 1);
    else if (field === 'description') part.description = t.value.trim() || undefined;
    else part[field] = t.value.trim();
    setParts(p, tag, parts);
  });
}

function partAction(act: string, target: HTMLElement): void {
  const it = selectedSymbol();
  const tag = it?.tag;
  if (!it || !tag) return;
  if (act === 'renameDevice') {
    const next = prompt(`New tag for device ${tag} (all ${deviceMembers(store.project, tag).length} symbols):`, tag)?.trim();
    if (!next || next === tag) return;
    if (deviceMembers(store.project, next).length && !confirm(`${next} already exists. Merge ${tag} into it?`)) return;
    store.change((p) => renameDevice(p, tag, next));
    return;
  }
  const idx = Number(target.closest<HTMLElement>('[data-part]')?.dataset.part);
  store.change((p) => {
    const parts = getParts(p, tag).map((x) => ({ ...x }));
    if (act === 'partAdd') {
      const prev = parts[parts.length - 1];
      parts.push({ manufacturer: prev?.manufacturer ?? '', partNo: '', qty: 1 });
    } else if (act === 'partDel') parts.splice(idx, 1);
    else if (act === 'partUp' && idx > 0) [parts[idx - 1], parts[idx]] = [parts[idx], parts[idx - 1]];
    else if (act === 'partDown' && idx < parts.length - 1) [parts[idx + 1], parts[idx]] = [parts[idx], parts[idx + 1]];
    setParts(p, tag, parts);
  });
  if (act === 'partAdd') {
    requestAnimationFrame(() => {
      const rows = document.querySelectorAll<HTMLInputElement>('#props .part input[data-pf="partNo"]');
      const last = rows[rows.length - 1];
      const mfr = last?.parentElement?.querySelector<HTMLInputElement>('input[data-pf="manufacturer"]');
      (mfr && !mfr.value ? mfr : last)?.focus();
    });
  }
}

export function mountProps(): void {
  const el = document.getElementById('props')!;
  el.addEventListener('change', (e) => {
    const t = e.target as HTMLInputElement;
    if (!t.dataset.pf && !t.dataset.pin && !t.name) return;
    // Apply without rebuilding the panel: the user may be tabbing to the next
    // field. The panel refreshes once focus leaves it (see focusout below).
    holdRender = true;
    try {
      if (t.dataset.pf || t.dataset.pin) applyExtra(t);
      else applyField(t.name, t.value, t.checked);
    } finally {
      holdRender = false;
    }
    if (t.type === 'checkbox' || t.tagName === 'SELECT') renderProps();
    else setTimeout(() => !el.contains(document.activeElement) && renderProps(), 0);
  });
  el.addEventListener('focusout', (e) => {
    const next = e.relatedTarget as Node | null;
    if (!next || !el.contains(next)) setTimeout(() => !el.contains(document.activeElement) && renderProps(), 0);
  });
  el.addEventListener('keydown', (e) => {
    const t = e.target as HTMLElement;
    // Enter applies the field (and so updates the drawing); Shift+Enter is a new line in multi-line fields.
    if (e.key === 'Enter' && !e.shiftKey && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) {
      e.preventDefault();
      (t as HTMLInputElement).blur();
    }
    if (e.key === 'Escape') t.blur();
    e.stopPropagation();
  });
  el.addEventListener('click', (e) => {
    const act = (e.target as HTMLElement).closest<HTMLElement>('[data-act]')?.dataset.act;
    if (act === 'delete') editor.deleteSelection();
    if (act === 'rotate') editor.rotateSelection();
    if (act === 'mirror') editor.mirrorSelection();
    if (act === 'dup') {
      editor.copy();
      editor.paste();
    }
    if (act === 'dupSheet') store.duplicateSheet(store.sheetId);
    if (act === 'ungroup') editor.ungroupSelection();
    if (act === 'textOpts') openTextOptions(true);
    if (act === 'openParts') {
      const it = selectedSymbol();
      if (it?.tag) openParts(it.tag);
    }
    if (act && act.startsWith('part') || act === 'renameDevice') partAction(act!, e.target as HTMLElement);
    const go = (e.target as HTMLElement).closest<HTMLElement>('[data-goto-item]');
    if (go) {
      store.setSheet(go.dataset.gotoSheet!);
      store.selection = new Set([go.dataset.gotoItem!]);
      store.emit();
    }
    if (act === 'fit') editor.fit();
  });
  store.subscribe(renderProps);
  onSettingsChange(() => {
    el.dataset.sel = '';
    renderProps();
  });
  editor.toolListeners.push(renderProps);
  renderProps();
}
