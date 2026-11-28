// Reads a WAV source a block at a time, so a long surah is never in memory whole.

import type { PcmBlock, PcmFormat, PcmSource } from '../codecs/pcm';
import { ascii, type ByteSource } from './bytes';

const PCM = 1;
const FLOAT = 3;
const EXTENSIBLE = 0xfffe;

export interface WavLayout {
  /** 1 for whole numbers, 3 for floating point. */
  encoding: typeof PCM | typeof FLOAT;
  channels: number;
  sampleRate: number;
  bitsPerSample: number;
  /** Bytes of one frame: every channel's sample. */
  frameBytes: number;
  dataStart: number;
  dataBytes: number;
}

/** Reads the head of a WAV file. Null when it is not one, or when its samples are in a form Raqim does not read. */
export function readWavLayout(source: ByteSource): WavLayout | null {
  const head = source.read(0, Math.min(source.size, 1 << 20));
  const view = new DataView(head.buffer, head.byteOffset, head.byteLength);
  const riff = ascii(head, 0, 4);
  if ((riff !== 'RIFF' && riff !== 'RF64') || ascii(head, 8, 4) !== 'WAVE') return null;

  let format: Pick<WavLayout, 'encoding' | 'channels' | 'sampleRate' | 'bitsPerSample' | 'frameBytes'> | null = null;
  let longDataBytes: number | null = null;

  for (let at = 12; at + 8 <= head.length; ) {
    const id = ascii(head, at, 4);
    const size = view.getUint32(at + 4, true);
    const body = at + 8;

    if (id === 'ds64' && body + 16 <= head.length) {
      // A file over 4 GB keeps its real sizes here.
      longDataBytes = view.getUint32(body + 8, true) + view.getUint32(body + 12, true) * 2 ** 32;
    } else if (id === 'fmt ' && body + 16 <= head.length) {
      let encoding = view.getUint16(body, true);
      if (encoding === EXTENSIBLE && size >= 26 && body + 26 <= head.length) encoding = view.getUint16(body + 24, true);
      const bitsPerSample = view.getUint16(body + 14, true);
      const wholeNumbers = encoding === PCM && [8, 16, 24, 32].includes(bitsPerSample);
      const floats = encoding === FLOAT && (bitsPerSample === 32 || bitsPerSample === 64);
      if (!wholeNumbers && !floats) return null;
      format = {
        encoding: encoding === FLOAT ? FLOAT : PCM,
        channels: view.getUint16(body + 2, true),
        sampleRate: view.getUint32(body + 4, true),
        bitsPerSample,
        frameBytes: view.getUint16(body + 12, true),
      };
    } else if (id === 'data') {
      if (!format || format.channels < 1 || format.frameBytes < 1 || format.sampleRate < 1) return null;
      const rest = source.size - body;
      // A recorder that was stopped, or a file over 4 GB, leaves a size that says nothing: the data runs to the end.
      const stated = longDataBytes ?? size;
      const dataBytes = stated === 0 || stated === 0xffffffff || stated > rest ? rest : stated;
      return { ...format, dataStart: body, dataBytes };
    }
    at = body + size + (size & 1);
  }
  return null;
}

const BLOCK_FRAMES = 1 << 17;

export class WavReader implements PcmSource {
  readonly format: PcmFormat;
  readonly totalFrames: number;
  private frame = 0;

  private constructor(
    private readonly source: ByteSource,
    readonly layout: WavLayout,
  ) {
    this.format = { sampleRate: layout.sampleRate, channels: layout.channels === 1 ? 1 : 2 };
    this.totalFrames = Math.floor(layout.dataBytes / layout.frameBytes);
  }

  static open(source: ByteSource): WavReader {
    const layout = readWavLayout(source);
    if (!layout) throw new Error('The file is not a WAV file Raqim can read.');
    return new WavReader(source, layout);
  }

  next(): PcmBlock | null {
    const frames = Math.min(BLOCK_FRAMES, this.totalFrames - this.frame);
    if (frames <= 0) return null;

    const { frameBytes, bitsPerSample, encoding, dataStart } = this.layout;
    const bytes = this.source.read(dataStart + this.frame * frameBytes, frames * frameBytes);
    const got = Math.floor(bytes.length / frameBytes);
    if (got === 0) return null;
    this.frame += got;

    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const sampleBytes = bitsPerSample / 8;
    const channels = this.format.channels;
    const left = new Float32Array(got);
    const right = channels === 2 ? new Float32Array(got) : null;

    for (let channel = 0; channel < channels; channel++) {
      const out = channel === 0 ? left : right;
      if (!out) break;
      const first = channel * sampleBytes;
      for (let index = 0, at = first; index < got; index++, at += frameBytes) {
        let value: number;
        if (encoding === FLOAT) value = sampleBytes === 4 ? view.getFloat32(at, true) : view.getFloat64(at, true);
        else if (sampleBytes === 2) value = view.getInt16(at, true) / 32768;
        else if (sampleBytes === 3) value = (view.getUint16(at, true) | (view.getInt8(at + 2) << 16)) / 8388608;
        else if (sampleBytes === 4) value = view.getInt32(at, true) / 2147483648;
        else value = (view.getUint8(at) - 128) / 128;
        out[index] = value;
      }
    }
    return right ? [left, right] : [left];
  }

  progress(): number {
    return this.totalFrames > 0 ? this.frame / this.totalFrames : 1;
  }

  close(): void {}
}
