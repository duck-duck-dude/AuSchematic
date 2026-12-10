// Extended IEC 60617-style symbol set: control devices, instruments,
// signalling, connectors, sources, machines, semiconductors, passives,
// converters and more substation equipment.
// Device tag letters follow IEC 81346-2 where practical.
import type { ConnPoint, Prim, SymbolDef } from '../model';

const L = (x1: number, y1: number, x2: number, y2: number, extra: { w?: number; dash?: boolean } = {}): Prim => ({ t: 'line', x1, y1, x2, y2, ...extra });
const C = (cx: number, cy: number, r: number, fill = false): Prim => ({ t: 'circle', cx, cy, r, fill });
const R = (x: number, y: number, w: number, h: number, fill = false): Prim => ({ t: 'rect', x, y, w, h, fill });
const T = (x: number, y: number, text: string, size = 3.5, anchor: 'start' | 'middle' | 'end' = 'middle'): Prim => ({ t: 'text', x, y, text, size, anchor });
const P = (d: string, fill = false): Prim => ({ t: 'path', d, fill });
const G = (pts: number[], closed = false, fill = false): Prim => ({ t: 'poly', pts, closed, fill });

const IO: ConnPoint[] = [{ x: 0, y: 0 }, { x: 0, y: 20 }];
const io = (a: string, b: string): ConnPoint[] => [{ x: 0, y: 0, name: a }, { x: 0, y: 20, name: b }];
const earth = (y: number, x = 0): Prim[] => [L(x - 4, y, x + 4, y), L(x - 2.6, y + 1.5, x + 2.6, y + 1.5), L(x - 1.2, y + 3, x + 1.2, y + 3)];

const out: SymbolDef[] = [];
const add = (d: SymbolDef) => out.push(d);

// ---------------- Control contacts & switches ----------------
/** NO (or NC) contact with an actuator drawn to the left of the blade. */
function actuated(id: string, name: string, actuator: Prim[], nc = false, prefix = 'S', linkage = true): SymbolDef {
  const prims: Prim[] = nc
    ? [L(0, 0, 0, 6), L(0, 6, 3, 6), L(0, 15, 4, 5), L(0, 15, 0, 20)]
    : [L(0, 0, 0, 6), L(0, 15, -5, 6.5), L(0, 15, 0, 20)];
  const mid = nc ? { x: 2, y: 10 } : { x: -2.5, y: 10.75 };
  if (linkage) prims.push(L(mid.x, mid.y, -8, mid.y, { dash: true }));
  prims.push(...actuator.map((p) => shiftY(p, mid.y - 10.75)));
  return { id, name, category: 'Control contacts', tagPrefix: prefix, prims, conns: nc ? io('11', '12') : io('13', '14'), tagPos: { x: 5, y: 10 } };
}
function shiftY(p: Prim, dy: number): Prim {
  if (!dy) return p;
  switch (p.t) {
    case 'line': return { ...p, y1: p.y1 + dy, y2: p.y2 + dy };
    case 'rect': return { ...p, y: p.y + dy };
    case 'circle':
    case 'arc': return { ...p, cy: p.cy + dy };
    case 'poly': return { ...p, pts: p.pts.map((v, i) => (i % 2 ? v + dy : v)) };
    case 'text': return { ...p, y: p.y + dy };
    case 'path': return p;
  }
}
const pushAct: Prim[] = [L(-8, 8.5, -8, 13), L(-8, 8.5, -7, 8.5), L(-8, 13, -7, 13)];
const turnAct: Prim[] = [L(-8, 8.5, -8, 13), L(-8, 8.5, -7, 8.5), L(-9, 13, -8, 13)];
const pullAct: Prim[] = [L(-8, 8.5, -8, 13), L(-9, 8.5, -8, 8.5), L(-9, 13, -8, 13)];
const mushroom: Prim[] = [P('M -8 8 A 3 2.75 0 0 0 -8 13.5'), L(-8, 8, -8, 13.5)];
const keyAct: Prim[] = [C(-10, 10.75, 1.4), L(-8.6, 10.75, -8, 10.75), L(-11.4, 10.75, -12.5, 10.75), L(-12.5, 10.75, -12.5, 12)];
const footAct: Prim[] = [G([-8, 8.5, -11, 13, -8, 13])];
const camAct: Prim[] = [G([-8, 10.75, -10.5, 9, -10.5, 12.5], true)];
const letterAct = (s: string): Prim[] => [R(-13, 8.25, 5, 5), T(-10.5, 12, s, 3.2)];

