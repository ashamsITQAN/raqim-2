// Reads an MP3 source with minimp3, a piece of the file at a time.
//
// The sound it gives is the sound a player plays. When the file records the
// encoder's delay and padding (LAME writes them in the first frame), they are
// left out, as a player leaves them out. When it does not, nothing is left out,
// because a player would not know to.
import type { ByteSource } from '../audio/bytes';
import { ID3V1_SIZE, id3v2Size, isId3v1, MP3_DECODER_DELAY, readMp3Frame, readMp3Info } from '../audio/mp3-format';
import { deinterleave, dropStart, keepStart, type PcmBlock, type PcmFormat, type PcmSource } from './pcm';
import { type Codec, startCodec } from './wasm';

/** Where the sound of an MP3 file is, between its tags. */
export function mp3SoundRange(source: ByteSource): { start: number; end: number } {
  const start = id3v2Size(source.read(0, 10));
  const tail = source.size >= ID3V1_SIZE ? source.read(source.size - ID3V1_SIZE, 3) : new Uint8Array(0);
  return { start: Math.min(start, source.size), end: isId3v1(tail) ? source.size - ID3V1_SIZE : source.size };
}

export class Mp3Decoder implements PcmSource {
  readonly format: PcmFormat;
  readonly totalFrames: number | null;

  private readonly inputAt: number;
  private readonly inputSize: number;
  /** Bytes of the input buffer that hold file data not yet decoded. */
  private held = 0;
  private position: number;
  private first: PcmBlock | null;
  /** Frames still to drop from the start, and frames to give in all (null: every one). */
  private skip: number;
  private remaining: number | null;
  private closed = false;

  private constructor(
    private readonly codec: Codec,
    private readonly handle: number,
    private readonly source: ByteSource,
    private readonly range: { start: number; end: number },
  ) {
    this.inputAt = codec.call('rq_mp3dec_input', handle);
    this.inputSize = codec.call('rq_mp3dec_input_size');
    this.position = range.start;

    // The first frame says whether the encoder recorded what it added.
    const head = source.read(range.start, 4096);
    const frame = readMp3Frame(head, 0);
    const info = frame ? readMp3Info(head.subarray(0, frame.bytes), frame) : null;
    if (frame && info) this.position += frame.bytes;

    let total: number | null = null;
    this.skip = 0;
    if (frame && info?.delay != null && info.padding != null) {
      this.skip = info.delay + MP3_DECODER_DELAY;
      if (info.frames != null) total = Math.max(0, info.frames * frame.samples - info.delay - info.padding);
    }
    this.remaining = total;
    this.totalFrames = total;

    this.first = this.decode();
    const channels = codec.call('rq_mp3dec_channels', handle);
    const sampleRate = codec.call('rq_mp3dec_sample_rate', handle);
    if (!this.first || !sampleRate) throw new Error('No MP3 sound was found in the file.');
    this.format = { sampleRate, channels: channels === 1 ? 1 : 2 };
  }

  static open(module: WebAssembly.Module, source: ByteSource): Mp3Decoder {
    const codec = startCodec(module);
    const handle = codec.call('rq_mp3dec_open');
    if (!handle) throw new Error('The MP3 decoder ran out of memory.');
    try {
      return new Mp3Decoder(codec, handle, source, mp3SoundRange(source));
    } catch (error) {
      codec.call('rq_mp3dec_close', handle);
      throw error;
    }
  }

  next(): PcmBlock | null {
    for (;;) {
      const raw = this.first ?? this.decode();
      this.first = null;
      if (!raw) return null;

      let block = raw;
      if (this.skip > 0) {
        const dropped = Math.min(this.skip, block[0].length);
        this.skip -= dropped;
        block = dropStart(block, dropped);
      }
      if (this.remaining != null) {
        if (block[0].length > this.remaining) block = keepStart(block, this.remaining);
        this.remaining -= block[0].length;
      }
      if (block[0].length > 0) return block;
      if (this.remaining === 0) return null;
    }
  }

  progress(): number {
    const size = this.range.end - this.range.start;
    return size > 0 ? Math.min(1, (this.position - this.held - this.range.start) / size) : 1;
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.codec.call('rq_mp3dec_close', this.handle);
  }

  /** The next decoded frames, before anything is dropped. Null at the end of the sound. */
  private decode(): PcmBlock | null {
    for (;;) {
      const room = this.inputSize - this.held;
      if (room > 0 && this.position < this.range.end) {
        const piece = this.source.read(this.position, Math.min(room, this.range.end - this.position));
        new Uint8Array(this.codec.memory.buffer, this.inputAt + this.held, piece.length).set(piece);
        this.held += piece.length;
        this.position += piece.length;
      }
      const last = this.position >= this.range.end;
      const frames = this.codec.call('rq_mp3dec_decode', this.handle, this.held, last ? 1 : 0);
      if (frames < 0) throw new Error('The MP3 file changes its sample rate or its channels partway.');

      const consumed = this.codec.call('rq_mp3dec_consumed', this.handle);
      if (consumed > 0) {
        new Uint8Array(this.codec.memory.buffer).copyWithin(this.inputAt, this.inputAt + consumed, this.inputAt + this.held);
        this.held -= consumed;
      }
      if (frames > 0) {
        const channels = this.codec.call('rq_mp3dec_channels', this.handle);
        const pcmAt = this.codec.call('rq_mp3dec_pcm', this.handle);
        return deinterleave(new Float32Array(this.codec.memory.buffer, pcmAt, frames * channels), frames, channels);
      }
      if (last && consumed === 0) return null;
    }
  }
}
