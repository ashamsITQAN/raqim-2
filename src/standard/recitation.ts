// What the person preparing the files states about the recitation. The file
// names, the tags and the data file are all written from this one description.
import { findRiwayah, findWajh, type Reciter } from './registry';

export const STYLES = ['murattal', 'mujawwad', 'muallim'] as const;
export type Style = (typeof STYLES)[number];

export interface Recitation {
  /** Null until a reciter is chosen. A reciter the registry lacks is written in by hand. */
  reciter: Reciter | null;
  /** True when the reciter was written in by hand, so the code is not one the registry gives. */
  reciterIsCustom: boolean;
  /** A riwayah code, like `hafs_an_asim`. */
  riwayah: string;
  /** Wajh codes in registry order. Empty when no wajh is named. */
  wajhs: string[];
  style: Style;
  /** The producer's short code, like `SC`. */
  producerCode: string;
  /** The producer's name, as the tags write it. */
  producerName: string;
  /** A year of four digits, or empty. */
  year: string;
  /** Whether sound effects, like echo, were added to these files. */
  effects: boolean;
}

export const emptyRecitation: Recitation = {
  reciter: null,
  reciterIsCustom: false,
  riwayah: 'hafs_an_asim',
  wajhs: [],
  style: 'murattal',
  producerCode: '',
  producerName: '',
  year: '',
  effects: false,
};

export type RecitationIssue =
  | 'reciter_missing'
  | 'reciter_code_invalid'
  | 'reciter_name_missing'
  | 'producer_code_missing'
  | 'producer_code_invalid'
  | 'year_invalid'
  | 'riwayah_unknown'
  | 'wajh_conflict';

export const RECITER_CODE = /^[a-z]+(-[a-z]+)+$/;
export const PRODUCER_CODE = /^[A-Z]{2,4}$/;
export const YEAR = /^\d{4}$/;

/** What stops a file name from being written. An empty list means the description is complete. */
export function recitationIssues(recitation: Recitation): RecitationIssue[] {
  const issues: RecitationIssue[] = [];
  if (!recitation.reciter) issues.push('reciter_missing');
  else {
    if (!RECITER_CODE.test(recitation.reciter.code)) issues.push('reciter_code_invalid');
    if (!recitation.reciter.ar.trim()) issues.push('reciter_name_missing');
  }
  if (!recitation.producerCode) issues.push('producer_code_missing');
  else if (!PRODUCER_CODE.test(recitation.producerCode)) issues.push('producer_code_invalid');
  if (recitation.year && !YEAR.test(recitation.year)) issues.push('year_invalid');
  if (!findRiwayah(recitation.riwayah)) issues.push('riwayah_unknown');
  if (recitation.wajhs.some((code) => findWajh(code)?.excludes.some((other) => recitation.wajhs.includes(other)))) {
    issues.push('wajh_conflict');
  }
  return issues;
}

/** A year below 1700 is read as Hijri: recordings exist only from the Gregorian 1900s, the Hijri 1300s. */
export function calendarOf(year: string): 'hijri' | 'gregorian' | null {
  if (!YEAR.test(year)) return null;
  return Number(year) < 1700 ? 'hijri' : 'gregorian';
}

/** Turns typed text into a reciter code: `Yousef Al-Dosari` becomes `yousef-al-dosari`. */
export function toReciterCode(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/[^a-z]+/g, '-')
    .replace(/^-+|-+$/g, '');
}