add(actuated('cc.no', 'NO contact (make)', [], false, 'K', false));
add(actuated('cc.nc', 'NC contact (break)', [], true, 'K', false));
add({ id: 'cc.co', name: 'Changeover contact', category: 'Control contacts', tagPrefix: 'K', prims: [L(-5, 0, -5, 6), L(-5, 6, -3, 6), L(5, 0, 5, 6), L(0, 20, 0, 15), L(0, 15, -3.5, 5.5)], conns: [{ x: -5, y: 0, name: '12' }, { x: 5, y: 0, name: '14' }, { x: 0, y: 20, name: '11' }], tagPos: { x: 7, y: 12 } });
add(actuated('cc.pbno', 'Pushbutton NO', pushAct));
add(actuated('cc.pbnc', 'Pushbutton NC', pushAct, true));
add(actuated('cc.pullnc', 'Pull switch NC', pullAct, true));
add(actuated('cc.estop', 'Emergency stop (mushroom)', mushroom, true));
add(actuated('cc.selno', 'Selector switch NO', turnAct));
add(actuated('cc.keyno', 'Key-operated switch NO', keyAct));
add(actuated('cc.footno', 'Foot switch NO', footAct));
add(actuated('cc.limno', 'Limit / position switch NO', camAct, false, 'B'));
add(actuated('cc.limnc', 'Limit / position switch NC', camAct, true, 'B'));
add(actuated('cc.press', 'Pressure switch NO', letterAct('p'), false, 'B'));
add(actuated('cc.temp', 'Temperature switch NO', letterAct('θ'), false, 'B'));
add(actuated('cc.float', 'Level / float switch NO', [L(-8, 10.75, -11, 10.75), C(-12.5, 10.75, 1.5)], false, 'B'));
add(actuated('cc.flow', 'Flow switch NO', letterAct('Q'), false, 'B'));
add(actuated('cc.ondno', 'Time-delay NO, on-delay', [P('M -6 8.5 A 2.5 2.5 0 0 0 -6 13'), L(-6, 8.5, -6, 13)], false, 'K', true));
add(actuated('cc.offdno', 'Time-delay NO, off-delay', [P('M -6 8.5 A 2.5 2.5 0 0 1 -6 13'), L(-6, 8.5, -6, 13)], false, 'K', true));
add(actuated('cc.thermnc', 'Overload relay contact NC', [P('M -8 9 h -1.5 v 3.5 h -1.5')], true, 'F'));
add({ id: 'cc.rotary', name: 'Rotary switch, 3 positions', category: 'Control contacts', tagPrefix: 'S', prims: [L(0, 20, 0, 14), C(0, 14, 0.7, true), L(0, 14, -4.5, 6), L(-5, 0, -5, 5), L(0, 0, 0, 5), L(5, 0, 5, 5), C(-5, 5, 0.6), C(0, 5, 0.6), C(5, 5, 0.6)], conns: [{ x: -5, y: 0, name: '1' }, { x: 0, y: 0, name: '2' }, { x: 5, y: 0, name: '3' }, { x: 0, y: 20, name: 'C' }], tagPos: { x: 7, y: 14 } });

// ---------------- Coils & relays ----------------
const coilBox = [L(0, 0, 0, 7.5), R(-5, 7.5, 10, 5), L(0, 12.5, 0, 20)];
add({ id: 'co.coil', name: 'Relay coil', category: 'Coils & relays', tagPrefix: 'K', prims: coilBox, conns: io('A1', 'A2'), tagPos: { x: 7, y: 10 } });
add({ id: 'co.ondelay', name: 'Timer coil, on-delay', category: 'Coils & relays', tagPrefix: 'K', prims: [...coilBox, R(-9, 7.5, 4, 5), L(-9, 7.5, -5, 12.5), L(-9, 12.5, -5, 7.5)], conns: io('A1', 'A2'), tagPos: { x: 7, y: 10 } });
add({ id: 'co.offdelay', name: 'Timer coil, off-delay', category: 'Coils & relays', tagPrefix: 'K', prims: [...coilBox, R(-9, 7.5, 4, 5, true)], conns: io('A1', 'A2'), tagPos: { x: 7, y: 10 } });
add({ id: 'co.latch', name: 'Latching (remanence) relay coil', category: 'Coils & relays', tagPrefix: 'K', prims: [...coilBox, R(-9, 7.5, 4, 5), L(-9, 12.5, -5, 7.5)], conns: io('A1', 'A2'), tagPos: { x: 7, y: 10 } });
add({ id: 'co.ac', name: 'Contactor coil, AC', category: 'Coils & relays', tagPrefix: 'Q', prims: [...coilBox, T(0, 11.3, '~', 3)], conns: io('A1', 'A2'), tagPos: { x: 7, y: 10 } });
add({ id: 'co.solenoid', name: 'Solenoid valve', category: 'Coils & relays', tagPrefix: 'M', prims: [...coilBox, L(5, 10, 9, 10, { dash: true }), G([9, 7.5, 9, 12.5, 15, 7.5, 15, 12.5], true)], conns: io('A1', 'A2'), tagPos: { x: -7, y: 10 } });
{
  const prims: Prim[] = [];
  const conns: ConnPoint[] = [];
  for (const dx of [0, 10, 20]) {
    prims.push(P(`M ${dx} 0 V 7 h -2 v 6 h 2 V 20`));
    conns.push({ x: dx, y: 0, name: String(dx / 5 + 1) }, { x: dx, y: 20, name: String(dx / 5 + 2) });
  }
  prims.push(R(-4, 5, 28, 10), L(24, 10, 28, 10, { dash: true }));
  add({ id: 'co.ol3', name: 'Thermal overload relay, 3-pole', category: 'Coils & relays', tagPrefix: 'F', prims, conns, tagPos: { x: 29, y: 8 } });
}
{
  const prims: Prim[] = [];
  const conns: ConnPoint[] = [];
  for (const dx of [0, 10, 20]) {
    prims.push(L(dx, 0, dx, 20), R(dx - 2.5, 7, 5, 6), T(dx, 11.2, 'I>', 2.4));
    conns.push({ x: dx, y: 0 }, { x: dx, y: 20 });
  }
  add({ id: 'co.oc3', name: 'Overcurrent release, 3-pole', category: 'Coils & relays', tagPrefix: 'F', prims, conns, tagPos: { x: 24, y: 10 } });
}

