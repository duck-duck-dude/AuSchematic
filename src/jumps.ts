// Jump points (Eplan "interruption points"): a wire that leaves one place and
// carries on somewhere else, on the same sheet or another one. Jump points
// with the same name belong together. Clicking one goes to the next.
import type { JumpItem, Project } from './model';
import { zoneOf } from './render';

export interface JumpRef {
  sheetId: string;
  /** Grid location on its sheet, e.g. "C4" ('' without a border). */
  zone: string;
  /** 1-based page number. */
  page: number;
  sheetName: string;
  item: JumpItem;
}

/** Every jump point named `name`, in page order. */
export function jumpsNamed(p: Project, name: string): JumpRef[] {
  const key = name.trim();
  const out: JumpRef[] = [];
  if (!key) return out;
  p.sheets.forEach((s, i) => {
    for (const it of s.items) if (it.kind === 'jump' && it.name.trim() === key) out.push({ sheetId: s.id, page: i + 1, zone: zoneOf(s, it.x, it.y), sheetName: s.name, item: it });
  });
  return out;
}

/** The other jump points sharing this one's name. */
export function jumpPartners(p: Project, it: JumpItem): JumpRef[] {
  return jumpsNamed(p, it.name).filter((r) => r.item.id !== it.id);
}

/** The partner a click on `it` goes to: the next one in page order, wrapping round. */
export function nextJump(p: Project, it: JumpItem): JumpRef | undefined {
  const all = jumpsNamed(p, it.name);
  if (all.length < 2) return undefined;
  const i = all.findIndex((r) => r.item.id === it.id);
  return all[(i + 1) % all.length];
}

/** "Page / grid location" of a jump point, e.g. "3 / C4". */
export function jumpWhere(r: JumpRef): string {
  return r.zone ? `${r.page} / ${r.zone}` : String(r.page);
}

/** Cross-reference text under the name: where the partners are, e.g. "→ 3 / C4" or "→ 2 / A1, 5 / B6". */
export function jumpRefText(p: Project, it: JumpItem): string {
  const where = [...new Set(jumpPartners(p, it).map(jumpWhere))];
  return where.length ? `→ ${where.join(', ')}` : '→ ?';
}

/** Name for a new jump point: one that is still waiting for its partner, else the next free letter. */
export function nextJumpName(p: Project): string {
  const count = new Map<string, number>();
  for (const s of p.sheets) for (const it of s.items) if (it.kind === 'jump') count.set(it.name.trim(), (count.get(it.name.trim()) ?? 0) + 1);
  for (const [name, n] of count) if (n === 1 && name) return name;
  for (let i = 0; i < 26 * 27; i++) {
    const name = i < 26 ? String.fromCharCode(65 + i) : String.fromCharCode(64 + Math.floor(i / 26)) + String.fromCharCode(65 + (i % 26));
    if (!count.has(name)) return name;
  }
  return 'J';
}
