import './styles.css';
import { editor, TOOLS, type Tool } from './editor';
import { openCmd, openDroppedFile, saveCmd } from './fileops';
import { closeBackstage, isBackstageOpen, mountBackstage } from './panels/backstage';
import { mountLibrary, renderLibrary } from './panels/libraryPanel';
import { mountProps } from './panels/propsPanel';
import { mountReports, renderReports } from './panels/reports';
import { mountPageNav, stepPage } from './panels/pageNav';
import { mountDock } from './dock';
import { symbolEditor } from './panels/symbolEditor';
import { esc } from './render';
import { store } from './store';
import { mountParts, renderParts, showDeviceParts } from './panels/partsTab';
import { setPartsOpener } from './panels/propsPanel';
import { actionFor, applyTheme, GRID_STEPS, gridStep, keysFor, onSettingsChange, setGridStep, setShowGrid, showGrid } from './settings';
import { openTextOptions, textOptionsArrow } from './panels/textOptions';
import { openSettings } from './panels/settingsPanel';

type View = 'schematic' | 'symbols' | 'parts' | 'project';
let view: View = 'schematic';

function setView(v: View): void {
  view = v;
  document.querySelectorAll<HTMLElement>('#mainTabs [data-view]').forEach((b) => b.classList.toggle('active', b.dataset.view === v));
  document.querySelectorAll<HTMLElement>('main > .view').forEach((s) => s.classList.toggle('active', s.id === `view-${v}`));
  if (v === 'project') renderReports();
  if (v === 'parts') renderParts();
  if (v === 'symbols') {
    symbolEditor.render();
    symbolEditor.fit();
  }
  if (v === 'schematic') requestAnimationFrame(() => editor.applyView());
}

function renderToolbar(): void {
  const tb = document.getElementById('toolbar')!;
  tb.innerHTML = TOOLS.map((t) => `<button data-tool="${t.id}" class="${editor.tool === t.id ? 'active' : ''}" title="${esc(t.label)}${keysFor(`tool.${t.id}`) ? ` (${keysFor(`tool.${t.id}`)})` : ''}">${t.icon}${esc(t.label)}</button>`).join('') +
    `<button data-zoom="fit" title="Fit sheet${keysFor('fit') ? ` (${keysFor('fit')})` : ''}"><svg viewBox="0 0 24 24" fill="none" stroke="#1d2330" stroke-width="1.6"><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/></svg>Fit</button>`;
}

/** Grid controls in the status bar: snap step and whether the dots show. */
function renderGridCtl(): void {
  const el = document.getElementById('gridCtl');
  if (!el) return;
  el.innerHTML = `<label title="Snap grid: points, symbols and moves snap to this step">Grid <select data-grid="step">${GRID_STEPS.map((g) => `<option value="${g}" ${g === gridStep() ? 'selected' : ''}>${g} mm</option>`).join('')}</select></label>
    <label title="Show the grid dots"><input type="checkbox" data-grid="show" ${showGrid() ? 'checked' : ''}/> Dots</label>`;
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
  const action = actionFor(e);
  if (isBackstageOpen()) {
    if (e.key === 'Escape') closeBackstage();
    else if (action === 'save' || action === 'open') {
      e.preventDefault();
      closeBackstage();
      void (action === 'save' ? saveCmd() : openCmd());
    }
    return;
  }

  // global commands
  if (action === 'save') {
    e.preventDefault();
    if (view === 'symbols' && symbolEditor.def) symbolEditor.save();
    else void saveCmd();
    return;
  }
  if (action === 'open') {
    e.preventDefault();
    void openCmd();
    return;
  }
  if (view === 'symbols') {
    if (action === 'selectAll') {
      e.preventDefault();
      symbolEditor.selectAll();
      return;
    }
    if (symbolEditor.onKey(e)) e.preventDefault();
    return;
  }
  if (view !== 'schematic') return;

  const run: Record<string, () => void> = {
    undo: () => store.undo(),
    redo: () => store.redo(),
    copy: () => editor.copy(),
    paste: () => editor.paste(),
    cut: () => {
      editor.copy();
      editor.deleteSelection();
    },
    duplicate: () => {
      editor.copy();
      editor.paste();
    },
    selectAll: () => editor.selectAll(),
    textOptions: () => openTextOptions(true),
    rotate: () => editor.rotateSelection(),
    mirror: () => editor.mirrorSelection(),
    delete: () => editor.deleteSelection(),
    fit: () => editor.fit(),
    zoomIn: () => editor.zoomAt(1.25),
    zoomOut: () => editor.zoomAt(0.8),
  };
  if (action?.startsWith('tool.')) {
    e.preventDefault();
    editor.setTool(action.slice(5) as Tool);
    return;
  }
  if (action && run[action]) {
    e.preventDefault();
    run[action]();
    return;
  }
  // fixed keys
  if (ctrl && e.shiftKey && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    store.redo();
    return;
  }
  if (ctrl) return;
  if (e.key === ' ') {
    editor.spaceDown = true;
    e.preventDefault();
    return;
  }
  const arrows: Record<string, [number, number]> = { ArrowLeft: [-5, 0], ArrowRight: [5, 0], ArrowUp: [0, -5], ArrowDown: [0, 5] };
  if (arrows[e.key]) {
    e.preventDefault();
    if (textOptionsArrow(arrows[e.key][0] / 5, arrows[e.key][1] / 5)) return;
    const g = gridStep() / 5;
    editor.nudge(arrows[e.key][0] * g, arrows[e.key][1] * g);
    return;
  }
  if (e.key === 'Escape') return editor.cancel();
  if (e.key === 'Enter') return editor.drawPts.length ? editor.finishPath() : undefined;
  if (e.key === 'Backspace' && keysFor('delete') === 'Delete') {
    e.preventDefault();
    return editor.deleteSelection();
  }
  if (e.key === 'Home') return editor.fit();
  if (e.key === 'PageUp' || e.key === 'PageDown') {
    e.preventDefault();
    return stepPage(e.key === 'PageUp' ? -1 : 1);
  }
}

