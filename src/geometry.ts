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

const r3 = (v: number) => Math.round(v * 1000) / 1000;

/** Point on a circle at angle a (degrees, 0 = right, counter-clockwise). */
export function arcPoint(cx: number, cy: number, r: number, a: number): Pt {
  const t = (a * Math.PI) / 180;
  return { x: cx + r * Math.cos(t), y: cy - r * Math.sin(t) };
}

/** Counter-clockwise sweep from a1 to a2 in degrees (0 < sweep <= 360). */
export function arcSweep(a1: number, a2: number): number {
  const s = (((a2 - a1) % 360) + 360) % 360;
  return s < 1e-6 ? 360 : s;
}

/** Angle of p seen from c, in degrees 0..360 (0 = right, counter-clockwise). */
export function angleOf(c: Pt, p: Pt): number {
  const a = (Math.atan2(-(p.y - c.y), p.x - c.x) * 180) / Math.PI;
  return (a + 360) % 360;
}

/** SVG path data for a centre-point arc. */
export function arcPathD(cx: number, cy: number, r: number, a1: number, a2: number): string {
  const s = arcSweep(a1, a2);
  const p1 = arcPoint(cx, cy, r, a1);
  if (s >= 359.999) {
    const pm = arcPoint(cx, cy, r, a1 + 180);
    return `M ${r3(p1.x)} ${r3(p1.y)} A ${r3(r)} ${r3(r)} 0 1 0 ${r3(pm.x)} ${r3(pm.y)} A ${r3(r)} ${r3(r)} 0 1 0 ${r3(p1.x)} ${r3(p1.y)}`;
  }
  const p2 = arcPoint(cx, cy, r, a2);
  return `M ${r3(p1.x)} ${r3(p1.y)} A ${r3(r)} ${r3(r)} 0 ${s > 180 ? 1 : 0} 0 ${r3(p2.x)} ${r3(p2.y)}`;
}

/** Points along an arc, for bounding boxes. */
export function arcPoints(cx: number, cy: number, r: number, a1: number, a2: number): Pt[] {
  const s = arcSweep(a1, a2);
  const n = Math.max(2, Math.ceil(s / 10));
  return Array.from({ length: n + 1 }, (_, i) => arcPoint(cx, cy, r, a1 + (s * i) / n));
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
    case 'arc':
      return arcPoints(p.cx, p.cy, p.r, p.a1, p.a2);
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
    case 'location':
      return { x1: it.x, y1: it.y, x2: it.x + it.w, y2: it.y + it.h };
    case 'circle':
      return { x1: it.cx - it.r, y1: it.cy - it.r, x2: it.cx + it.r, y2: it.cy + it.r };
    case 'arc':
      return boxOfPoints(arcPoints(it.cx, it.cy, it.r, it.a1, it.a2));
    case 'jump':
      return jumpBox(it);
    case 'text': {
      const s = it.size ?? 3.5;
      const lines = it.text.split('\n');
      const w = Math.max(1, ...lines.map((l) => l.length)) * s * 0.6;
      const x1 = it.align === 'end' ? it.x - w : it.align === 'middle' ? it.x - w / 2 : it.x;
      return { x1, y1: it.y - s, x2: x1 + w, y2: it.y + (lines.length - 1) * s * 1.2 };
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
    case 'jump':
      it.x = round(it.x + dx);
      it.y = round(it.y + dy);
      break;
    case 'rect':
    case 'location':
      it.x = round(it.x + dx);
      it.y = round(it.y + dy);
      break;
    case 'circle':
    case 'arc':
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


/** Shift an SVG path's absolute coordinates (relative commands move with their start point). */
export function translatePath(d: string, dx: number, dy: number): string {
  const r = (v: number) => String(Math.round(v * 1000) / 1000);
  // x/y pattern of each command's parameters: x, y, or '-' for a value that is not a coordinate
  const shape: Record<string, string> = { M: 'xy', L: 'xy', T: 'xy', H: 'x', V: 'y', C: 'xyxyxy', S: 'xyxy', Q: 'xyxy', A: '-----xy' };
  const tokens = d.match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?/g) ?? [];
  const out: string[] = [];
  let cmd = '';
  let k = 0;
  let first = true;
  for (const t of tokens) {
    if (/[a-zA-Z]/.test(t)) {
      cmd = t;
      k = 0;
      out.push(t);
      continue;
    }
    const v = Number(t);
    const up = cmd.toUpperCase();
    const pat = shape[up];
    const role = pat ? pat[k % pat.length] : '-';
    // only absolute commands move; the very first relative "m" is absolute too
    const absolute = cmd === up || (cmd === 'm' && first && k < 2);
    out.push(absolute && role === 'x' ? r(v + dx) : absolute && role === 'y' ? r(v + dy) : t);
    k++;
    if (pat && k % pat.length === 0) first = false;
  }
  return out.join(' ');
}

/**
 * Drawing a centre-point arc: centre, then start point, then end point. The
 * arc follows the way the cursor turned around the centre, so it can be drawn
 * clockwise or counter-clockwise; it is stored counter-clockwise.
 */
export class ArcDraft {
  private acc = 0;
  private last = 0;

  begin(c: Pt, start: Pt): void {
    this.acc = 0;
    this.last = angleOf(c, start);
  }

  track(c: Pt, p: Pt): void {
    if (p.x === c.x && p.y === c.y) return;
    const a = angleOf(c, p);
    const d = ((a - this.last + 540) % 360) - 180;
    this.acc += d;
    this.last = a;
  }

  /** The angle at the cursor end of a result. */
  endAngle(a: { a1: number; a2: number }): number {
    return this.acc >= 0 ? a.a2 : a.a1;
  }

  /** The arc from start to the cursor; angleStep snaps the end angle (e.g. 15 with Shift). */
  result(c: Pt, start: Pt, p: Pt, angleStep = 0): { cx: number; cy: number; r: number; a1: number; a2: number } {
    const r = Math.hypot(start.x - c.x, start.y - c.y);
    const a0 = Math.round(angleOf(c, start) * 10) / 10;
    let ae = angleOf(c, p);
    ae = angleStep ? (Math.round(ae / angleStep) * angleStep) % 360 : Math.round(ae * 10) / 10;
    return this.acc >= 0 ? { cx: c.x, cy: c.y, r, a1: a0, a2: ae } : { cx: c.x, cy: c.y, r, a1: ae, a2: a0 };
  }
}

/** Point at fraction t (0..1) of a polyline's length, and the direction of its segment there. */
export function pointAlong(pts: Pt[], t: number): { p: Pt; dx: number; dy: number } {
  const lens = pts.slice(1).map((q, i) => Math.hypot(q.x - pts[i].x, q.y - pts[i].y));
  const total = lens.reduce((a, b) => a + b, 0);
  if (!total) return { p: { ...pts[0] }, dx: 1, dy: 0 };
  let d = Math.max(0, Math.min(1, t)) * total;
  for (let i = 0; i < lens.length; i++) {
    if (d <= lens[i] || i === lens.length - 1) {
      const a = pts[i];
      const b = pts[i + 1];
      const f = lens[i] ? Math.min(1, d / lens[i]) : 0;
      return { p: { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f }, dx: b.x - a.x, dy: b.y - a.y };
    }
    d -= lens[i];
  }
  return { p: { ...pts[0] }, dx: 1, dy: 0 };
}

/** Fraction of a polyline's length at the point nearest to p. */
export function fractionNearest(pts: Pt[], p: Pt): number {
  let best = Infinity;
  let bestD = 0;
  let acc = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const f = len ? Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / (len * len))) : 0;
    const q = { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
    const dd = Math.hypot(p.x - q.x, p.y - q.y);
    if (dd < best) {
      best = dd;
      bestD = acc + f * len;
    }
    acc += len;
  }
  return acc ? Math.round((bestD / acc) * 10000) / 10000 : 0.5;
}

