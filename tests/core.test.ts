import { describe, expect, it } from 'vitest';
import { simplifyPath, stretchWire, transformPoint, itemBox, translatePath } from '../src/geometry';
import { bomByDevice, bomDeviceCsv, bomSummary, deviceMembers, getParts, groupIntoDevice, pruneDevices, renameDevice, retagSymbol, setParts } from '../src/devices';
import { FormatError, parseLibrary, parseProject, serializeLibrary, serializeProject } from '../src/io';
import { GRID, newProject, uid, type Project, type SymbolItem } from '../src/model';
import { BUILTIN_SYMBOLS } from '../src/symbols/library';
import { nextCableNo, nextTag } from '../src/tags';

function sample(): Project {
  const p = newProject('Test');
  p.sheets[0].items.push(
    { id: uid(), kind: 'symbol', symbolId: 'cb.3p', x: 50, y: 50, rot: 0, tag: '-Q1' },
    { id: uid(), kind: 'wire', pts: [{ x: 50, y: 70 }, { x: 50, y: 100 }] },
    { id: uid(), kind: 'cable', pts: [{ x: 40, y: 90 }, { x: 80, y: 80 }], cableNo: '-W1', size: '4x2.5 mm²', type: 'NYY-J' },
  );
  return p;
}

describe('symbol library', () => {
  it('has a wide range of unique symbols', () => {
    const ids = BUILTIN_SYMBOLS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBeGreaterThan(150);
  });
  it('covers the requested device families', () => {
    for (const id of ['cb.1p', 'cb.2p', 'cb.3p', 'cb.4p', 'tl.recloser', 'tl.ct', 'tl.vt', 'pr.oc', 'pr.diff', 'tr.2w', 'tr.3w', 'jn.corner', 'jn.tee', 'jn.multi3', 'jn.bundle3'])
      expect(ids()).toContain(id);
    function ids() {
      return BUILTIN_SYMBOLS.map((s) => s.id);
    }
  });
  it('puts every connection point on the 5 mm grid', () => {
    const off = BUILTIN_SYMBOLS.flatMap((s) => s.conns.filter((c) => c.x % GRID !== 0 || c.y % GRID !== 0).map((c) => `${s.id} (${c.x},${c.y})`));
    expect(off).toEqual([]);
  });
  it('gives every symbol something to draw and a category', () => {
    for (const s of BUILTIN_SYMBOLS) {
      expect(s.prims.length, s.id).toBeGreaterThan(0);
      expect(s.category, s.id).toBeTruthy();
    }
  });
});

describe('file format', () => {
  it('round-trips a project', () => {
    const p = sample();
    const again = parseProject(serializeProject(p));
    expect(again).toEqual(p);
  });
  it('is pretty-printed, human-editable JSON', () => {
    const text = serializeProject(sample());
    expect(text).toContain('\n  "format": "auschematic"');
  });
  it('rejects files that are not projects', () => {
    expect(() => parseProject('nope')).toThrow(FormatError);
    expect(() => parseProject('{"format":"other"}')).toThrow(/not an AuSchematic/);
    expect(() => parseProject('{"format":"auschematic","version":99,"sheets":[]}')).toThrow(/newer/);
  });
  it('repairs missing optional fields', () => {
    const p = parseProject(JSON.stringify({ format: 'auschematic', version: 1, sheets: [{ id: 's1', items: [{ id: 'a', kind: 'symbol', symbolId: 'x', x: 0, y: 0, rot: 45 }] }] }));
    expect(p.sheets[0].paper).toBe('A3');
    expect(p.sheets[0].titleBlock.title).toBe('');
    expect((p.sheets[0].items[0] as { rot: number }).rot).toBe(0);
  });
  it('round-trips a symbol library', () => {
    const defs = [{ ...BUILTIN_SYMBOLS[0], id: 'u1', custom: true }];
    expect(parseLibrary(serializeLibrary(defs))[0].id).toBe('u1');
  });
});

