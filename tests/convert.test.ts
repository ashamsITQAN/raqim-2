import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { bytesSource } from '../src/audio/bytes';
import { encode, keptFramesOf, openSource, sourceKindOf, type Target } from '../src/convert/convert';
import type { FileTags } from '../src/standard/tags';
import { decode, expectM4aLength, ffmpeg, hasFfmpeg, lagOf, makeSound, makeWav, modules, mono, probe, surah, writeOut } from './helpers';

const tags: FileTags = {
  title: '001 - Al-Fatihah (The Opening) سورة الفاتحة',
  track: surah(1),
  trackTotal: 114,
  artist: 'إبراهيم الدوسري - Ibrahim Aldosari',
  album: 'المصحف المرتل برواية حفص عن عاصم بالتوسط',
  publisher: 'المركز السعودي للتلاوات',
  link: 'https://example.org/recitations',
  comment: 'تسجيل تجريبي',
  year: '1447',
  genre: 'Quran',
  cover: null,
};

const mp3 = (kbps: number): Target => ({ format: 'mp3', kbps, mp3Quality: 2 });
const m4a = (kbps: number): Target => ({ format: 'm4a', kbps, mp3Quality: 2 });

function copyOf(bytes: Uint8Array, name: string, target: Target, withTags: FileTags | null = tags) {
  const source = bytesSource(bytes);
  const kind = sourceKindOf(source.read(0, 16), name);
  if (!kind) throw new Error(`${name} is not a source Raqim reads`);
  const copy = encode(openSource(kind, source, modules), modules, {
    target,
    tags: withTags,
    keptFrames: kind === 'mp3' ? keptFramesOf(source) : [],
  });
  const path = writeOut(`${name}.${target.kbps}.${target.format}`, copy.parts);
  return { copy, path };
}

describe.skipIf(!hasFfmpeg)('a copy from a WAV source', () => {
  const sound = makeSound(44100, 12, 2);
  const wav = makeWav(sound, 44100, 16);
  const original = mono(sound);

  it('MP3: the format, the bitrate and the length ffprobe reports', () => {
    const { copy, path } = copyOf(wav, 'stereo44', mp3(128));
    const info = probe(path);
    const stream = info.streams[0];
    expect(stream).toMatchObject({ codec_name: 'mp3', sample_rate: '44100', channels: 2, bit_rate: '128000' });
    expect(Number(info.format.duration)).toBeCloseTo(12, 2);
    expect(copy).toMatchObject({ bitrateKbps: 128, durationMs: 12000, sampleRateHz: 44100, channels: 2, mime: 'audio/mpeg' });
  });

  it('MP3: the sound starts at the sample the source starts at, and is as long', () => {
    const { path } = copyOf(wav, 'stereo44', mp3(128));
    const played = decode(path);
    expect(lagOf(original, played)).toBe(0);
    expect(played.length).toBe(original.length);
  });

  it('M4A: the format, the bitrate and the length ffprobe reports', () => {
    const { copy, path } = copyOf(wav, 'stereo44', m4a(128));
    const info = probe(path);
    expect(info.format.format_name).toContain('m4a');
    expect(info.streams[0]).toMatchObject({ codec_name: 'aac', profile: 'LC', sample_rate: '44100', channels: 2 });
    expect(Number(info.format.duration)).toBeCloseTo(12, 3);
    expect(Number(info.streams[0]?.bit_rate) / 1000).toBeCloseTo(128, 0);
    expect(copy).toMatchObject({ bitrateKbps: 128, durationMs: 12000, sampleRateHz: 44100, mime: 'audio/mp4' });
  });

  it('M4A: the sound starts at the sample the source starts at, and is as long, at every bitrate', () => {
    for (const kbps of [64, 128, 256, 320]) {
      const played = decode(copyOf(wav, 'stereo44', m4a(kbps)).path);
      expect([kbps, lagOf(original, played)]).toEqual([kbps, 0]);
      expectM4aLength(played.length, original.length);
    }
  });

  it('writes the tags in both formats, with Arabic intact', () => {
    for (const target of [mp3(64), m4a(64)]) {
      const found = probe(copyOf(wav, 'tagged', target).path).format.tags ?? {};
      expect(found.title).toBe(tags.title);
      expect(found.artist).toBe(tags.artist);
      expect(found.album_artist).toBe(tags.artist);
      expect(found.album).toBe(tags.album);
      expect(found.composer).toBe(tags.publisher);
      expect(found.copyright).toBe(tags.publisher);
      expect(found.genre).toBe('Quran');
      expect(found.track).toBe('1/114');
      expect(found.date).toBe('1447');
      expect(found.comment).toBe(tags.comment);
    }
  });

  it('gives the fingerprint and the size of the file that was written', () => {
    const { copy, path } = copyOf(wav, 'stereo44', mp3(64));
    const written = readFileSync(path);
    expect(copy.sizeBytes).toBe(written.length);
    expect(copy.sha256).toBe(createHash('sha256').update(written).digest('hex'));
  });

  it('writes the same file every time', () => {
    expect(copyOf(wav, 'again', m4a(128)).copy.sha256).toBe(copyOf(wav, 'again', m4a(128)).copy.sha256);
    expect(copyOf(wav, 'again', mp3(128)).copy.sha256).toBe(copyOf(wav, 'again', mp3(128)).copy.sha256);
  });
});

