// What the person has given Raqim in this visit: the files, the description of
// the recitation, the tags and the options. The description and the options
// are kept on this device for the next visit; the files never are.
import { createContext, type Dispatch, type ReactNode, useContext, useEffect, useMemo, useReducer } from 'react';
import { probeAudio } from '../audio/probe';
import type { Target } from '../convert/convert';
import type { Folder, Loaded } from '../files/access';
import { keep, keepSetting, recall, recallSetting } from '../files/store';
import type { RiwayahForm } from '../standard/file-name';
import { emptyRecitation, type Recitation, STYLES } from '../standard/recitation';
import { findRiwayah, findWajh, isSurahNumber, type SurahNumber, sortWajhs } from '../standard/registry';
import { detectSurahs } from '../standard/surah-detect';
import { type Cover, emptyTagOverrides, type TagOverrides } from '../standard/tags';
import { type Item, type NamedRecitation, recitationFromNames } from './plan';
import { producerNameFor } from './producers';

export interface KeptCover extends Cover {
  /** The size of the image the person chose, before it was made square. */
  original: { width: number; height: number };
}

export interface CopyOptions {
  format: Target['format'];
  kbps: number;
  mp3Quality: Target['mp3Quality'];
  /** How many files to encode at once. `auto` leaves it to the device. */
  atOnce: number | 'auto';
}

export const BITRATES = [64, 128, 256, 320];

export interface Session {
  folder: Folder | null;
  items: Item[];
  /** Files the person took out of the list. They are not deleted, and can be brought back. */
  removed: Item[];
  selected: ReadonlySet<string>;
  /** The number of files being read, while they are. */
  reading: number | null;
  /** What the names of the files said about the recitation, when they follow the standard. */
  named: NamedRecitation | null;
  /** True when `named` was written into the recitation. */
  namedApplied: boolean;
  recitation: Recitation;
  riwayahForm: RiwayahForm;
  tagOverrides: TagOverrides;
  writeTags: boolean;
  cover: KeptCover | null;
  copy: CopyOptions;
}

export type Action =
  | { type: 'reading'; count: number }
  | { type: 'loaded'; folder: Folder | null; items: Item[] }
  | { type: 'clear_files' }
  | { type: 'apply_named' }
  | { type: 'set_surah'; id: string; surah: SurahNumber | null }
  | { type: 'select'; ids: readonly string[]; on: boolean }
  | { type: 'remove_selected' }
  | { type: 'keep_selected' }
  | { type: 'restore' }
  | { type: 'replace_items'; items: readonly Item[] }
  | { type: 'recitation'; patch: Partial<Recitation> }
  | { type: 'riwayah_form'; form: RiwayahForm }
  | { type: 'tags'; patch: Partial<TagOverrides> }
  | { type: 'write_tags'; on: boolean }
  | { type: 'cover'; cover: KeptCover | null }
  | { type: 'copy'; patch: Partial<CopyOptions> };

const bySurah = (a: Item, b: Item) => (a.surah ?? 999) - (b.surah ?? 999) || a.name.localeCompare(b.name, undefined, { numeric: true });

function withNamed(recitation: Recitation, named: NamedRecitation): Recitation {
  return {
    ...recitation,
    producerCode: named.producerCode,
    // The names give the producer's code only. Its name is the one kept for that code, or the one already written for it.
    producerName: producerNameFor(named.producerCode) ?? (named.producerCode === recitation.producerCode ? recitation.producerName : ''),
    year: named.year,
    riwayah: named.riwayah,
    wajhs: named.wajhs,
    effects: named.effects,
    ...(named.reciter ? { reciter: named.reciter, reciterIsCustom: false } : {}),
  };
}

