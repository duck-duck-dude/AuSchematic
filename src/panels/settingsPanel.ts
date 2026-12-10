// Settings window: dark mode and the keyboard shortcut editor.
import { resetLayout } from '../dock';
import { esc } from '../render';
import { comboOf, isDark, keysFor, resetKeys, setDark, setKeys, SHORTCUTS } from '../settings';
import { toast } from '../ui';

let win: HTMLElement | null = null;
let capturing = '';

function html(): string {
  const groups = [...new Set(SHORTCUTS.map((s) => s.group))];
  return `<label class="check"><input type="checkbox" data-set="dark" ${isDark() ? 'checked' : ''}/> Dark mode <small>(the drawing sheet stays white)</small></label>
    <div class="btnrow"><button data-set="resetLayout" title="Pages and Symbols on the left, Properties on the right">Reset panel layout</button></div>
    <h4>Keyboard shortcuts</h4>
    <p class="hint" style="margin-top:0">Click a shortcut, then press the new key or combination. Backspace clears it, Esc cancels. Escape, Enter, the arrow keys and Space are fixed.</p>
    ${groups
      .map(
        (g) => `<div class="kgroup"><div class="kg">${g}</div>${SHORTCUTS.filter((s) => s.group === g)
          .map((s) => {
            const k = keysFor(s.id);
            const changed = k !== s.keys;
            return `<div class="krow"><span>${esc(s.label)}</span><button class="kbtn${capturing === s.id ? ' capturing' : ''}${changed ? ' changed' : ''}" data-key="${s.id}" title="${changed ? `Default: ${esc(s.keys)}` : 'Click to change'}">${capturing === s.id ? 'Press keys…' : k ? esc(k) : '<i>none</i>'}</button>${changed ? `<button class="kreset" data-reset="${s.id}" title="Back to ${esc(s.keys)}">⟲</button>` : '<span></span>'}</div>`;
          })
          .join('')}</div>`,
      )
      .join('')}
    <div class="btnrow"><button data-set="resetAll">Reset all shortcuts</button></div>`;
}

function render(): void {
  if (win) win.querySelector('.fw-body')!.innerHTML = html();
}

export function openSettings(): void {
  if (win) return closeSettings();
  win = document.createElement('div');
  win.className = 'floatwin settings';
  win.innerHTML = `<div class="fw-head"><span>Settings</span><button class="fw-x" title="Close">×</button></div><div class="fw-body"></div>`;
  document.body.appendChild(win);
  render();
  win.addEventListener('mousedown', (e) => e.stopPropagation());
  win.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    if (t.closest('.fw-x')) return closeSettings();
    const key = t.closest<HTMLElement>('[data-key]')?.dataset.key;
    if (key) {
      capturing = capturing === key ? '' : key;
      render();
      return;
    }
    const reset = t.closest<HTMLElement>('[data-reset]')?.dataset.reset;
    if (reset) {
      setKeys(reset, SHORTCUTS.find((s) => s.id === reset)!.keys);
      render();
    }
    if (t.closest('[data-set="resetLayout"]')) resetLayout();
    if (t.closest('[data-set="resetAll"]') && confirm('Put every shortcut back to its default?')) {
      resetKeys();
      render();
    }
  });
  win.addEventListener('change', (e) => {
    const t = e.target as HTMLInputElement;
    if (t.dataset.set === 'dark') setDark(t.checked);
  });
}

export function closeSettings(): void {
  win?.remove();
  win = null;
  capturing = '';
}

// capture the next key press for the shortcut being edited (before any other handler)
window.addEventListener(
  'keydown',
  (e) => {
    if (!win || !capturing) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.key === 'Escape') {
      capturing = '';
      return render();
    }
    if (e.key === 'Backspace' && !e.ctrlKey && !e.metaKey) {
      setKeys(capturing, '');
      capturing = '';
      return render();
    }
    const combo = comboOf(e);
    if (!combo) return;
    if (['Enter', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(combo)) {
      toast(`${combo} is fixed and can't be assigned`, true);
      return;
    }
    const lost = setKeys(capturing, combo);
    if (lost) toast(`${combo} was used by "${SHORTCUTS.find((s) => s.id === lost)?.label}", which now has no shortcut`);
    capturing = '';
    render();
  },
  true,
);
