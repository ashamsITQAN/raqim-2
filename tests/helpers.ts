// Shared by the tests: the codecs read from disk, sound made from numbers, and ffmpeg as an independent judge.
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { type Bytes, concat } from '../src/audio/bytes';
import type { CodecName } from '../src/codecs/wasm';
import type { CodecModules } from '../src/convert/convert';
import { isSurahNumber, type SurahNumber } from '../src/standard/registry';

const root = new URL('..', import.meta.url).pathname;
export const outDir = join(root, 'tests/.out');
mkdirSync(outDir, { recursive: true });

export function surah(number: number): SurahNumber {
  if (!isSurahNumber(number)) throw new Error(`${number} is not a surah number`);
  return number;
}

const names: CodecName[] = ['mp3-encoder', 'aac-encoder', 'mp3-decoder', 'flac-decoder'];
export const modules: CodecModules = Object.fromEntries(
  names.map((name) => [name, new WebAssembly.Module(readFileSync(join(root, 'src/codecs/wasm', `${name}.wasm`)))]),
);

export const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;

/**
 * Whether this ffmpeg stops an M4A file at the sample the file says to stop at.
 * Every version starts on the right sample. Up to version 8, ffmpeg then plays
 * the last AAC frame whole, up to 1023 samples of silence too long; from
 * version 9 it cuts the frame where the file says. The test asks ffmpeg itself,
 * with a file of ffmpeg's own making, so Raqim's writer is not its own judge.
 */
export const cutsM4aEnd = hasFfmpeg && madeByFfmpegPlaysExactly();

function madeByFfmpegPlaysExactly(): boolean {
  const path = join(outDir, 'made-by-ffmpeg.m4a');
  const samples = 30_000; // not a whole number of AAC frames
  const made = spawnSync('ffmpeg', [
    '-hide_banner',
    '-loglevel',
    'error',
    '-y',
    '-f',
    'lavfi',
    '-i',
    'sine=frequency=440:sample_rate=44100',
    '-frames:a',
    '30',
    '-af',
    `atrim=end_sample=${samples}`,
    '-c:a',
    'aac',
    path,
  ]);
  if (made.status !== 0) return false;
  const played = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-i', path, '-f', 'f32le', '-ac', '1', '-'], {
    maxBuffer: 1 << 26,
  });
  return played.status === 0 && played.stdout.length / 4 === samples;
}

/** The length a decoded M4A must have: exact where ffmpeg cuts the end, within one AAC frame where it does not. */
export function expectM4aLength(decoded: number, source: number): void {
  if (cutsM4aEnd) {
    if (decoded !== source) throw new Error(`The copy plays ${decoded} samples; its source has ${source}.`);
  } else if (decoded < source || decoded - source >= 1024) {
    throw new Error(`The copy plays ${decoded} samples; its source has ${source}, and one AAC frame is 1024.`);
  }
}

/** A repeatable stream of numbers from -1 to 1. */
function noise(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 31 - 1;
  };
}

/**
 * Sound a codec keeps well and that lines up in one place only: noise held
 * under 6 kHz. The right channel is the left at half the level, or its own
 * noise when `wide` is set.
 */
export function makeSound(sampleRate: number, seconds: number, channels: 1 | 2, quietEnds = true): Float32Array[] {
  const frames = Math.round(sampleRate * seconds);
  const next = noise(7);
  const left = new Float32Array(frames);
  const width = Math.max(2, Math.round(sampleRate / 12000));
  let sum = 0;
  const window = new Float32Array(width);
  for (let index = 0; index < frames; index++) {
    const value = next();
    sum += value - (window[index % width] ?? 0);
    window[index % width] = value;
    left[index] = (sum / width) * 0.5;
  }
  // Half a second of silence at each end, as a recording has; none when the ends themselves are looked at.
  const quiet = quietEnds ? Math.round(sampleRate / 2) : 0;
  for (let index = 0; index < quiet; index++) {
    left[index] = 0;
    left[frames - 1 - index] = 0;
  }
  return channels === 1 ? [left] : [left, left.map((value) => value * 0.5)];
}

