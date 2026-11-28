// The file name of the Marqoom audio standard: writing one, and reading one field by field.
//
//   QR_SC1447_ibrahim-dosari_As-Hf_mdd_128kbps_FX_001.mp3
//
// https://marqoom-specs.com/docs/audio/file-names
import { PRODUCER_CODE, RECITER_CODE, YEAR } from './recitation';
import {
  findReciter,
  findRiwayah,
  findWajh,
  foldLatin,
  isSurahNumber,
  reciters,
  riwayahs,
  type SurahNumber,
  sortWajhs,
  wajhs,
} from './registry';

export const CATEGORY = 'QR';
export const EFFECTS = 'FX';
/** `effects` is valid in a name as well as `FX`. */
const EFFECTS_WORDS = [EFFECTS, 'effects'];

/** A riwayah is written by its short code (`As-Hf`) or its full code (`hafs-an-asim`). Both are valid. */
export type RiwayahForm = 'short' | 'full';

export interface FileNameParts {
  producerCode: string;
  /** Four digits, or empty when the name carries no year. */
  year: string;
  reciterCode: string;
  /** A riwayah code, like `hafs_an_asim`. */
  riwayah: string;
  /** Wajh codes, like `tawassut_al_munfasil`. */
  wajhs: readonly string[];
  /** The bitrate of the file as it is measured, in kilobits per second. */
  bitrateKbps: number;
  effects: boolean;
  surahNumber: SurahNumber;
  /** With its dot, like `.mp3`. */
  extension: string;
}

export type FieldId = 'category' | 'producer' | 'reciter' | 'riwayah' | 'wajh' | 'bitrate' | 'effects' | 'surah' | 'extension';

export interface NameField {
  id: FieldId;
  text: string;
}

export const surahField = (surahNumber: SurahNumber): string => String(surahNumber).padStart(3, '0');

/** The fields of a name in order. The name is the fields joined by `_`, with the extension after the last. */
export function nameFields(parts: FileNameParts, form: RiwayahForm = 'short'): NameField[] {
  const riwayah = findRiwayah(parts.riwayah);
  const fields: NameField[] = [
    { id: 'category', text: CATEGORY },
    { id: 'producer', text: parts.producerCode + parts.year },
    { id: 'reciter', text: parts.reciterCode },
    { id: 'riwayah', text: riwayah ? (form === 'short' ? riwayah.shortCode : riwayah.fileCode) : parts.riwayah },
  ];
  const wajhCodes = sortWajhs(parts.wajhs).map((code) => findWajh(code)?.shortCode ?? code);
  if (wajhCodes.length) fields.push({ id: 'wajh', text: wajhCodes.join('-') });
  fields.push({ id: 'bitrate', text: `${parts.bitrateKbps}kbps` });
  if (parts.effects) fields.push({ id: 'effects', text: EFFECTS });
  fields.push({ id: 'surah', text: surahField(parts.surahNumber) });
  return fields;
}

export function buildFileName(parts: FileNameParts, form: RiwayahForm = 'short'): string {
  return (
    nameFields(parts, form)
      .map((field) => field.text)
      .join('_') + parts.extension.toLowerCase()
  );
}

// ---------------------------------------------------------------------------
// Reading a name
// ---------------------------------------------------------------------------

export type NameIssueCode =
  | 'has_spaces'
  | 'category_not_qr'
  | 'producer_missing'
  | 'producer_invalid'
  | 'year_invalid'
  | 'reciter_missing'
  | 'reciter_old_form'
  | 'reciter_not_a_code'
  | 'reciter_not_in_registry'
  | 'riwayah_missing'
  | 'riwayah_unknown'
  | 'riwayah_old_code'
  | 'riwayah_letter_case'
  | 'wajh_unknown'
  | 'wajh_conflict'
  | 'wajh_repeated'
  | 'bitrate_missing'
  | 'bitrate_old_form'
  | 'bitrate_invalid'
  | 'effects_letter_case'
  | 'surah_missing'
  | 'surah_not_three_digits'
  | 'surah_out_of_range'
  | 'extension_missing'
  | 'extension_unknown'
  | 'extra_fields';

export interface NameIssue {
  code: NameIssueCode;
  /** The field it is about. Null when it is about the whole name. */
  field: FieldId | null;
  /** An error is against the standard. A warning is something to look at: the name can still be right. */
  severity: 'error' | 'warning';
  /** The text in the name the issue is about. */
  text: string;
  /** What that text should be, when it is known. */
  fix?: string;
}