describe.skipIf(!hasFfmpeg)('the last sound of a recording', () => {
  // Sound right up to the last sample: nothing of it may be cut, in either format.
  const sound = makeSound(44100, 7.3, 2, false);
  const wav = makeWav(sound, 44100, 16);
  const original = mono(sound);
  const loudness = (samples: Float32Array) => Math.sqrt(samples.reduce((sum, value) => sum + value * value, 0) / samples.length);

  it('is in the copy, where it is in the source', () => {
    for (const target of [m4a(128), mp3(128)]) {
      const played = decode(copyOf(wav, 'to-the-end', target, null).path);
      const end = original.length;
      // The last tenth of a second, compared with the same stretch of the source.
      const tail = played.subarray(end - 4410, end);
      const sourceTail = original.subarray(end - 4410, end);
      expect(played.length).toBeGreaterThanOrEqual(end);
      expect(loudness(tail) / loudness(sourceTail)).toBeGreaterThan(0.7);
      const fit =
        tail.reduce((sum, value, index) => sum + value * (sourceTail[index] ?? 0), 0) /
        (loudness(tail) * loudness(sourceTail) * tail.length);
      expect([target.format, fit > 0.8]).toEqual([target.format, true]);
    }
  });
});

describe.skipIf(!hasFfmpeg)('other WAV sources', () => {
  it('a mono source becomes a stereo copy that lines up', () => {
    const sound = makeSound(22050, 8, 1);
    const { copy, path } = copyOf(makeWav(sound, 22050, 16), 'mono22', mp3(64));
    expect(probe(path).streams[0]).toMatchObject({ codec_name: 'mp3', sample_rate: '22050', channels: 2, bit_rate: '64000' });
    expect(copy.durationMs).toBe(8000);
    expect(lagOf(sound[0] ?? new Float32Array(0), decode(path))).toBe(0);
  });

  it('24-bit, 32-bit and floating point samples are read as the same sound', () => {
    const sound = makeSound(48000, 6, 2);
    const original = mono(sound);
    for (const [bits, float] of [
      [24, false],
      [32, false],
      [32, true],
    ] as const) {
      const played = decode(copyOf(makeWav(sound, 48000, bits, float), `depth${bits}${float ? 'f' : ''}`, m4a(256)).path);
      expect([bits, float, lagOf(original, played)]).toEqual([bits, float, 0]);
      expectM4aLength(played.length, original.length);
    }
  });

  it('a 96 kHz source becomes a 48 kHz MP3 of the same length', () => {
    const sound = makeSound(96000, 5, 2);
    const { copy, path } = copyOf(makeWav(sound, 96000, 24), 'high96', mp3(128));
    expect(probe(path).streams[0]).toMatchObject({ sample_rate: '48000', bit_rate: '128000' });
    expect(copy).toMatchObject({ sampleRateHz: 48000, durationMs: 5000 });
  });
});

describe.skipIf(!hasFfmpeg)('MP3 and FLAC sources', () => {
  const sound = makeSound(44100, 10, 2);
  const original = mono(sound);
  const wavPath = writeOut('source.wav', [makeWav(sound, 44100, 16)]);

  it('an MP3 that records its padding gives a copy that lines up with the first recording', () => {
    const path = writeOut('placeholder.mp3', []);
    ffmpeg(['-i', wavPath, '-c:a', 'libmp3lame', '-b:a', '320k', path]);
    const played = decode(copyOf(readFileSync(path), 'from-mp3', m4a(128)).path);
    expect(lagOf(original, played)).toBe(0);
    expectM4aLength(played.length, original.length);
  });

  it('an MP3 that does not record its padding gives a copy that plays as that MP3 plays', () => {
    const path = writeOut('bare.mp3', []);
    ffmpeg(['-i', wavPath, '-c:a', 'libmp3lame', '-b:a', '320k', '-write_xing', '0', '-id3v2_version', '0', path]);
    const asPlayed = decode(path);
    const played = decode(copyOf(readFileSync(path), 'from-bare-mp3', mp3(128)).path);
    expect(lagOf(asPlayed, played)).toBe(0);
    expect(played.length).toBe(asPlayed.length);
  });

  it('an MP3 with tags before and after its sound is read between them', () => {
    const path = writeOut('tagged-source.mp3', []);
    ffmpeg(['-i', wavPath, '-c:a', 'libmp3lame', '-b:a', '256k', '-metadata', 'title=old', '-write_id3v1', '1', path]);
    const played = decode(copyOf(readFileSync(path), 'from-tagged-mp3', mp3(128)).path);
    expect(lagOf(original, played)).toBe(0);
    expect(played.length).toBe(original.length);
  });

  it('a FLAC source, 16-bit and 24-bit, gives a copy that lines up', () => {
    for (const format of ['s16', 's32']) {
      const path = writeOut(`source-${format}.flac`, []);
      ffmpeg(['-i', wavPath, '-c:a', 'flac', '-sample_fmt', format, path]);
      const played = decode(copyOf(readFileSync(path), `from-flac-${format}`, m4a(128)).path);
      expect([format, lagOf(original, played)]).toEqual([format, 0]);
      expectM4aLength(played.length, original.length);
    }
  });
});
