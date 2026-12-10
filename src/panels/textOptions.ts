// "Text options" window: edit, move, align and size the text of the selected
// symbol (tag and function text), text item or cable label. Ctrl+B opens it
// with the text ready to edit.
import type { CableItem, SymbolItem, TextAlign, TextItem } from '../model';
import { esc } from '../render';
import { store } from '../store';
import { toast } from '../ui';

type TextTarget = SymbolItem | TextItem | CableItem;

/**
 * A text profile: a saved set of alignment, height and offset. Kept in this
 * browser (like the shortcuts), so the same profiles serve every project.
 */
export interface TextProfile {
  name: string;
  /** '' = Auto (symbol tags only). */
  align?: TextAlign | '';
  size?: number;
  dx?: number;
  dy?: number;
}

const PROFILES_KEY = 'auschematic.textProfiles';

export function loadProfiles(): TextProfile[] {
  try {
    const v = JSON.parse(localStorage.getItem(PROFILES_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((p) => p && typeof p.name === 'string' && p.name.trim()) : [];
  } catch {
    return [];
  }
}

function saveProfiles(list: TextProfile[]): void {
  localStorage.setItem(PROFILES_KEY, JSON.stringify(list));
}

/** The text settings of an item as a profile. Absolute text positions are not kept. */
export function profileOf(it: TextTarget, name: string): TextProfile {
  if (it.kind === 'symbol') return { name, align: it.tagAlign ?? '', size: it.tagSize ?? 3, dx: it.tagDx ?? 0, dy: it.tagDy ?? 0 };
  if (it.kind === 'cable') return { name, dx: it.labelDx ?? 1.5, dy: it.labelDy ?? -1 };
  return { name, align: it.align ?? 'start', size: it.size ?? 3.5 };
}

/** Apply what of a profile fits the item: alignment, height and (tags only) offset. */
export function applyProfile(it: TextTarget, p: TextProfile): void {
  if (it.kind === 'symbol') {
    if (p.align !== undefined) it.tagAlign = p.align || undefined;
    if (p.size !== undefined) it.tagSize = p.size === 3 ? undefined : p.size;
    if (p.dx !== undefined) it.tagDx = p.dx || undefined;
    if (p.dy !== undefined) it.tagDy = p.dy || undefined;
  } else if (it.kind === 'cable') {
    if (p.dx !== undefined) it.labelDx = p.dx;
    if (p.dy !== undefined) it.labelDy = p.dy;
  } else {
    if (p.align) it.align = p.align === 'start' ? undefined : p.align;
    if (p.size !== undefined) it.size = p.size;
  }
}

let profileSel = '';
let win: HTMLElement | null = null;
let step = 1;
let lastKey = '';

function target(): TextTarget | undefined {
  const ids = [...store.selection];
  if (ids.length !== 1) return undefined;
  const it = store.item(ids[0]);
  return it && (it.kind === 'symbol' || it.kind === 'text' || it.kind === 'cable') ? it : undefined;
}

export function hasTextTarget(): boolean {
  const t = target();
  return !!t && !(t.kind === 'symbol' && store.symbol(t.symbolId)?.junction && !t.tag && !t.label);
}

function offset(it: TextTarget): { x: number; y: number; absolute: boolean } {
  if (it.kind === 'symbol') return { x: it.tagDx ?? 0, y: it.tagDy ?? 0, absolute: false };
  if (it.kind === 'cable') return { x: it.labelDx ?? 1.5, y: it.labelDy ?? -1, absolute: false };
  return { x: it.x, y: it.y, absolute: true };
}

function body(it: TextTarget | undefined): string {
  if (!it) return '<p class="hint">Select one symbol, text or cable tag to edit its text.</p>';
  const o = offset(it);
  const align = it.kind === 'symbol' ? it.tagAlign : it.kind === 'text' ? it.align ?? 'start' : undefined;
  const size = it.kind === 'symbol' ? it.tagSize ?? 3 : it.kind === 'text' ? it.size ?? 3.5 : undefined;
  let text = '';
  if (it.kind === 'symbol') {
    text = `<div class="field"><label>Device tag</label><input data-t="tag" value="${esc(it.tag ?? '')}"/></div>
      <div class="field"><label>Function text</label><textarea data-t="label" rows="3">${esc(it.label ?? '')}</textarea></div>`;
  } else if (it.kind === 'text') {
    text = `<div class="field"><label>Text</label><textarea data-t="text" rows="3">${esc(it.text)}</textarea></div>`;
  } else {
    text = `<div class="field"><label>Cable no.</label><input data-t="cableNo" value="${esc(it.cableNo)}"/></div>
      <div class="field"><label>Size</label><input data-t="size" value="${esc(it.size)}"/></div>
      <div class="field"><label>Type</label><input data-t="type" value="${esc(it.type ?? '')}"/></div>`;
  }
  const alignBtn = (a: TextAlign, label: string) => `<button data-align="${a}" class="${align === a ? 'active' : ''}" title="Align ${label.toLowerCase()}">${label}</button>`;
  return `${text}
    <h4>Position</h4>
    <div class="nudge">
      <div class="pad"><span></span><button data-nudge="0,-1" title="Up">↑</button><span></span><button data-nudge="-1,0" title="Left">←</button><button data-act="reset" title="Back to the default position">⟲</button><button data-nudge="1,0" title="Right">→</button><span></span><button data-nudge="0,1" title="Down">↓</button><span></span></div>
      <div class="xy">
        <label>${o.absolute ? 'X' : 'Offset X'} <input type="number" step="0.5" data-t="ox" value="${o.x}"/></label>
        <label>${o.absolute ? 'Y' : 'Offset Y'} <input type="number" step="0.5" data-t="oy" value="${o.y}"/></label>
        <label>Step <select data-t="step">${[0.5, 1, 2.5, 5].map((s) => `<option value="${s}"${s === step ? ' selected' : ''}>${s} mm</option>`).join('')}</select></label>
      </div>
    </div>
    ${it.kind !== 'cable' ? `<h4>Alignment</h4><div class="seg">${alignBtn('start', 'Left')}${alignBtn('middle', 'Centre')}${alignBtn('end', 'Right')}${it.kind === 'symbol' ? `<button data-align="" class="${!align ? 'active' : ''}" title="Left or right depending on the side of the symbol">Auto</button>` : ''}</div>
    <div class="field" style="margin-top:8px"><label>Height (mm)</label><input type="number" min="1" step="0.5" data-t="size2" value="${size}"/></div>` : ''}
    <h4>Profile</h4>
    <div class="profrow">
      <select data-t="profile" title="Apply a saved set of alignment, height and position"><option value="">Choose a profile…</option>${loadProfiles()
        .map((p) => `<option value="${esc(p.name)}"${p.name === profileSel ? ' selected' : ''}>${esc(p.name)}</option>`)
        .join('')}</select>
      <button data-act="profDel" title="Delete the chosen profile">−</button>
      <button data-act="profSave" title="Save these text settings as a profile"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M5 4h11l3 3v13H5z"/><path d="M8 4v5h7V4"/><rect x="8" y="13" width="8" height="5"/></svg></button>
    </div>
    <div class="profsave" hidden>
      <input data-pname placeholder="Profile name" maxlength="40"/>
      <button data-act="profOk" class="primary">Save</button><button data-act="profCancel">Cancel</button>
    </div>
    <p class="hint">Enter applies, Shift+Enter adds a line. While this window is open, the arrow keys move the text only, not the device (Step sets the distance).</p>`;
}

export function renderTextOptions(force = false): void {
  if (!win) return;
  const it = target();
  const key = it ? `${it.id}:${JSON.stringify(it)}` : '';
  if (!force && key === lastKey) return;
  // don't rebuild under the user's cursor
  if (!force && win.contains(document.activeElement) && ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement!.tagName) && it && lastKey.startsWith(`${it.id}:`)) return;
  lastKey = key;
  const title = it ? (it.kind === 'symbol' ? `Text options: ${it.tag || store.symbol(it.symbolId)?.name || 'symbol'}` : it.kind === 'text' ? 'Text options: text' : `Text options: cable ${it.cableNo}`) : 'Text options';
  win.querySelector('.fw-title')!.textContent = title;
  win.querySelector('.fw-body')!.innerHTML = body(it);
}

function apply(fn: (it: TextTarget) => void): void {
  const it = target();
  if (!it) return;
  store.change(() => fn(it));
}

function move(dx: number, dy: number): void {
  apply((it) => {
    if (it.kind === 'symbol') {
      it.tagDx = round((it.tagDx ?? 0) + dx) || undefined;
      it.tagDy = round((it.tagDy ?? 0) + dy) || undefined;
    } else if (it.kind === 'cable') {
      it.labelDx = round((it.labelDx ?? 1.5) + dx);
      it.labelDy = round((it.labelDy ?? -1) + dy);
    } else {
      it.x = round(it.x + dx);
      it.y = round(it.y + dy);
    }
  });
}

const round = (v: number) => Math.round(v * 100) / 100;

function onChange(t: HTMLInputElement): void {
  const k = t.dataset.t;
  if (!k) return;
  if (k === 'step') {
    step = Number(t.value) || 1;
    return;
  }
  if (k === 'profile') {
    profileSel = t.value;
    const p = loadProfiles().find((x) => x.name === t.value);
    if (p) apply((it) => applyProfile(it, p));
    return;
  }
  apply((it) => {
    const r = it as unknown as Record<string, unknown>;
    if (k === 'ox' || k === 'oy') {
      const v = Number(t.value);
      if (!Number.isFinite(v)) return;
      if (it.kind === 'symbol') r[k === 'ox' ? 'tagDx' : 'tagDy'] = v || undefined;
      else if (it.kind === 'cable') r[k === 'ox' ? 'labelDx' : 'labelDy'] = v;
      else r[k === 'ox' ? 'x' : 'y'] = v;
    } else if (k === 'size2') {
      const v = Number(t.value);
      if (Number.isFinite(v) && v > 0) r[it.kind === 'symbol' ? 'tagSize' : 'size'] = v;
    } else if (k === 'tag' || k === 'label' || k === 'type') r[k] = t.value || undefined;
    else r[k] = t.value;
  });
}

export function openTextOptions(focusText = false): void {
  if (!hasTextTarget()) {
    if (focusText) toast('Select one symbol, text or cable tag first', true);
    if (!win) return;
  }
  if (!win) {
    win = document.createElement('div');
    win.className = 'floatwin textopts';
    win.innerHTML = `<div class="fw-head"><span class="fw-title">Text options</span><button class="fw-x" title="Close (Esc)">×</button></div><div class="fw-body"></div>`;
    document.body.appendChild(win);
    mount(win);
  }
  renderTextOptions(true);
  if (focusText) {
    const f = win.querySelector<HTMLTextAreaElement | HTMLInputElement>('[data-t="label"], [data-t="text"], [data-t="cableNo"]');
    const tagEmptyLabel = win.querySelector<HTMLTextAreaElement>('[data-t="label"]');
    const el = tagEmptyLabel ?? f;
    if (el) {
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    }
  }
}

/** Arrow keys while the window is open move the text, not the item. */
export function textOptionsArrow(dx: number, dy: number): boolean {
  if (!win || !target()) return false;
  move(dx * step, dy * step);
  return true;
}

export function closeTextOptions(): void {
  win?.remove();
  win = null;
  lastKey = '';
}

function profileAction(act: string, w: HTMLElement): void {
  const form = w.querySelector<HTMLElement>('.profsave')!;
  const input = form.querySelector<HTMLInputElement>('[data-pname]')!;
  if (act === 'profSave') {
    if (!target()) return;
    form.hidden = false;
    input.value = profileSel;
    input.focus();
    input.select();
  } else if (act === 'profCancel') {
    form.hidden = true;
  } else if (act === 'profOk') {
    const it = target();
    const name = input.value.trim();
    if (!it) return;
    if (!name) {
      toast('Type a name for the profile', true);
      input.focus();
      return;
    }
    const list = loadProfiles();
    const i = list.findIndex((p) => p.name === name);
    if (i >= 0 && !confirm(`Replace the profile "${name}"?`)) return;
    const prof = profileOf(it, name);
    if (i >= 0) list[i] = prof;
    else list.push(prof);
    list.sort((a, b) => a.name.localeCompare(b.name));
    saveProfiles(list);
    profileSel = name;
    renderTextOptions(true);
    toast(`Profile "${name}" saved`);
  } else if (act === 'profDel') {
    const sel = w.querySelector<HTMLSelectElement>('[data-t="profile"]')!.value;
    if (!sel) {
      toast('Choose the profile to delete first', true);
      return;
    }
    if (!confirm(`Delete the profile "${sel}"?`)) return;
    saveProfiles(loadProfiles().filter((p) => p.name !== sel));
    profileSel = '';
    renderTextOptions(true);
  }
}

function mount(w: HTMLElement): void {
  w.addEventListener('mousedown', (e) => e.stopPropagation());
  w.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    if (t.closest('.fw-x')) return closeTextOptions();
    const nudge = t.closest<HTMLElement>('[data-nudge]')?.dataset.nudge;
    if (nudge) {
      const [x, y] = nudge.split(',').map(Number);
      move(x * step, y * step);
      return;
    }
    const act = t.closest<HTMLElement>('[data-act]')?.dataset.act;
    if (act && act.startsWith('prof')) return profileAction(act, w);
    const al = t.closest<HTMLElement>('[data-align]');
    if (al) {
      const a = (al.dataset.align || undefined) as TextAlign | undefined;
      apply((it) => {
        if (it.kind === 'symbol') it.tagAlign = a;
        else if (it.kind === 'text') it.align = a === 'start' ? undefined : a;
      });
      return;
    }
    if (t.closest('[data-act="reset"]')) {
      apply((it) => {
        if (it.kind === 'symbol') {
          delete it.tagDx;
          delete it.tagDy;
        } else if (it.kind === 'cable') {
          delete it.labelDx;
          delete it.labelDy;
        }
      });
    }
  });
  w.addEventListener('change', (e) => onChange(e.target as HTMLInputElement));
  w.addEventListener('keydown', (e) => {
    const t = e.target as HTMLElement;
    const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName);
    e.stopPropagation();
    if (e.key === 'Escape') {
      if (typing) t.blur();
      else closeTextOptions();
      return;
    }
    if (e.key === 'Enter' && (t as HTMLInputElement).dataset.pname !== undefined) {
      e.preventDefault();
      profileAction('profOk', w);
      return;
    }
    if (e.key === 'Escape' && (t as HTMLInputElement).dataset.pname !== undefined) {
      profileAction('profCancel', w);
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey && typing) {
      e.preventDefault();
      t.blur();
      return;
    }
    const arrows: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    if (!typing && arrows[e.key]) {
      e.preventDefault();
      move(arrows[e.key][0] * step, arrows[e.key][1] * step);
    }
  });
  w.addEventListener('focusout', (e) => {
    if (!w.contains(e.relatedTarget as Node)) setTimeout(() => renderTextOptions(), 0);
  });
  // drag the window by its title bar
  const head = w.querySelector<HTMLElement>('.fw-head')!;
  head.addEventListener('mousedown', (e) => {
    if ((e.target as HTMLElement).closest('button')) return;
    const r = w.getBoundingClientRect();
    const dx = e.clientX - r.left;
    const dy = e.clientY - r.top;
    const mv = (ev: MouseEvent) => {
      w.style.left = `${Math.max(0, Math.min(window.innerWidth - 60, ev.clientX - dx))}px`;
      w.style.top = `${Math.max(0, Math.min(window.innerHeight - 30, ev.clientY - dy))}px`;
      w.style.right = 'auto';
    };
    const up = () => {
      window.removeEventListener('mousemove', mv);
      window.removeEventListener('mouseup', up);
    };
    window.addEventListener('mousemove', mv);
    window.addEventListener('mouseup', up);
  });
}

store.subscribe(() => renderTextOptions());