function reduce(session: Session, action: Action): Session {
  switch (action.type) {
    case 'reading':
      return { ...session, reading: action.count };
    case 'loaded': {
      const named = recitationFromNames(action.items.map((item) => item.name));
      // Names in hand say more than what was kept from last time, but they never replace what the person has typed.
      const untouched = !session.recitation.reciter && !session.recitation.producerCode;
      return {
        ...session,
        folder: action.folder,
        items: [...action.items].sort(bySurah),
        removed: [],
        selected: new Set(),
        reading: null,
        named,
        namedApplied: Boolean(named && untouched),
        recitation: named && untouched ? withNamed(session.recitation, named) : session.recitation,
      };
    }
    case 'clear_files':
      return { ...session, folder: null, items: [], removed: [], selected: new Set(), reading: null, named: null, namedApplied: false };
    case 'apply_named':
      return session.named ? { ...session, recitation: withNamed(session.recitation, session.named), namedApplied: true } : session;
    case 'set_surah':
      return {
        ...session,
        items: session.items.map((item) =>
          item.id === action.id ? { ...item, surah: action.surah, surahSource: action.surah ? 'chosen' : null } : item,
        ),
      };
    case 'select': {
      const selected = new Set(session.selected);
      for (const id of action.ids) {
        if (action.on) selected.add(id);
        else selected.delete(id);
      }
      return { ...session, selected };
    }
    case 'remove_selected':
      return {
        ...session,
        items: session.items.filter((item) => !session.selected.has(item.id)),
        removed: [...session.removed, ...session.items.filter((item) => session.selected.has(item.id))],
        selected: new Set(),
      };
    case 'keep_selected':
      return {
        ...session,
        items: session.items.filter((item) => session.selected.has(item.id)),
        removed: [...session.removed, ...session.items.filter((item) => !session.selected.has(item.id))],
        selected: new Set(),
      };
    case 'restore':
      return { ...session, items: [...session.items, ...session.removed].sort(bySurah), removed: [], selected: new Set() };
    case 'replace_items': {
      const replaced = new Map(action.items.map((item) => [item.id, item]));
      return { ...session, items: session.items.map((item) => replaced.get(item.id) ?? item) };
    }
    case 'recitation':
      return { ...session, recitation: { ...session.recitation, ...action.patch } };
    case 'riwayah_form':
      return { ...session, riwayahForm: action.form };
    case 'tags':
      return { ...session, tagOverrides: { ...session.tagOverrides, ...action.patch } };
    case 'write_tags':
      return { ...session, writeTags: action.on };
    case 'cover':
      return { ...session, cover: action.cover };
    case 'copy':
      return { ...session, copy: { ...session.copy, ...action.patch } };
    default: {
      const _exhaustive: never = action;
      return _exhaustive;
    }
  }
}

// --- what is kept between visits -------------------------------------------

const KEPT = 'raqim.session';
const KEPT_COVER = 'cover';

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown, fallback = ''): string => (typeof value === 'string' ? value : fallback);
const flag = (value: unknown, fallback: boolean): boolean => (typeof value === 'boolean' ? value : fallback);

/** Reads what was kept, taking each value only when it is still a value Raqim understands. */
function readKept(raw: unknown): Pick<Session, 'recitation' | 'riwayahForm' | 'tagOverrides' | 'writeTags' | 'copy'> {
  const kept = isRecord(raw) ? raw : {};
  const recitation = isRecord(kept.recitation) ? kept.recitation : {};
  const reciter = isRecord(recitation.reciter) ? recitation.reciter : null;
  const tags = isRecord(kept.tagOverrides) ? kept.tagOverrides : {};
  const copy = isRecord(kept.copy) ? kept.copy : {};

  const riwayah = text(recitation.riwayah);
  const style = STYLES.find((item) => item === recitation.style);
  const wajhs = Array.isArray(recitation.wajhs) ? recitation.wajhs.filter((code) => typeof code === 'string' && findWajh(code)) : [];
  const atOnce = typeof copy.atOnce === 'number' && copy.atOnce >= 1 && copy.atOnce <= 16 ? Math.floor(copy.atOnce) : 'auto';

  return {
    recitation: {
      reciter:
        reciter && text(reciter.code) && text(reciter.ar)
          ? { code: text(reciter.code), ar: text(reciter.ar), en: text(reciter.en) || null }
          : null,
      reciterIsCustom: flag(recitation.reciterIsCustom, false),
      riwayah: findRiwayah(riwayah) ? riwayah : emptyRecitation.riwayah,
      wajhs: sortWajhs(wajhs),
      style: style ?? emptyRecitation.style,
      producerCode: text(recitation.producerCode),
      producerName: text(recitation.producerName),
      year: text(recitation.year),
      effects: flag(recitation.effects, false),
    },
    riwayahForm: kept.riwayahForm === 'full' ? 'full' : 'short',
    tagOverrides: {
      artist: text(tags.artist),
      album: text(tags.album),
      link: text(tags.link),
      comment: text(tags.comment),
      year: text(tags.year),
      genre: text(tags.genre),
    },
    writeTags: flag(kept.writeTags, true),
    copy: {
      // M4A is the copy the standard recommends publishing.
      format: copy.format === 'mp3' ? 'mp3' : 'm4a',
      kbps: typeof copy.kbps === 'number' && BITRATES.includes(copy.kbps) ? copy.kbps : 128,
      mp3Quality: copy.mp3Quality === 2 ? 2 : 0,
      atOnce,
    },
  };
}

