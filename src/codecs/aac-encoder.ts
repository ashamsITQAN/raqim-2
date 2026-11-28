// Writes AAC-LC with the Fraunhofer FDK AAC encoder: constant bitrate, always stereo.
import type { Bytes } from '../audio/bytes';
import { blockFrames, type PcmBlock } from './pcm';
import { type Codec, startCodec } from './wasm';

/** The sample rates AAC can have. */
export const AAC_RATES = [8000, 11025, 12000, 16000, 22050, 24000, 32000, 44100, 48000, 64000, 88200, 96000];

export interface AacResult {
  /** One access unit for each frame of sound, in order. */
  accessUnits: Bytes[];
  /** The AudioSpecificConfig a decoder needs. */
  config: Bytes;
  sampleRate: number;
  /** PCM frames in one access unit. */
  frameLength: number;
  /** Samples of silence the encoder added before the sound. */
  delay: number;
  /** PCM frames of the source that were encoded. */
  inputFrames: number;
}

const END_OF_STREAM = -2;
const STEP = 1024 * 32;

const toInt16 = (sample: number): number => {
  const clipped = Math.max(-1, Math.min(1, sample));
  return Math.round(clipped < 0 ? clipped * 32768 : clipped * 32767);
};

export class AacEncoder {
  private readonly accessUnits: Bytes[] = [];
  private inputFrames = 0;
  private closed = false;

  private constructor(
    private readonly codec: Codec,
    private readonly handle: number,
    private readonly sampleRate: number,
  ) {}

  static open(module: WebAssembly.Module, options: { sampleRate: number; kbps: number }): AacEncoder {
    if (!AAC_RATES.includes(options.sampleRate)) throw new Error(`AAC has no sample rate of ${options.sampleRate} Hz.`);
    const codec = startCodec(module);
    const handle = codec.call('rq_aac_open', options.sampleRate, options.kbps);
    if (!handle) throw new Error(`FDK AAC cannot write ${options.kbps} kbps at ${options.sampleRate} Hz.`);
    return new AacEncoder(codec, handle, options.sampleRate);
  }

  push(block: PcmBlock): void {
    const left = block[0];
    const right = block[1] ?? left;
    this.inputFrames += blockFrames(block);

    for (let start = 0; start < left.length; start += STEP) {
      const frames = Math.min(STEP, left.length - start);
      const at = this.codec.call('rq_aac_input', this.handle, frames);
      if (!at) throw new Error('FDK AAC ran out of memory.');
      const input = new Int16Array(this.codec.memory.buffer, at, frames * 2);
      for (let frame = 0; frame < frames; frame++) {
        input[frame * 2] = toInt16(left[start + frame] ?? 0);
        input[frame * 2 + 1] = toInt16(right[start + frame] ?? 0);
      }

      let offset = 0;
      let idle = 0;
      while (offset < frames) {
        const size = this.codec.call('rq_aac_encode', this.handle, offset, frames - offset);
        this.take(size);
        const consumed = this.codec.call('rq_aac_consumed', this.handle);
        offset += consumed;
        // The encoder must take input or give output; a few calls that do neither mean it is stuck.
        idle = consumed === 0 && size === 0 ? idle + 1 : 0;
        if (idle > 4) throw new Error('FDK AAC stopped taking input.');
      }
    }
  }

  finish(): AacResult {
    // Each call gives one more access unit until the encoder has none left.
    for (;;) {
      const size = this.codec.call('rq_aac_flush', this.handle);
      if (size === END_OF_STREAM || size === 0) break;
      this.take(size);
    }

    const configAt = this.codec.call('rq_aac_config', this.handle);
    const configSize = this.codec.call('rq_aac_config_size', this.handle);
    const frameLength = this.codec.call('rq_aac_frame_length', this.handle);
    const delay = this.codec.call('rq_aac_delay', this.handle);

    // The encoder gives a unit or two past the end of the sound while it empties. A decoder has the last
    // sample once it has the unit that sample is in, so the units after that one only add silence to a
    // player that does not read where the file says to stop.
    const needed = Math.ceil((delay + this.inputFrames) / frameLength);
    if (this.accessUnits.length > needed) this.accessUnits.length = needed;

    const result: AacResult = {
      accessUnits: this.accessUnits,
      config: new Uint8Array(this.codec.memory.buffer, configAt, configSize).slice(),
      sampleRate: this.sampleRate,
      frameLength,
      delay,
      inputFrames: this.inputFrames,
    };
    this.close();
    return result;
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.codec.call('rq_aac_close', this.handle);
  }

  private take(size: number): void {
    if (size === -1) throw new Error('FDK AAC failed.');
    if (size <= 0) return;
    const at = this.codec.call('rq_aac_output', this.handle);
    this.accessUnits.push(new Uint8Array(this.codec.memory.buffer, at, size).slice());
  }
}
