import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { bytesSource } from '../src/audio/bytes';
import { retagMp3 } from '../src/audio/id3';
import { probeAudio } from '../src/audio/probe';
import { sha256OfBlob } from '../src/audio/sha256';
import { encode, openSource } from '../src/convert/convert';
import type { FileTags } from '../src/standard/tags';
import { decode, ffmpeg, hasFfmpeg, makeSound, makeWav, modules, probe, surah, writeOut } from './helpers';

const sound = makeSound(44100, 20, 2);
const wav = makeWav(sound, 44100, 16);
const wavPath = writeOut('probe-source.wav', [wav]);

const made = (name: string, args: string[]) => {
  const path = writeOut(name, []);
  ffmpeg(['-i', wavPath, ...args, path]);
  return { path, blob: new Blob([readFileSync(path)]) };
};

describe.skipIf(!hasFfmpeg)('measuring a file', () => {
  it('a WAV file', async () => {
    expect(await probeAudio(new Blob([wav]), 'x.wav')).toMatchObject({
      format: 'wav',
      durationMs: 20000,
      sampleRateHz: 44100,
      channels: 2,
      lossless: true,
      bitrateKbps: 1411,
    });
  });

  it('an MP3 at a constant bitrate, with the header LAME writes', async () => {
    const { blob } = made('probe-cbr.mp3', ['-c:a', 'libmp3lame', '-b:a', '128k']);
    expect(await probeAudio(blob, 'x.mp3')).toMatchObject({
      format: 'mp3',
      bitrateKbps: 128,
      constantBitrate: true,
      durationMs: 20000,
      sampleRateHz: 44100,
      channels: 2,
      lossless: false,
    });
  });

  it('an MP3 at a constant bitrate, with no header and with tags at both ends', async () => {
    const { blob } = made('probe-bare.mp3', [
      '-c:a',
      'libmp3lame',
      '-b:a',
      '64k',
      '-write_xing',
      '0',
      '-write_id3v1',
      '1',
      '-metadata',
      'title=x',
    ]);
    const facts = await probeAudio(blob, 'x.mp3');
    expect(facts).toMatchObject({ bitrateKbps: 64, constantBitrate: true });
    // With nothing recorded, the length includes the silence the encoder added.
    expect(facts.durationMs).toBeGreaterThanOrEqual(20000);
    expect(facts.durationMs).toBeLessThan(20080);
  });

  it('an MP3 at a variable bitrate: the average, as ffprobe gives it', async () => {
    const { path, blob } = made('probe-vbr.mp3', ['-c:a', 'libmp3lame', '-q:a', '5']);
    const facts = await probeAudio(blob, 'x.mp3');
    expect(facts.constantBitrate).toBe(false);
    expect(facts.durationMs).toBe(20000);
    expect(facts.bitrateKbps).toBeCloseTo(Number(probe(path).streams[0]?.bit_rate) / 1000, 0);
  });

  it('an MP3 at a variable bitrate with no header: every frame is counted', async () => {
    const { path, blob } = made('probe-vbr-bare.mp3', ['-c:a', 'libmp3lame', '-q:a', '5', '-write_xing', '0']);
    const facts = await probeAudio(blob, 'x.mp3');
    expect(facts.constantBitrate).toBe(false);
    // ffprobe only estimates here, from the first frames. The truth is the size over the decoded length.
    const seconds = decode(path).length / 44100;
    expect(facts.durationMs).toBeCloseTo(seconds * 1000, -1);
    expect(facts.bitrateKbps).toBeCloseTo((blob.size * 8) / seconds / 1000, 0);
  });

  it('an M4A file, whether its index is first or last', async () => {
    for (const flags of [['-movflags', '+faststart'], []]) {
      const { blob } = made('probe.m4a', ['-c:a', 'aac', '-b:a', '128k', ...flags]);
      const facts = await probeAudio(blob, 'x.m4a');
      expect(facts).toMatchObject({ format: 'm4a', sampleRateHz: 44100, channels: 2, lossless: false });
      expect(facts.durationMs).toBeCloseTo(20000, -2);
      expect(facts.bitrateKbps).toBeGreaterThan(110);
      expect(facts.bitrateKbps).toBeLessThan(140);
    }
  });

  it('a FLAC file and an Opus file', async () => {
    expect(await probeAudio(made('probe.flac', ['-c:a', 'flac']).blob, 'x.flac')).toMatchObject({
      format: 'flac',
      durationMs: 20000,
      sampleRateHz: 44100,
      channels: 2,
      lossless: true,
    });
    const opus = await probeAudio(made('probe.opus', ['-c:a', 'libopus', '-b:a', '48k']).blob, 'x.opus');
    expect(opus).toMatchObject({ format: 'opus', durationMs: 20000, sampleRateHz: 48000, channels: 2, lossless: false });
    expect(opus.bitrateKbps).toBeGreaterThan(40);
    expect(opus.bitrateKbps).toBeLessThan(60);
  });

  it('the copies Raqim writes measure as what they were asked to be', async () => {
    for (const format of ['mp3', 'm4a'] as const) {
      for (const kbps of [64, 128, 256, 320]) {
        const copy = encode(openSource('wav', bytesSource(wav), modules), modules, { target: { format, kbps, mp3Quality: 2 }, tags: null });
        const facts = await probeAudio(new Blob(copy.parts), `x.${format}`);
        expect([format, facts.bitrateKbps, facts.durationMs, facts.sampleRateHz]).toEqual([format, kbps, 20000, 44100]);
        expect(copy).toMatchObject({ bitrateKbps: kbps, durationMs: 20000 });
      }
    }
  });

  it('says nothing about a file that is not audio', async () => {
    expect(await probeAudio(new Blob(['not audio at all']), 'x.mp3')).toMatchObject({ format: 'mp3', bitrateKbps: null, durationMs: null });
    expect(await probeAudio(new Blob([]), 'x.wav')).toMatchObject({ format: 'wav', bitrateKbps: null });
  });
});

