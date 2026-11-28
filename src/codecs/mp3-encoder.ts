// Writes MP3 with LAME 3.100: constant bitrate, joint stereo.
import type { Bytes } from '../audio/bytes';
import { blockFrames, type PcmBlock } from './pcm';
import { type Codec, startCodec } from './wasm';

/** The sample rates an MP3 file can have. */
const MP3_RATES = [8000, 11025, 12000, 16000, 22050, 24000, 32000, 44100, 48000];

/** LAME's -q: 0 is the most careful and the slowest; 2 is what LAME recommends for speed. */
export type Mp3Quality = 0 | 2;

export interface Mp3Result {
  /** The stream, first frame to last. The first frame records the delay and the padding. */
  parts: Bytes[];
  sampleRate: number;
  /** Samples of silence the encoder added before the sound, and after it. */
  delay: number;
  padding: number;
  /** PCM frames a player plays, once it has skipped the delay and the padding. */
  playedFrames: number;
  /** PCM frames in the whole stream, the first frame included. */
  streamFrames: number;
}

/** The rate the copy is written at: the source's own when MP3 has it, else the nearest of 44,100 and 48,000 that divides it. */
export function mp3RateFor(sourceRate: number): number {
  if (MP3_RATES.includes(sourceRate)) return sourceRate;
  return sourceRate % 48000 === 0 ? 48000 : 44100;
}

const STEP = 1152 * 32;

export class Mp3Encoder {
  private readonly parts: Bytes[] = [];
  private closed = false;

  private constructor(
    private readonly codec: Codec,
    private readonly handle: number,
    private readonly sampleRate: number,
  ) {}

  static open(module: WebAssembly.Module, options: { sourceRate: number; kbps: number; quality: Mp3Quality }): Mp3Encoder {
    const codec = startCodec(module);
    const rate = mp3RateFor(options.sourceRate);
    const handle = codec.call('rq_mp3_open', options.sourceRate, rate, options.kbps, options.quality);
    if (!handle) throw new Error(`LAME cannot write ${options.kbps} kbps at ${rate} Hz.`);
    return new Mp3Encoder(codec, handle, rate);
  }

  /** A mono block is written to both channels: the copy is always joint stereo. */
  push(block: PcmBlock): void {
    const left = block[0];
    const right = block[1] ?? left;
    for (let start = 0; start < blockFrames(block); start += STEP) {
      const frames = Math.min(STEP, left.length - start);
      const leftAt = this.codec.call('rq_mp3_input', this.handle, 0, frames);
      const rightAt = this.codec.call('rq_mp3_input', this.handle, 1, frames);
      if (!leftAt || !rightAt) throw new Error('LAME ran out of memory.');
      new Float32Array(this.codec.memory.buffer, leftAt, frames).set(left.subarray(start, start + frames));
      new Float32Array(this.codec.memory.buffer, rightAt, frames).set(right.subarray(start, start + frames));
      this.take(this.codec.call('rq_mp3_encode', this.handle, frames));
    }
  }

  finish(): Mp3Result {
    this.take(this.codec.call('rq_mp3_flush', this.handle));

    // LAME left the first frame empty; now it knows what belongs there.
    const size = this.codec.call('rq_mp3_info_frame', this.handle);
    const first = this.parts[0];
    if (size > 0 && first && first.length >= size) {
      first.set(this.output(size));
    } else if (size !== 0) {
      throw new Error('LAME did not leave room for its first frame.');
    }

    const delay = this.codec.call('rq_mp3_delay', this.handle);
    const padding = this.codec.call('rq_mp3_padding', this.handle);
    const frameLength = this.codec.call('rq_mp3_frame_length', this.handle);
    const soundFrames = this.codec.call('rq_mp3_frames', this.handle) * frameLength;
    const result: Mp3Result = {
      parts: this.parts,
      sampleRate: this.sampleRate,
      delay,
      padding,
      playedFrames: Math.max(0, soundFrames - delay - padding),
      streamFrames: soundFrames + (size > 0 ? frameLength : 0),
    };
    this.close();
    return result;
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.codec.call('rq_mp3_close', this.handle);
  }

  private output(size: number): Bytes {
    const at = this.codec.call('rq_mp3_output', this.handle);
    return new Uint8Array(this.codec.memory.buffer, at, size).slice();
  }

  private take(size: number): void {
    if (size < 0) throw new Error(`LAME failed (${size}).`);
    if (size > 0) this.parts.push(this.output(size));
  }
}
