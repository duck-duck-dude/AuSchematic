// Open / save / export, using the File System Access API where available
// (Chrome, Edge) and falling back to download / file input elsewhere.
import { editor } from './editor';
import { FormatError, parseProject, serializeProject } from './io';
import { newProject, sheetSize } from './model';
import { sheetSvgDocument } from './pages';
import { store } from './store';
import { bomDeviceCsv } from './devices';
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

function loadText(text: string, handle: unknown = null, fileName = ''): void {
  try {
    store.load(parseProject(text), handle);
    store.fileName = fileName;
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
      loadText(await (await h.getFile()).text(), h, h.name);
    } catch (e) {
      if ((e as Error).name !== 'AbortError') toast((e as Error).message, true);
    }
    return;
  }
  const input = document.getElementById('fileInput') as HTMLInputElement;
  input.value = '';
  input.onchange = async () => {
    const f = input.files?.[0];
    if (f) loadText(await f.text(), null, f.name);
  };
  input.click();
}

/** Load a file dropped onto the window. */
export async function openDroppedFile(f: File): Promise<void> {
  if (!confirmDiscard()) return;
  loadText(await f.text(), null, f.name);
}

/**
 * Save always asks where to save and under what name: the browser's save
 * dialog where the File System Access API exists (Chrome, Edge), otherwise a
 * file-name prompt followed by a download.
 */
export async function saveCmd(): Promise<void> {
  const text = serializeProject(store.project);
  const current = (store.fileHandle as Handle | null)?.name || store.fileName;
  const suggested = current || `${safeFileName(store.project.name)}.ausch`;
  try {
    if (w.showSaveFilePicker) {
      const h = await w.showSaveFilePicker({ suggestedName: suggested, types: pickerTypes, ...(store.fileHandle ? { startIn: store.fileHandle } : {}) });
      const ws = await h.createWritable();
      await ws.write(text);
      await ws.close();
      store.fileHandle = h;
      store.fileName = h.name;
      store.dirty = false;
      toast(`Saved ${h.name}`);
    } else {
      const answer = prompt('Save project as (file name):', suggested);
      if (answer === null) return;
      let name = safeFileName(answer.trim().replace(/\.ausch$/i, ''));
      name = `${name}.ausch`;
      download(name, text);
      store.fileName = name;
      store.dirty = false;
      toast(`Downloaded ${name}`);
    }
  } catch (e) {
    if ((e as Error).name !== 'AbortError') toast(`Save failed: ${(e as Error).message}`, true);
  }
  store.emit();
}

/** Bill of materials, one line per part per device, as CSV (opens in Excel). */
export function exportBomCmd(): void {
  const csv = bomDeviceCsv(store.project, (id) => store.symbol(id));
  download(`${safeFileName(store.project.name)} BOM.csv`, csv, 'text/csv');
}

export function exportSvgCmd(border = true): void {
  const svg = sheetSvgDocument(store.sheet, store.project, (id) => store.symbol(id), { border });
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

/**
 * The current page as a PNG or JPEG picture. The page is drawn from its SVG
 * at the chosen resolution on a white background.
 */
export async function exportImageCmd(format: 'png' | 'jpeg', dpi: number, border = true): Promise<void> {
  const sheet = store.sheet;
  const { w, h } = sheetSize(sheet);
  const px = (mm: number) => Math.round((mm / 25.4) * dpi);
  const cw = px(w);
  const ch = px(h);
  const svg = sheetSvgDocument(sheet, store.project, (id) => store.symbol(id), { border }).replace(/width="[^"]*mm" height="[^"]*mm"/, `width="${cw}" height="${ch}"`);
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    await new Promise<void>((ok, fail) => {
      img.onload = () => ok();
      img.onerror = () => fail(new Error('the page could not be drawn'));
      img.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('this browser cannot draw images');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, cw, ch);
    ctx.drawImage(img, 0, 0, cw, ch);
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, `image/${format}`, 0.92));
    if (!blob) throw new Error('the picture is too large; try a lower resolution');
    const name = `${safeFileName(store.project.name)} - ${safeFileName(sheet.name)}.${format === 'png' ? 'png' : 'jpg'}`;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    toast(`Exported ${name} (${cw} × ${ch} px)`);
  } catch (e) {
    toast(`Image export failed: ${(e as Error).message}`, true);
  } finally {
    URL.revokeObjectURL(url);
  }
}
