// Built-in symbol library, drawn after IEC 60617 conventions.
// Symbols are drawn vertically (supply at the top), on a 5 mm grid, with
// connection points on grid positions so wires snap cleanly.
import type { ConnPoint, Prim, SymbolDef } from '../model';
import { EXTENDED_CATEGORIES, EXTENDED_SYMBOLS } from './extended';

const L = (x1: number, y1: number, x2: number, y2: number, extra: Partial<Extract<Prim, { t: 'line' }>> = {}): Prim => ({ t: 'line', x1, y1, x2, y2, ...extra });
const C = (cx: number, cy: number, r: number, fill = false): Prim => ({ t: 'circle', cx, cy, r, fill });
const R = (x: number, y: number, w: number, h: number, fill = false): Prim => ({ t: 'rect', x, y, w, h, fill });
const T = (x: number, y: number, text: string, size = 3.5, anchor: 'start' | 'middle' | 'end' = 'middle'): Prim => ({ t: 'text', x, y, text, size, anchor });
const P = (d: string, fill = false): Prim => ({ t: 'path', d, fill });

const POLE_GAP = 10;

/** Fixed + moving contact of a switching device at horizontal offset dx. */
type ContactMark = 'breaker' | 'disconnector' | 'loadbreak' | 'contactor' | 'none';

function contact(dx: number, mark: ContactMark): Prim[] {
  const p: Prim[] = [
    L(dx, 0, dx, 6), // to fixed contact
    L(dx, 15, dx - 5, 6.5), // moving blade
    L(dx, 15, dx, 20), // to pivot / bottom terminal
  ];
  if (mark === 'breaker') {
    p.push(L(dx - 1.2, 4.8, dx + 1.2, 7.2), L(dx - 1.2, 7.2, dx + 1.2, 4.8));
  } else if (mark === 'disconnector') {
    p.push(L(dx - 1.5, 6, dx + 1.5, 6));
  } else if (mark === 'loadbreak') {
    p.push(L(dx - 1.5, 6, dx + 1.5, 6), C(dx, 4.2, 1.1));
  } else if (mark === 'contactor') {
    p.push(P(`M ${dx} 6 A 1.4 1.4 0 0 1 ${dx} 3.2`));
  }
  return p;
}

/** n-pole switching device with mechanical linkage. */
function multiPole(n: number, mark: ContactMark, extra: (dx: number) => Prim[] = () => []): { prims: Prim[]; conns: ConnPoint[] } {
  const prims: Prim[] = [];
  const conns: ConnPoint[] = [];
  for (let i = 0; i < n; i++) {
    const dx = i * POLE_GAP;
    prims.push(...contact(dx, mark), ...extra(dx));
    const a = i * 2 + 1;
    conns.push({ x: dx, y: 0, name: String(a) }, { x: dx, y: 20, name: String(a + 1) });
  }
  if (n > 1) prims.push(L(-2.5, 10.75, (n - 1) * POLE_GAP - 2.5, 10.75, { dash: true }));
  return { prims, conns };
}

function earthBars(y: number, x = 0): Prim[] {
  return [L(x - 4, y, x + 4, y), L(x - 2.6, y + 1.5, x + 2.6, y + 1.5), L(x - 1.2, y + 3, x + 1.2, y + 3)];
}

/** Slashes across a vertical line at x, centred on y: IEC n-conductor notation. */
function slashes(x: number, y: number, n: number): Prim[] {
  const out: Prim[] = [];
  const step = 1.6;
  const start = y - ((n - 1) * step) / 2;
  for (let i = 0; i < n; i++) out.push(L(x - 2, start + i * step + 1.2, x + 2, start + i * step - 1.2));
  return out;
}

/**
 * Protection relays have an unnamed connection point in the middle of each
 * side, so wires can come in wherever suits the drawing; name them per
 * instance with the connection point labels.
 */
