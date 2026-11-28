// The tags of the Marqoom audio standard: what a file says about itself in words.
// https://marqoom-specs.com/docs/audio/file-names#tags
import type { Recitation, Style } from './recitation';
import { findRiwayah, SURAH_COUNT, type SurahNumber } from './registry';
import titles from './surah-titles.json';

/**
 * The title of each surah: its number, its name in English and its name in
 * Arabic. The 114 titles are the ones Raqim 1 wrote, kept letter for letter so
 * a surah has one title in every recitation, whichever version tagged it.
 */
export function surahTitle(surah: SurahNumber): string {
  const title = titles[surah - 1];
  if (title === undefined) throw new Error(`No title for surah ${surah}.`);
  return title;
}

/** The English name inside a title: `Al-Fatihah` from `001 - Al-Fatihah (The Opening) سورة الفاتحة`. */
export function titleEnglishName(surah: SurahNumber): string {
  return /^\d{3} - (.+?) \(/.exec(surahTitle(surah))?.[1] ?? '';
}

export interface Cover {
  /** Always a JPEG. */
  bytes: Uint8Array<ArrayBuffer>;
  width: number;
  height: number;
}

/** What every file of the recitation carries. The title and the track are added for each surah. */
export interface RecitationTags {
  artist: string;
  album: string;
  /** The producer's name: written as publisher, composer and copyright. */
  publisher: string;
  link: string;
  comment: string;
  year: string;
  genre: string;
  cover: Cover | null;
}

export interface FileTags extends RecitationTags {
  title: string;
  track: SurahNumber;
  trackTotal: number;
}

const STYLE_AR: Record<Style, string> = { murattal: 'المرتل', mujawwad: 'المجود', muallim: 'المعلم' };

/** How each wajh reads at the end of an album name. */
const WAJH_AR: Record<string, string> = {
  qasr_al_munfasil: 'بقصر المنفصل',
  tawassut_al_munfasil: 'بالتوسط',
  silat_meem_al_jama: 'مع صلة ميم الجمع',
  sukun_meem_al_jama: 'مع سكون ميم الجمع',
};

/** The reciter's name in Arabic and in English, as the registry gives them. */
export function artistOf(recitation: Recitation): string {
  if (!recitation.reciter) return '';
  return [recitation.reciter.ar.trim(), recitation.reciter.en?.trim()].filter(Boolean).join(' - ');
}

/** The recitation named by its style, its riwayah and its wajh: «المصحف المرتل برواية حفص عن عاصم بالتوسط». */
export function albumOf(recitation: Recitation): string {
  const riwayah = findRiwayah(recitation.riwayah);
  const words = ['المصحف', STYLE_AR[recitation.style]];
  if (riwayah) words.push(recitation.wajhs.includes('jama') ? 'بجمع رواية' : 'برواية', riwayah.ar);
  for (const code of recitation.wajhs) {
    const phrase = WAJH_AR[code];
    if (phrase) words.push(phrase);
  }
  return words.join(' ');
}

/** What the person may change in the tags. An empty field takes the value written from the recitation. */
export interface TagOverrides {
  artist: string;
  album: string;
  link: string;
  comment: string;
  year: string;
  genre: string;
}

export const emptyTagOverrides: TagOverrides = { artist: '', album: '', link: '', comment: '', year: '', genre: '' };

export const DEFAULT_GENRE = 'Quran';

export function recitationTags(recitation: Recitation, overrides: TagOverrides, cover: Cover | null): RecitationTags {
  return {
    artist: overrides.artist.trim() || artistOf(recitation),
    album: overrides.album.trim() || albumOf(recitation),
    publisher: recitation.producerName.trim(),
    link: overrides.link.trim(),
    comment: overrides.comment.trim(),
    year: overrides.year.trim(),
    genre: overrides.genre.trim() || DEFAULT_GENRE,
    cover,
  };
}

export function fileTags(tags: RecitationTags, surah: SurahNumber): FileTags {
  return { ...tags, title: surahTitle(surah), track: surah, trackTotal: SURAH_COUNT };
}
