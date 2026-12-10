// Project standards (File > Standards): conductor sizes in mm² or AWG,
// IEC or US conductor colour codes, ISO or ANSI paper. They decide which
// choices are offered elsewhere; values already typed in are left alone.
import type { PaperSize, Project } from './model';

export type SizeUnit = 'mm2' | 'awg';
export type ColourCode = 'iec' | 'us';
export type PaperFamily = 'iso' | 'ansi';

export interface Standards {
  sizes: SizeUnit;
  colours: ColourCode;
  paper: PaperFamily;
}

export const PRESETS: Record<'iec' | 'us', { label: string; text: string; std: Standards }> = {
  iec: { label: 'IEC / Europe', text: 'mm² sizes (IEC 60228), IEC 60445 colours (BN BK GY, N BU, PE GN/YE), ISO A paper', std: { sizes: 'mm2', colours: 'iec', paper: 'iso' } },
  us: { label: 'US (NEC / ANSI)', text: 'AWG and kcmil sizes, NEC colours (BK RD BU, N WH, EG GN), ANSI paper', std: { sizes: 'awg', colours: 'us', paper: 'ansi' } },
};

export function standards(p: Project): Standards {
  return { sizes: p.standards?.sizes ?? 'mm2', colours: p.standards?.colours ?? 'iec', paper: p.standards?.paper ?? 'iso' };
}

const MM_WIRE = ['0.5', '0.75', '1', '1.5', '2.5', '4', '6', '10', '16', '25', '35', '50', '70', '95', '120', '150', '185', '240'];
const AWG_WIRE = ['24', '22', '20', '18', '16', '14', '12', '10', '8', '6', '4', '3', '2', '1', '1/0', '2/0', '3/0', '4/0', '250 kcmil', '350 kcmil', '500 kcmil', '750 kcmil'];
const MM_CABLE = ['1.5 mm²', '2.5 mm²', '4 mm²', '6 mm²', '10 mm²', '16 mm²', '25 mm²', '35 mm²', '50 mm²', '70 mm²', '95 mm²', '120 mm²', '185 mm²', '240 mm²', '3x1.5 mm²', '3x2.5 mm²', '4x2.5 mm²', '5x2.5 mm²', '4x4 mm²', '4x16 mm²', '7x1.5 mm²', '12x1.5 mm²', '2x0.75 mm²'];
const AWG_CABLE = ['14/2 AWG', '14/3 AWG', '12/2 AWG', '12/3 AWG', '10/3 AWG', '8/3 AWG', '6/3 AWG', '3C 14AWG', '3C 12AWG', '4C 10AWG', '4C 8AWG', '4C 4AWG', '3C 1/0AWG', '3C 4/0AWG', '3C 500kcmil', '2C 18AWG SH', '2PR 18AWG SH', '7C 14AWG', '12C 14AWG'];
const IEC_TYPES = ['NYY-J', 'NYM-J', 'H07RN-F', 'H05VV-F', 'H07V-K', 'XLPE/SWA/PVC', 'PVC/SWA/PVC', 'TPS', 'Screened control', 'LiYCY', 'Ölflex Classic 110', 'Fibre'];
const US_TYPES = ['THHN/THWN-2', 'XHHW-2', 'MTW', 'TFFN', 'SOOW', 'TC-ER', 'MC', 'NM-B', 'UF-B', 'Shielded instrumentation', 'Fiber'];

/** Single-conductor sizes for wire labels (bare numbers; the unit follows the standard). */
export function wireSizes(p: Project): string[] {
  return standards(p).sizes === 'awg' ? AWG_WIRE : MM_WIRE;
}

/**
 * A wire size as the label shows it: a bare number takes the project's unit
 * ("14" -> "#14 AWG" or "14 mm²"); a size typed with its own unit keeps that
 * unit, tidied ("12awg" -> "#12 AWG", "2.5mm2" -> "2.5 mm²"). Anything else is
 * shown as typed.
 */
export function formatWireSize(raw: string | undefined, unit: SizeUnit): string {
  const v = (raw ?? '').trim();
  if (!v) return '';
  const awg = /^#?\s*(\d+(?:\/0)?)\s*(awg)?$/i.exec(v);
  if (awg && (awg[2] || v.startsWith('#') || unit === 'awg')) return `#${awg[1]} AWG`;
  const kc = /^(\d+(?:\.\d+)?)\s*(kcmil|mcm)$/i.exec(v);
  if (kc) return `${kc[1]} kcmil`;
  const mm = /^(\d+(?:[.,]\d+)?)\s*(mm²|mm2|mm|sq\.?\s*mm)?$/i.exec(v);
  if (mm && (mm[2] || unit === 'mm2')) return `${mm[1]} mm²`;
  return v;
}
/** Cable sizes for cable tags. */
export function cableSizes(p: Project): string[] {
  return standards(p).sizes === 'awg' ? AWG_CABLE : MM_CABLE;
}
export function cableTypes(p: Project): string[] {
  return standards(p).colours === 'us' ? US_TYPES : IEC_TYPES;
}
export function defaultCableSize(p: Project): string {
  return standards(p).sizes === 'awg' ? '3C 12AWG' : '3x2.5 mm²';
}

/** Conductor colour codes [code, meaning], most used first. */
export function wireColours(p: Project): [string, string][] {
  if (standards(p).colours === 'us')
    return [
      ['BK', 'Black: phase A / AC power'],
      ['RD', 'Red: phase B / AC control'],
      ['BU', 'Blue: phase C / DC control'],
      ['BR', 'Brown: phase A (480 V)'],
      ['OR', 'Orange: phase B (480 V) / high leg'],
      ['YE', 'Yellow: phase C (480 V) / foreign voltage'],
      ['WH', 'White: neutral (208/120 V)'],
      ['GY', 'Grey: neutral (480/277 V)'],
      ['GN', 'Green: equipment ground'],
      ['GN/YE', 'Green-yellow: equipment ground'],
      ['WH/BU', 'White-blue: DC common'],
    ];
  return [
    ['BN', 'Brown: L1'],
    ['BK', 'Black: L2'],
    ['GY', 'Grey: L3'],
    ['BU', 'Blue: neutral'],
    ['GN/YE', 'Green-yellow: protective earth'],
    ['RD', 'Red: AC control'],
    ['DBU', 'Dark blue: DC control'],
    ['OG', 'Orange: external voltage / interlock'],
    ['WH', 'White'],
    ['VT', 'Violet'],
    ['PK', 'Pink'],
  ];
}

export const ISO_PAPER: PaperSize[] = ['A4', 'A3', 'A2', 'A1'];
export const ANSI_PAPER: PaperSize[] = ['ANSI A', 'ANSI B', 'ANSI C', 'ANSI D'];

/** Paper sizes offered for sheets (plus the sheet's own, if it is from the other family). */
export function paperOptions(p: Project, current?: PaperSize): PaperSize[] {
  const list = standards(p).paper === 'ansi' ? ANSI_PAPER : ISO_PAPER;
  return current && !list.includes(current) ? [...list, current] : list;
}

/** The nearest size of the other family, for converting sheets. */
export const PAPER_SWAP: Record<PaperSize, PaperSize> = { A4: 'ANSI A', A3: 'ANSI B', A2: 'ANSI C', A1: 'ANSI D', 'ANSI A': 'A4', 'ANSI B': 'A3', 'ANSI C': 'A2', 'ANSI D': 'A1' };
