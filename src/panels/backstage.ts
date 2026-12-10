// File tab: a full-page "backstage" menu, like the File menu in Word or
// Eplan, holding the project commands (new, open, save, print, export).
import { exportBomCmd, exportImageCmd, exportSvgCmd, newProjectCmd, openCmd, printCmd, saveCmd } from '../fileops';
import { clone, sheetSize, uid, type SymbolDef } from '../model';
import { ANSI_PAPER, ISO_PAPER, PAPER_SWAP, PRESETS, standards, type Standards } from '../standards';
import { applyProjectField, exportBomSummaryCsv, exportCablesCsv, exportDevicesCsv, exportSymbolLibrary, projectHtml, revisionAction, revisionsHtml } from './reports';
import { esc } from '../render';
import { keysFor } from '../settings';
import { store } from '../store';
import { openSettings } from './settingsPanel';
import { symbolEditor } from './symbolEditor';
import { symbolThumb } from './libraryPanel';
import { BUILTIN_SYMBOLS, CATEGORY_ORDER } from '../symbols/library';
import { ask } from '../ui';

type Page = 'info' | 'revisions' | 'standards' | 'symbols' | 'new' | 'open' | 'save' | 'print' | 'export';
let page: Page = 'info';
let el: HTMLElement;
let imgFormat: 'png' | 'jpeg' = 'png';
let imgDpi = 150;
/** Include the frame, zones and title block in picture and SVG exports. */
let withBorder = true;

const PAGES: { id: Page; label: string }[] = [
  { id: 'info', label: 'Info' },
  { id: 'revisions', label: 'Revisions' },
  { id: 'standards', label: 'Standards' },
  { id: 'symbols', label: 'Symbols' },
  { id: 'new', label: 'New' },
  { id: 'open', label: 'Open' },
  { id: 'save', label: 'Save' },
  { id: 'print', label: 'Print / PDF' },
  { id: 'export', label: 'Export' },
];

