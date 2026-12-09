import { snap, type Item, type Pt, type SymbolDef, type SymbolItem, type Prim } from './model';

export function transformPoint(it: Pick<SymbolItem, 'x' | 'y' | 'rot' | 'mirror'>, p: Pt): Pt {
  let x = it.mirror ? -p.x : p.x;
  let y = p.y;
  switch (it.rot) {
    case 90:
      [x, y] = [-y, x];
      break;
    case 180:
      [x, y] = [-x, -y];
      break;
    case 270:
      [x, y] = [y, -x];
      break;
  }
  return { x: round(it.x + x), y: round(it.y + y) };
}

export function round(v: number): number {
  return Math.round(v * 1000) / 1000;
}

export function symbolConns(it: SymbolItem, def: SymbolDef | undefined): Pt[] {
  if (!def) return [];
  return def.conns.map((c) => transformPoint(it, c));
}

export type Box = { x1: number; y1: number; x2: number; y2: number };

export function boxOfPoints(pts: Pt[]): Box {
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  return { x1: Math.min(...xs), y1: Math.min(...ys), x2: Math.max(...xs), y2: Math.max(...ys) };
}

/** Points that roughly outline a primitive, used for bounding boxes. */
export function primPoints(p: Prim): Pt[] {
  switch (p.t) {
    case 'line':
      return [{ x: p.x1, y: p.y1 }, { x: p.x2, y: p.y2 }];
    case 'rect':
      return [{ x: p.x, y: p.y }, { x: p.x + p.w, y: p.y + p.h }];
    case 'circle':
      return [{ x: p.cx - p.r, y: p.cy - p.r }, { x: p.cx + p.r, y: p.cy + p.r }];
    case 'poly': {
      const out: Pt[] = [];
      for (let i = 0; i + 1 < p.pts.length; i += 2) out.push({ x: p.pts[i], y: p.pts[i + 1] });
      return out;
    }
    case 'path': {
      const nums = (p.d.match(/-?\d*\.?\d+/g) ?? []).map(Number);
      const out: Pt[] = [];
      // only take absolute M/L pairs as a rough estimate
      for (let i = 0; i + 1 < Math.min(nums.length, 4); i += 2) out.push({ x: nums[i], y: nums[i + 1] });
      return out;
    }
    case 'text': {
      const s = p.size ?? 3.5;
      const w = p.text.length * s * 0.6;
      const x0 = p.anchor === 'start' ? p.x : p.anchor === 'end' ? p.x - w : p.x - w / 2;
      return [{ x: x0, y: p.y - s }, { x: x0 + w, y: p.y }];
    }
  }
}

export function itemBox(it: Item, def?: SymbolDef): Box {
  switch (it.kind) {
    case 'symbol': {
      const local = def ? def.prims.flatMap(primPoints).concat(def.conns) : [{ x: 0, y: 0 }];
      const b = boxOfPoints(local.length ? local : [{ x: 0, y: 0 }]);
      return boxOfPoints([
        transformPoint(it, { x: b.x1, y: b.y1 }),
        transformPoint(it, { x: b.x2, y: b.y2 }),
      ]);
    }
    case 'wire':
    case 'polyline':
    case 'line':
    case 'cable':
      return boxOfPoints(it.pts);
    case 'rect':
      return { x1: it.x, y1: it.y, x2: it.x + it.w, y2: it.y + it.h };
    case 'circle':
      return { x1: it.cx - it.r, y1: it.cy - it.r, x2: it.cx + it.r, y2: it.cy + it.r };
    case 'text': {
      const s = it.size ?? 3.5;
      return { x1: it.x, y1: it.y - s, x2: it.x + it.text.length * s * 0.6, y2: it.y };
    }
  }
}

export function boxInside(inner: Box, outer: Box): boolean {
  return inner.x1 >= outer.x1 && inner.y1 >= outer.y1 && inner.x2 <= outer.x2 && inner.y2 <= outer.y2;
}

export function normBox(a: Pt, b: Pt): Box {
  return { x1: Math.min(a.x, b.x), y1: Math.min(a.y, b.y), x2: Math.max(a.x, b.x), y2: Math.max(a.y, b.y) };
}

/** Move an item by dx, dy in place. */
export function translateItem(it: Item, dx: number, dy: number): void {
  const mv = (p: Pt) => {
    p.x = round(p.x + dx);
    p.y = round(p.y + dy);
  };
  switch (it.kind) {
    case 'symbol':
    case 'text':
      it.x = round(it.x + dx);
      it.y = round(it.y + dy);
      break;
    case 'rect':
      it.x = round(it.x + dx);
      it.y = round(it.y + dy);
      break;
    case 'circle':
      it.cx = round(it.cx + dx);
      it.cy = round(it.cy + dy);
      break;
    case 'wire':
    case 'polyline':
    case 'line':
    case 'cable':
      it.pts.forEach(mv);
      break;
  }
}

/**
 * The orthogonal route from a to b used while drawing wires: go along the
 * dominant axis first, then turn. Returns the intermediate corner (if any).
 */
export function orthoCorner(a: Pt, b: Pt, horizontalFirst: boolean): Pt | null {
  if (a.x === b.x || a.y === b.y) return null;
  return horizontalFirst ? { x: b.x, y: a.y } : { x: a.x, y: b.y };
}

/** Remove duplicate consecutive points and collinear middle points. */
export function simplifyPath(pts: Pt[]): Pt[] {
  const out: Pt[] = [];
  for (const p of pts) {
    const last = out[out.length - 1];
    if (last && last.x === p.x && last.y === p.y) continue;
    out.push({ ...p });
  }
  for (let i = out.length - 2; i >= 1; i--) {
    const a = out[i - 1];
    const b = out[i];
    const c = out[i + 1];
    if ((a.x === b.x && b.x === c.x) || (a.y === b.y && b.y === c.y)) out.splice(i, 1);
  }
  return out;
}

export function dist(a: Pt, b: Pt): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** Keep a wire orthogonal while one or both of its ends follow a moving symbol. */
export function stretchWire(orig: Pt[], ends: number[], dx: number, dy: number): Pt[] {
  const pts = orig.map((p) => ({ ...p }));
  const last = pts.length - 1;
  if (ends.length === 2 || last === 0) return pts.map((p) => ({ x: round(p.x + dx), y: round(p.y + dy) }));
  const i = ends[0];
  const j = i === 0 ? 1 : last - 1; // neighbour of the moving end
  const vertical = orig[i].x === orig[j].x;
  const moved = { x: round(orig[i].x + dx), y: round(orig[i].y + dy) };
  if (pts.length === 2) {
    const fixed = pts[j];
    if (moved.x === fixed.x || moved.y === fixed.y) {
      pts[i] = moved;
      return pts;
    }
    // turn a straight wire into a Z-shape
    let route: Pt[];
    if (vertical) {
      const midY = snap((moved.y + fixed.y) / 2);
      route = [fixed, { x: fixed.x, y: midY }, { x: moved.x, y: midY }, moved];
    } else {
      const midX = snap((moved.x + fixed.x) / 2);
      route = [fixed, { x: midX, y: fixed.y }, { x: midX, y: moved.y }, moved];
    }
    return simplifyPath(i === 0 ? route.reverse() : route);
  }
  pts[i] = moved;
  if (vertical) pts[j].x = moved.x;
  else pts[j].y = moved.y;
  return simplifyPath(pts);
}