const RELAY_SIDES = (halfW: number, halfH: number): ConnPoint[] => [
  { x: 0, y: 0 },
  { x: halfW, y: halfH },
  { x: 0, y: 2 * halfH },
  { x: -halfW, y: halfH },
];

function relayBox(id: string, name: string, fn: string): SymbolDef {
  return {
    id,
    name,
    category: 'Protection relays',
    tagPrefix: 'F',
    prims: [R(-10, 0, 20, 10), T(0, 6.4, fn, 4.2)],
    conns: RELAY_SIDES(10, 5),
    tagPos: { x: 11, y: -2.5 },
  };
}

const defs: SymbolDef[] = [];
const add = (d: SymbolDef) => defs.push(d);

// ---------------- Connections / junctions ----------------
add({ id: 'jn.dot', name: 'Junction dot', category: 'Connections', junction: true, prims: [C(0, 0, 0.9, true)], conns: [{ x: 0, y: 0 }] });
add({ id: 'jn.corner', name: 'Corner (right angle)', category: 'Connections', junction: true, prims: [{ t: 'poly', pts: [5, 0, 0, 0, 0, 5] }], conns: [{ x: 5, y: 0 }, { x: 0, y: 5 }] });
add({ id: 'jn.tee', name: 'T-junction', category: 'Connections', junction: true, prims: [L(-5, 0, 5, 0), L(0, 0, 0, 5), C(0, 0, 0.9, true)], conns: [{ x: -5, y: 0 }, { x: 5, y: 0 }, { x: 0, y: 5 }] });
add({ id: 'jn.cross', name: 'Cross junction', category: 'Connections', junction: true, prims: [L(-5, 0, 5, 0), L(0, -5, 0, 5), C(0, 0, 0.9, true)], conns: [{ x: -5, y: 0 }, { x: 5, y: 0 }, { x: 0, y: -5 }, { x: 0, y: 5 }] });
add({ id: 'jn.hop', name: 'Crossing, not connected', category: 'Connections', junction: true, prims: [L(-5, 0, 5, 0), L(0, -5, 0, -1.6), P('M 0 -1.6 A 1.6 1.6 0 0 1 0 1.6'), L(0, 1.6, 0, 5)], conns: [{ x: -5, y: 0 }, { x: 5, y: 0 }, { x: 0, y: -5 }, { x: 0, y: 5 }] });
for (const n of [2, 3, 4, 5]) {
  add({ id: `jn.multi${n}`, name: `${n}-conductor cable (single-line)`, category: 'Connections', junction: true, prims: [L(0, 0, 0, 10, { w: 0.5 }), ...slashes(0, 5, n)], conns: [{ x: 0, y: 0 }, { x: 0, y: 10 }] });
}
add({ id: 'jn.multiN', name: 'n-conductor cable (single-line)', category: 'Connections', junction: true, prims: [L(0, 0, 0, 10, { w: 0.5 }), ...slashes(0, 5, 1), T(3, 5.5, 'n', 3, 'start')], conns: [{ x: 0, y: 0 }, { x: 0, y: 10 }] });
for (const n of [2, 3, 4]) {
  const prims: Prim[] = [];
  const conns: ConnPoint[] = [];
  const mid = ((n - 1) * 5) / 2;
  for (let i = 0; i < n; i++) {
    prims.push(L(i * 5, 0, i * 5, 3), L(i * 5, 3, mid, 10));
    conns.push({ x: i * 5, y: 0, name: `L${i + 1}` });
  }
  prims.push(L(mid, 10, mid, 20, { w: 0.5 }), ...slashes(mid, 15, n));
  conns.push({ x: mid, y: 20, name: 'cable' });
  // keep the bundle end on the grid
  if (mid % 5 !== 0) continue;
  add({ id: `jn.bundle${n}`, name: `Multiplex ${n} wires into cable`, category: 'Connections', junction: true, prims, conns });
}
{
  // 2 and 4 wire bundles have an off-grid centre: draw them with a dog-leg.
  for (const n of [2, 4]) {
    const prims: Prim[] = [];
    const conns: ConnPoint[] = [];
    const end = n === 2 ? 5 : 10;
    for (let i = 0; i < n; i++) {
      prims.push(L(i * 5, 0, i * 5, 3), L(i * 5, 3, end, 10));
      conns.push({ x: i * 5, y: 0, name: `L${i + 1}` });
    }
    prims.push(L(end, 10, end, 20, { w: 0.5 }), ...slashes(end, 15, n));
    conns.push({ x: end, y: 20, name: 'cable' });
    add({ id: `jn.bundle${n}`, name: `Multiplex ${n} wires into cable`, category: 'Connections', junction: true, prims, conns });
  }
}
add({ id: 'jn.terminal', name: 'Terminal', category: 'Connections', tagPrefix: 'X', prims: [L(0, 0, 0, 3.8), C(0, 5, 1.2), L(0, 6.2, 0, 10)], conns: [{ x: 0, y: 0 }, { x: 0, y: 10 }], tagPos: { x: 3, y: 6 } });
add({ id: 'jn.offsheet', name: 'Off-sheet reference', category: 'Connections', tagPrefix: '', prims: [L(0, 0, 0, 4), { t: 'poly', pts: [-2, 4, 2, 4, 0, 7], closed: true, fill: true }], conns: [{ x: 0, y: 0 }], tagPos: { x: 3, y: 7 } });
add({ id: 'jn.busbar', name: 'Busbar (5 taps)', category: 'Connections', tagPrefix: 'BB', prims: [L(0, 0, 40, 0, { w: 1.2 })], conns: [0, 10, 20, 30, 40].map((x) => ({ x, y: 0 })), tagPos: { x: 0, y: -2 } });
add({ id: 'jn.earth', name: 'Earth', category: 'Connections', junction: false, prims: [L(0, 0, 0, 5), ...earthBars(5)], conns: [{ x: 0, y: 0 }] });
add({ id: 'jn.pe', name: 'Protective earth', category: 'Connections', prims: [L(0, 0, 0, 3), C(0, 7, 4), ...earthBars(5.5)], conns: [{ x: 0, y: 0 }] });