// ---------------- Measuring instruments ----------------
const meter = (id: string, name: string, txt: string, size = 4) =>
  add({ id, name, category: 'Measuring instruments', tagPrefix: 'P', prims: [L(0, 0, 0, 4), C(0, 10, 6), T(0, 11.5, txt, size), L(0, 16, 0, 20)], conns: IO, tagPos: { x: 8, y: 10 } });
meter('me.a', 'Ammeter', 'A');
meter('me.v', 'Voltmeter', 'V');
meter('me.w', 'Wattmeter', 'W');
meter('me.var', 'Varmeter', 'var', 3);
meter('me.hz', 'Frequency meter', 'Hz', 3.4);
meter('me.pf', 'Power factor meter', 'cosφ', 2.6);
meter('me.ohm', 'Ohmmeter', 'Ω');
meter('me.sync', 'Synchroscope', '⟳', 4.5);
add({ id: 'me.kwh', name: 'Energy meter (kWh)', category: 'Measuring instruments', tagPrefix: 'P', prims: [L(0, 0, 0, 4), R(-7, 4, 14, 12), L(-7, 7, 7, 7), T(0, 13.5, 'kWh', 3.2), L(0, 16, 0, 20)], conns: IO, tagPos: { x: 9, y: 10 } });
add({ id: 'me.rec', name: 'Recording instrument', category: 'Measuring instruments', tagPrefix: 'P', prims: [L(0, 0, 0, 4), R(-7, 4, 14, 12), T(0, 11.5, 'W', 3.5), P('M -5 14 l 2 -1.5 l 2 1 l 2 -2 l 2 1 l 2 -1'), L(0, 16, 0, 20)], conns: IO, tagPos: { x: 9, y: 10 } });
add({ id: 'me.shunt', name: 'Measuring shunt', category: 'Measuring instruments', tagPrefix: 'R', prims: [L(0, 0, 0, 5), R(-2, 5, 4, 10), L(0, 15, 0, 20), L(2, 7, 7, 7), L(7, 7, 10, 5), L(2, 13, 7, 13), L(7, 13, 10, 15)], conns: [...IO, { x: 10, y: 5, name: 'S1' }, { x: 10, y: 15, name: 'S2' }], tagPos: { x: -4, y: 10 } });

// ---------------- Signalling ----------------
add({ id: 'sg.led', name: 'Indicator LED', category: 'Signalling', tagPrefix: 'P', prims: [L(0, 0, 0, 8), G([-3, 8, 3, 8, 0, 12], true), L(-3, 12, 3, 12), L(0, 12, 0, 20), L(4, 8.5, 6.5, 6), L(5, 10.5, 7.5, 8), G([6.5, 6, 5.3, 6.3, 6.2, 7.2], true, true), G([7.5, 8, 6.3, 8.3, 7.2, 9.2], true, true)], conns: io('X1', 'X2'), tagPos: { x: -4, y: 10 } });
add({ id: 'sg.buzzer', name: 'Buzzer', category: 'Signalling', tagPrefix: 'P', prims: [P('M -5 0 V 3 H -2.5 V 7'), P('M 5 0 V 3 H 2.5 V 7'), P('M -5 7 H 5 A 5 5 0 0 1 -5 7 Z')], conns: [{ x: -5, y: 0 }, { x: 5, y: 0 }], tagPos: { x: 7, y: 9 } });
add({ id: 'sg.horn', name: 'Horn / siren', category: 'Signalling', tagPrefix: 'P', prims: [L(0, 0, 0, 7), R(-2.5, 7, 5, 4), G([-2.5, 11, -6, 16, 6, 16, 2.5, 11], true)], conns: [{ x: 0, y: 0 }], tagPos: { x: 8, y: 12 } });
add({ id: 'sg.bell', name: 'Bell', category: 'Signalling', tagPrefix: 'P', prims: [P('M -5 0 V 3 H -2.5 V 8.6'), P('M 5 0 V 3 H 2.5 V 8.6'), P('M -5 13 A 5 5 0 0 1 5 13 Z')], conns: [{ x: -5, y: 0 }, { x: 5, y: 0 }], tagPos: { x: 7, y: 10 } });
add({ id: 'sg.flash', name: 'Flashing lamp', category: 'Signalling', tagPrefix: 'P', prims: [L(0, 0, 0, 6), C(0, 10, 4), L(-2.83, 7.17, 2.83, 12.83), L(-2.83, 12.83, 2.83, 7.17), L(0, 14, 0, 20), L(-5.5, 5.5, -7, 4), L(5.5, 5.5, 7, 4), L(-6, 10, -7.5, 10), L(6, 10, 7.5, 10)], conns: io('X1', 'X2'), tagPos: { x: 8, y: 14 } });