describe('geometry', () => {
  it('rotates and mirrors symbol points', () => {
    expect(transformPoint({ x: 10, y: 10, rot: 90 }, { x: 0, y: 20 })).toEqual({ x: -10, y: 10 });
    expect(transformPoint({ x: 0, y: 0, rot: 0, mirror: true }, { x: 5, y: 0 })).toEqual({ x: -5, y: 0 });
    expect(transformPoint({ x: 0, y: 0, rot: 180 }, { x: 5, y: 3 })).toEqual({ x: -5, y: -3 });
  });
  it('simplifies wire paths', () => {
    expect(simplifyPath([{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 5, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 5 }])).toEqual([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 5 }]);
  });
  it('keeps wires orthogonal when a connected symbol moves sideways', () => {
    const pts = stretchWire([{ x: 0, y: 0 }, { x: 0, y: 40 }], [0], 10, 0);
    for (let i = 1; i < pts.length; i++) expect(pts[i].x === pts[i - 1].x || pts[i].y === pts[i - 1].y).toBe(true);
    expect(pts[0]).toEqual({ x: 10, y: 0 });
    expect(pts[pts.length - 1]).toEqual({ x: 0, y: 40 });
  });
  it('drags the neighbour corner of longer wires', () => {
    const pts = stretchWire([{ x: 0, y: 0 }, { x: 0, y: 20 }, { x: 30, y: 20 }], [0], 5, 0);
    expect(pts).toEqual([{ x: 5, y: 0 }, { x: 5, y: 20 }, { x: 30, y: 20 }]);
  });
  it('computes symbol bounding boxes', () => {
    const def = BUILTIN_SYMBOLS.find((s) => s.id === 'cb.1p')!;
    const b = itemBox({ id: 'a', kind: 'symbol', symbolId: 'cb.1p', x: 100, y: 100, rot: 0 }, def);
    expect(b.y1).toBe(100);
    expect(b.y2).toBe(120);
  });
});

describe('tags', () => {
  it('numbers devices and cables per prefix', () => {
    const p = sample();
    expect(nextTag(p, 'Q')).toBe('-Q2');
    expect(nextTag(p, 'T')).toBe('-T1');
    expect(nextTag(p, undefined)).toBeUndefined();
    expect(nextCableNo(p)).toBe('-W2');
    expect(nextCableNo(p, ['-W2'])).toBe('-W3');
  });
});

describe('example project', () => {
  it('opens and only uses known symbols', async () => {
    const { readFileSync } = await import('node:fs');
    const p = parseProject(readFileSync(new URL('../examples/demo-substation.ausch', import.meta.url), 'utf8'));
    const known = new Set(BUILTIN_SYMBOLS.map((s) => s.id));
    const used = p.sheets.flatMap((s) => s.items).filter((i) => i.kind === 'symbol').map((i) => (i as { symbolId: string }).symbolId);
    expect(used.filter((id) => !known.has(id))).toEqual([]);
  });
});

