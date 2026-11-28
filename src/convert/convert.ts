// Makes one copy: reads a source's sound and writes it as MP3 or M4A, with its tags.
//
// Nothing here waits, so it runs from start to end inside a worker (or a test).
import { ascii, type ByteSource, type Bytes } from '../audio/bytes';
import { buildId3, readOldTag } from '../audio/id3';
import { id3v2Size, readMp3Frame } from '../audio/mp3-format';
import { buildM4a } from '../audio/mp4';
import { sha256 } from '../audio/sha256';
import { WavReader } from '../audio/wav';
import { AacEncoder } from '../codecs/aac-encoder';
import { FlacDecoder } from '../codecs/flac-decoder';
import { Mp3Decoder } from '../codecs/mp3-decoder';
import { Mp3Encoder, type Mp3Quality } from '../codecs/mp3-encoder';
import type { PcmBlock, PcmSource } from '../codecs/pcm';
import type { CodecName } from '../codecs/wasm';
import type { FileTags } from '../standard/tags';

/** The sources read a piece at a time. Any other format is decoded whole by the browser first. */
export type SourceKind = 'wav' | 'mp3' | 'flac';
export type TargetFormat = 'mp3' | 'm4a';

export interface Target {
  format: TargetFormat;
  kbps: number;
  /** Used for MP3 only. */
  mp3Quality: Mp3Quality;
}

export type CodecModules = Partial<Record<CodecName, WebAssembly.Module>>;

/** The codecs one copy needs, so only those are loaded. */
export function codecsFor(kind: SourceKind | null, format: TargetFormat): CodecName[] {
  const names: CodecName[] = [format === 'mp3' ? 'mp3-encoder' : 'aac-encoder'];
  if (kind === 'mp3') names.push('mp3-decoder');
  if (kind === 'flac') names.push('flac-decoder');
  return names;
}

/** What kind of source a file is, from its first bytes; from its name only when the bytes do not say. */
export function sourceKindOf(head: Uint8Array, fileName: string): SourceKind | null {
  const magic = ascii(head, 0, 4);
  if ((magic === 'RIFF' || magic === 'RF64') && ascii(head, 8, 4) === 'WAVE') return 'wav';
  if (magic === 'fLaC') return 'flac';
  if (magic.startsWith('ID3') || readMp3Frame(head, 0)) return 'mp3';
  return /\.mp3$/i.test(fileName) ? 'mp3' : null;
}

function need(modules: CodecModules, name: CodecName): WebAssembly.Module {
  const module = modules[name];
  if (!module) throw new Error(`The ${name} codec was not loaded.`);
  return module;
}

export function openSource(kind: SourceKind, source: ByteSource, modules: CodecModules): PcmSource {
  switch (kind) {
    case 'wav':
      return WavReader.open(source);
    case 'mp3':
      return Mp3Decoder.open(need(modules, 'mp3-decoder'), source);
    case 'flac':
      return FlacDecoder.open(need(modules, 'flac-decoder'), source);
    default: {
      const _exhaustive: never = kind;
      return _exhaustive;
    }
  }
}

/** Sound the browser decoded whole, given a block at a time like any other source. */
export function decodedSource(sampleRate: number, channels: PcmBlock): PcmSource {
  const total = channels[0].length;
  const step = 1 << 17;
  let at = 0;
  return {
    format: { sampleRate, channels: channels[1] ? 2 : 1 },
    totalFrames: total,
    next() {
      if (at >= total) return null;
      const [left, right] = channels;
      const block: PcmBlock = right ? [left.subarray(at, at + step), right.subarray(at, at + step)] : [left.subarray(at, at + step)];
      at += step;
      return block;
    },
    progress: () => (total ? Math.min(1, at / total) : 1),
    close() {},
  };
}

/** One copy, and what was measured from it. */
export interface Copy {
  /** The file, in the pieces to write one after another. */
  parts: Bytes[];
  mime: string;
  sizeBytes: number;
  /** The fingerprint of the file. */
  sha256: string;
  /** The bitrate of the sound alone, measured from what was written. */
  bitrateKbps: number;
  /** The playing time: what a player plays once it skips what the encoder added. */
  durationMs: number;
  sampleRateHz: number;
  channels: 2;
}

export interface EncodeOptions {
  target: Target;
  /** Null writes no tags. */
  tags: FileTags | null;
  /** Frames of the source's own tag to carry into an MP3 copy. */
  keptFrames?: readonly Bytes[];
  onProgress?: (share: number) => void;
}

/** Reads the source to its end and writes the copy. Closes the source. */
export function encode(pcm: PcmSource, modules: CodecModules, options: EncodeOptions): Copy {
  const { target, tags, onProgress } = options;
  try {
    const feed = (push: (block: PcmBlock) => void) => {
      for (let block = pcm.next(); block; block = pcm.next()) {
        push(block);
        onProgress?.(pcm.progress());
      }
    };

    let parts: Bytes[];
    let soundBytes: number;
    let soundFrames: number;
    let playedFrames: number;
    let sampleRateHz: number;

    if (target.format === 'mp3') {
      const encoder = Mp3Encoder.open(need(modules, 'mp3-encoder'), {
        sourceRate: pcm.format.sampleRate,
        kbps: target.kbps,
        quality: target.mp3Quality,
      });
      try {
        feed((block) => encoder.push(block));
        const stream = encoder.finish();
        soundBytes = stream.parts.reduce((total, part) => total + part.length, 0);
        soundFrames = stream.streamFrames;
        playedFrames = stream.playedFrames;
        sampleRateHz = stream.sampleRate;
        parts = tags ? [buildId3(tags, options.keptFrames), ...stream.parts] : stream.parts;
      } finally {
        encoder.close();
      }
    } else {
      const encoder = AacEncoder.open(need(modules, 'aac-encoder'), { sampleRate: pcm.format.sampleRate, kbps: target.kbps });
      try {
        feed((block) => encoder.push(block));
        const stream = encoder.finish();
        const file = buildM4a(stream, tags);
        parts = file.parts;
        soundBytes = file.soundBytes;
        soundFrames = stream.accessUnits.length * stream.frameLength;
        playedFrames = file.playedFrames;
        sampleRateHz = stream.sampleRate;
      } finally {
        encoder.close();
      }
    }

    return {
      parts,
      mime: target.format === 'mp3' ? 'audio/mpeg' : 'audio/mp4',
      sizeBytes: parts.reduce((total, part) => total + part.length, 0),
      sha256: sha256(parts),
      bitrateKbps: soundFrames ? Math.round((soundBytes * 8 * sampleRateHz) / soundFrames / 1000) : target.kbps,
      durationMs: Math.round((playedFrames * 1000) / sampleRateHz),
      sampleRateHz,
      channels: 2,
    };
  } finally {
    pcm.close();
  }
}

/** The frames of an MP3 source's tag that its copy keeps: an editor's markers. */
export function keptFramesOf(source: ByteSource): Bytes[] {
  const size = id3v2Size(source.read(0, 10));
  return size ? readOldTag(source.read(0, size)).kept : [];
}
