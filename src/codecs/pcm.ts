// Sound between a decoder and an encoder: samples from -1 to 1, one array for each channel.

export interface PcmFormat {
  sampleRate: number;
  /** 1 or 2. A source with more channels gives its first two. */
  channels: 1 | 2;
}

/** One or two arrays of the same length. */
export type PcmBlock = readonly [Float32Array] | readonly [Float32Array, Float32Array];

export const blockFrames = (block: PcmBlock): number => block[0].length;

/** What a decoder gives: its format once it knows it, then its sound a block at a time. */
export interface PcmSource {
  readonly format: PcmFormat;
  /** The frames it will give in all, when the file says. */
  readonly totalFrames: number | null;
  /** The next block, or null at the end. */
  next(): PcmBlock | null;
  /** How far through the file it has read, from 0 to 1. */
  progress(): number;
  close(): void;
}

/** Splits interleaved samples into one array for each channel. */
export function deinterleave(samples: Float32Array, frames: number, channels: number): PcmBlock {
  if (channels === 1) return [samples.slice(0, frames)];
  const left = new Float32Array(frames);
  const right = new Float32Array(frames);
  for (let frame = 0, at = 0; frame < frames; frame++, at += channels) {
    left[frame] = samples[at] ?? 0;
    right[frame] = samples[at + 1] ?? 0;
  }
  return [left, right];
}

/** Drops frames from the start of a block. */
export function dropStart(block: PcmBlock, frames: number): PcmBlock {
  const [left, right] = block;
  return right ? [left.subarray(frames), right.subarray(frames)] : [left.subarray(frames)];
}

/** Keeps the first frames of a block. */
export function keepStart(block: PcmBlock, frames: number): PcmBlock {
  const [left, right] = block;
  return right ? [left.subarray(0, frames), right.subarray(0, frames)] : [left.subarray(0, frames)];
}