// ---------------- Terminals & connectors ----------------
for (const n of [2, 3, 4, 6]) {
  const prims: Prim[] = [R(-2.5, 2.5, n * 5, 5)];
  const conns: ConnPoint[] = [];
  for (let i = 0; i < n; i++) {
    const x = i * 5;
    prims.push(L(x, 0, x, 3.8), C(x, 5, 1.2), L(x, 6.2, x, 10));
    if (i > 0) prims.push(L(x - 2.5, 2.5, x - 2.5, 7.5));
    conns.push({ x, y: 0, name: `${i + 1}` }, { x, y: 10, name: `${i + 1}'` });
  }
  add({ id: `tm.strip${n}`, name: `Terminal strip, ${n} terminals`, category: 'Terminals & connectors', tagPrefix: 'X', prims, conns, tagPos: { x: n * 5 - 1, y: 6 } });
}
add({ id: 'tm.link', name: 'Disconnect terminal / link', category: 'Terminals & connectors', tagPrefix: 'X', prims: [L(0, 0, 0, 3.8), C(0, 5, 1.2), L(0, 6.2, 0, 7), L(0, 13, 0, 13.8), C(0, 15, 1.2), L(0, 16.2, 0, 20), L(0, 13, -2, 7.5)], conns: IO, tagPos: { x: 3, y: 10 } });
add({ id: 'tm.plug', name: 'Plug (male)', category: 'Terminals & connectors', tagPrefix: 'X', prims: [L(0, 0, 0, 6), R(-1, 6, 2, 4, true)], conns: [{ x: 0, y: 0 }], tagPos: { x: 3, y: 7 } });
add({ id: 'tm.socket', name: 'Socket (female)', category: 'Terminals & connectors', tagPrefix: 'X', prims: [P('M -2.5 0 A 2.5 2.5 0 0 0 2.5 0'), L(0, 2.5, 0, 10)], conns: [{ x: 0, y: 10 }], tagPos: { x: 4, y: 3 } });
add({ id: 'tm.plugsock', name: 'Plug and socket', category: 'Terminals & connectors', tagPrefix: 'X', prims: [L(0, 0, 0, 6), R(-1, 6, 2, 4, true), P('M -2.5 9 A 2.5 2.5 0 0 0 2.5 9'), L(0, 11.5, 0, 20)], conns: IO, tagPos: { x: 4, y: 9 } });
{
  const prims: Prim[] = [R(-3, 5, 16, 10, false)];
  const conns: ConnPoint[] = [];
  for (const x of [0, 5, 10]) {
    prims.push(L(x, 0, x, 7), R(x - 0.7, 7, 1.4, 2.5, true), P(`M ${x - 1.5} 11 A 1.5 1.5 0 0 0 ${x + 1.5} 11`), L(x, 12.5, x, 20));
    conns.push({ x, y: 0 }, { x, y: 20 });
  }
  (prims[0] as { dash?: boolean }).dash = true;
  add({ id: 'tm.conn3', name: 'Multi-pin connector, 3-pole', category: 'Terminals & connectors', tagPrefix: 'X', prims, conns, tagPos: { x: 15, y: 10 } });
}
add({ id: 'tm.chassis', name: 'Frame / chassis', category: 'Terminals & connectors', prims: [L(0, 0, 0, 5), L(-4, 5, 4, 5), L(-4, 5, -5.5, 7.5), L(0, 5, -1.5, 7.5), L(4, 5, 2.5, 7.5)], conns: [{ x: 0, y: 0 }] });
add({ id: 'tm.equip', name: 'Equipotential bonding', category: 'Terminals & connectors', prims: [L(0, 0, 0, 3), G([-4, 9, 4, 9, 0, 3], true)], conns: [{ x: 0, y: 0 }] });
// IEC 60417-5018 / IEC 60617 S00201: the earth symbol enclosed by a semicircle open at the top.
add({ id: 'tm.feearth', name: 'Functional earth, FE (noiseless)', category: 'Terminals & connectors', prims: [L(0, 0, 0, 5), ...earth(5), P('M -6 5 A 6 6 0 0 0 6 5')], conns: [{ x: 0, y: 0 }], tagPos: { x: 8, y: 6 } });

