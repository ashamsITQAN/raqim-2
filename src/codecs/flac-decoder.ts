// Reads a FLAC source with dr_flac. The decoder asks for the bytes it needs; they come from the file as it asks.
import type { ByteSource } from '../audio/bytes';
import { deinterleave, type PcmBlock, type PcmFormat, type PcmSource } from './pcm';
import { type Codec, startCodec } from './wasm';

const SEEK_FROM_START = 0;
const SEEK_FROM_CURSOR = 1;

export class FlacDecoder implements PcmSource {
  readonly format: PcmFormat;
  readonly totalFrames: number | null;
  /** Bits in one sample of the source: 16 or 24, usually. */
  readonly bitsPerSample: number;
  private readonly channelsInFile: number;
  private given = 0;
  private closed = false;

  private constructor(
    private readonly codec: Codec,
    private readonly handle: number,
    private readonly cursor: { position: number },
    private readonly size: number,
  ) {
    this.channelsInFile = codec.call('rq_flac_channels', handle);
    this.bitsPerSample = codec.call('rq_flac_bits', handle);
    this.format = { sampleRate: codec.call('rq_flac_sample_rate', handle), channels: this.channelsInFile === 1 ? 1 : 2 };
    const total = codec.call('rq_flac_total_frames', handle);
    this.totalFrames = total > 0 ? total : null;
  }

  static open(module: WebAssembly.Module, source: ByteSource): FlacDecoder {
    const cursor = { position: 0 };
    let memory: WebAssembly.Memory | undefined;
    const codec = startCodec(module, {
      read: (buffer: number, size: number) => {
        if (!memory) return 0;
        const piece = source.read(cursor.position, size);
        new Uint8Array(memory.buffer, buffer, piece.length).set(piece);
        cursor.position += piece.length;
        return piece.length;
      },
      seek: (offset: number, origin: number) => {
        const from = origin === SEEK_FROM_START ? 0 : origin === SEEK_FROM_CURSOR ? cursor.position : source.size;
        const target = from + offset;
        if (target < 0 || target > source.size) return 0;
        cursor.position = target;
        return 1;
      },
      tell: () => cursor.position,
    });
    memory = codec.memory;

    const handle = codec.call('rq_flac_open');
    if (!handle) throw new Error('The file is not a FLAC stream Raqim can read.');
    return new FlacDecoder(codec, handle, cursor, source.size);
  }

  next(): PcmBlock | null {
    const frames = this.codec.call('rq_flac_read', this.handle);
    if (frames <= 0) return null;
    this.given += frames;
    const pcmAt = this.codec.call('rq_flac_pcm', this.handle);
    const samples = new Float32Array(this.codec.memory.buffer, pcmAt, frames * this.channelsInFile);
    return deinterleave(samples, frames, this.channelsInFile);
  }

  progress(): number {
    if (this.totalFrames) return Math.min(1, this.given / this.totalFrames);
    return this.size > 0 ? Math.min(1, this.cursor.position / this.size) : 1;
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.codec.call('rq_flac_close', this.handle);
  }
}