describe.skipIf(!hasFfmpeg)('writing tags on an MP3 that exists', () => {
  const tags: FileTags = {
    title: '002 - Al-Baqarah (The Cow) سورة البقرة',
    track: surah(2),
    trackTotal: 114,
    artist: 'ماهر المعيقلي - Maher Al Meaqli',
    album: 'المصحف المرتل برواية حفص عن عاصم',
    publisher: 'جهة الإنتاج',
    link: '',
    comment: '',
    year: '',
    genre: 'Quran',
    cover: null,
  };

  it('replaces the tags, keeps the sound byte for byte, and changes the fingerprint', async () => {
    const { path, blob } = made('retag-source.mp3', [
      '-c:a',
      'libmp3lame',
      '-b:a',
      '128k',
      '-metadata',
      'title=old title',
      '-metadata',
      'artist=old',
      '-write_id3v1',
      '1',
    ]);
    const tagged = await retagMp3(blob, tags);
    const taggedPath = writeOut('retagged.mp3', [new Uint8Array(await tagged.arrayBuffer())]);

    const found = probe(taggedPath).format.tags ?? {};
    expect(found).toMatchObject({ title: tags.title, artist: tags.artist, album: tags.album, track: '2/114', genre: 'Quran' });
    expect(decode(taggedPath)).toEqual(decode(path));
    expect(await sha256OfBlob(tagged)).not.toBe(await sha256OfBlob(blob));

    // The frames of sound are the same bytes.
    const frames = (file: string) =>
      ffmpeg(['-i', file, '-c', 'copy', '-map_metadata', '-1', '-write_xing', '0', '-id3v2_version', '0', '-f', 'mp3', '-']);
    expect(frames(taggedPath).equals(frames(path))).toBe(true);
    expect(await probeAudio(tagged, 'x.mp3')).toMatchObject({ bitrateKbps: 128, constantBitrate: true, durationMs: 20000 });
  });

  it('tagging twice gives the same file as tagging once', async () => {
    const { blob } = made('retag-twice.mp3', ['-c:a', 'libmp3lame', '-b:a', '64k']);
    const once = await retagMp3(blob, tags);
    const twice = await retagMp3(once, tags);
    expect(await sha256OfBlob(twice)).toBe(await sha256OfBlob(once));
  });

  it("keeps an audio editor's markers", async () => {
    const { blob } = made('retag-markers.mp3', ['-c:a', 'libmp3lame', '-b:a', '64k', '-id3v2_version', '0']);
    const marker = new Uint8Array([0x47, 0x45, 0x4f, 0x42, 0, 0, 0, 6, 0, 0, 1, 2, 3, 4, 5, 6]);
    const tag = new Uint8Array([0x49, 0x44, 0x33, 3, 0, 0, 0, 0, 0, marker.length, ...marker]);
    const tagged = await retagMp3(new Blob([tag, blob]), tags);
    const bytes = new Uint8Array(await tagged.arrayBuffer());
    const text = Buffer.from(bytes).toString('latin1');
    expect(text.indexOf('GEOB')).toBeGreaterThan(0);
    expect([...bytes.slice(text.indexOf('GEOB') + 10, text.indexOf('GEOB') + 16)]).toEqual([1, 2, 3, 4, 5, 6]);
  });
});
