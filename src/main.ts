import './styles.css';
import { editor, TOOLS, type Tool } from './editor';
import { exportSvgCmd, newProjectCmd, openCmd, openDroppedFile, printCmd, saveCmd } from './fileops';
import { mountLibrary, renderLibrary } from './panels/libraryPanel';
import { mountProps } from './panels/propsPanel';
import { mountReports, renderReports } from './panels/reports';
import { mountSheetTabs } from './panels/sheetTabs';
import { symbolEditor } from './panels/symbolEditor';
import { esc } from './render';
import { store } from './store';

type View = 'schematic' | 'symbols' | 'project';
let view: View = 'schematic';

function setView(v: View): void {
  view = v;
  document.querySelectorAll<HTMLElement>('#mainTabs [data-view]').forEach((b) => b.classList.toggle('active', b.dataset.view === v));
  document.querySelectorAll<HTMLElement>('main > .view').forEach((s) => s.classList.toggle('active', s.id === `view-${v}`));
  if (v === 'project') renderReports();
  if (v === 'symbols') {
    symbolEditor.render();
    symbolEditor.fit();
  }
  if (v === 'schematic') requestAnimationFrame(() => editor.applyView());
}

function renderToolbar(): void {
  const tb = document.getElementById('toolbar')!;
  tb.innerHTML = TOOLS.map((t) => `<button data-tool="${t.id}" class="${editor.tool === t.id ? 'active' : ''}" title="${esc(t.label)} (${t.key})">${t.icon}${esc(t.label)}</button>`).join('') +
    `<button data-zoom="fit" title="Fit sheet (F)"><svg viewBox="0 0 24 24" fill="none" stroke="#1d2330" stroke-width="1.6"><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/></svg>Fit</button>`;
}

function renderTitle(): void {
  document.getElementById('projName')!.innerHTML = `<b>${esc(store.project.name)}</b>${store.dirty ? ' • unsaved' : ''}`;
  document.title = `${store.dirty ? '• ' : ''}${store.project.name} — AuSchematic`;
}

let libKey = '';
function maybeRefreshLibrary(): void {
  const key = store.project.customSymbols.map((s) => `${s.id}:${s.name}:${s.category}:${s.prims.length}`).join('|') + `#${editor.tool === 'place' ? editor.placing?.symbolId : ''}`;
  if (key !== libKey) {
    libKey = key;
    renderLibrary();
  }
}

function onKey(e: KeyboardEvent): void {
  const target = e.target as HTMLElement;
  if (target.closest('input, textarea, select, [contenteditable]')) return;
  const ctrl = e.ctrlKey || e.metaKey;
  const k = e.key.toLowerCase();

  // global commands
  if (ctrl && k === 's') {
    e.preventDefault();
    if (view === 'symbols' && symbolEditor.def) symbolEditor.save();
    else saveCmd(e.shiftKey);
    return;
  }
  if (ctrl && k === 'o') {
    e.preventDefault();
    openCmd();
    return;
  }
  if (view === 'symbols') {
    if (symbolEditor.onKey(e)) e.preventDefault();
    return;
  }
  if (view !== 'schematic') return;

  if (ctrl) {
    const map: Record<string, () => void> = {
      z: () => (e.shiftKey ? store.redo() : store.undo()),
      y: () => store.redo(),
      c: () => editor.copy(),
      v: () => editor.paste(),
      x: () => {
        editor.copy();
        editor.deleteSelection();
      },
      d: () => {
        editor.copy();
        editor.paste();
      },
      a: () => editor.selectAll(),
    };
    if (map[k]) {
      e.preventDefault();
      map[k]();
    }
    return;
  }
  if (e.key === ' ') {
    editor.spaceDown = true;
    e.preventDefault();
    return;
  }
  const arrows: Record<string, [number, number]> = { arrowleft: [-5, 0], arrowright: [5, 0], arrowup: [0, -5], arrowdown: [0, 5] };
  if (arrows[k]) {
    e.preventDefault();
    editor.nudge(...arrows[k]);
    return;
  }
  if (e.key === 'Escape') return editor.cancel();
  if (e.key === 'Enter') return editor.drawPts.length ? editor.finishPath() : undefined;
  if (e.key === 'Delete' || e.key === 'Backspace') {
    e.preventDefault();
    return editor.deleteSelection();
  }
  if (k === 'r') return editor.rotateSelection();
  if (k === 'm') return editor.mirrorSelection();
  if (k === 'f' || e.key === 'Home') return editor.fit();
  if (k === '+' || k === '=') return editor.zoomAt(1.25);
  if (k === '-') return editor.zoomAt(0.8);
  const tool = TOOLS.find((t) => t.key.toLowerCase() === k);
  if (tool) editor.setTool(tool.id);
}

function init(): void {
  editor.mount();
  mountLibrary();
  mountProps();
  mountSheetTabs();
  symbolEditor.mount();
  mountReports((sheetId, itemId) => {
    setView('schematic');
    store.setSheet(sheetId);
    if (itemId) {
      store.selection = new Set([itemId]);
      store.emit();
    }
  });

  renderToolbar();
  editor.toolListeners.push(renderToolbar, maybeRefreshLibrary);
  store.subscribe(renderTitle);
  store.subscribe(maybeRefreshLibrary);
  store.subscribe(() => view === 'project' && renderReports());
  renderTitle();

  document.getElementById('toolbar')!.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!b) return;
    if (b.dataset.zoom) editor.fit();
    else if (b.dataset.tool) editor.setTool(b.dataset.tool as Tool);
  });
  document.getElementById('mainTabs')!.addEventListener('click', (e) => {
    const v = (e.target as HTMLElement).closest<HTMLElement>('[data-view]')?.dataset.view as View | undefined;
    if (v) setView(v);
  });
  const cmds: Record<string, () => void> = {
    new: newProjectCmd,
    open: () => void openCmd(),
    save: () => void saveCmd(),
    saveAs: () => void saveCmd(true),
    undo: () => store.undo(),
    redo: () => store.redo(),
    exportSvg: exportSvgCmd,
    print: printCmd,
  };
  document.getElementById('menu')!.addEventListener('click', (e) => {
    const c = (e.target as HTMLElement).closest<HTMLElement>('[data-cmd]')?.dataset.cmd;
    if (c) cmds[c]?.();
  });

  window.addEventListener('keydown', onKey);
  window.addEventListener('keyup', (e) => {
    if (e.key === ' ') editor.spaceDown = false;
  });
  window.addEventListener('beforeunload', (e) => {
    if (store.dirty) e.preventDefault();
  });
  // drop a .ausch file anywhere to open it
  window.addEventListener('dragover', (e) => {
    if (e.dataTransfer?.types.includes('Files')) e.preventDefault();
  });
  window.addEventListener('drop', (e) => {
    const f = e.dataTransfer?.files[0];
    if (!f) return;
    e.preventDefault();
    void openDroppedFile(f);
  });
}

init();
