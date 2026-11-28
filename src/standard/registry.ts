// The registries of the Marqoom standards, as Raqim reads them.
// The data files beside this one are written by scripts/sync-standard.mjs; do not edit them by hand.
import recitersData from './data/reciters.json';
import riwayahsData from './data/riwayahs.json';
import standardData from './data/standard.json';
import surahsData from './data/surahs.json';
import wajhsData from './data/wajhs.json';

export interface Reciter {
  /** The code a recitation and a file name write, like `maher-muaiqly`. */
  code: string;
  ar: string;
  /** Null when the registry does not have the English name yet. */
  en: string | null;
}

export interface Riwayah {
  /** The code in the terminology standard, like `hafs_an_asim`. */
  code: string;
  /** The short form a file name may use, like `As-Hf`. */
  shortCode: string;
  /** The code as a file name writes it, like `hafs-an-asim`. */
  fileCode: string;
  qiraah: string;
  rawi: string;
  ar: string;
  en: string;
}

export interface Wajh {
  code: string;
  shortCode: string;
  fileCode: string;
  /** `jama` marks the label of a recitation that recites all the wajhs together; it is not a wajh. */
  kind: 'wajh' | 'jama';
  /** The other wajh of the same place: a recitation takes one of the two, never both. */
  excludes: readonly string[];
  ar: string;
  en: string;
}

/** A surah number from 1 to 114. Made only by isSurahNumber. */
export type SurahNumber = number & { readonly __brand: 'SurahNumber' };

export const SURAH_COUNT = 114;

export function isSurahNumber(value: number): value is SurahNumber {
  return Number.isInteger(value) && value >= 1 && value <= SURAH_COUNT;
}

export interface Surah {
  number: SurahNumber;
  code: string;
  ar: string;
  en: string;
  otherAr: readonly string[];
  spellings: readonly string[];
}

export const standard: { name: string; version: string; repository: string; commit: string } = standardData;

export const reciters: readonly Reciter[] = recitersData;

export const riwayahs: readonly Riwayah[] = riwayahsData.map((row) => ({
  code: row.code,
  shortCode: row.short_code,
  fileCode: row.file_code,
  qiraah: row.qiraah,
  rawi: row.rawi,
  ar: row.ar,
  en: row.en,
}));

export const wajhs: readonly Wajh[] = wajhsData.map((row) => ({
  code: row.code,
  shortCode: row.short_code,
  fileCode: row.file_code,
  kind: row.kind === 'jama' ? 'jama' : 'wajh',
  excludes: row.excludes,
  ar: row.ar,
  en: row.en,
}));

export const surahs: readonly Surah[] = surahsData.flatMap((row) =>
  isSurahNumber(row.number)
    ? [{ number: row.number, code: row.code, ar: row.ar, en: row.en, otherAr: row.other_ar, spellings: row.spellings }]
    : [],
);

export const surahNumbers: readonly SurahNumber[] = surahs.map((surah) => surah.number);

const reciterByCode = new Map(reciters.map((reciter) => [reciter.code, reciter]));
const riwayahByCode = new Map(riwayahs.map((riwayah) => [riwayah.code, riwayah]));
const wajhByCode = new Map(wajhs.map((wajh) => [wajh.code, wajh]));

export const findReciter = (code: string): Reciter | undefined => reciterByCode.get(code);
export const findRiwayah = (code: string): Riwayah | undefined => riwayahByCode.get(code);
export const findWajh = (code: string): Wajh | undefined => wajhByCode.get(code);

const surahByNumber = new Map(surahs.map((surah) => [surah.number, surah]));
if (surahByNumber.size !== SURAH_COUNT) throw new Error('The surah registry does not hold 114 surahs.');

export function surahOf(number: SurahNumber): Surah {
  const surah = surahByNumber.get(number);
  // The check above makes this unreachable; it is here for the type.
  if (!surah) throw new Error(`No surah ${number} in the registry.`);
  return surah;
}

/** The wajh codes in the order of the registry, which is the order a file name writes them in. */
export function sortWajhs(codes: readonly string[]): string[] {
  return wajhs.filter((wajh) => codes.includes(wajh.code)).map((wajh) => wajh.code);
}

/** Adds or removes one wajh. Adding a wajh removes the one it excludes. */
export function toggleWajh(codes: readonly string[], code: string): string[] {
  if (codes.includes(code)) return codes.filter((item) => item !== code);
  const excluded = findWajh(code)?.excludes ?? [];
  return sortWajhs([...codes.filter((item) => !excluded.includes(item)), code]);
}

/** Folds what differs between two spellings of one Arabic name: marks, hamzahs, ta marbutah, alif maqsurah. */
export function foldArabic(text: string): string {
  return text
    .replace(/[ً-ْٰـ]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي');
}

/** Folds a Latin name to its letters: `Al-Dosari`, `aldosari` and `Al Dosari` become one. */
export function foldLatin(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

/** Reciters whose code or one of whose names contains the query, best matches first. */
export function searchReciters(query: string, limit = 50): Reciter[] {
  const arabic = foldArabic(query).replace(/\s+/g, ' ').trim();
  const latin = foldLatin(query);
  if (!arabic && !latin) return reciters.slice(0, limit);

  const scored: { reciter: Reciter; score: number }[] = [];
  for (const reciter of reciters) {
    let score = 0;
    if (latin) {
      const code = foldLatin(reciter.code);
      const english = reciter.en ? foldLatin(reciter.en) : '';
      if (code === latin || english === latin) score = 100;
      else if (code.startsWith(latin) || english.startsWith(latin)) score = 60;
      else if (code.includes(latin) || english.includes(latin)) score = 30;
    }
    if (!score && /[ء-ي]/.test(arabic)) {
      const name = foldArabic(reciter.ar);
      const words = arabic.split(' ');
      if (name === arabic) score = 100;
      else if (name.startsWith(arabic)) score = 60;
      else if (words.every((word) => name.includes(word))) score = 30;
    }
    if (score) scored.push({ reciter, score });
  }
  return scored
    .sort((a, b) => b.score - a.score || a.reciter.code.localeCompare(b.reciter.code))
    .slice(0, limit)
    .map((item) => item.reciter);
}
