import { describe, expect, it } from 'vitest';
import { simplifyPath, stretchWire, transformPoint, itemBox } from '../src/geometry';
import { FormatError, parseLibrary, parseProject, serializeLibrary, serializeProject } from '../src/io';
import { GRID, newProject, uid, type Project } from '../src/model';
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
