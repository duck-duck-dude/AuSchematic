// Open / save / export, using the File System Access API where available
// (Chrome, Edge) and falling back to download / file input elsewhere.
import { editor } from './editor';
import { FormatError, parseProject, serializeProject } from './io';
import { newProject } from './model';
import { sheetSvgDocument } from './render';
import { store } from './store';
import { download, safeFileName, toast } from './ui';

type Handle = { name: string; createWritable(): Promise<{ write(d: string): Promise<void>; close(): Promise<void> }>; getFile(): Promise<File> };
type FSWindow = Window & {
  showSaveFilePicker?: (o: unknown) => Promise<Handle>;
  showOpenFilePicker?: (o: unknown) => Promise<Handle[]>;
};
const w = window as FSWindow;
const pickerTypes = [{ description: 'AuSchematic project', accept: { 'application/json': ['.ausch'] } }];

export function confirmDiscard(): boolean {
  return !store.dirty || confirm('Discard unsaved changes to the current project?');
}

export function newProjectCmd(): void {
  if (!confirmDiscard()) return;
  store.load(newProject());
  editor.fit();
}

function loadText(text: string, handle: unknown = null): void {
  try {
    store.load(parseProject(text), handle);
    editor.fit();
    toast(`Opened "${store.project.name}"`);
  } catch (e) {
    toast(e instanceof FormatError ? e.message : `Could not open file: ${(e as Error).message}`, true);
  }
}

export async function openCmd(): Promise<void> {
  if (!confirmDiscard()) return;
  if (w.showOpenFilePicker) {
    try {
      const [h] = await w.showOpenFilePicker({ types: pickerTypes });
      loadText(await (await h.getFile()).text(), h);
    } catch (e) {
      if ((e as Error).name !== 'AbortError') toast((e as Error).message, true);
    }
    return;
  }
  const input = document.getElementById('fileInput') as HTMLInputElement;
  input.value = '';
  input.onchange = async () => {
    const f = input.files?.[0];
    if (f) loadText(await f.text());
  };
  input.click();
}

/** Load a file dropped onto the window. */
export async function openDroppedFile(f: File): Promise<void> {
  if (!confirmDiscard()) return;
  loadText(await f.text());
}

export async function saveCmd(saveAs = false): Promise<void> {
  const text = serializeProject(store.project);
  const name = `${safeFileName(store.project.name)}.ausch`;
  try {
    if (w.showSaveFilePicker) {
      let h = store.fileHandle as Handle | null;
      if (!h || saveAs) h = await w.showSaveFilePicker({ suggestedName: name, types: pickerTypes });
      const ws = await h.createWritable();
      await ws.write(text);
      await ws.close();
      store.fileHandle = h;
      store.dirty = false;
      toast(`Saved ${h.name}`);
    } else {
      download(name, text);
      store.dirty = false;
      toast(`Downloaded ${name}`);
    }
  } catch (e) {
    if ((e as Error).name !== 'AbortError') toast(`Save failed: ${(e as Error).message}`, true);
  }
  store.emit();
}

export function exportSvgCmd(): void {
  const svg = sheetSvgDocument(store.sheet, store.project, (id) => store.symbol(id));
  download(`${safeFileName(store.project.name)} - ${safeFileName(store.sheet.name)}.svg`, `<?xml version="1.0" encoding="UTF-8"?>\n${svg}\n`, 'image/svg+xml');
}

/** Print every sheet, one per page (use "Save as PDF" in the print dialog for a PDF). */
export function printCmd(): void {
  const area = document.getElementById('printArea')!;
  const sizes = new Set(store.project.sheets.map((s) => `${s.paper}${s.portrait ? ' portrait' : ' landscape'}`));
  const first = store.project.sheets[0];
  const style = `<style>@page { size: ${first.paper} ${first.portrait ? 'portrait' : 'landscape'}; margin: 0 }</style>`;
  area.innerHTML = style + store.project.sheets.map((s) => sheetSvgDocument(s, store.project, (id) => store.symbol(id))).join('');
  if (sizes.size > 1) toast('Sheets use different paper sizes; the printer uses the first sheet’s size.');
  window.print();
}