const ICON: Record<string, string> = {
  new: '<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/>',
  open: '<path d="M3 7h6l2 2h10v10H3z"/>',
  save: '<path d="M5 4h11l3 3v13H5z"/><path d="M8 4v5h7V4M8 20v-6h8v6"/>',
  print: '<path d="M7 9V4h10v5M7 17H4v-8h16v8h-3"/><path d="M7 14h10v6H7z"/>',
  svg: '<path d="M4 4h16v16H4z"/><path d="M7 16l4-5 3 3 3-4"/>',
  bom: '<path d="M4 4h16v16H4z"/><path d="M4 9h16M4 14h16M10 4v16"/>',
  img: '<path d="M3 5h18v14H3z"/><circle cx="8.5" cy="10" r="1.8"/><path d="M21 16l-5-5-8 8"/>',
  csv: '<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M9.5 13h7M9.5 16.5h7"/>',
};
const icon = (k: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round">${ICON[k]}</svg>`;
const key = (id: string) => (keysFor(id) ? ` <kbd>${esc(keysFor(id))}</kbd>` : '');

const tile = (act: string, ic: string, title: string, text: string) =>
  `<button class="bs-tile" data-act="${act}">${icon(ic)}<span><b>${title}</b><small>${text}</small></span></button>`;

function content(): string {
  const p = store.project;
  const file = store.fileName || 'not saved to a file yet';
  switch (page) {
    case 'info':
      return `<h2>Info</h2>
        <p class="bs-file">File: <b>${esc(file)}</b>${store.dirty ? ' <span class="bs-dirty">• unsaved changes</span>' : ''}</p>
        ${projectHtml()}
        <p class="hint">Your work is also kept in this browser between sessions, so a reload does not lose it. Use <b>Save</b> to keep a .ausch file you can back up or share.</p>`;
    case 'standards': {
      const st = standards(p);
      const preset = (Object.keys(PRESETS) as (keyof typeof PRESETS)[]).find((k) => JSON.stringify(PRESETS[k].std) === JSON.stringify(st));
      const opt = (key: keyof Standards, v: string, label: string) => `<label class="bs-radio"><input type="radio" name="std-${key}" data-std="${key}" value="${v}" ${st[key] === v ? 'checked' : ''}/> ${label}</label>`;
      const family = st.paper === 'ansi' ? ANSI_PAPER : ISO_PAPER;
      const odd = p.sheets.filter((s) => !family.includes(s.paper)).length;
      return `<h2>Standards</h2>
        <p class="hint">These set which sizes, colour codes and paper sizes the project offers. They are saved with the project. Values you have already typed in are not changed.</p>
        <h3 class="bs-sub">Presets</h3>
        ${(Object.keys(PRESETS) as (keyof typeof PRESETS)[])
          .map((k) => `<button class="bs-tile${preset === k ? ' chosen' : ''}" data-preset="${k}"><span><b>${PRESETS[k].label}${preset === k ? ' ✓' : ''}</b><small>${PRESETS[k].text}</small></span></button>`)
          .join('')}
        <h3 class="bs-sub">Details</h3>
        <div class="panel bs-std">
          <div class="bs-stdrow"><span>Conductor and cable sizes</span>${opt('sizes', 'mm2', 'mm² (IEC 60228)')}${opt('sizes', 'awg', 'AWG / kcmil')}</div>
          <div class="bs-stdrow"><span>Conductor colour codes</span>${opt('colours', 'iec', 'IEC 60445 (BN BK GY / BU / GN-YE)')}${opt('colours', 'us', 'US NEC (BK RD BU / WH / GN)')}</div>
          <div class="bs-stdrow"><span>Paper sizes</span>${opt('paper', 'iso', 'ISO A4 to A1')}${opt('paper', 'ansi', 'ANSI A to D')}</div>
          ${odd ? `<p class="hint">${odd} page${odd === 1 ? ' uses' : 's use'} the other paper family. <button data-std-act="paper">Change ${odd === 1 ? 'it' : 'them'} to the nearest ${st.paper === 'ansi' ? 'ANSI' : 'ISO'} size</button></p>` : ''}
        </div>`;
    }
    case 'revisions':
      return `<h2>Revisions</h2>${revisionsHtml()}`;
    case 'symbols':
      return symbolsHtml();
    case 'new':
      return `<h2>New</h2>${tile('new', 'new', 'Blank project', 'Start a new project with one empty A3 sheet. You are asked first if there are unsaved changes.')}`;
    case 'open':
      return `<h2>Open</h2>${tile('open', 'open', `Browse…${key('open')}`, 'Open a .ausch project file from your computer.')}
        <p class="hint">You can also drop a .ausch file anywhere on the window.</p>`;
    case 'save':
      return `<h2>Save</h2><p>Current file: <b>${esc(file)}</b>${store.dirty ? ' <span class="bs-dirty">• unsaved changes</span>' : ''}</p>
        ${tile('save', 'save', `Save…${key('save')}`, 'Choose the folder and file name, then save the project as a .ausch file.')}`;
    case 'print':
      return `<h2>Print / PDF</h2>${tile('print', 'print', 'Print all pages', `Prints the ${p.sheets.length} page${p.sheets.length === 1 ? '' : 's'} in page order, one per sheet of paper. Pick "Save as PDF" as the printer for a PDF.`)}`;
    case 'export': {
      const { w, h } = sheetSize(store.sheet);
      const px = (mm: number) => Math.round((mm / 25.4) * imgDpi);
      return `<h2>Export</h2>
        <h3 class="bs-sub">Active page: ${esc(store.sheet.name)}</h3>
        <label class="bs-check"><input type="checkbox" data-img="border" ${withBorder ? 'checked' : ''}/> Include border and title block <small>(picture and SVG)</small></label>
        <div class="bs-tile bs-form">${icon('img')}<span><b>Picture (PNG or JPEG)</b><small>The page as an image, on a white background.</small>
          <span class="bs-row">
            <label>Format <select data-img="format"><option value="png" ${imgFormat === 'png' ? 'selected' : ''}>PNG</option><option value="jpeg" ${imgFormat === 'jpeg' ? 'selected' : ''}>JPEG</option></select></label>
            <label>Resolution <select data-img="dpi">${[96, 150, 200, 300].map((d) => `<option value="${d}" ${d === imgDpi ? 'selected' : ''}>${d} dpi</option>`).join('')}</select></label>
            <small class="bs-size">${px(w)} × ${px(h)} px</small>
            <button class="primary" data-act="exportImage">Export picture</button>
          </span></span></div>
        ${tile('exportSvg', 'svg', 'SVG drawing', 'The page as a vector drawing, for other drawing programs or the web.')}
        <h3 class="bs-sub">Reports (CSV, opens in Excel)</h3>
        ${tile('exportBom', 'bom', 'BOM by device', 'One line per part per device: location, tag, manufacturer, part number, quantity.')}
        ${tile('exportBomSum', 'csv', 'BOM summary', 'Each part number once, with the total quantity and the device tags.')}
        ${tile('exportCables', 'csv', 'Cable list', 'Cable number, size and type of every cable tag.')}
        ${tile('exportDevices', 'csv', 'Device list', 'Every device tag with its location, symbol and function text.')}`;
    }
  }
}

/** File > Symbols: the project's custom symbols. */
function symbolsHtml(): string {
  const p = store.project;
  const used = (id: string) => p.sheets.reduce((n, s) => n + s.items.filter((i) => i.kind === 'symbol' && i.symbolId === id).length, 0);
  const open = symbolEditor.def?.id;
  const cats = [...new Set([...CATEGORY_ORDER, ...store.allSymbols().map((s) => s.category)])];
  const rows = p.customSymbols
    .map(
      (s) => `<tr class="${s.id === open ? 'editing' : ''}">
        <td class="th">${symbolThumb(s, 2)}</td>
        <td><input data-sym-name="${s.id}" value="${esc(s.name)}" title="Click to rename"/></td>
        <td><input data-sym-cat="${s.id}" value="${esc(s.category)}" list="dl-symcats" title="Library category"/></td>
        <td>${used(s.id) || '–'}</td>
        <td class="acts"><button class="primary" data-sym-act="edit" data-id="${s.id}">${s.id === open ? 'Go to editor' : 'Edit'}</button><button data-sym-act="dup" data-id="${s.id}" title="Make a copy">Duplicate</button><button class="danger" data-sym-act="del" data-id="${s.id}">Delete</button></td>
      </tr>`,
    )
    .join('');
  return `<h2>Symbols</h2>
    <p class="hint">Custom symbols are saved inside the project file and appear in the schematic library under their category. Editing or creating a symbol opens the symbol creator in its own tab.</p>
    <div class="bs-symtop">
      <button class="primary" data-sym-act="new">New symbol</button>
      <select data-sym="fromBuiltin"><option value="">New from a built-in symbol…</option>${BUILTIN_SYMBOLS.map((s) => `<option value="${s.id}">${esc(s.category)}: ${esc(s.name)}</option>`).join('')}</select>
      <button data-sym-act="import">Import…</button>
      <button data-sym-act="export" ${p.customSymbols.length ? '' : 'disabled'} title="Save the custom symbols as a .auschlib file for other projects">Export library…</button>
    </div>
    ${p.customSymbols.length
      ? `<table class="bs-syms"><thead><tr><th></th><th>Name</th><th>Category</th><th>Used</th><th></th></tr></thead><tbody>${rows}</tbody></table>
        <datalist id="dl-symcats">${cats.map((c) => `<option value="${esc(c)}">`).join('')}</datalist>`
      : '<p class="hint">No custom symbols yet. Click <b>New symbol</b>, start from a built-in one, or import a .auschlib file.</p>'}`;
}

async function symbolAction(act: string, id: string | undefined): Promise<void> {
  const p = store.project;
  const def = id ? p.customSymbols.find((s) => s.id === id) : undefined;
  if (act === 'import') return symbolEditor.importLib();
  if (act === 'export') return exportSymbolLibrary();
  if (act === 'new') {
    closeBackstage();
    await symbolEditor.newSymbol();
    return;
  }
  if (!def) return;
  if (act === 'edit') {
    closeBackstage();
    await symbolEditor.edit(def);
  } else if (act === 'dup') {
    const copy: SymbolDef = { ...clone(def), id: uid('u'), name: `${def.name} (copy)` };
    store.change((pr) => pr.customSymbols.splice(pr.customSymbols.indexOf(def) + 1, 0, copy));
  } else if (act === 'del') {
    const n = p.sheets.reduce((k, s) => k + s.items.filter((i) => i.kind === 'symbol' && i.symbolId === def.id).length, 0);
    const v = await ask(`Delete "${def.name}"?`, n ? `It is used ${n} time${n === 1 ? '' : 's'} in the drawing; those will show as missing symbols. You can undo this.` : 'It is not used in the drawing. You can undo this.', [
      { label: 'Delete', value: 'del', kind: 'danger' },
      { label: 'Cancel', value: '' },
    ]);
    if (v !== 'del') return;
    if (symbolEditor.def?.id === def.id) symbolEditor.savedJson = JSON.stringify(symbolEditor.def);
    store.change((pr) => (pr.customSymbols = pr.customSymbols.filter((s) => s.id !== def.id)));
    symbolEditor.libraryChanged();
  }
}

/** Set while a field edit is applied, so the page isn't rebuilt while the user tabs to the next field. */
let hold = false;
let stale = false;
const isField = (n: Element | null) => !!n && ['INPUT', 'TEXTAREA', 'SELECT'].includes(n.tagName);

export function renderBackstage(): void {
  if (!el || el.hidden) return;
  if (hold || (isField(document.activeElement) && el.contains(document.activeElement) && !(document.activeElement as HTMLElement).dataset.img)) {
    stale = true;
    return;
  }
  stale = false;
  el.innerHTML = `<nav class="bs-nav">
      <button class="bs-back" data-act="close" title="Back to the drawing (Esc)">← Back</button>
      ${PAGES.map((x) => `<button class="bs-item${x.id === page ? ' active' : ''}" data-page="${x.id}">${x.label}</button>`).join('')}
      <span class="bs-sp"></span>
      <button class="bs-item" data-act="settings">Settings</button>
    </nav>
    <div class="bs-body">${content()}</div>`;
}

export function isBackstageOpen(): boolean {
  return !!el && !el.hidden;
}

export function openBackstage(p: Page = 'info'): void {
  page = p;
  el.hidden = false;
  document.getElementById('fileTab')?.classList.add('active');
  renderBackstage();
}

export function closeBackstage(): void {
  if (!el || el.hidden) return;
  el.hidden = true;
  document.getElementById('fileTab')?.classList.remove('active');
}

export function mountBackstage(): void {
  el = document.getElementById('backstage')!;
  const cmds: Record<string, () => void> = {
    close: closeBackstage,
    new: newProjectCmd,
    open: () => void openCmd(),
    save: () => void saveCmd(),
    print: printCmd,
    exportSvg: () => exportSvgCmd(withBorder),
    exportBom: exportBomCmd,
    exportBomSum: exportBomSummaryCsv,
    exportCables: exportCablesCsv,
    exportDevices: exportDevicesCsv,
    libExport: exportSymbolLibrary,
    exportImage: () => void exportImageCmd(imgFormat, imgDpi, withBorder),
    settings: openSettings,
  };
  el.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    const pg = t.closest<HTMLElement>('[data-page]')?.dataset.page as Page | undefined;
    if (pg) {
      page = pg;
      renderBackstage();
      return;
    }
    const preset = t.closest<HTMLElement>('[data-preset]')?.dataset.preset as keyof typeof PRESETS | undefined;
    if (preset) {
      store.change((p) => (p.standards = { ...PRESETS[preset].std }));
      return;
    }
    if (t.closest('[data-std-act="paper"]')) {
      const fam = standards(store.project).paper === 'ansi' ? ANSI_PAPER : ISO_PAPER;
      store.change((p) => p.sheets.forEach((s) => !fam.includes(s.paper) && (s.paper = PAPER_SWAP[s.paper])));
      return;
    }
    const sact = t.closest<HTMLElement>('[data-sym-act]');
    if (sact) {
      void symbolAction(sact.dataset.symAct!, sact.dataset.id);
      return;
    }
    const ract = t.closest<HTMLElement>('[data-rev-act]')?.dataset.revAct;
    if (ract) {
      revisionAction(ract, Number(t.closest<HTMLElement>('[data-rev]')?.dataset.rev));
      return;
    }
    const act = t.closest<HTMLElement>('[data-act]')?.dataset.act;
    if (!act) return;
    // close first: the command runs straight from the click, so file dialogs may open
    closeBackstage();
    cmds[act]?.();
  });
  el.addEventListener('change', (e) => {
    const t = e.target as HTMLSelectElement;
    if (t.dataset.img === 'format') imgFormat = t.value === 'jpeg' ? 'jpeg' : 'png';
    if (t.dataset.img === 'dpi') imgDpi = Number(t.value) || 150;
    if (t.dataset.img === 'border') withBorder = (t as unknown as HTMLInputElement).checked;
    if (t.dataset.img) return renderBackstage();
    if (t.dataset.sym === 'fromBuiltin') {
      const src = BUILTIN_SYMBOLS.find((s) => s.id === t.value);
      t.value = '';
      if (src) {
        closeBackstage();
        void symbolEditor.newSymbol(src);
      }
      return;
    }
    const symName = t.dataset.symName ?? t.dataset.symCat;
    if (symName) {
      const v = t.value.trim();
      const isName = t.dataset.symName !== undefined;
      hold = true;
      try {
        if (v)
          store.change((p) => {
            const s = p.customSymbols.find((x) => x.id === symName);
            if (s) s[isName ? 'name' : 'category'] = v;
          });
        symbolEditor.libraryChanged();
      } finally {
        hold = false;
      }
      setTimeout(() => (stale || !v) && renderBackstage(), 0);
      return;
    }
    const std = t.dataset.std as keyof Standards | undefined;
    if (std) {
      t.blur();
      store.change((p) => (p.standards = { ...standards(p), [std]: t.value }));
      return;
    }
    hold = true;
    try {
      applyProjectField(t as unknown as HTMLInputElement);
    } finally {
      hold = false;
    }
    setTimeout(() => stale && renderBackstage(), 0);
  });
  el.addEventListener('focusout', (e) => {
    const next = e.relatedTarget as Element | null;
    if (!(next && el.contains(next) && isField(next))) setTimeout(() => stale && renderBackstage(), 0);
  });
  el.addEventListener('keydown', (e) => {
    const t = e.target as HTMLElement;
    if (e.key === 'Enter' && !e.shiftKey && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) {
      e.preventDefault();
      t.blur();
    }
  });
  document.getElementById('fileTab')!.addEventListener('click', () => (isBackstageOpen() ? closeBackstage() : openBackstage()));
  store.subscribe(renderBackstage);
}
