// The data of a recitation and its audio files, in the shape of the examples
// of the Marqoom audio standard: https://marqoom-specs.com/docs/audio/models
//
// The standard decides what must be known, not how it is written, so this is
// one way to write it. A piece Raqim does not know is null, which in the
// standard's examples means unknown: Raqim never fills one in by guessing.
import type { AudioFormat } from '../audio/probe';
import { calendarOf, type Recitation } from './recitation';
import { findRiwayah, type SurahNumber, standard } from './registry';

/** How a file was made from another, when it was. */
export type Origin = { sha256: string; how: 'converted' | 'retagged' };

export interface AudioFileRecord {
  fileName: string;
  surah: SurahNumber;
  format: AudioFormat;
  /** Measured from the file. */
  bitrateKbps: number | null;
  sha256: string;
  durationMs: number | null;
  sizeBytes: number;
  sampleRateHz: number | null;
  channels: number | null;
  /** Null when Raqim does not know where the file came from: it may be an original or a copy. */
  madeFrom: Origin | null;
}

export interface DataFile {
  standard: { name: string; version: string; url: string };
  written_by: { name: string; version: string };
  reciter: {
    code: string;
    name: { ar: string; en: string | null };
    /** True when the code is not one the reciter registry gives. */
    proposed?: true;
    sources: null;
    country: null;
    birth_year: null;
  };
  recitation: {
    reciter: string;
    qiraah: string | null;
    riwayahs: string[];
    style: string;
    sources: null;
    recorded: { year: number | null; calendar: 'hijri' | 'gregorian' | null; place: null; occasion: null };
    producer: { code: string; name: string | null } | null;
    owner: null;
    license: null;
    tariq: null;
    wajh: string[] | null;
    pace: null;
  };
  audio_files: {
    file_name: string;
    scope: 'surah';
    surah_number: number;
    format: string;
    bitrate_kbps: number | null;
    sha256: string;
    urls: null;
    duration_ms: number | null;
    size_bytes: number;
    sample_rate_hz: number | null;
    channels: number | null;
    effects: boolean;
    made_from: Origin | null;
  }[];
}

export const STANDARD_URL = 'https://marqoom-specs.com/docs/audio';

export function buildDataFile(recitation: Recitation, files: readonly AudioFileRecord[], raqimVersion: string): DataFile | null {
  const { reciter } = recitation;
  if (!reciter) return null;
  const riwayah = findRiwayah(recitation.riwayah);

  return {
    standard: { name: standard.name, version: standard.version, url: STANDARD_URL },
    written_by: { name: 'Raqim', version: raqimVersion },
    reciter: {
      code: reciter.code,
      name: { ar: reciter.ar, en: reciter.en },
      ...(recitation.reciterIsCustom ? { proposed: true as const } : {}),
      sources: null,
      country: null,
      birth_year: null,
    },
    recitation: {
      reciter: reciter.code,
      qiraah: riwayah?.qiraah ?? null,
      riwayahs: riwayah ? [riwayah.code] : [],
      style: recitation.style,
      sources: null,
      recorded: {
        year: recitation.year ? Number(recitation.year) : null,
        calendar: calendarOf(recitation.year),
        place: null,
        occasion: null,
      },
      producer: recitation.producerCode ? { code: recitation.producerCode, name: recitation.producerName.trim() || null } : null,
      owner: null,
      license: null,
      tariq: null,
      wajh: recitation.wajhs.length ? [...recitation.wajhs] : null,
      pace: null,
    },
    audio_files: [...files]
      .sort((a, b) => a.surah - b.surah)
      .map((file) => ({
        file_name: file.fileName,
        scope: 'surah' as const,
        surah_number: file.surah,
        format: file.format,
        bitrate_kbps: file.bitrateKbps,
        sha256: file.sha256,
        urls: null,
        duration_ms: file.durationMs,
        size_bytes: file.sizeBytes,
        sample_rate_hz: file.sampleRateHz,
        channels: file.channels,
        effects: recitation.effects,
        made_from: file.madeFrom,
      })),
  };
}

/** The name the data file is saved under: the recitation's own fields, like the audio files beside it. */
export function dataFileName(recitation: Recitation): string {
  const riwayah = findRiwayah(recitation.riwayah);
  const fields = ['QR', recitation.producerCode + recitation.year, recitation.reciter?.code, riwayah?.shortCode];
  return `${fields.filter(Boolean).join('_')}.json`;
}