/** Index k of the segment pts[k]–pts[k+1] closest to p. */
export function nearestSegment(pts: Pt[], p: Pt): number {
  let best = 0;
  let bestD = Infinity;
  for (let k = 0; k < pts.length - 1; k++) {
    const d = distToSegment(p, pts[k], pts[k + 1]);
    if (d < bestD) {
      bestD = d;
      best = k;
    }
  }
  return best;
}

export function distToSegment(p: Pt, a: Pt, b: Pt): number {
  const lx = b.x - a.x;
  const ly = b.y - a.y;
  const l2 = lx * lx + ly * ly;
  const t = l2 ? Math.max(0, Math.min(1, ((p.x - a.x) * lx + (p.y - a.y) * ly) / l2)) : 0;
  return Math.hypot(p.x - (a.x + t * lx), p.y - (a.y + t * ly));
}

/**
 * Drag one segment of a wire. A horizontal segment moves only up or down and
 * a vertical one only sideways, so the segments either side just stretch.
 * The wire's two ends never move: when the dragged segment is the first or
 * last one, a short leg is added so the end stays on its connection point.
 */
export function moveSegment(orig: Pt[], k: number, dx: number, dy: number): Pt[] {
  const last = orig.length - 1;
  const a = orig[k];
  const b = orig[k + 1];
  if (!b) return orig.map((p) => ({ ...p }));
  let mx = dx;
  let my = dy;
  if (a.y === b.y && a.x !== b.x) mx = 0;
  else if (a.x === b.x && a.y !== b.y) my = 0;
  if (!mx && !my) return orig.map((p) => ({ ...p }));
  const out: Pt[] = orig.slice(0, k).map((p) => ({ ...p }));
  if (k === 0) out.push({ ...a });
  out.push({ x: round(a.x + mx), y: round(a.y + my) }, { x: round(b.x + mx), y: round(b.y + my) });
  if (k + 1 === last) out.push({ ...b });
  out.push(...orig.slice(k + 2).map((p) => ({ ...p })));
  return simplifyPath(out);
}

/** The offset moveSegment actually applies (perpendicular to the segment). */
export function segmentShift(orig: Pt[], k: number, dx: number, dy: number): Pt {
  const a = orig[k];
  const b = orig[k + 1];
  if (!b) return { x: 0, y: 0 };
  if (a.y === b.y && a.x !== b.x) return { x: 0, y: dy };
  if (a.x === b.x && a.y !== b.y) return { x: dx, y: 0 };
  return { x: dx, y: dy };
}

/** Outline of a jump point: the arrow and its name. */
export function jumpBox(it: { x: number; y: number; name: string; rot?: number }): Box {
  const w = Math.max(2, it.name.length * 3.5 * 0.62, 6);
  switch (it.rot ?? 0) {
    case 90:
      return { x1: it.x - w / 2, y1: it.y - 11, x2: it.x + w / 2, y2: it.y };
    case 180:
      return { x1: it.x - 4.5 - w, y1: it.y - 3.5, x2: it.x, y2: it.y + 4.5 };
    case 270:
      return { x1: it.x - w / 2, y1: it.y, x2: it.x + w / 2, y2: it.y + 11 };
    default:
      return { x1: it.x, y1: it.y - 3.5, x2: it.x + 4.5 + w, y2: it.y + 4.5 };
  }
}