// ---------------- Circuit breakers & switchgear ----------------
for (const n of [1, 2, 3, 4]) {
  const m = multiPole(n, 'breaker');
  add({ id: `cb.${n}p`, name: `Circuit breaker ${n}-pole`, category: 'Circuit breakers', tagPrefix: 'Q', ...m, tagPos: { x: (n - 1) * POLE_GAP + 4, y: 10 } });
}
for (const n of [1, 2, 3, 4]) {
  // Thermal-magnetic (MCB/MCCB) with overload and short-circuit releases.
  const m = multiPole(n, 'breaker');
  const last = (n - 1) * POLE_GAP;
  m.prims.push(R(-8, 8, 3, 5), P(`M -7.6 12.5 L -6.5 9.6 L -5.4 12.5`), L(-5, 10.75, -2.5, 10.75, { dash: true }));
  add({ id: `cb.tm${n}p`, name: `MCB thermal-magnetic ${n}-pole`, category: 'Circuit breakers', tagPrefix: 'Q', ...m, tagPos: { x: last + 4, y: 10 } });
}
for (const n of [2, 4]) {
  const m = multiPole(n, 'breaker');
  const last = (n - 1) * POLE_GAP;
  m.prims.push({ t: 'path', d: `M -3 16.5 A ${last / 2 + 3} 2 0 1 0 ${last + 3} 16.5 A ${last / 2 + 3} 2 0 1 0 -3 16.5` });
  add({ id: `cb.rcd${n}p`, name: `RCD / RCBO ${n}-pole`, category: 'Circuit breakers', tagPrefix: 'Q', ...m, tagPos: { x: last + 6, y: 10 } });
}
for (const n of [1, 3]) {
  add({ id: `sw.disc${n}p`, name: `Disconnector ${n}-pole`, category: 'Switchgear', tagPrefix: 'Q', ...multiPole(n, 'disconnector'), tagPos: { x: (n - 1) * POLE_GAP + 4, y: 10 } });
  add({ id: `sw.lbs${n}p`, name: `Switch-disconnector ${n}-pole`, category: 'Switchgear', tagPrefix: 'Q', ...multiPole(n, 'loadbreak'), tagPos: { x: (n - 1) * POLE_GAP + 4, y: 10 } });
  add({ id: `sw.cont${n}p`, name: `Contactor main contacts ${n}-pole`, category: 'Switchgear', tagPrefix: 'K', ...multiPole(n, 'contactor'), tagPos: { x: (n - 1) * POLE_GAP + 4, y: 10 } });
}
add({ id: 'sw.earthsw', name: 'Earthing switch', category: 'Switchgear', tagPrefix: 'Q', prims: [...contact(0, 'disconnector').slice(0, 2), L(0, 15, 0, 18), ...earthBars(18)], conns: [{ x: 0, y: 0 }], tagPos: { x: 4, y: 10 } });
add({ id: 'sw.hvcb', name: 'HV circuit breaker (single-line)', category: 'Switchgear', tagPrefix: 'Q', prims: [L(0, 0, 0, 6), R(-4, 6, 8, 8), L(0, 14, 0, 20)], conns: [{ x: 0, y: 0 }, { x: 0, y: 20 }], tagPos: { x: 6, y: 10 } });
add({ id: 'sw.hvcbw', name: 'HV circuit breaker, withdrawable', category: 'Switchgear', tagPrefix: 'Q', prims: [L(0, 0, 0, 3), P('M -2 1.5 L 0 3.5 L 2 1.5'), P('M -2 4 L 0 6 L 2 4'), R(-4, 6, 8, 8), P('M -2 16 L 0 14 L 2 16'), P('M -2 18.5 L 0 16.5 L 2 18.5'), L(0, 16.5, 0, 20)], conns: [{ x: 0, y: 0 }, { x: 0, y: 20 }], tagPos: { x: 6, y: 10 } });