describe('devices and BOM', () => {
  function proj(): Project {
    const p = newProject('BOM');
    p.sheets[0].items.push(
      { id: 'k1coil', kind: 'symbol', symbolId: 'cb.1p', x: 0, y: 0, rot: 0, tag: '-K1', label: 'Pump' },
      { id: 'k1c', kind: 'symbol', symbolId: 'cb.3p', x: 50, y: 0, rot: 0, tag: '-K1' },
      { id: 'q1', kind: 'symbol', symbolId: 'cb.3p', x: 100, y: 0, rot: 0, tag: '-Q1' },
      { id: 'q2', kind: 'symbol', symbolId: 'cb.3p', x: 150, y: 0, rot: 0, tag: '-Q2' },
    );
    setParts(p, '-K1', [{ manufacturer: 'ABB', partNo: 'AF09-30-10', qty: 1 }, { manufacturer: 'ABB', partNo: 'CA4-10', description: 'Aux contact', qty: 1 }]);
    setParts(p, '-Q1', [{ manufacturer: 'Schneider', partNo: 'GV2ME10', qty: 1 }]);
    setParts(p, '-Q2', [{ manufacturer: 'Schneider', partNo: 'GV2ME10', qty: 2 }]);
    return p;
  }
  const lookup = (id: string) => BUILTIN_SYMBOLS.find((s) => s.id === id);

  it('lists one BOM row per part per device, sorted by tag', () => {
    const rows = bomByDevice(proj(), lookup);
    expect(rows.map((r) => `${r.tag}:${r.partNo}`)).toEqual(['-K1:AF09-30-10', '-K1:CA4-10', '-Q1:GV2ME10', '-Q2:GV2ME10']);
    expect(rows[0].functionText).toBe('Pump');
  });
  it('totals the summary by manufacturer and part number', () => {
    const sum = bomSummary(proj(), lookup);
    const gv = sum.find((r) => r.partNo === 'GV2ME10')!;
    expect(gv.qty).toBe(3);
    expect(gv.tags).toBe('-Q1, -Q2');
  });
  it('groups symbols into one device and merges their parts', () => {
    const p = proj();
    const items = p.sheets[0].items.filter((i) => i.id === 'q1' || i.id === 'q2') as SymbolItem[];
    groupIntoDevice(p, items, '-Q1');
    expect(deviceMembers(p, '-Q1').length).toBe(2);
    expect(getParts(p, '-Q1').map((x) => x.qty)).toEqual([1, 2]);
    expect(p.devices?.['-Q2']).toBeUndefined();
  });
  it('moves parts with the last symbol when it is retagged, but not when others keep the tag', () => {
    const p = proj();
    const q1 = p.sheets[0].items.find((i) => i.id === 'q1') as SymbolItem;
    retagSymbol(p, q1, '-Q9');
    expect(getParts(p, '-Q9')[0].partNo).toBe('GV2ME10');
    const coil = p.sheets[0].items.find((i) => i.id === 'k1coil') as SymbolItem;
    retagSymbol(p, coil, '-K5');
    expect(getParts(p, '-K1').length).toBe(2);
    expect(getParts(p, '-K5').length).toBe(0);
  });
  it('renames a whole device and prunes parts of deleted devices', () => {
    const p = proj();
    expect(renameDevice(p, '-K1', '-K7')).toBe(2);
    expect(getParts(p, '-K7').length).toBe(2);
    p.sheets[0].items = p.sheets[0].items.filter((i) => i.id !== 'q2');
    pruneDevices(p);
    expect(p.devices?.['-Q2']).toBeUndefined();
  });
  it('round-trips parts and connection labels through the file format', () => {
    const p = proj();
    (p.sheets[0].items[0] as SymbolItem).pinLabels = { '0': 'L1' };
    const back = parseProject(serializeProject(p));
    expect(back.devices).toEqual(p.devices);
    expect((back.sheets[0].items[0] as SymbolItem).pinLabels).toEqual({ '0': 'L1' });
  });
  it('writes CSV that Excel opens', () => {
    const text = bomDeviceCsv(proj(), lookup);
    expect(text.startsWith('﻿Location,Tag,')).toBe(true);
    expect(text).toContain('-K1,');
  });
});

describe('symbol editor geometry', () => {
  it('moves absolute path coordinates, including arcs, but not arc radii', () => {
    expect(translatePath('M -6 5 A 6 6 0 0 0 6 5', 1, 2)).toBe('M -5 7 A 6 6 0 0 0 7 7');
    expect(translatePath('M 0 0 l 5 5', 1, 1)).toBe('M 1 1 l 5 5');
  });
});

describe('generated pages', () => {
  it('keeps page kinds and order through save and load, and splits long lists over pages', async () => {
    const { listPagesNeeded, pageContentSvg } = await import('../src/pages');
    const p = newProject('Pages');
    const title = { ...newProject().sheets[0], id: 't1', kind: 'title' as const, name: 'Title page' };
    const cab = { ...newProject().sheets[0], id: 'c1', kind: 'cables' as const, name: 'Cables' };
    p.sheets.unshift(title);
    p.sheets.push(cab);
    for (let i = 1; i <= 80; i++) p.sheets[1].items.push({ id: `w${i}`, kind: 'cable', pts: [{ x: 0, y: 0 }, { x: 5, y: 5 }], cableNo: `-W${i}`, size: '3x2.5 mm²' });
    const back = parseProject(serializeProject(p));
    expect(back.sheets.map((s) => s.kind ?? 'schematic')).toEqual(['title', 'schematic', 'cables']);
    const lookup = (id: string) => BUILTIN_SYMBOLS.find((s) => s.id === id);
    const need = listPagesNeeded(back, back.sheets[2], lookup);
    expect(need.have).toBe(1);
    expect(need.needed).toBeGreaterThan(1);
    const svg = pageContentSvg(back, back.sheets[2], lookup);
    expect(svg).toContain('-W1<');
    expect(svg).toContain('do not fit');
    expect(pageContentSvg(back, back.sheets[0], lookup)).toContain('Contents');
  });
});

