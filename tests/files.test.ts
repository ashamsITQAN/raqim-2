import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { crc32 as nodeCrc32 } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { crc32 } from '../src/files/crc32';
import { csv, shellScript, windowsScript } from '../src/files/scripts';
import { buildZip, type ZipEntry } from '../src/files/zip';
import { buildDataFile, dataFileName } from '../src/standard/data-file';
import { emptyRecitation, type Recitation } from '../src/standard/recitation';
import { findReciter } from '../src/standard/registry';
import { outDir, surah } from './helpers';

describe('crc32', () => {
  it('matches the reference, whole and in pieces', () => {
    const bytes = new Uint8Array(randomBytes(70_000));
    expect(crc32(bytes)).toBe(nodeCrc32(bytes));
    expect(crc32(bytes.subarray(1000), crc32(bytes.subarray(0, 1000)))).toBe(nodeCrc32(bytes));
    expect(crc32(new Uint8Array(0))).toBe(0);
  });
});

describe('a ZIP file', () => {
  const entries: ZipEntry[] = ['QR_SC_a-b_As-Hf_128kbps_001.mp3', 'QR_SC_a-b_As-Hf_128kbps_002.mp3', 'سورة.txt'].map((name, index) => {
    const bytes = new Uint8Array(randomBytes(5000 + index * 777));
    return { name, blob: new Blob([bytes]), crc32: crc32(bytes) };
  });

  const read = async (zip: Blob, file: string) => {
    const path = join(outDir, file);
    writeFileSync(path, new Uint8Array(await zip.arrayBuffer()));
    const script =
      'import sys, zipfile, json\nz = zipfile.ZipFile(sys.argv[1])\nassert z.testzip() is None\nprint(json.dumps([[i.filename, i.file_size, i.CRC] for i in z.infolist()]))';
    return JSON.parse(execFileSync('python3', ['-I', '-c', script, path], { encoding: 'utf8' }));
  };
  const expected = entries.map((entry) => [entry.name, entry.blob.size, entry.crc32]);

  it('opens in another program with every file whole', async () => {
    expect(await read(buildZip(entries), 'plain.zip')).toEqual(expected);
  });

  it('opens in its 64-bit form too, the form a recitation over 4 GB takes', async () => {
    expect(await read(buildZip(entries, new Date(), 6000), 'large.zip')).toEqual(expected);
    expect(await read(buildZip(entries, new Date(), 1), 'large-all.zip')).toEqual(expected);
  });
});

describe('what a person takes away', () => {
  const renames = [{ from: "it's 100%.mp3", to: 'QR_SC_a-b_As-Hf_128kbps_001.mp3' }];

  it('a Windows script that replaces nothing', () => {
    expect(windowsScript(renames)).toContain(
      'if exist "it\'s 100%%.mp3" if not exist "QR_SC_a-b_As-Hf_128kbps_001.mp3" ren "it\'s 100%%.mp3" "QR_SC_a-b_As-Hf_128kbps_001.mp3"\r\n',
    );
  });

  it('a shell script that replaces nothing, and that a shell runs', () => {
    const script = shellScript(renames);
    expect(script).toContain(
      `[ -e 'it'\\''s 100%.mp3' ] && [ ! -e 'QR_SC_a-b_As-Hf_128kbps_001.mp3' ] && mv -- 'it'\\''s 100%.mp3' 'QR_SC_a-b_As-Hf_128kbps_001.mp3'`,
    );
    execFileSync('sh', ['-n'], { input: script });
  });

  it('a table that keeps quotes and Arabic', () => {
    expect(csv(['old', 'new'], [['سورة "البقرة".mp3', 'x.mp3']])).toBe('﻿"old","new"\r\n"سورة ""البقرة"".mp3","x.mp3"\r\n');
  });
});

