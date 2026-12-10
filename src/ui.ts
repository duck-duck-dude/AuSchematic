let timer: number | undefined;

export function toast(msg: string, error = false): void {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.toggle('error', error);
  el.classList.add('show');
  window.clearTimeout(timer);
  timer = window.setTimeout(() => el.classList.remove('show'), error ? 5000 : 2200);
}

export function h(html: string): HTMLElement {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild as HTMLElement;
}

export function download(name: string, text: string, type = 'application/json'): void {
  const blob = new Blob([text], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export function safeFileName(s: string): string {
  return s.replace(/[^\w\- .]+/g, '_').trim() || 'project';
}

/**
 * A small modal question with your own buttons. Resolves with the value of
 * the button pressed, or '' when closed with Esc or a click outside.
 */
export function ask(title: string, text: string, buttons: { label: string; value: string; kind?: 'primary' | 'danger' }[]): Promise<string> {
  return new Promise((resolve) => {
    const back = document.createElement('div');
    back.className = 'askback';
    back.innerHTML = `<div class="askbox" role="dialog" aria-modal="true"><h3></h3><p></p><div class="btnrow">${buttons
      .map((b, i) => `<button data-i="${i}" class="${b.kind ?? ''}">${b.label.replace(/</g, '&lt;')}</button>`)
      .join('')}</div></div>`;
    back.querySelector('h3')!.textContent = title;
    back.querySelector('p')!.textContent = text;
    const done = (v: string) => {
      back.remove();
      window.removeEventListener('keydown', onKey, true);
      resolve(v);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        done('');
      }
    };
    back.addEventListener('mousedown', (e) => {
      if (e.target === back) done('');
    });
    back.addEventListener('click', (e) => {
      const i = (e.target as HTMLElement).closest<HTMLElement>('[data-i]')?.dataset.i;
      if (i !== undefined) done(buttons[Number(i)].value);
    });
    window.addEventListener('keydown', onKey, true);
    document.body.appendChild(back);
    back.querySelector<HTMLElement>('.primary, button')?.focus();
  });
}
