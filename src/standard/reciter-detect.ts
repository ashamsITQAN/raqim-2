// Finds which reciters the names of a folder point at: `Dosari_128kbps_002.mp3`,
// or a folder called «إبراهيم الأخضر». It only proposes: the person chooses.
import { foldArabic, type Reciter, reciters } from './registry';

/** Above this share of the files, a word is part of every name, as a reciter's name is. */
const SHARED_SHARE = 0.5;

/** The definite article as Latin letters write it before a name: `Al-Dosari`, `Addosari`, `Ash-Shuraim`. */
const ARTICLE = /^(?:al|el|a(?:dh|sh|th|[dnrstz]))(?=[a-z]{3})/;

const latinWords = (text: string): string[] =>
  text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/['’`]/g, '')
    .split(/[^a-z]+/)
    .filter((word) => word.length > 1);

const arabicWords = (text: string): string[] =>
  foldArabic(text)
    .split(/[^ء-ي]+/)
    .map((word) => (word.length > 4 && word.startsWith('ال') ? word.slice(2) : word))
    .filter((word) => word.length > 1);

/** A word with and without its article, so `addosari` and `aldosari` both meet `dosari`. */
const withBare = (word: string): string[] => {
  const bare = word.replace(ARTICLE, '');
  return bare === word ? [word] : [word, bare];
};

/** Words that say nothing of who recites: they are in many reciters' names. */
const COMMON = new Set(['بن', 'عبد', 'ابو', 'ابن', 'الله', 'محمد', 'احمد', 'abu', 'bin', 'ibn', 'abd', 'al', 'el']);

interface Known {
  reciter: Reciter;
  latin: string[];
  arabic: string[];
}

const known: Known[] = reciters.map((reciter) => ({
  reciter,
  latin: reciter.code.split('-'),
  arabic: arabicWords(reciter.ar).filter((word) => !COMMON.has(word)),
}));

/**
 * The reciters the names point at, the surest first. A reciter whose whole
 * name is there comes before one whose family name alone is there. Empty when
 * the names say nothing.
 */
export function suggestReciters(fileNames: readonly string[], folderName: string | null, limit = 4): Reciter[] {
  const counts = new Map<string, number>();
  for (const name of fileNames) {
    const base = name.replace(/\.[^.]+$/, '');
    for (const word of new Set([...latinWords(base).flatMap(withBare), ...arabicWords(base)])) {
      counts.set(word, (counts.get(word) ?? 0) + 1);
    }
  }
  const said = new Set<string>();
  // One file's name is as likely its surah as its reciter: only a word most files share counts.
  if (fileNames.length > 1) {
    for (const [word, count] of counts) if (count > fileNames.length * SHARED_SHARE) said.add(word);
  }
  if (folderName) for (const word of [...latinWords(folderName).flatMap(withBare), ...arabicWords(folderName)]) said.add(word);
  if (!said.size) return [];

  const scored: { reciter: Reciter; score: number }[] = [];
  for (const { reciter, latin, arabic } of known) {
    const family = latin[latin.length - 1] ?? '';
    const familyArabic = arabic[arabic.length - 1] ?? '';
    let score = 0;
    if (latin.every((word) => said.has(word))) score = 3;
    else if (arabic.length > 1 && arabic.every((word) => said.has(word))) score = 3;
    else if (said.has(family) || (familyArabic && said.has(familyArabic))) score = 1;
    if (score) scored.push({ reciter, score });
  }
  const whole = scored.filter((item) => item.score === 3);
  // A whole name leaves no doubt; family names alone are offered only when few share them.
  const offered = whole.length ? whole : scored.length <= limit ? scored : [];
  return offered.slice(0, limit).map((item) => item.reciter);
}