function init(): void {
  applyTheme();
  onSettingsChange(renderToolbar);
  onSettingsChange(() => {
    renderGridCtl();
    editor.render();
  });
  renderGridCtl();
  document.getElementById('gridCtl')!.addEventListener('change', (e) => {
    const t = e.target as HTMLInputElement;
    if (t.dataset.grid === 'step') setGridStep(Number(t.value));
    if (t.dataset.grid === 'show') setShowGrid(t.checked);
    t.blur();
  });
  editor.mount();
  mountLibrary();
  mountProps();
  mountPageNav();
  mountDock();
  symbolEditor.mount();
  const goToItem = (sheetId: string, itemId?: string) => {
    setView('schematic');
    store.setSheet(sheetId);
    if (itemId) {
      store.selection = new Set([itemId]);
      store.emit();
    }
  };
  mountParts(goToItem);
  setPartsOpener((tag) => {
    setView('parts');
    showDeviceParts(tag);
  });
  mountReports((sheetId, itemId) => {
    setView('schematic');
    store.setSheet(sheetId);
    if (itemId) {
      store.selection = new Set([itemId]);
      store.emit();
    }
  });

  editor.openInSymbolEditor = (itemId) => void symbolEditor.openFromItem(itemId);
  // the symbol creator has its own tab while a symbol is open
  const symTab = document.getElementById('symTab')!;
  symbolEditor.onShow = () => {
    closeBackstage();
    symTab.hidden = false;
    if (view !== 'symbols') setView('symbols');
  };
  store.subscribe(() => symbolEditor.libraryChanged());
  symbolEditor.onHide = () => {
    symTab.hidden = true;
    if (view === 'symbols') setView('schematic');
  };

  renderToolbar();
  editor.toolListeners.push(renderToolbar, maybeRefreshLibrary);
  store.subscribe(renderTitle);
  store.subscribe(maybeRefreshLibrary);
  store.subscribe(() => view === 'project' && renderReports());
  store.subscribe(() => view === 'parts' && renderParts());
  renderTitle();

  document.getElementById('toolbar')!.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!b) return;
    if (b.dataset.zoom) editor.fit();
    else if (b.dataset.tool) editor.setTool(b.dataset.tool as Tool);
  });
  document.getElementById('mainTabs')!.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).closest('[data-close-sym]')) {
      e.stopPropagation();
      void symbolEditor.close();
      return;
    }
    const v = (e.target as HTMLElement).closest<HTMLElement>('[data-view]')?.dataset.view as View | undefined;
    if (v) {
      closeBackstage();
      setView(v);
    }
  });
  const cmds: Record<string, () => void> = {
    undo: () => store.undo(),
    redo: () => store.redo(),
  };
  mountBackstage();
  document.getElementById('settingsBtn')!.addEventListener('click', openSettings);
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