// ---------------- Transmission / distribution & protection ----------------
add({ id: 'tl.recloser', name: 'Recloser', category: 'Transmission', tagPrefix: 'Q', prims: [L(0, 0, 0, 5), R(-5, 5, 10, 10), T(0, 11.4, 'R', 4.5), L(0, 15, 0, 20)], conns: [{ x: 0, y: 0 }, { x: 0, y: 20 }], tagPos: { x: 7, y: 10 } });
add({ id: 'tl.sectionaliser', name: 'Sectionaliser', category: 'Transmission', tagPrefix: 'Q', prims: [L(0, 0, 0, 5), R(-5, 5, 10, 10), T(0, 11.4, 'S', 4.5), L(0, 15, 0, 20)], conns: [{ x: 0, y: 0 }, { x: 0, y: 20 }], tagPos: { x: 7, y: 10 } });
add({ id: 'tl.ct', name: 'Current transformer (CT)', category: 'Transmission', tagPrefix: 'T', prims: [L(0, 0, 0, 20), C(0, 10, 3.5), L(3.5, 10, 10, 10)], conns: [{ x: 0, y: 0, name: 'P1' }, { x: 0, y: 20, name: 'P2' }, { x: 10, y: 10, name: 'S' }], tagPos: { x: -5, y: 8 } });
add({ id: 'tl.ct2', name: 'CT, two cores', category: 'Transmission', tagPrefix: 'T', prims: [L(0, 0, 0, 25), C(0, 10, 2.5), C(0, 15, 2.5), L(2.5, 10, 10, 10), L(2.5, 15, 10, 15)], conns: [{ x: 0, y: 0, name: 'P1' }, { x: 0, y: 25, name: 'P2' }, { x: 10, y: 10, name: '1S' }, { x: 10, y: 15, name: '2S' }], tagPos: { x: -5, y: 12 } });
add({ id: 'tl.vt', name: 'Voltage transformer (VT)', category: 'Transmission', tagPrefix: 'T', prims: [L(0, 0, 0, 5), C(0, 9, 4), C(0, 15, 4), L(0, 19, 0, 25)], conns: [{ x: 0, y: 0, name: 'A' }, { x: 0, y: 25, name: 'a' }], tagPos: { x: 6, y: 12 } });
add({ id: 'tl.vtearth', name: 'VT, earthed (to secondary)', category: 'Transmission', tagPrefix: 'T', prims: [L(0, 0, 0, 5), C(0, 9, 4), C(0, 15, 4), L(4, 15, 10, 15), L(-4, 9, -7, 9), L(-7, 9, -7, 11), ...earthBars(11, -7)], conns: [{ x: 0, y: 0, name: 'A' }, { x: 10, y: 15, name: 'a' }], tagPos: { x: 6, y: 8 } });
add({ id: 'tl.arrester', name: 'Surge arrester', category: 'Protective devices', tagPrefix: 'F', prims: [L(0, 0, 0, 5), R(-2.5, 5, 5, 10), L(0, 7, 0, 13), P('M -1.2 11 L 0 13 L 1.2 11'), L(0, 15, 0, 18), ...earthBars(18)], conns: [{ x: 0, y: 0 }], tagPos: { x: 5, y: 10 } });
add({ id: 'pd.fuse', name: 'Fuse', category: 'Protective devices', tagPrefix: 'F', prims: [L(0, 0, 0, 5), R(-2, 5, 4, 10), L(0, 5, 0, 15), L(0, 15, 0, 20)], conns: [{ x: 0, y: 0 }, { x: 0, y: 20 }], tagPos: { x: 4, y: 10 } });
add({ id: 'pd.fuse3', name: 'Fuse 3-pole', category: 'Protective devices', tagPrefix: 'F', prims: [0, 10, 20].flatMap((dx) => [L(dx, 0, dx, 20), R(dx - 2, 5, 4, 10)]), conns: [0, 10, 20].flatMap((dx) => [{ x: dx, y: 0 }, { x: dx, y: 20 }]), tagPos: { x: 24, y: 10 } });
add({ id: 'pd.dropout', name: 'Drop-out fuse (cut-out)', category: 'Protective devices', tagPrefix: 'F', prims: [L(0, 0, 0, 5), L(0, 15, -4, 6.5), { t: 'poly', pts: [-0.6, 13.6, -3.8, 6.8, -2.0, 6.0, 1.2, 12.8], closed: true }, L(-1.5, 5, 1.5, 5), L(0, 15, 0, 20)], conns: [{ x: 0, y: 0 }, { x: 0, y: 20 }], tagPos: { x: 4, y: 10 } });
add({ id: 'pd.fuseswitch', name: 'Fuse switch-disconnector', category: 'Protective devices', tagPrefix: 'Q', prims: [L(0, 0, 0, 6), L(-1.5, 6, 1.5, 6), L(0, 15, -5, 6.5), { t: 'poly', pts: [-1.2, 13.2, -4.2, 8.0, -2.6, 7.2, 0.4, 12.4], closed: true }, L(0, 15, 0, 20)], conns: [{ x: 0, y: 0 }, { x: 0, y: 20 }], tagPos: { x: 4, y: 10 } });
add({ id: 'pd.efi', name: 'Earth fault indicator', category: 'Protective devices', tagPrefix: 'P', prims: [L(0, 0, 0, 20), P('M -3 10 A 3 1.5 0 1 0 3 10 A 3 1.5 0 1 0 -3 10'), L(3, 10, 8, 10), R(8, 7.5, 5, 5), P('M 9.5 11.5 L 10.5 9 L 11.5 11.5')], conns: [{ x: 0, y: 0 }, { x: 0, y: 20 }], tagPos: { x: -4, y: 6 } });

