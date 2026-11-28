// Finds which surah a file holds from the name it came with: `002.mp3`,
// `سورة البقرة.wav`, `Dosari_128kbps_Al-Kahf.mp3`.
//
// The names of one folder are read together. A word or a number that most of
// the files share, like the reciter's name or `128`, says nothing about one
// file, so it is not taken for a surah.
import { CATEGORY, checkFileName } from './file-name';
import { foldArabic, isSurahNumber, type SurahNumber, surahs } from './registry';
import { titleEnglishName } from './tags';

export type DetectionSource =
  /** The name already follows the standard, so its surah field was read. */
  | 'standard_name'
  /** A number of three digits, like `002`. */
  | 'number'
  | 'arabic_name'
  | 'english_name'
  /** Any other number from 1 to 114. It may be something else, so it is worth a look. */
  | 'number_guess';

export interface SurahDetection {
  surah: SurahNumber;
  source: DetectionSource;
}

interface Candidate extends SurahDetection {
  /** The text in the name that points at the surah. */
  key: string;
  /** Among candidates of one source, the highest rank wins. */
  rank: number;
  /** How many times the key is in the name. */
  count: number;
}

const SOURCE_ORDER: DetectionSource[] = ['standard_name', 'number', 'arabic_name', 'english_name', 'number_guess'];

/** Above this share of a folder's files, a key is part of every name, not the surah of one. */
const SHARED_SHARE = 0.5;
const SHARED_MIN_FILES = 4;

// --- Arabic names ----------------------------------------------------------

const arabicWords = (text: string): string[] =>
  foldArabic(text)
    .split(/[^ء-ي]+/)
    .filter(Boolean)
    // «سورةالبقرة» written as one word
    .map((word) => (word.length > 5 && word.startsWith('سوره') ? word.slice(4) : word))
    // The article, and «آل» in «آل عمران», which folds to the same two letters.
    .map((word) => (word.startsWith('ال') ? word.slice(2) : word))
    .filter(Boolean);

interface NameKey {
  surah: SurahNumber;
  /** The words of the name joined, without articles. */
  key: string;
  words: number;
  /** A main name outranks another name of the same surah, like «براءة» for at-Tawbah. */
  main: boolean;
}

const arabicKeys: NameKey[] = surahs.flatMap((surah) =>
  [surah.ar, ...surah.otherAr].map((name, index) => {
    const words = arabicWords(name);
    return { surah: surah.number, key: words.join(''), words: words.length, main: index === 0 };
  }),
);

// --- English names ---------------------------------------------------------

/** Words before a surah's name that are not part of it: the article as Latin letters write it, and the spellings of "surah" found in file names. */
// These are spellings people write in file names, which this reads, not names in the code: the line is left out of the terminology check.
// biome-ignore format: the terminology check is told to skip one line, so the list stays on it
const LATIN_ARTICLES = new Set(['al', 'an', 'ar', 'as', 'at', 'az', 'ad', 'adh', 'ash', 'ath', 'el', 'the', 'surah', 'surat', 'sura']); // terminology: ignore