describe('revisions', () => {
  it('steps revision names', async () => {
    const { nextRevision } = await import('../src/model');
    expect(['', 'A', 'B', 'Z', 'AZ', '3', 'P1', 'rev 9', 'a'].map(nextRevision)).toEqual(['A', 'B', 'C', 'AA', 'BA', '4', 'P2', 'rev 10', 'b']);
  });
  it('keeps the revision history in the file', () => {
    const p = newProject('R');
    p.revisions = [{ rev: 'A', date: '2026-12-01', description: 'First issue' }, { rev: 'B', date: '2026-12-09', description: 'Added BOM', by: 'BS' }];
    expect(parseProject(serializeProject(p)).revisions).toEqual(p.revisions);
  });
});

describe('location boxes', () => {
  it('puts a device in the smallest box around its insertion point', async () => {
    const { deviceLocation, symbolLocations } = await import('../src/devices');
    const p = newProject('Loc');
    p.sheets[0].items.push(
      { id: 'room', kind: 'location', x: 0, y: 0, w: 200, h: 200, loc: '+ROOM1' },
      { id: 'cab', kind: 'location', x: 10, y: 10, w: 50, h: 50, loc: '+CAB1' },
      { id: 'a', kind: 'symbol', symbolId: 'cb.1p', x: 20, y: 20, rot: 0, tag: '-Q1' },
      { id: 'b', kind: 'symbol', symbolId: 'cb.1p', x: 100, y: 100, rot: 0, tag: '-Q2' },
      { id: 'c', kind: 'symbol', symbolId: 'cb.1p', x: 300, y: 100, rot: 0, tag: '-Q3' },
    );
    const locs = symbolLocations(p);
    expect([locs.get('a'), locs.get('b'), locs.get('c')]).toEqual(['+CAB1', '+ROOM1', '']);
    const lookup = (id: string) => BUILTIN_SYMBOLS.find((s) => s.id === id);
    expect(bomByDevice(p, lookup).map((r) => r.location)).toEqual(['+CAB1', '+ROOM1', '']);
    expect(deviceLocation(p, '-Q1')).toBe('+CAB1');
    expect(parseProject(serializeProject(p)).sheets[0].items[1]).toMatchObject({ kind: 'location', loc: '+CAB1' });
  });
});

describe('arcs and ratings', () => {
  it('draws arcs counter-clockwise and follows the drawing direction', async () => {
    const { ArcDraft, arcPathD, arcSweep } = await import('../src/geometry');
    expect(arcSweep(0, 90)).toBe(90);
    expect(arcSweep(270, 0)).toBe(90);
    expect(arcPathD(0, 0, 10, 0, 90)).toBe('M 10 0 A 10 10 0 0 0 0 -10');
    const c = { x: 0, y: 0 };
    const a = new ArcDraft();
    a.begin(c, { x: 10, y: 0 });
    a.track(c, { x: 7, y: 7 }); // clockwise on screen (downwards)
    a.track(c, { x: 0, y: 10 });
    expect(a.result(c, { x: 10, y: 0 }, { x: 0, y: 10 })).toMatchObject({ r: 10, a1: 270, a2: 0 });
    const p = sample();
    p.sheets[0].items.push({ id: 'arc1', kind: 'arc', cx: 0, cy: 0, r: 5, a1: 0, a2: 180 });
    expect(parseProject(serializeProject(p)).sheets[0].items.find((i) => i.id === 'arc1')).toMatchObject({ kind: 'arc', a2: 180 });
    expect(itemBox({ id: 'a', kind: 'arc', cx: 0, cy: 0, r: 5, a1: 0, a2: 180 })).toMatchObject({ y1: -5, y2: 0 });
  });

  it('gives protection relays their ANSI number and pertinent symbols a rating line', () => {
    const def = (id: string) => BUILTIN_SYMBOLS.find((s) => s.id === id)!;
    expect(def('pr.oc').ratingDefault).toBe('50/51');
    expect(def('pr.bf').ratingDefault).toBe('50BF');
    expect(def('pr.ansi').ratingDefault).toBe('50/51');
    for (const id of ['cb.3p', 'pd.fuse', 'tr.dyn', 'tl.ct', 'cv.psu', 'tl.recloser']) expect(def(id).rating).toBeTruthy();
    expect(def('jn.dot').rating).toBeUndefined();
  });
});