add(relayBox('pr.oc', 'Overcurrent relay (50/51)', 'I>'));
add(relayBox('pr.ocinst', 'Instantaneous overcurrent (50)', 'I>>'));
add(relayBox('pr.ef', 'Earth fault relay (50N/51N)', 'Ie>'));
add(relayBox('pr.dir', 'Directional overcurrent (67)', 'I>→'));
add(relayBox('pr.diff', 'Differential relay (87)', 'Id>'));
add(relayBox('pr.dist', 'Distance relay (21)', 'Z<'));
add(relayBox('pr.uv', 'Undervoltage relay (27)', 'U<'));
add(relayBox('pr.ov', 'Overvoltage relay (59)', 'U>'));
add(relayBox('pr.freq', 'Frequency relay (81)', 'f<>'));
add(relayBox('pr.ar', 'Auto-reclose relay (79)', 'O→I'));
add(relayBox('pr.therm', 'Thermal overload relay (49)', 'θ>'));
add(relayBox('pr.trip', 'Trip / lockout relay (86)', 'LO'));
add(relayBox('pr.sync', 'Synchronism check relay (25)', 'Δφ'));
add(relayBox('pr.rp', 'Reverse power relay (32)', 'P←'));
add(relayBox('pr.nps', 'Negative sequence relay (46)', 'I2>'));
add(relayBox('pr.bf', 'Breaker failure relay (50BF)', 'BF'));
add(relayBox('pr.voc', 'Voltage-restrained overcurrent (51V)', 'I>U'));
add(relayBox('pr.diffT', 'Transformer differential (87T)', 'IdT>'));
add(relayBox('pr.diffB', 'Busbar differential (87B)', 'IdB>'));
add(relayBox('pr.diffL', 'Line differential (87L)', 'IdL>'));
// Generic ANSI device: a circle with the device number, set by the Rating line.
add({
  id: 'pr.ansi',
  name: 'Generic ANSI relay (editable number)',
  category: 'Protection relays',
  tagPrefix: 'F',
  prims: [C(0, 5, 5), T(0, 5.95, '{rating}', 2.7)],
  conns: RELAY_SIDES(5, 5),
  tagPos: { x: 6, y: -2.5 },
  rating: 'ANSI device no., e.g. 50/51, 87T, 21',
  ratingDefault: '50/51',
});
add({
  id: 'pr.ansibox',
  name: 'Multifunction relay (editable ANSI list)',
  category: 'Protection relays',
  tagPrefix: 'F',
  prims: [R(-15, 0, 30, 10), T(0, 6.1, '{rating}', 3)],
  conns: RELAY_SIDES(15, 5),
  tagPos: { x: 16, y: -2.5 },
  rating: 'ANSI functions, e.g. 50/51 50N/51N 79',
  ratingDefault: '50/51 50N/51N',
});