const latinWords = (text: string): string[] =>
  text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/['’`]/g, '')
    .split(/[^a-z]+/)
    .filter((word) => word && !LATIN_ARTICLES.has(word));

const englishKeys: NameKey[] = surahs.flatMap((surah) => {
  const names = [surah.en, surah.code, titleEnglishName(surah.number), ...surah.spellings];
  const seen = new Set<string>();
  return names.flatMap((name, index) => {
    const words = latinWords(name);
    const key = words.join('');
    if (!key || seen.has(key)) return [];
    seen.add(key);
    return [{ surah: surah.number, key, words: words.length, main: index < 3 }];
  });
});

// --- one name --------------------------------------------------------------

/** Every run of `size` words in a row, joined. */
function windows(words: readonly string[], size: number): string[] {
  const joined: string[] = [];
  for (let start = 0; start + size <= words.length; start++) joined.push(words.slice(start, start + size).join(''));
  return joined;
}

function nameCandidates(keys: readonly NameKey[], words: readonly string[], source: DetectionSource, minSqueezed: number): Candidate[] {
  const squeezed = words.join('');
  const byWindow = new Map<number, string[]>();
  const found: Candidate[] = [];
  for (const item of keys) {
    let runs = byWindow.get(item.words);
    if (!runs) {
      runs = windows(words, item.words);
      byWindow.set(item.words, runs);
    }
    const exact = runs.filter((run) => run === item.key).length;
    // Names run together, like `surahalbaqarah`: only a name long enough not to turn up by chance.
    const inside = !exact && item.main && item.key.length >= minSqueezed && squeezed.includes(item.key);
    if (!exact && !inside) continue;
    const rank = item.key.length + (exact ? 100 : 0) + (item.main ? 50 : 0);
    found.push({ surah: item.surah, source, key: item.key, rank, count: exact || 1 });
  }
  return found;
}

function candidatesOf(fileName: string): Candidate[] {
  const checked = checkFileName(fileName);
  if (checked.fields[0]?.text === CATEGORY && checked.parts.surahNumber !== undefined) {
    return [{ surah: checked.parts.surahNumber, source: 'standard_name', key: fileName, rank: 0, count: 1 }];
  }

  const base = fileName.replace(/\.[^.]+$/, '');
  const found: Candidate[] = [];

  // Numbers. A bitrate is a number too: `128kbps`, `BR128`, `64k`.
  for (const match of base.matchAll(/(?<![\d])(\d{1,3})(?!\d)/g)) {
    const text = match[1] ?? '';
    const at = match.index;
    const after = base.slice(at + text.length, at + text.length + 4).toLowerCase();
    const before = base.slice(Math.max(0, at - 2), at).toUpperCase();
    if (/^k(b|bps)?(?![a-z])/.test(after) || after.startsWith('kbps') || before === 'BR') continue;
    const number = Number(text);
    if (!isSurahNumber(number)) continue;
    // A later number outranks an earlier one: the surah usually ends the name.
    const source: DetectionSource = text.length === 3 ? 'number' : 'number_guess';
    const earlier = found.find((candidate) => candidate.source === source && candidate.key === text);
    if (earlier) {
      earlier.rank = at;
      earlier.count++;
    } else {
      found.push({ surah: number, source, key: text, rank: at, count: 1 });
    }
  }

  found.push(...nameCandidates(arabicKeys, arabicWords(base), 'arabic_name', 4));
  found.push(...nameCandidates(englishKeys, latinWords(base), 'english_name', 5));
  return found;
}

/** The surah of each file name, in the same order. Null where the name does not say. */
export function detectSurahs(fileNames: readonly string[]): (SurahDetection | null)[] {
  const all = fileNames.map(candidatesOf);

  // For each key, the counts it has in the names that carry it.
  const counts = new Map<string, number[]>();
  for (const candidates of all) {
    for (const candidate of candidates) {
      const id = `${candidate.source}:${candidate.key}`;
      counts.set(id, [...(counts.get(id) ?? []), candidate.count]);
    }
  }
  const shared = (candidate: Candidate) => {
    if (candidate.source === 'standard_name' || fileNames.length < SHARED_MIN_FILES) return false;
    const inFiles = counts.get(`${candidate.source}:${candidate.key}`) ?? [];
    if (inFiles.length <= fileNames.length * SHARED_SHARE) return false;
    // «محمد المنشاوي - محمد» has the shared word once more than the other names: that one is the surah.
    return candidate.count <= Math.min(...inFiles);
  };

  return all.map((candidates) => {
    const own = candidates.filter((candidate) => !shared(candidate));
    for (const source of SOURCE_ORDER) {
      const best = own
        .filter((candidate) => candidate.source === source)
        .reduce<Candidate | null>((top, candidate) => (!top || candidate.rank > top.rank ? candidate : top), null);
      if (best) return { surah: best.surah, source: best.source };
    }
    return null;
  });
}

export function detectSurah(fileName: string): SurahDetection | null {
  return detectSurahs([fileName])[0] ?? null;
}
