// User settings kept in the browser: theme and keyboard shortcuts.
// Not stored in project files.

const KEY = 'auschematic.settings';

export interface ShortcutDef {
  id: string;
  label: string;
  group: 'Tools' | 'Edit' | 'View' | 'File';
  keys: string; // default, e.g. "Ctrl+Z" or "W"
}

export const SHORTCUTS: ShortcutDef[] = [
  { id: 'tool.select', label: 'Select tool', group: 'Tools', keys: 'S' },
  { id: 'tool.wire', label: 'Wire', group: 'Tools', keys: 'W' },
  { id: 'tool.line', label: 'Line', group: 'Tools', keys: 'L' },
  { id: 'tool.polyline', label: 'Polyline', group: 'Tools', keys: 'P' },
  { id: 'tool.rect', label: 'Rectangle', group: 'Tools', keys: 'B' },
  { id: 'tool.circle', label: 'Circle', group: 'Tools', keys: 'C' },
  { id: 'tool.arc', label: 'Arc (centre point)', group: 'Tools', keys: 'A' },
  { id: 'tool.text', label: 'Text', group: 'Tools', keys: 'T' },
  { id: 'tool.cable', label: 'Cable tag', group: 'Tools', keys: 'K' },
  { id: 'tool.jump', label: 'Jump point', group: 'Tools', keys: 'J' },
  { id: 'tool.location', label: 'Location box', group: 'Tools', keys: 'O' },
  { id: 'rotate', label: 'Rotate', group: 'Edit', keys: 'R' },
  { id: 'mirror', label: 'Mirror', group: 'Edit', keys: 'M' },
  { id: 'delete', label: 'Delete', group: 'Edit', keys: 'Delete' },
  { id: 'textOptions', label: 'Edit text (Text options)', group: 'Edit', keys: 'Ctrl+B' },
  { id: 'selectAll', label: 'Select all', group: 'Edit', keys: 'Ctrl+A' },
  { id: 'copy', label: 'Copy', group: 'Edit', keys: 'Ctrl+C' },
  { id: 'paste', label: 'Paste', group: 'Edit', keys: 'Ctrl+V' },
  { id: 'cut', label: 'Cut', group: 'Edit', keys: 'Ctrl+X' },
  { id: 'duplicate', label: 'Duplicate', group: 'Edit', keys: 'Ctrl+D' },
  { id: 'undo', label: 'Undo', group: 'Edit', keys: 'Ctrl+Z' },
  { id: 'redo', label: 'Redo', group: 'Edit', keys: 'Ctrl+Y' },
  { id: 'fit', label: 'Fit sheet', group: 'View', keys: 'F' },
  { id: 'zoomIn', label: 'Zoom in', group: 'View', keys: '=' },
  { id: 'zoomOut', label: 'Zoom out', group: 'View', keys: '-' },
  { id: 'save', label: 'Save…', group: 'File', keys: 'Ctrl+S' },
  { id: 'open', label: 'Open…', group: 'File', keys: 'Ctrl+O' },
];

interface Stored {
  dark?: boolean;
  /** Snap grid of the schematic editor in mm (default 5). */
  grid?: number;
  /** Hide the grid dots. */
  hideGrid?: boolean;
  keys?: Record<string, string>;
}

function load(): Stored {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Stored;
  } catch {
    return {};
  }
}

let state: Stored = load();
const listeners = new Set<() => void>();

function save(): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* ignore */
  }
  listeners.forEach((f) => f());
}

export function onSettingsChange(f: () => void): void {
  listeners.add(f);
}

export function isDark(): boolean {
  return !!state.dark;
}

export function setDark(on: boolean): void {
  state = { ...state, dark: on || undefined };
  applyTheme();
  save();
}

export const GRID_STEPS = [5, 2.5, 1.25, 1, 0.5];

/** The schematic snap grid in mm. */
export function gridStep(): number {
  return GRID_STEPS.includes(state.grid ?? 5) ? (state.grid ?? 5) : 5;
}

export function setGridStep(mm: number): void {
  state = { ...state, grid: mm === 5 ? undefined : mm };
  save();
}

export function showGrid(): boolean {
  return !state.hideGrid;
}

export function setShowGrid(on: boolean): void {
  state = { ...state, hideGrid: on ? undefined : true };
  save();
}

export function applyTheme(): void {
  document.documentElement.classList.toggle('dark', !!state.dark);
}

/** The key combination bound to an action ('' when unbound). */
export function keysFor(id: string): string {
  const own = state.keys?.[id];
  return own !== undefined ? own : SHORTCUTS.find((s) => s.id === id)?.keys ?? '';
}

/** Bind keys to an action; returns the action that lost them, if any. */
export function setKeys(id: string, keys: string): string | undefined {
  const k = { ...(state.keys ?? {}) };
  let clashed: string | undefined;
  if (keys) {
    for (const s of SHORTCUTS) {
      if (s.id !== id && keysFor(s.id) === keys) {
        k[s.id] = '';
        clashed = s.id;
      }
    }
  }
  const def = SHORTCUTS.find((s) => s.id === id)?.keys;
  if (keys === def) delete k[id];
  else k[id] = keys;
  state = { ...state, keys: Object.keys(k).length ? k : undefined };
  save();
  return clashed;
}

export function resetKeys(): void {
  state = { ...state, keys: undefined };
  save();
}

/** "Ctrl+Shift+Z" style name of a key press; '' for a lone modifier. */
export function comboOf(e: KeyboardEvent): string {
  if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return '';
  let key = e.key === ' ' ? 'Space' : e.key.length === 1 ? e.key.toUpperCase() : e.key;
  if (key === '+') key = '=';
  const parts: string[] = [];
  if (e.ctrlKey || e.metaKey) parts.push('Ctrl');
  if (e.altKey) parts.push('Alt');
  // Shift is part of the combo only for keys whose character it doesn't change
  if (e.shiftKey && (e.key.length > 1 || /[a-z]/i.test(e.key))) parts.push('Shift');
  parts.push(key);
  return parts.join('+');
}

/** The action bound to this key press, if any. */
export function actionFor(e: KeyboardEvent): string | undefined {
  const c = comboOf(e);
  if (!c) return undefined;
  return SHORTCUTS.find((s) => keysFor(s.id) === c)?.id;
}