// ---------------- Transformers ----------------
add({ id: 'tr.2w', name: 'Transformer, two-winding', category: 'Transformers', tagPrefix: 'T', prims: [L(0, 0, 0, 4), C(0, 10, 6), C(0, 19, 6), L(0, 25, 0, 30)], conns: [{ x: 0, y: 0, name: 'HV' }, { x: 0, y: 30, name: 'LV' }], tagPos: { x: 8, y: 15 } });
add({ id: 'tr.dyn', name: 'Transformer Dyn (delta-star)', category: 'Transformers', tagPrefix: 'T', prims: [L(0, 0, 0, 4), C(0, 10, 6), C(0, 19, 6), { t: 'poly', pts: [0, 7.7, -2.2, 11.4, 2.2, 11.4], closed: true }, L(0, 20.5, 0, 17.5), L(0, 20.5, -2.2, 21.9), L(0, 20.5, 2.2, 21.9), T(2.8, 18.4, 'n', 2.2, 'start'), L(0, 25, 0, 30)], conns: [{ x: 0, y: 0, name: 'HV' }, { x: 0, y: 30, name: 'LV' }], tagPos: { x: 8, y: 15 } });
add({ id: 'tr.yyn', name: 'Transformer YNyn (star-star)', category: 'Transformers', tagPrefix: 'T', prims: [L(0, 0, 0, 4), C(0, 10, 6), C(0, 19, 6), L(0, 10, 0, 7), L(0, 10, -2.2, 11.4), L(0, 10, 2.2, 11.4), L(0, 20.5, 0, 17.5), L(0, 20.5, -2.2, 21.9), L(0, 20.5, 2.2, 21.9), L(0, 25, 0, 30)], conns: [{ x: 0, y: 0, name: 'HV' }, { x: 0, y: 30, name: 'LV' }], tagPos: { x: 8, y: 15 } });
add({ id: 'tr.3w', name: 'Transformer, three-winding', category: 'Transformers', tagPrefix: 'T', prims: [L(0, 0, 0, 4), C(0, 10, 6), C(-5, 18, 6), C(5, 18, 6), L(-5, 24, -5, 30), L(5, 24, 5, 30)], conns: [{ x: 0, y: 0, name: 'HV' }, { x: -5, y: 30, name: 'MV' }, { x: 5, y: 30, name: 'LV' }], tagPos: { x: 12, y: 12 } });
add({ id: 'tr.auto', name: 'Autotransformer', category: 'Transformers', tagPrefix: 'T', prims: [L(0, 0, 0, 5), P('M -4.47 15 A 6 6 0 1 1 4.47 15'), C(0, 19, 6), L(0, 25, 0, 30)], conns: [{ x: 0, y: 0, name: 'HV' }, { x: 0, y: 30, name: 'LV' }], tagPos: { x: 8, y: 15 } });
{
  const bumps = (y: number, sweep: 0 | 1) => `M -10 ${y} ` + Array.from({ length: 4 }, () => `a 2.5 2.5 0 0 ${sweep} 5 0`).join(' ');
  add({ id: 'tr.winding', name: 'Transformer, winding form (1-ph)', category: 'Transformers', tagPrefix: 'T', prims: [L(-10, 0, -10, 8), L(10, 0, 10, 8), P(bumps(8, 0)), L(-11, 12.5, 11, 12.5), L(-11, 14, 11, 14), P(bumps(18.5, 1)), L(-10, 18.5, -10, 25), L(10, 18.5, 10, 25)], conns: [{ x: -10, y: 0, name: '1U1' }, { x: 10, y: 0, name: '1U2' }, { x: -10, y: 25, name: '2U1' }, { x: 10, y: 25, name: '2U2' }], tagPos: { x: 13, y: 13 } });
}
add({ id: 'tr.earthing', name: 'Earthing transformer (zigzag)', category: 'Transformers', tagPrefix: 'T', prims: [L(0, 0, 0, 4), C(0, 10, 6), P('M -2 8 L 0 10 L -1 12.5 M 0 10 L 2.5 9'), L(0, 16, 0, 19), ...earthBars(19)], conns: [{ x: 0, y: 0 }], tagPos: { x: 8, y: 10 } });