// ---------------- Cables (multi-line conventions) ----------------
add({ id: 'cb.shield', name: 'Screened cable (3 cores)', category: 'Cables', junction: true, prims: [L(0, 0, 0, 20), L(5, 0, 5, 20), L(10, 0, 10, 20), P('M -2.5 10 A 7.5 2.5 0 1 0 12.5 10 A 7.5 2.5 0 1 0 -2.5 10', false), L(12.5, 10, 15, 10), L(15, 10, 15, 13), ...earth(13, 15)], conns: [0, 5, 10].flatMap((x) => [{ x, y: 0 }, { x, y: 20 }]) });
add({ id: 'cb.twisted', name: 'Twisted pair', category: 'Cables', junction: true, prims: [L(0, 0, 0, 5), L(5, 0, 5, 5), P('M 0 5 C 0 8 5 8 5 10 C 5 12 0 12 0 15'), P('M 5 5 C 5 8 0 8 0 10 C 0 12 5 12 5 15'), L(0, 15, 0, 20), L(5, 15, 5, 20)], conns: [{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 0, y: 20 }, { x: 5, y: 20 }] });
add({ id: 'cb.cores', name: 'Cable cores bracket (4)', category: 'Cables', junction: true, prims: [L(0, 0, 0, 20), L(5, 0, 5, 20), L(10, 0, 10, 20), L(15, 0, 15, 20), P('M -2 10 A 9.5 2 0 1 0 17 10 A 9.5 2 0 1 0 -2 10')], conns: [0, 5, 10, 15].flatMap((x) => [{ x, y: 0 }, { x, y: 20 }]) });
add({ id: 'cb.ohl', name: 'Overhead line', category: 'Cables', junction: true, prims: [L(0, 0, 0, 20), C(0, 4, 1.2), C(0, 16, 1.2), L(-3, 10, 3, 10)], conns: IO });
add({ id: 'cb.ugcable', name: 'Underground cable', category: 'Cables', junction: true, prims: [L(0, 0, 0, 20), L(-3, 7, 3, 7), L(-3, 13, 3, 13), L(-3, 7, -3, 13), L(3, 7, 3, 13)], conns: IO });
add({ id: 'cb.term', name: 'Cable termination (sealing end)', category: 'Cables', junction: true, prims: [L(0, 0, 0, 5), G([0, 5, -3, 11, 3, 11], true), L(0, 11, 0, 20, { w: 0.5 })], conns: IO });
add({ id: 'cb.joint', name: 'Cable joint', category: 'Cables', junction: true, prims: [L(0, 0, 0, 6), G([-2.5, 6, 2.5, 6, 0, 10], true), G([-2.5, 14, 2.5, 14, 0, 10], true), L(0, 14, 0, 20)], conns: IO });

// ---------------- Power sources ----------------
add({ id: 'so.cell', name: 'Battery cell', category: 'Power sources', tagPrefix: 'G', prims: [L(0, 0, 0, 9), L(-5, 9, 5, 9), L(-2.5, 11, 2.5, 11, { w: 1 }), L(0, 11, 0, 20), T(4, 6, '+', 3)], conns: io('+', '-'), tagPos: { x: 7, y: 13 } });
add({ id: 'so.battery', name: 'Battery', category: 'Power sources', tagPrefix: 'G', prims: [L(0, 0, 0, 7), L(-5, 7, 5, 7), L(-2.5, 9, 2.5, 9, { w: 1 }), L(0, 9, 0, 11, { dash: true }), L(-5, 11, 5, 11), L(-2.5, 13, 2.5, 13, { w: 1 }), L(0, 13, 0, 20), T(4, 5, '+', 3)], conns: io('+', '-'), tagPos: { x: 7, y: 12 } });
add({ id: 'so.dc', name: 'DC source', category: 'Power sources', tagPrefix: 'G', prims: [L(0, 0, 0, 4), C(0, 10, 6), L(-3, 9, 3, 9), L(-3, 11, -1.8, 11), L(-0.6, 11, 0.6, 11), L(1.8, 11, 3, 11), L(0, 16, 0, 20)], conns: io('+', '-'), tagPos: { x: 8, y: 10 } });
add({ id: 'so.ac', name: 'AC source', category: 'Power sources', tagPrefix: 'G', prims: [L(0, 0, 0, 4), C(0, 10, 6), P('M -3.5 10 C -2 6.5 -1 6.5 0 10 C 1 13.5 2 13.5 3.5 10'), L(0, 16, 0, 20)], conns: IO, tagPos: { x: 8, y: 10 } });
add({ id: 'so.isrc', name: 'Current source', category: 'Power sources', tagPrefix: 'G', prims: [L(0, 0, 0, 4), C(0, 10, 6), L(0, 14, 0, 6.5), G([-1.5, 8, 0, 6, 1.5, 8], true, true), L(0, 16, 0, 20)], conns: IO, tagPos: { x: 8, y: 10 } });
add({ id: 'so.pv', name: 'Photovoltaic module', category: 'Power sources', tagPrefix: 'G', prims: [L(0, 0, 0, 4), R(-6, 4, 12, 12), L(-6, 16, 6, 4), T(-2.5, 9.5, '+', 2.6), T(3, 14.5, '−', 2.6), L(-10, 0, -7, 3), L(-12, 2, -9, 5), G([-7, 3, -8.3, 2.7, -7.3, 1.7], true, true), G([-9, 5, -10.3, 4.7, -9.3, 3.7], true, true), L(0, 16, 0, 20)], conns: io('+', '-'), tagPos: { x: 8, y: 10 } });
add({ id: 'so.wind', name: 'Wind turbine generator', category: 'Power sources', tagPrefix: 'G', prims: [L(0, 20, 0, 16), C(0, 10, 6), T(0, 11.5, 'G', 4), L(0, 4, 0, -2), L(0, -2, -5, -5), L(0, -2, 5, -5), L(0, -2, 0, -8)], conns: [{ x: 0, y: 20 }], tagPos: { x: 8, y: 10 } });