export interface CheckedField extends NameField {
  ok: boolean;
}

export interface NameCheck {
  name: string;
  /** The fields found in the name, in order, each marked right or wrong. */
  fields: CheckedField[];
  issues: NameIssue[];
  /** True when no issue is an error. */
  valid: boolean;
  /** True when the name follows the older form Raqim 1 wrote (`BR128`, `Ibrahim-Addosari`) and nothing else is wrong. */
  oldForm: boolean;
  /** Every part that could be read. */
  parts: Partial<FileNameParts>;
  /** The same name written to the standard, when every part could be read and it differs from the name. */
  corrected: string | null;
}

/** The formats a recitation is published or kept in. Another extension is a warning, not an error. */
export const KNOWN_EXTENSIONS = ['.mp3', '.m4a', '.opus', '.ogg', '.flac', '.wav', '.aac', '.wma'];

/** Codes Raqim 1 wrote that the standard has since replaced. */
const OLD_RIWAYAH_CODES: Record<string, string> = { 'Ik-Bz': 'bazzi_an_ibn_kathir' };

const OLD_FORM_ISSUES: NameIssueCode[] = ['reciter_old_form', 'riwayah_old_code', 'bitrate_old_form'];

const riwayahByText = new Map<string, string>();
for (const riwayah of riwayahs) {
  riwayahByText.set(riwayah.shortCode, riwayah.code);
  riwayahByText.set(riwayah.fileCode, riwayah.code);
}
const riwayahByFoldedText = new Map([...riwayahByText].map(([text, code]) => [text.toLowerCase(), code]));

/** The definite article as Latin letters write it, with the letter it assimilates to: `Ad-d`, `Ash-sh`, `Al-`. */
const ARTICLE = /^(?:al|el|a(?:dh|sh|th|[dnrstz]))-?(?=[a-z])/;