// ---------------- Loads & sources ----------------
add({ id: 'ld.motor3', name: 'Motor, 3-phase', category: 'Loads & sources', tagPrefix: 'M', prims: [L(-5, 0, -5, 6), L(0, 0, 0, 5), L(5, 0, 5, 6), C(0, 12, 7), T(0, 12, 'M', 4.5), T(0, 16.4, '3~', 3)], conns: [{ x: -5, y: 0, name: 'U' }, { x: 0, y: 0, name: 'V' }, { x: 5, y: 0, name: 'W' }], tagPos: { x: 9, y: 12 } });
add({ id: 'ld.gen', name: 'Generator', category: 'Loads & sources', tagPrefix: 'G', prims: [L(0, 0, 0, 5), C(0, 12, 7), T(0, 13.5, 'G', 4.5), T(0, 17, '~', 3)], conns: [{ x: 0, y: 0 }], tagPos: { x: 9, y: 12 } });
add({ id: 'ld.lamp', name: 'Lamp / indicator', category: 'Loads & sources', tagPrefix: 'P', prims: [L(0, 0, 0, 6), C(0, 10, 4), L(-2.83, 7.17, 2.83, 12.83), L(-2.83, 12.83, 2.83, 7.17), L(0, 14, 0, 20)], conns: [{ x: 0, y: 0, name: 'X1' }, { x: 0, y: 20, name: 'X2' }], tagPos: { x: 6, y: 10 } });
add({ id: 'ld.grid', name: 'Network infeed / grid', category: 'Loads & sources', tagPrefix: '', prims: [R(-6, -12, 12, 8), L(-6, -12, 6, -4), L(-6, -4, 6, -12), L(0, -4, 0, 0)], conns: [{ x: 0, y: 0 }], tagPos: { x: 8, y: -8 } });