// ---------------- Machines ----------------
const machine = (id: string, name: string, letter: string, sub: string, prefix: string, conns: ConnPoint[]) => {
  const prims: Prim[] = [C(0, 12, 7), T(0, 12, letter, 4.5), T(0, 16.4, sub, 3)];
  for (const c of conns) prims.push(L(c.x, 0, c.x, c.x === 0 ? 5 : 6));
  add({ id, name, category: 'Machines', tagPrefix: prefix, prims, conns, tagPos: { x: 9, y: 12 } });
};
const uvw: ConnPoint[] = [{ x: -5, y: 0, name: 'U' }, { x: 0, y: 0, name: 'V' }, { x: 5, y: 0, name: 'W' }];
machine('mc.m1', 'Motor, single-phase', 'M', '1~', 'M', [{ x: -5, y: 0, name: 'L' }, { x: 5, y: 0, name: 'N' }]);
machine('mc.mdc', 'Motor, DC', 'M', '=', 'M', [{ x: -5, y: 0, name: 'A1' }, { x: 5, y: 0, name: 'A2' }]);
machine('mc.g3', 'Generator, 3-phase', 'G', '3~', 'G', uvw);
machine('mc.gs', 'Synchronous generator', 'GS', '3~', 'G', uvw);
machine('mc.ms', 'Synchronous motor', 'MS', '3~', 'M', uvw);
add({ id: 'mc.m3pe', name: 'Motor, 3-phase with PE', category: 'Machines', tagPrefix: 'M', prims: [L(-5, 0, -5, 6), L(0, 0, 0, 5), L(5, 0, 5, 6), C(0, 12, 7), T(0, 12, 'M', 4.5), T(0, 16.4, '3~', 3), L(10, 0, 10, 12), L(10, 12, 7, 12), T(11.5, 3, 'PE', 2.2, 'start')], conns: [...uvw, { x: 10, y: 0, name: 'PE' }], tagPos: { x: -9, y: 12 } });
add({ id: 'mc.mslip', name: 'Motor, slip-ring', category: 'Machines', tagPrefix: 'M', prims: [L(-5, 0, -5, 6), L(0, 0, 0, 5), L(5, 0, 5, 6), C(0, 12, 7), C(0, 12, 5), T(0, 13, 'M', 4), L(-5, 18, -5, 25), L(0, 19, 0, 25), L(5, 18, 5, 25)], conns: [...uvw, { x: -5, y: 25, name: 'K' }, { x: 0, y: 25, name: 'L' }, { x: 5, y: 25, name: 'M' }], tagPos: { x: 9, y: 12 } });

// ---------------- Semiconductors & passives ----------------
const diode = (extra: Prim[] = [], bar: Prim[] = [L(-3, 12, 3, 12)]): Prim[] => [L(0, 0, 0, 8), G([-3, 8, 3, 8, 0, 12], true), ...bar, L(0, 12, 0, 20), ...extra];
add({ id: 'sc.diode', name: 'Diode', category: 'Semiconductors', tagPrefix: 'V', prims: diode(), conns: io('A', 'K'), tagPos: { x: 5, y: 10 } });
add({ id: 'sc.zener', name: 'Zener diode', category: 'Semiconductors', tagPrefix: 'V', prims: diode([], [L(-3, 12, 3, 12), L(-3, 12, -3, 13), L(3, 12, 3, 11)]), conns: io('A', 'K'), tagPos: { x: 5, y: 10 } });
add({ id: 'sc.led', name: 'Light-emitting diode', category: 'Semiconductors', tagPrefix: 'V', prims: diode([L(4, 8.5, 6.5, 6), L(5, 10.5, 7.5, 8), G([6.5, 6, 5.3, 6.3, 6.2, 7.2], true, true), G([7.5, 8, 6.3, 8.3, 7.2, 9.2], true, true)]), conns: io('A', 'K'), tagPos: { x: -5, y: 10 } });
add({ id: 'sc.thyristor', name: 'Thyristor', category: 'Semiconductors', tagPrefix: 'V', prims: diode([L(1.5, 11.5, 5, 15)]), conns: [...io('A', 'K'), { x: 5, y: 15, name: 'G' }], tagPos: { x: -5, y: 10 } });
add({ id: 'sc.npn', name: 'Transistor NPN', category: 'Semiconductors', tagPrefix: 'V', prims: [C(0, 10, 5.5), L(-2, 7, -2, 13, { w: 0.6 }), L(-5, 10, -2, 10), L(-2, 8.5, 0, 6), L(0, 6, 0, 0), L(-2, 11.5, 0, 14), L(0, 14, 0, 20), G([0, 14, -1.6, 13.4, -0.8, 12.4], true, true), L(-10, 10, -5, 10)], conns: [{ x: 0, y: 0, name: 'C' }, { x: 0, y: 20, name: 'E' }, { x: -10, y: 10, name: 'B' }], tagPos: { x: 7, y: 10 } });
add({ id: 'sc.bridge', name: 'Bridge rectifier', category: 'Semiconductors', tagPrefix: 'V', prims: [G([0, 2, 8, 10, 0, 18, -8, 10], true), G([-1.5, 9, 1.5, 9, 0, 11.5], true), L(-1.5, 11.5, 1.5, 11.5), L(0, 0, 0, 2), L(0, 18, 0, 20), L(-10, 10, -8, 10), L(8, 10, 10, 10), T(-8, 5, '~', 3), T(8, 5, '+', 3)], conns: [{ x: 0, y: 0, name: '~' }, { x: 0, y: 20, name: '~' }, { x: 10, y: 10, name: '+' }, { x: -10, y: 10, name: '-' }], tagPos: { x: 10, y: 17 } });

