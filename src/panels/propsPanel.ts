// Right-hand properties panel: edits the selection, or the sheet when nothing is selected.
import { editor } from '../editor';
import { PAPER, type Item, type Project, type Sheet } from '../model';
import { esc } from '../render';
import { store } from '../store';

export const CABLE_SIZES = ['1.5 mm²', '2.5 mm²', '4 mm²', '6 mm²', '10 mm²', '16 mm²', '25 mm²', '35 mm²', '50 mm²', '70 mm²', '95 mm²', '120 mm²', '185 mm²', '240 mm²', '3x1.5 mm²', '3x2.5 mm²', '4x2.5 mm²', '5x2.5 mm²', '4x4 mm²', '4x16 mm²', '7x1.5 mm²', '12x1.5 mm²', '2x0.75 mm²'];
export const CABLE_TYPES = ['NYY-J', 'NYM-J', 'H07RN-F', 'H05VV-F', 'XLPE/SWA/PVC', 'PVC/SWA/PVC', 'TPS', 'Screened control', 'LiYCY', 'Ölflex Classic 110', 'Fibre'];

type Field =
  | { name: string; label: string; type: 'text' | 'number' | 'textarea'; value: string | number; list?: string; step?: number }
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
    input = `<input type="${f.type}" id="${id}" name="${f.name}" value="${esc(String(f.value))}" ${f.list ? `list="${f.list}"` : ''} ${f.step ? `step="${f.step}"` : ''}/>`;
  }
  return `<div class="field"><label for="${id}">${esc(f.label)}</label>${input}</div>`;
}

const COLORS: [string, string][] = [['', 'Default'], ['#111111', 'Black'], ['#0a2a8a', 'Blue'], ['#c92a2a', 'Red'], ['#2b8a3e', 'Green'], ['#e67700', 'Orange'], ['#7048e8', 'Violet'], ['#868e96', 'Grey']];