export const BUILTIN_SYMBOLS: SymbolDef[] = [...defs, ...EXTENDED_SYMBOLS];

/**
 * Which built-in symbols take a Rating line, and the hint shown for it.
 * Protection relays start with their ANSI device number, taken from the name.
 */
function ratingHint(d: SymbolDef): string | undefined {
  const id = d.id;
  if (d.category === 'Protection relays') return 'ANSI device no., e.g. 50/51';
  if (d.category === 'Circuit breakers') return 'Trip rating, e.g. 16 A C or 250 A';
  if (id === 'sw.hvcb' || id === 'sw.hvcbw') return 'Rating, e.g. 1250 A 25 kA';
  if (id === 'tl.recloser' || id === 'tl.sectionaliser') return 'Trip / ANSI, e.g. 79 200 A';
  if (id === 'pd.fuse' || id === 'pd.fuse3' || id === 'pd.dropout' || id === 'pd.fuseswitch') return 'Fuse rating, e.g. 63 A gG';
  if (id === 'tl.arrester') return 'Rating, e.g. 10 kV 10 kA';
  if (id === 'co.ol3') return 'Trip range, e.g. 9–13 A';
  if (id === 'co.oc3') return 'Trip setting, e.g. 100 A';
  if (d.category === 'Transformers') return 'Rating, e.g. 500 kVA 11/0.4 kV';
  if (id === 'tl.ct' || id === 'tl.ct2') return 'Ratio / class, e.g. 600/5 A 5P20';
  if (id === 'tl.vt' || id === 'tl.vtearth' || id === 'ss.cvt') return 'Ratio, e.g. 11000/110 V';
  if (d.category === 'Converters' || d.category === 'Power sources') return 'Rating, e.g. 24 V DC 10 A';
  if (id === 'ld.motor3' || id === 'ld.gen' || d.category === 'Machines') return 'Rating, e.g. 7.5 kW 400 V';
  if (['ss.reactor', 'ss.shuntreactor', 'ss.capbank', 'ss.ner', 'ss.petersen', 'ss.linetrap'].includes(id)) return 'Rating, e.g. 5 MVAr';
  if (d.category === 'Passive components') return 'Value, e.g. 10 kΩ';
  if (id === 'co.ondelay' || id === 'co.offdelay') return 'Time, e.g. 5 s';
  return undefined;
}
for (const d of BUILTIN_SYMBOLS) {
  if (d.rating !== undefined) continue;
  const hint = ratingHint(d);
  if (hint === undefined) continue;
  d.rating = hint;
  const ansi = d.category === 'Protection relays' ? /\(([^)]+)\)\s*$/.exec(d.name)?.[1] : undefined;
  if (ansi) d.ratingDefault = ansi;
}

export const CATEGORY_ORDER = [
  'Connections',
  'Circuit breakers',
  'Switchgear',
  'Transmission',
  'Protective devices',
  'Protection relays',
  'Transformers',
  'Loads & sources',
  ...EXTENDED_CATEGORIES,
  'Custom',
];