const res = [L(0, 0, 0, 5), R(-2, 5, 4, 10), L(0, 15, 0, 20)];
add({ id: 'pa.res', name: 'Resistor', category: 'Passive components', tagPrefix: 'R', prims: res, conns: IO, tagPos: { x: 4, y: 10 } });
add({ id: 'pa.varres', name: 'Variable resistor', category: 'Passive components', tagPrefix: 'R', prims: [...res, L(-4, 15, 4, 5), G([4, 5, 2.6, 5.6, 3.6, 6.5], true, true)], conns: IO, tagPos: { x: 5, y: 12 } });
add({ id: 'pa.pot', name: 'Potentiometer', category: 'Passive components', tagPrefix: 'R', prims: [...res, L(10, 10, 2.3, 10), G([2.3, 10, 3.8, 9.1, 3.8, 10.9], true, true)], conns: [...IO, { x: 10, y: 10, name: 'W' }], tagPos: { x: -4, y: 10 } });
add({ id: 'pa.ntc', name: 'Thermistor', category: 'Passive components', tagPrefix: 'R', prims: [...res, P('M -5 16 h 1.5 L 4 4'), T(5, 16, 'θ', 3, 'start')], conns: IO, tagPos: { x: 5, y: 9 } });
add({ id: 'pa.varistor', name: 'Varistor', category: 'Passive components', tagPrefix: 'R', prims: [...res, P('M -5 16 h 1.5 L 4 4'), T(5, 16, 'U', 3, 'start')], conns: IO, tagPos: { x: 5, y: 9 } });
add({ id: 'pa.cap', name: 'Capacitor', category: 'Passive components', tagPrefix: 'C', prims: [L(0, 0, 0, 9), L(-4, 9, 4, 9), L(-4, 11, 4, 11), L(0, 11, 0, 20)], conns: IO, tagPos: { x: 6, y: 10 } });
add({ id: 'pa.capp', name: 'Capacitor, polarised', category: 'Passive components', tagPrefix: 'C', prims: [L(0, 0, 0, 9), L(-4, 9, 4, 9), P('M -4 12 Q 0 10 4 12'), L(0, 11, 0, 20), T(-4, 7.5, '+', 3)], conns: io('+', '-'), tagPos: { x: 6, y: 10 } });
add({ id: 'pa.capvar', name: 'Capacitor, variable', category: 'Passive components', tagPrefix: 'C', prims: [L(0, 0, 0, 9), L(-4, 9, 4, 9), L(-4, 11, 4, 11), L(0, 11, 0, 20), L(-4, 14, 4, 6), G([4, 6, 2.6, 6.6, 3.6, 7.5], true, true)], conns: IO, tagPos: { x: 6, y: 12 } });
const coil = `M 0 4 a 2 2 0 0 1 0 4 a 2 2 0 0 1 0 4 a 2 2 0 0 1 0 4 a 2 2 0 0 1 0 4`;
add({ id: 'pa.ind', name: 'Inductor', category: 'Passive components', tagPrefix: 'L', prims: [L(0, 0, 0, 4), P(coil)], conns: IO, tagPos: { x: 4, y: 10 } });
add({ id: 'pa.indcore', name: 'Inductor with iron core', category: 'Passive components', tagPrefix: 'L', prims: [L(0, 0, 0, 4), P(coil), L(-1.5, 4, -1.5, 20)], conns: IO, tagPos: { x: 4, y: 10 } });

// ---------------- Converters ----------------
const conv = (id: string, name: string, a: string, b: string, prefix = 'T', extra: Prim[] = []) =>
  add({ id, name, category: 'Converters', tagPrefix: prefix, prims: [L(0, 0, 0, 2.5), R(-7.5, 2.5, 15, 15), L(-7.5, 17.5, 7.5, 2.5), T(-3.5, 8.5, a, 3.5), ...(b ? [T(3.5, 15.5, b, 3.5)] : []), L(0, 17.5, 0, 20), ...extra], conns: IO, tagPos: { x: 10, y: 10 } });
conv('cv.rect', 'Rectifier (AC/DC)', '~', '=');
conv('cv.inv', 'Inverter (DC/AC)', '=', '~');
conv('cv.dcdc', 'DC/DC converter', '=', '=');
conv('cv.vfd', 'Frequency converter / VFD', '~', 'f~', 'T');
// DC output drawn as the IEC 60417-5031 direct-current sign: a solid line over a dashed one
const dcSign = (x: number, y: number): Prim[] => [L(x - 2.5, y, x + 2.5, y), L(x - 2.5, y + 1.6, x - 1.4, y + 1.6), L(x - 0.55, y + 1.6, x + 0.55, y + 1.6), L(x + 1.4, y + 1.6, x + 2.5, y + 1.6)];
conv('cv.psu', 'Power supply unit', '~', '', 'G', dcSign(3.5, 12.6));
add({ id: 'cv.ups', name: 'UPS', category: 'Converters', tagPrefix: 'G', prims: [L(0, 0, 0, 2.5), R(-7.5, 2.5, 15, 15), T(0, 11.3, 'UPS', 3.6), L(0, 17.5, 0, 20)], conns: IO, tagPos: { x: 10, y: 10 } });
add({ id: 'cv.softstart', name: 'Soft starter', category: 'Converters', tagPrefix: 'T', prims: [L(0, 0, 0, 2.5), R(-7.5, 2.5, 15, 15), G([-4, 14, 4, 14, 4, 6], true), L(0, 17.5, 0, 20)], conns: IO, tagPos: { x: 10, y: 10 } });