/** The words of a Latin name without the article: `Ibrahim Addosari` and `Ibrahim Al-Dosari` both give `ibrahim dosari`. */
function nameWords(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/['’`]/g, '')
    .split(/[^a-z]+/)
    .filter(Boolean)
    .map((word, index) => {
      if (index === 0) return word;
      const bare = word.replace(ARTICLE, '');
      // `Addosari` is `Ad` and `dosari`; `Adam` is not `Ad` and `am`.
      const assimilated = /^a(dh|sh|th|[dnrstz])/.exec(word);
      if (assimilated && !word.startsWith('al') && !bare.startsWith(assimilated[1] ?? '')) return word;
      return bare.length >= 3 ? bare : word;
    })
    .join(' ');
}

const reciterByWords = new Map<string, string[]>();
for (const reciter of reciters) {
  for (const key of new Set([reciter.code.replaceAll('-', ' '), reciter.en ? nameWords(reciter.en) : ''])) {
    if (key) reciterByWords.set(key, [...(reciterByWords.get(key) ?? []), reciter.code]);
  }
}

/**
 * The registry code for a reciter written as a name, like `Ibrahim-Addosari`.
 * Undefined unless exactly one reciter matches.
 */
export function reciterCodeFromName(name: string): string | undefined {
  const matches = new Set(reciterByWords.get(nameWords(name)) ?? []);
  if (matches.size === 0) {
    const folded = foldLatin(name);
    for (const reciter of reciters) {
      if (reciter.en && foldLatin(reciter.en) === folded) matches.add(reciter.code);
    }
  }
  return matches.size === 1 ? [...matches][0] : undefined;
}

/** Reads a wajh field into wajh codes. A code it does not know is returned as it was written, under `unknown`. */
function readWajhs(text: string): { codes: string[]; unknown: string[] } {
  const codes: string[] = [];
  const unknown: string[] = [];
  const forms = wajhs
    .flatMap((wajh) => [
      { text: wajh.shortCode, code: wajh.code },
      { text: wajh.fileCode, code: wajh.code },
    ])
    .sort((a, b) => b.text.length - a.text.length);

  let rest = text;
  while (rest) {
    // A full code has hyphens of its own, so the longest known code at the start is taken first.
    const form = forms.find((item) => rest === item.text || rest.startsWith(`${item.text}-`));
    if (form) {
      codes.push(form.code);
      rest = rest.slice(form.text.length + 1);
    } else {
      const [word = ''] = rest.split('-');
      unknown.push(word);
      rest = rest.slice(word.length + 1);
    }
  }
  return { codes, unknown };
}

/** The parts as a whole name's parts, when none is missing. */
function wholeParts(parts: Partial<FileNameParts>): FileNameParts | null {
  const { producerCode, year, reciterCode, riwayah, wajhs: wajhCodes, bitrateKbps, effects, surahNumber, extension } = parts;
  if (
    producerCode === undefined ||
    year === undefined ||
    reciterCode === undefined ||
    riwayah === undefined ||
    wajhCodes === undefined ||
    bitrateKbps === undefined ||
    effects === undefined ||
    surahNumber === undefined ||
    extension === undefined
  ) {
    return null;
  }
  return { producerCode, year, reciterCode, riwayah, wajhs: wajhCodes, bitrateKbps, effects, surahNumber, extension };
}

const looksLikeBitrate = (text: string) => /^\d+\s*k(b(ps)?)?$/i.test(text) || /^BR\d+$/i.test(text);
const looksLikeEffects = (text: string) => EFFECTS_WORDS.some((word) => word.toLowerCase() === text.toLowerCase());
const looksLikeSurah = (text: string) => /^\d+$/.test(text);

/** Reads a file name against the standard, field by field. */
export function checkFileName(name: string): NameCheck {
  const issues: NameIssue[] = [];
  const fields: CheckedField[] = [];
  const parts: Partial<FileNameParts> = {};
  let complete = true;

  const report = (code: NameIssueCode, field: FieldId | null, text: string, fix?: string, severity: NameIssue['severity'] = 'error') => {
    issues.push(fix === undefined ? { code, field, severity, text } : { code, field, severity, text, fix });
  };
  const add = (id: FieldId, text: string) => {
    const before = issues.length;
    return (ok = true) => {
      const wrong = issues.slice(before).some((issue) => issue.severity === 'error');
      fields.push({ id, text, ok: ok && !wrong });
    };
  };

  if (/\s/.test(name)) report('has_spaces', null, name, name.trim().replace(/\s+/g, '-'));

  const extensionMatch = /\.[A-Za-z0-9]{1,5}$/.exec(name);
  const extension = extensionMatch ? extensionMatch[0] : '';
  const tokens = (extension ? name.slice(0, -extension.length) : name).split('_');
  let at = 0;
  const peek = () => tokens[at];
  const take = () => tokens[at++] ?? '';

  // Category
  {
    const text = take();
    const done = add('category', text);
    if (text !== CATEGORY) report('category_not_qr', 'category', text, CATEGORY);
    done();
  }

  // Producer and year
  {
    const text = take();
    const done = add('producer', text);
    const match = /^([A-Za-z]*)(.*)$/.exec(text);
    const code = match?.[1] ?? '';
    const year = match?.[2] ?? '';
    if (!text) {
      report('producer_missing', 'producer', text);
      complete = false;
    } else {
      if (PRODUCER_CODE.test(code)) parts.producerCode = code;
      else {
        const upper = code.toUpperCase();
        report('producer_invalid', 'producer', code, PRODUCER_CODE.test(upper) ? upper : undefined);
        if (PRODUCER_CODE.test(upper)) parts.producerCode = upper;
        else complete = false;
      }
      if (!year || YEAR.test(year)) parts.year = year;
      else {
        report('year_invalid', 'producer', year);
        complete = false;
      }
    }
    done();
  }

  // Reciter
  {
    const text = take();
    const done = add('reciter', text);
    if (!text) {
      report('reciter_missing', 'reciter', text);
      complete = false;
    } else if (RECITER_CODE.test(text)) {
      parts.reciterCode = text;
      if (!findReciter(text)) report('reciter_not_in_registry', 'reciter', text, undefined, 'warning');
    } else {
      const code = reciterCodeFromName(text);
      // Raqim 1 wrote the reciter's English name, a capital for each part: `Ibrahim-Addosari`.
      const oldForm = /^[A-Z][a-z]+(-[A-Z][a-z]+)*$/.test(text);
      report(oldForm ? 'reciter_old_form' : 'reciter_not_a_code', 'reciter', text, code);
      if (code) parts.reciterCode = code;
      else complete = false;
    }
    done();
  }

  // Riwayah
  {
    const text = take();
    const done = add('riwayah', text);
    const code = riwayahByText.get(text);
    if (!text) {
      report('riwayah_missing', 'riwayah', text);
      complete = false;
    } else if (code) {
      parts.riwayah = code;
    } else if (OLD_RIWAYAH_CODES[text]) {
      parts.riwayah = OLD_RIWAYAH_CODES[text];
      report('riwayah_old_code', 'riwayah', text, findRiwayah(parts.riwayah)?.shortCode);
    } else {
      const folded = riwayahByFoldedText.get(text.toLowerCase().replaceAll('_', '-'));
      if (folded) {
        parts.riwayah = folded;
        const riwayah = findRiwayah(folded);
        const short = riwayah?.shortCode.toLowerCase() === text.toLowerCase();
        report('riwayah_letter_case', 'riwayah', text, short ? riwayah?.shortCode : riwayah?.fileCode);
      } else {
        report('riwayah_unknown', 'riwayah', text);
        complete = false;
      }
    }
    done();
  }

  // Wajh: left out when no wajh is named
  {
    const text = peek();
    if (text !== undefined && !looksLikeBitrate(text) && !looksLikeEffects(text) && !looksLikeSurah(text)) {
      take();
      const done = add('wajh', text);
      const { codes, unknown } = readWajhs(text);
      for (const word of unknown) report('wajh_unknown', 'wajh', word);
      if (new Set(codes).size !== codes.length) report('wajh_repeated', 'wajh', text);
      for (const code of new Set(codes)) {
        const other = findWajh(code)?.excludes.find((excluded) => codes.includes(excluded));
        // Reported once for the pair, from the wajh that comes first in the registry.
        if (other && sortWajhs([code, other])[0] === code) {
          report('wajh_conflict', 'wajh', `${findWajh(code)?.shortCode}-${findWajh(other)?.shortCode}`);
        }
      }
      if (unknown.length) complete = false;
      parts.wajhs = sortWajhs(codes);
      done();
    } else {
      parts.wajhs = [];
    }
  }

  // Bitrate
  {
    const text = peek();
    if (text !== undefined && looksLikeBitrate(text)) {
      take();
      const done = add('bitrate', text);
      const kbps = Number(/\d+/.exec(text)?.[0]);
      if (/^[1-9]\d*kbps$/.test(text)) parts.bitrateKbps = kbps;
      else if (kbps > 0) {
        parts.bitrateKbps = kbps;
        report(/^BR\d+$/.test(text) ? 'bitrate_old_form' : 'bitrate_invalid', 'bitrate', text, `${kbps}kbps`);
      } else {
        report('bitrate_invalid', 'bitrate', text);
        complete = false;
      }
      done();
    } else {
      report('bitrate_missing', 'bitrate', text ?? '');
      complete = false;
    }
  }

  // Effects: left out when none were added
  {
    const text = peek();
    if (text !== undefined && looksLikeEffects(text)) {
      take();
      const done = add('effects', text);
      if (!EFFECTS_WORDS.includes(text)) report('effects_letter_case', 'effects', text, EFFECTS);
      parts.effects = true;
      done();
    } else {
      parts.effects = false;
    }
  }

  // Surah
  {
    const text = peek();
    if (text !== undefined && looksLikeSurah(text)) {
      take();
      const done = add('surah', text);
      const number = Number(text);
      if (isSurahNumber(number)) {
        parts.surahNumber = number;
        if (text.length !== 3) report('surah_not_three_digits', 'surah', text, surahField(number));
      } else {
        report('surah_out_of_range', 'surah', text);
        complete = false;
      }
      done();
    } else {
      report('surah_missing', 'surah', text ?? '');
      complete = false;
    }
  }

  if (at < tokens.length) {
    const extra = tokens.slice(at).join('_');
    report('extra_fields', null, extra);
    complete = false;
  }

  // Extension
  {
    const done = add('extension', extension);
    if (!extension) {
      report('extension_missing', 'extension', '');
      complete = false;
    } else {
      parts.extension = extension.toLowerCase();
      if (!KNOWN_EXTENSIONS.includes(parts.extension)) {
        report('extension_unknown', 'extension', extension, undefined, 'warning');
      }
    }
    if (extension) done();
  }

  const errors = issues.filter((issue) => issue.severity === 'error');
  const riwayahForm: RiwayahForm =
    parts.riwayah && fields.find((field) => field.id === 'riwayah')?.text === findRiwayah(parts.riwayah)?.fileCode ? 'full' : 'short';
  const whole = complete ? wholeParts(parts) : null;
  const rebuilt = whole ? buildFileName(whole, riwayahForm) : null;

  return {
    name,
    fields,
    issues,
    valid: errors.length === 0,
    oldForm: errors.length > 0 && errors.every((issue) => OLD_FORM_ISSUES.includes(issue.code)),
    parts,
    corrected: rebuilt && rebuilt !== name ? rebuilt : null,
  };
}