describe('the example in examples/', () => {
  it('has the shape Raqim writes today, key for key', () => {
    const example = JSON.parse(readFileSync(new URL('../examples/QR_SC1447_ibrahim-dosari_As-Hf.json', import.meta.url), 'utf8'));
    const recitation: Recitation = {
      ...emptyRecitation,
      reciter: findReciter('ibrahim-dosari') ?? null,
      producerCode: 'SC',
      wajhs: ['tawassut_al_munfasil'],
    };
    const written = buildDataFile(
      recitation,
      [
        {
          fileName: 'x.mp3',
          surah: surah(1),
          format: 'mp3',
          bitrateKbps: 128,
          sha256: 'a'.repeat(64),
          durationMs: 1,
          sizeBytes: 1,
          sampleRateHz: 44100,
          channels: 2,
          madeFrom: { sha256: 'b'.repeat(64), how: 'retagged' },
        },
      ],
      '2.0.0',
    );
    const keys = (value: unknown): unknown =>
      Array.isArray(value)
        ? keys(value[0])
        : value && typeof value === 'object'
          ? Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, keys(inner)]))
          : null;
    expect(keys(example)).toEqual(keys(written));
    expect(example.standard.version).toBe(written?.standard.version);
  });
});

describe('the data file', () => {
  const recitation: Recitation = {
    ...emptyRecitation,
    reciter: findReciter('maher-muaiqly') ?? null,
    producerCode: 'SC',
    producerName: 'المركز السعودي للتلاوات',
    year: '1447',
    wajhs: ['tawassut_al_munfasil'],
    effects: true,
  };
  const file = {
    fileName: 'QR_SC1447_maher-muaiqly_As-Hf_mdd_64kbps_FX_001.mp3',
    surah: surah(1),
    format: 'mp3' as const,
    bitrateKbps: 64,
    sha256: '3580f1114e2fe598b484402e7aa68abd15e22b8ec44be3396259e054bf1e839c',
    durationMs: 38060,
    sizeBytes: 330623,
    sampleRateHz: 22050,
    channels: 2,
    madeFrom: null,
  };

  it("follows the shape of the standard's examples, with null for what is unknown", () => {
    const data = buildDataFile(recitation, [file], '2.0.0');
    expect(data?.reciter).toEqual({
      code: 'maher-muaiqly',
      name: { ar: 'ماهر المعيقلي', en: 'Maher Al Meaqli' },
      sources: null,
      country: null,
      birth_year: null,
    });
    expect(data?.recitation).toEqual({
      reciter: 'maher-muaiqly',
      qiraah: 'asim',
      riwayahs: ['hafs_an_asim'],
      style: 'murattal',
      sources: null,
      recorded: { year: 1447, calendar: 'hijri', place: null, occasion: null },
      producer: { code: 'SC', name: 'المركز السعودي للتلاوات' },
      owner: null,
      license: null,
      tariq: null,
      wajh: ['tawassut_al_munfasil'],
      pace: null,
    });
    expect(data?.audio_files).toEqual([
      {
        file_name: file.fileName,
        scope: 'surah',
        surah_number: 1,
        format: 'mp3',
        bitrate_kbps: 64,
        sha256: file.sha256,
        urls: null,
        duration_ms: 38060,
        size_bytes: 330623,
        sample_rate_hz: 22050,
        channels: 2,
        effects: true,
        made_from: null,
      },
    ]);
    expect(data?.standard.version).toBe('v0.1');
  });

  it('says how a copy was made, lists the files by surah, and names itself after the recitation', () => {
    const copy = { ...file, surah: surah(2), madeFrom: { sha256: 'a'.repeat(64), how: 'converted' as const } };
    const data = buildDataFile({ ...recitation, year: '2024', wajhs: [] }, [copy, file], '2.0.0');
    expect(data?.audio_files.map((item) => [item.surah_number, item.made_from?.how ?? null])).toEqual([
      [1, null],
      [2, 'converted'],
    ]);
    expect(data?.recitation.recorded).toMatchObject({ year: 2024, calendar: 'gregorian' });
    expect(data?.recitation.wajh).toBeNull();
    expect(dataFileName(recitation)).toBe('QR_SC1447_maher-muaiqly_As-Hf.json');
    expect(buildDataFile(emptyRecitation, [], '2.0.0')).toBeNull();
  });
});