describe('wire labels and standards', () => {
  it('places labels along a wire and keeps standards in the file', async () => {
    const { pointAlong, fractionNearest } = await import('../src/geometry');
    const pts = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }];
    expect(pointAlong(pts, 0.75).p).toEqual({ x: 10, y: 5 });
    expect(fractionNearest(pts, { x: 12, y: 5 })).toBe(0.75);
    const { wireSizes, paperOptions, formatWireSize } = await import('../src/standards');
    const p = sample();
    expect(wireSizes(p)).toContain('2.5');
    p.standards = { sizes: 'awg', paper: 'ansi' };
    expect(wireSizes(p)).toContain('12');
    expect(formatWireSize('14', 'awg')).toBe('#14 AWG');
    expect(formatWireSize('12awg', 'mm2')).toBe('#12 AWG');
    expect(formatWireSize('1/0', 'awg')).toBe('#1/0 AWG');
    expect(formatWireSize('2.5', 'mm2')).toBe('2.5 mm²');
    expect(formatWireSize('2.5mm2', 'awg')).toBe('2.5 mm²');
    expect(formatWireSize('250 MCM', 'awg')).toBe('250 kcmil');
    expect(formatWireSize('foo', 'awg')).toBe('foo');
    expect(paperOptions(p, 'A3')).toEqual(['ANSI A', 'ANSI B', 'ANSI C', 'ANSI D', 'A3']);
    p.sheets[0].items.push({ id: 'w9', kind: 'wire', pts, wireNo: '245', wireSize: '12AWG', wireColor: 'BK', labelT: 0.3 });
    const back = parseProject(serializeProject(p));
    expect(back.standards).toEqual({ sizes: 'awg', paper: 'ansi' });
    expect(back.sheets[0].items.find((i) => i.id === 'w9')).toMatchObject({ wireNo: '245', labelT: 0.3 });
  });
});

describe('wire segments, jump points', () => {
  it('drags one segment and keeps the wire ends in place', async () => {
    const { moveSegment, nearestSegment } = await import('../src/geometry');
    const pts = [{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 20 }, { x: 40, y: 20 }];
    expect(nearestSegment(pts, { x: 21, y: 10 })).toBe(1);
    // middle vertical segment slides sideways only
    expect(moveSegment(pts, 1, 5, 7)).toEqual([{ x: 0, y: 0 }, { x: 25, y: 0 }, { x: 25, y: 20 }, { x: 40, y: 20 }]);
    // first segment: the start stays put and gains a leg
    expect(moveSegment(pts, 0, 0, -10)).toEqual([{ x: 0, y: 0 }, { x: 0, y: -10 }, { x: 20, y: -10 }, { x: 20, y: 20 }, { x: 40, y: 20 }]);
    // a straight wire becomes a U, both ends fixed
    expect(moveSegment([{ x: 0, y: 0 }, { x: 10, y: 0 }], 0, 3, 5)).toEqual([{ x: 0, y: 0 }, { x: 0, y: 5 }, { x: 10, y: 5 }, { x: 10, y: 0 }]);
  });
  it('pairs jump points by name', async () => {
    const { jumpPartners, nextJump, jumpRefText, nextJumpName } = await import('../src/jumps');
    const p = sample();
    p.sheets.push({ ...structuredClone(p.sheets[0]), id: 's2', name: 'Two', items: [] });
    expect(nextJumpName(p)).toBe('A');
    const a1 = { id: 'j1', kind: 'jump' as const, x: 10, y: 10, name: 'A' };
    p.sheets[0].items.push(a1);
    expect(nextJumpName(p)).toBe('A'); // still waiting for its partner
    const a2 = { id: 'j2', kind: 'jump' as const, x: 50, y: 10, name: 'A', rot: 180 as const };
    p.sheets[1].items.push(a2);
    expect(nextJumpName(p)).toBe('B');
    expect(jumpPartners(p, a1).map((r) => r.item.id)).toEqual(['j2']);
    expect(nextJump(p, a2)?.item.id).toBe('j1');
    expect(jumpRefText(p, a1)).toBe(p.sheets[1].border ? '→ 2 / A1' : '→ 2');
    const back = parseProject(serializeProject(p));
    expect(back.sheets[1].items[0]).toMatchObject({ kind: 'jump', name: 'A', rot: 180 });
  });
});