function readKeptCover(raw: unknown): KeptCover | null {
  if (!isRecord(raw) || !(raw.bytes instanceof Uint8Array) || !isRecord(raw.original)) return null;
  const { width, height } = raw;
  const original = { width: raw.original.width, height: raw.original.height };
  if (typeof width !== 'number' || typeof height !== 'number') return null;
  if (typeof original.width !== 'number' || typeof original.height !== 'number') return null;
  return { bytes: new Uint8Array(raw.bytes), width, height, original: { width: original.width, height: original.height } };
}

function initial(): Session {
  return {
    folder: null,
    items: [],
    removed: [],
    selected: new Set(),
    reading: null,
    named: null,
    namedApplied: false,
    cover: null,
    ...readKept(recallSetting(KEPT)),
    tagOverrides: { ...emptyTagOverrides, ...readKept(recallSetting(KEPT)).tagOverrides },
  };
}

const SessionContext = createContext<{ session: Session; dispatch: Dispatch<Action> } | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, dispatch] = useReducer(reduce, undefined, initial);

  useEffect(() => {
    void recall(KEPT_COVER).then((raw) => {
      const cover = readKeptCover(raw);
      if (cover) dispatch({ type: 'cover', cover });
    });
  }, []);

  const { recitation, riwayahForm, tagOverrides, writeTags, copy } = session;
  useEffect(() => {
    keepSetting(KEPT, { recitation, riwayahForm, tagOverrides, writeTags, copy });
  }, [recitation, riwayahForm, tagOverrides, writeTags, copy]);

  const value = useMemo(() => ({ session, dispatch }), [session]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): { session: Session; dispatch: Dispatch<Action> } {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession is used outside SessionProvider.');
  return value;
}

/** Keeps the cover for the next visit, or forgets it. */
export function keepCover(cover: KeptCover | null): void {
  void keep(KEPT_COVER, cover ?? undefined);
}

// --- reading the files the person gave -------------------------------------

let nextId = 1;

/** Measures every file and finds its surah. Eight files are read at a time. */
export async function readItems(loaded: Loaded): Promise<Item[]> {
  const surahs = detectSurahs(loaded.files.map((file) => file.name));
  const items: Item[] = new Array(loaded.files.length);
  let next = 0;
  const lane = async () => {
    while (next < loaded.files.length) {
      const index = next++;
      const listed = loaded.files[index];
      if (!listed) continue;
      const detected = surahs[index] ?? null;
      items[index] = {
        id: `file-${nextId++}`,
        name: listed.name,
        file: listed.file,
        handle: listed.handle,
        facts: await probeAudio(listed.file, listed.name),
        surah: detected && isSurahNumber(detected.surah) ? detected.surah : null,
        surahSource: detected?.source ?? null,
      };
    }
  };
  await Promise.all(Array.from({ length: 8 }, lane));
  return items;
}