function itemFields(it: Item): { title: string; fields: Field[] } {
  switch (it.kind) {
    case 'symbol': {
      const def = store.symbol(it.symbolId);
      return {
        title: def?.name ?? it.symbolId,
        fields: [
          { name: 'tag', label: 'Device tag', type: 'text', value: it.tag ?? '' },
          { name: 'label', label: 'Function text', type: 'textarea', value: it.label ?? '' },
          { name: 'rot', label: 'Rotation', type: 'select', value: String(it.rot), options: [['0', '0°'], ['90', '90°'], ['180', '180°'], ['270', '270°']] },
          { name: 'mirror', label: 'Mirrored', type: 'checkbox', value: !!it.mirror },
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
      return { title: 'Wire', fields: [{ name: 'color', label: 'Colour', type: 'select', value: it.color ?? '', options: COLORS }] };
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
    case 'rect':
    case 'line':
    case 'polyline': {
      const fields: Field[] = [
        { name: 'sw', label: 'Line width', type: 'select', value: String(it.sw ?? 0.35), options: [['0.18', '0.18 mm'], ['0.25', '0.25 mm'], ['0.35', '0.35 mm'], ['0.5', '0.5 mm'], ['0.7', '0.7 mm'], ['1', '1.0 mm']] },
        { name: 'color', label: 'Colour', type: 'select', value: it.color ?? '', options: COLORS },
        { name: 'dash', label: 'Dashed', type: 'checkbox', value: !!it.dash },
      ];
      if (it.kind === 'circle') fields.push({ name: 'r', label: 'Radius (mm)', type: 'number', value: it.r, step: 1.25 });
      if (it.kind === 'rect') fields.push({ name: 'w', label: 'Width (mm)', type: 'number', value: it.w, step: 5 }, { name: 'h', label: 'Height (mm)', type: 'number', value: it.h, step: 5 });
      return { title: it.kind[0].toUpperCase() + it.kind.slice(1), fields };
    }
  }
}

function sheetFields(s: Sheet, p: Project): Field[] {
  return [
    { name: 'project.name', label: 'Project', type: 'text', value: p.name },
    { name: 'project.company', label: 'Company', type: 'text', value: p.company ?? '' },
    { name: 'sheet.name', label: 'Sheet tab', type: 'text', value: s.name },
    { name: 'sheet.paper', label: 'Paper', type: 'select', value: s.paper, options: Object.keys(PAPER).map((k) => [k, k]) },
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

const datalists = `<datalist id="dl-sizes">${CABLE_SIZES.map((s) => `<option value="${esc(s)}">`).join('')}</datalist><datalist id="dl-types">${CABLE_TYPES.map((s) => `<option value="${esc(s)}">`).join('')}</datalist>`;

const shortcuts = `<h4>Shortcuts</h4><p class="hint">
<kbd>S</kbd> select · <kbd>W</kbd> wire · <kbd>L</kbd> line · <kbd>P</kbd> polyline · <kbd>B</kbd> rectangle · <kbd>C</kbd> circle · <kbd>T</kbd> text · <kbd>K</kbd> cable tag<br/>
<kbd>R</kbd> rotate · <kbd>M</kbd> mirror · <kbd>Del</kbd> delete · arrows nudge<br/>
<kbd>Ctrl</kbd>+<kbd>C</kbd>/<kbd>V</kbd>/<kbd>D</kbd> copy/paste/duplicate · <kbd>Ctrl</kbd>+<kbd>A</kbd> select all<br/>
<kbd>Ctrl</kbd>+<kbd>Z</kbd>/<kbd>Y</kbd> undo/redo · <kbd>F</kbd> fit sheet · wheel zoom · middle-drag or <kbd>Space</kbd>+drag pan</p>`;

export function renderProps(): void {
  const el = document.getElementById('props')!;
  // don't rebuild while the user is typing in the panel
  if (el.contains(document.activeElement) && (document.activeElement as HTMLElement).tagName !== 'BUTTON' && el.dataset.sel === [...store.selection].join(',')) return;
  el.dataset.sel = [...store.selection].join(',');
  const sel = [...store.selection].map((id) => store.item(id)).filter((i): i is Item => !!i);
  const tool = `<p class="hint">${esc(editor.hint())}</p>`;
  if (sel.length === 0) {
    el.innerHTML = `<h3>Sheet &amp; title block</h3>${sheetFields(store.sheet, store.project).map(fieldHtml).join('')}
      <div class="btnrow"><button data-act="dupSheet">Duplicate sheet</button><button data-act="fit">Fit to window</button></div>
      <h4>Current tool</h4>${tool}${shortcuts}`;
  } else if (sel.length === 1) {
    const { title, fields } = itemFields(sel[0]);
    el.innerHTML = `<h3>${esc(title)}</h3>${fields.map(fieldHtml).join('')}${datalists}
      <div class="btnrow">${sel[0].kind === 'symbol' ? '<button data-act="rotate">Rotate</button><button data-act="mirror">Mirror</button>' : ''}<button data-act="dup">Duplicate</button><button data-act="delete" class="danger">Delete</button></div>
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
    const numeric = ['x', 'y', 'size', 'r', 'w', 'h', 'labelDx', 'labelDy', 'sw'];
    if (name === 'mirror' || name === 'dash') rec[name] = checked || undefined;
    else if (name === 'rot') rec.rot = Number(raw);
    else if (name === 'size' && it.kind === 'cable') rec.size = raw;
    else if (numeric.includes(name)) {
      const v = Number(raw);
      if (Number.isFinite(v)) rec[name] = v;
    } else if (name === 'color') rec.color = raw || undefined;
    else rec[name] = raw;
  });
}

export function mountProps(): void {
  const el = document.getElementById('props')!;
  el.addEventListener('change', (e) => {
    const t = e.target as HTMLInputElement;
    if (!t.name) return;
    applyField(t.name, t.value, t.checked);
    t.blur();
    renderProps();
  });
  el.addEventListener('keydown', (e) => {
    const t = e.target as HTMLElement;
    if (e.key === 'Enter' && t.tagName === 'INPUT') (t as HTMLInputElement).blur();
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
    if (act === 'fit') editor.fit();
  });
  store.subscribe(renderProps);
  editor.toolListeners.push(renderProps);
  renderProps();
}