export function makeWav(sound: Float32Array[], sampleRate: number, bits: 16 | 24 | 32, float = false): Bytes {
  const channels = sound.length;
  const frames = sound[0]?.length ?? 0;
  const sampleBytes = bits / 8;
  const data = new Uint8Array(frames * channels * sampleBytes);
  const view = new DataView(data.buffer);
  for (let frame = 0; frame < frames; frame++) {
    for (let channel = 0; channel < channels; channel++) {
      const value = sound[channel]?.[frame] ?? 0;
      const at = (frame * channels + channel) * sampleBytes;
      if (float) view.setFloat32(at, value, true);
      else if (bits === 16) view.setInt16(at, Math.round(value * 32767), true);
      else if (bits === 24) {
        const whole = Math.round(value * 8388607);
        view.setUint16(at, whole & 0xffff, true);
        view.setInt8(at + 2, whole >> 16);
      } else view.setInt32(at, Math.round(value * 2147483647), true);
    }
  }
  const header = new Uint8Array(44);
  const head = new DataView(header.buffer);
  const text = (at: number, value: string) => {
    for (let index = 0; index < value.length; index++) head.setUint8(at + index, value.charCodeAt(index));
  };
  text(0, 'RIFF');
  head.setUint32(4, 36 + data.length, true);
  text(8, 'WAVE');
  text(12, 'fmt ');
  head.setUint32(16, 16, true);
  head.setUint16(20, float ? 3 : 1, true);
  head.setUint16(22, channels, true);
  head.setUint32(24, sampleRate, true);
  head.setUint32(28, sampleRate * channels * sampleBytes, true);
  head.setUint16(32, channels * sampleBytes, true);
  head.setUint16(34, bits, true);
  text(36, 'data');
  head.setUint32(40, data.length, true);
  return concat([header, data]);
}

export function writeOut(name: string, parts: readonly Uint8Array[]): string {
  const path = join(outDir, name);
  writeFileSync(path, concat(parts));
  return path;
}

export function ffmpeg(args: string[]): Buffer {
  return execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { maxBuffer: 1 << 30 });
}

interface Probe {
  format: { format_name: string; duration: string; bit_rate: string; tags?: Record<string, string> };
  streams: {
    codec_name: string;
    codec_type: string;
    profile?: string;
    sample_rate?: string;
    channels?: number;
    bit_rate?: string;
    duration?: string;
    start_time?: string;
  }[];
}

export function probe(path: string): Probe {
  const json = execFileSync('ffprobe', ['-v', 'error', '-show_format', '-show_streams', '-of', 'json', path], { encoding: 'utf8' });
  const parsed: unknown = JSON.parse(json);
  if (!isProbe(parsed)) throw new Error('ffprobe gave an unexpected answer');
  return parsed;
}

function isProbe(value: unknown): value is Probe {
  if (typeof value !== 'object' || value === null) return false;
  return 'format' in value && typeof value.format === 'object' && 'streams' in value && Array.isArray(value.streams);
}

/** A file's sound as ffmpeg plays it: one channel, at the file's own rate. */
export function decode(path: string): Float32Array {
  const raw = ffmpeg(['-i', path, '-map', '0:a:0', '-ac', '1', '-f', 'f32le', '-']);
  return new Float32Array(raw.buffer, raw.byteOffset, Math.floor(raw.byteLength / 4)).slice();
}

/**
 * How many samples later `copy` plays the sound of `original`: 0 when they
 * line up. Found by sliding one over the other and taking the best fit.
 */
export function lagOf(original: Float32Array, copy: Float32Array, reach = 3000): number {
  const start = Math.floor(original.length / 3);
  const length = Math.min(60000, Math.floor(original.length / 3));
  let best = Number.NEGATIVE_INFINITY;
  let bestLag = 0;
  for (let lag = -reach; lag <= reach; lag++) {
    let sum = 0;
    for (let index = 0; index < length; index += 3) sum += (original[start + index] ?? 0) * (copy[start + index + lag] ?? 0);
    if (sum > best) {
      best = sum;
      bestLag = lag;
    }
  }
  return bestLag;
}

/** The left channel mixed with the right, as ffmpeg's `-ac 1` mixes them. */
export function mono(sound: Float32Array[]): Float32Array {
  const [left, right] = sound;
  if (!left) return new Float32Array(0);
  return right ? left.map((value, index) => (value + (right[index] ?? 0)) / 2) : left;
}
