import type { Item, Project } from './model';

function allItems(p: Project): Item[] {
  return p.sheets.flatMap((s) => s.items);
}

/** Next free device tag for a prefix across the whole project, e.g. -Q3. */
export function nextTag(p: Project, prefix: string | undefined, extraTaken: string[] = []): string | undefined {
  if (!prefix) return undefined;
  const re = new RegExp(`^-${prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\d+)$`);
  let max = 0;
  const tags = allItems(p)
    .map((i) => (i.kind === 'symbol' ? i.tag : undefined))
    .concat(extraTaken);
  for (const t of tags) {
    const m = t && re.exec(t);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `-${prefix}${max + 1}`;
}

/** Next free cable number, e.g. -W4. */
export function nextCableNo(p: Project, extraTaken: string[] = []): string {
  let max = 0;
  const nos = allItems(p)
    .map((i) => (i.kind === 'cable' ? i.cableNo : undefined))
    .concat(extraTaken);
  for (const t of nos) {
    const m = t && /^-?W(\d+)$/.exec(t);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `-W${max + 1}`;
}