// ---------------- Substation equipment (single-line) ----------------
const reactor = 'M 0 0 V 12 H 5 A 5 5 0 1 0 0 17 V 25';
add({ id: 'ss.reactor', name: 'Series reactor', category: 'Substation equipment', tagPrefix: 'L', prims: [P(reactor)], conns: [{ x: 0, y: 0 }, { x: 0, y: 25 }], tagPos: { x: 7, y: 12 } });
add({ id: 'ss.shuntreactor', name: 'Shunt reactor', category: 'Substation equipment', tagPrefix: 'L', prims: [P('M 0 0 V 12 H 5 A 5 5 0 1 0 0 17 V 22'), ...earth(22)], conns: [{ x: 0, y: 0 }], tagPos: { x: 7, y: 12 } });
add({ id: 'ss.capbank', name: 'Capacitor bank', category: 'Substation equipment', tagPrefix: 'C', prims: [L(0, 0, 0, 9), L(-4, 9, 4, 9), L(-4, 11, 4, 11), L(0, 11, 0, 16), ...earth(16)], conns: [{ x: 0, y: 0 }], tagPos: { x: 6, y: 10 } });
add({ id: 'ss.ner', name: 'Neutral earthing resistor', category: 'Substation equipment', tagPrefix: 'R', prims: [L(0, 0, 0, 5), R(-2, 5, 4, 10), L(0, 15, 0, 18), ...earth(18)], conns: [{ x: 0, y: 0 }], tagPos: { x: 4, y: 10 } });
add({ id: 'ss.petersen', name: 'Arc suppression coil (Petersen)', category: 'Substation equipment', tagPrefix: 'L', prims: [L(0, 0, 0, 4), P(coil), L(-4, 17, 4, 5), G([4, 5, 2.6, 5.6, 3.6, 6.5], true, true), L(0, 20, 0, 21), ...earth(21)], conns: [{ x: 0, y: 0 }], tagPos: { x: 6, y: 12 } });
add({ id: 'ss.linetrap', name: 'Line trap (wave trap)', category: 'Substation equipment', tagPrefix: 'L', prims: [L(0, 0, 0, 4), P(coil), L(0, 2, 5, 2), L(5, 2, 5, 9), L(3, 9, 7, 9), L(3, 11, 7, 11), L(5, 11, 5, 18), L(5, 18, 0, 18)], conns: IO, tagPos: { x: 8, y: 10 } });
add({ id: 'ss.cvt', name: 'Capacitor voltage transformer (CVT)', category: 'Substation equipment', tagPrefix: 'T', prims: [L(0, 0, 0, 4), L(-3, 4, 3, 4), L(-3, 5.5, 3, 5.5), L(0, 5.5, 0, 8), L(-3, 8, 3, 8), L(-3, 9.5, 3, 9.5), L(0, 9.5, 0, 12), ...earth(12), L(0, 7, 5, 7), C(8, 7, 3), C(12, 7, 3), L(15, 7, 20, 7), L(20, 7, 20, 5)], conns: [{ x: 0, y: 0, name: 'A' }, { x: 20, y: 5, name: 'a' }], tagPos: { x: 6, y: 14 } });
add({ id: 'ss.discearth', name: 'Disconnector with earthing switch', category: 'Substation equipment', tagPrefix: 'Q', prims: [L(0, 0, 0, 6), L(-1.5, 6, 1.5, 6), L(0, 15, -5, 6.5), L(0, 15, 0, 25), L(0, 20, 10, 20), L(10, 20, 10, 22), L(10, 20, 5.5, 13.5), L(4, 14, 7, 14), ...earth(22, 10)], conns: [{ x: 0, y: 0 }, { x: 0, y: 25 }], tagPos: { x: -6, y: 10 } });
add({ id: 'ss.lightning', name: 'Lightning protection (air terminal)', category: 'Substation equipment', prims: [L(0, 0, 0, 10), G([-2, 4, 2, 4, 0, 0], true), ...earth(10)], conns: [] });
add({ id: 'ss.meterpt', name: 'Metering point', category: 'Substation equipment', tagPrefix: 'P', prims: [L(0, 0, 0, 20), R(3, 7, 9, 6), T(7.5, 11.3, 'Wh', 3), L(0, 10, 3, 10, { dash: true })], conns: IO, tagPos: { x: 13, y: 9 } });

export const EXTENDED_SYMBOLS: SymbolDef[] = out;
export const EXTENDED_CATEGORIES = [
  'Control contacts',
  'Coils & relays',
  'Measuring instruments',
  'Signalling',
  'Terminals & connectors',
  'Cables',
  'Power sources',
  'Machines',
  'Semiconductors',
  'Passive components',
  'Converters',
  'Substation equipment',
];
