// Project state, undo/redo history and autosave.
import { clone, newProject, newSheet, type SheetKind, type Item, type Project, type Sheet, type SymbolDef } from './model';
import { BUILTIN_SYMBOLS } from './symbols/library';
import { parseProject } from './io';
import { pruneDevices } from './devices';

const AUTOSAVE_KEY = 'auschematic.autosave';
const HISTORY_LIMIT = 200;

type Listener = () => void;

class Store {
  project: Project;
  sheetId: string;
  selection = new Set<string>();
  dirty = false;
  fileHandle: unknown = null;
  /** Name of the file the project was last opened from or saved to. */
  fileName = '';
  private undoStack: string[] = [];
  private redoStack: string[] = [];
  private listeners = new Set<Listener>();
  private saveTimer: number | undefined;

  constructor() {
    this.project = this.loadAutosave() ?? newProject();
    this.sheetId = this.project.sheets[0].id;
  }

  private loadAutosave(): Project | null {
    try {
      const raw = localStorage.getItem(AUTOSAVE_KEY);
      return raw ? parseProject(raw) : null;
    } catch {
      return null;
    }
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit(): void {
    for (const fn of this.listeners) fn();
  }

  get sheet(): Sheet {
    return this.project.sheets.find((s) => s.id === this.sheetId) ?? this.project.sheets[0];
  }

  symbol(id: string): SymbolDef | undefined {
    return this.project.customSymbols.find((s) => s.id === id) ?? BUILTIN_SYMBOLS.find((s) => s.id === id);
  }

  allSymbols(): SymbolDef[] {
    return [...BUILTIN_SYMBOLS, ...this.project.customSymbols];
  }

  item(id: string): Item | undefined {
    return this.sheet.items.find((i) => i.id === id);
  }

  /** Record the current state for undo, then apply a mutation. */
  change(fn: (p: Project) => void, opts: { silent?: boolean } = {}): void {
    this.checkpoint();
    fn(this.project);
    this.afterChange(opts.silent);
  }

  /** Save an undo point without changing anything (for multi-step gestures). */
  checkpoint(): void {
    this.undoStack.push(JSON.stringify(this.project));
    if (this.undoStack.length > HISTORY_LIMIT) this.undoStack.shift();
    this.redoStack = [];
  }

  afterChange(silent = false): void {
    this.dirty = true;
    this.scheduleAutosave();
    if (!silent) this.emit();
  }

  undo(): void {
    const prev = this.undoStack.pop();
    if (!prev) return;
    this.redoStack.push(JSON.stringify(this.project));
    this.restore(prev);
  }

  redo(): void {
    const next = this.redoStack.pop();
    if (!next) return;
    this.undoStack.push(JSON.stringify(this.project));
    this.restore(next);
  }

  private restore(json: string): void {
    this.project = JSON.parse(json);
    if (!this.project.sheets.some((s) => s.id === this.sheetId)) this.sheetId = this.project.sheets[0].id;
    const ids = new Set(this.sheet.items.map((i) => i.id));
    for (const id of [...this.selection]) if (!ids.has(id)) this.selection.delete(id);
    this.afterChange();
  }

  /** Replace the whole project (new / open). Clears history. */
  load(p: Project, fileHandle: unknown = null): void {
    this.project = p;
    this.sheetId = p.sheets[0].id;
    this.selection.clear();
    this.undoStack = [];
    this.redoStack = [];
    this.fileHandle = fileHandle;
    this.fileName = '';
    this.dirty = false;
    this.scheduleAutosave();
    this.emit();
  }

  setSheet(id: string): void {
    this.sheetId = id;
    this.selection.clear();
    this.emit();
  }

  /** Move a sheet to a new position in the page order. */
  moveSheet(id: string, to: number): void {
    const from = this.project.sheets.findIndex((s) => s.id === id);
    if (from < 0 || to === from) return;
    this.change((p) => {
      const [s] = p.sheets.splice(from, 1);
      p.sheets.splice(Math.max(0, Math.min(to, p.sheets.length)), 0, s);
    });
  }

  addSheet(kind: SheetKind = 'schematic', open = true, at?: number): void {
    const n = this.project.sheets.filter((x) => (x.kind ?? 'schematic') === 'schematic').length + 1;
    const s = newSheet(n, kind);
    if (kind === 'bom') s.bomLayout = 'device';
    // carry the project-level title block fields across
    const cur = this.sheet.titleBlock;
    s.titleBlock.drawnBy = cur.drawnBy;
    s.titleBlock.checkedBy = cur.checkedBy;
    s.paper = this.sheet.paper;
    s.portrait = this.sheet.portrait;
    s.titleBlock.drawingNo = cur.drawingNo;
    s.titleBlock.revision = cur.revision;
    // title pages go first, lists go last, unless a position is given
    const lastSchematic = this.project.sheets.reduce((acc, x, i) => ((x.kind ?? 'schematic') === 'schematic' ? i : acc), -1);
    const pos = at ?? (kind === 'title' ? 0 : kind === 'schematic' && lastSchematic >= 0 ? lastSchematic + 1 : this.project.sheets.length);
    this.change((p) => p.sheets.splice(pos, 0, s));
    if (open) this.setSheet(s.id);
  }

  duplicateSheet(id: string): void {
    const src = this.project.sheets.find((s) => s.id === id);
    if (!src) return;
    const s = clone(src);
    s.id = `s${Date.now().toString(36)}`;
    s.name = `${src.name} (copy)`;
    this.change((p) => p.sheets.splice(p.sheets.indexOf(src) + 1, 0, s));
    this.setSheet(s.id);
  }

  deleteSheet(id: string): void {
    if (this.project.sheets.length <= 1) return;
    const idx = this.project.sheets.findIndex((s) => s.id === id);
    this.change((p) => {
      p.sheets.splice(idx, 1);
      pruneDevices(p);
    });
    this.setSheet(this.project.sheets[Math.max(0, idx - 1)].id);
  }

  private scheduleAutosave(): void {
    window.clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => {
      try {
        localStorage.setItem(AUTOSAVE_KEY, JSON.stringify(this.project));
      } catch {
        /* storage full or unavailable: ignore */
      }
    }, 400);
  }
}

export const store = new Store();
