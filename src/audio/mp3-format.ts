// Reading the structure of an MP3 file: its tags, its frames and the header LAME writes in the first frame.
import { ascii, readSynchsafe, readUint32be } from './bytes';

export interface Mp3Frame {
  /** MPEG 1, 2 or 2.5. */
  version: 1 | 2 | 2.5;
  bitrateKbps: number;
  sampleRate: number;
  channels: 1 | 2;
  /** The size of the whole frame in bytes, header included. */
  bytes: number;
  /** PCM samples the frame decodes to, for each channel. */
  samples: number;
  /** Where the frame's side information ends: a Xing or Info header starts there. */
  dataStart: number;
}

const BITRATES_V1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const BITRATES_V2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
const RATES_V1 = [44100, 48000, 32000];

/** Reads the header of a Layer III frame at `at`. Null when those four bytes are not one. */
export function readMp3Frame(bytes: Uint8Array, at: number): Mp3Frame | null {
  const b1 = bytes[at + 1] ?? 0;
  const b2 = bytes[at + 2] ?? 0;
  const b3 = bytes[at + 3] ?? 0;
  if (bytes[at] !== 0xff || (b1 & 0xe0) !== 0xe0) return null;

  const versionBits = (b1 >> 3) & 3;
  const layerBits = (b1 >> 1) & 3;
  const bitrateIndex = (b2 >> 4) & 15;
  const rateIndex = (b2 >> 2) & 3;
  if (versionBits === 1 || layerBits !== 1 || bitrateIndex === 0 || bitrateIndex === 15 || rateIndex === 3) return null;

  const version = versionBits === 3 ? 1 : versionBits === 2 ? 2 : 2.5;
  const bitrateKbps = (version === 1 ? BITRATES_V1 : BITRATES_V2)[bitrateIndex] ?? 0;
  const sampleRate = (RATES_V1[rateIndex] ?? 0) / (version === 1 ? 1 : version === 2 ? 2 : 4);
  const channels = ((b3 >> 6) & 3) === 3 ? 1 : 2;
  const padding = (b2 >> 1) & 1;
  const samples = version === 1 ? 1152 : 576;
  const sideInfo = version === 1 ? (channels === 1 ? 17 : 32) : channels === 1 ? 9 : 17;

  return {
    version,
    bitrateKbps,
    sampleRate,
    channels,
    bytes: Math.floor(((samples / 8) * bitrateKbps * 1000) / sampleRate) + padding,
    samples,
    dataStart: 4 + sideInfo,
  };
}

/** The size of the ID3v2 tag at the start of a file, from its first ten bytes. 0 when there is none. */
export function id3v2Size(head: Uint8Array): number {
  if (ascii(head, 0, 3) !== 'ID3') return 0;
  const footer = (head[5] ?? 0) & 0x10 ? 10 : 0;
  return 10 + readSynchsafe(head, 6) + footer;
}

/** True when the last 128 bytes of a file are an ID3v1 tag. */
export const isId3v1 = (tail: Uint8Array): boolean => ascii(tail, 0, 3) === 'TAG';
export const ID3V1_SIZE = 128;

export interface Mp3Info {
  /** `Info` is what LAME writes for a constant bitrate; `Xing` and `VBRI` mark a variable one. */
  kind: 'Info' | 'Xing' | 'VBRI';
  /** Frames of sound in the stream, without this one, when the header says. */
  frames: number | null;
  /** Bytes of the stream, when the header says. */
  bytes: number | null;
  /** Samples of silence the encoder added before and after the sound, when LAME recorded them. */
  delay: number | null;
  padding: number | null;
}

/** Reads the header an encoder may write in the first frame, in place of sound. Null when the frame is sound. */
export function readMp3Info(frameBytes: Uint8Array, frame: Mp3Frame): Mp3Info | null {
  const at = frame.dataStart;
  const tag = ascii(frameBytes, at, 4);
  if (tag === 'Xing' || tag === 'Info') {
    const flags = readUint32be(frameBytes, at + 4);
    let cursor = at + 8;
    let frames: number | null = null;
    let bytes: number | null = null;
    if (flags & 1) {
      frames = readUint32be(frameBytes, cursor);
      cursor += 4;
    }
    if (flags & 2) {
      bytes = readUint32be(frameBytes, cursor);
      cursor += 4;
    }
    if (flags & 4) cursor += 100;
    if (flags & 8) cursor += 4;

    // LAME's own fields follow: nine characters of version, then at byte 21 the delay and the padding, twelve bits each.
    let delay: number | null = null;
    let padding: number | null = null;
    if (cursor + 24 <= frameBytes.length && /^(LAME|Lavc|Lavf|L3\.9)/.test(ascii(frameBytes, cursor, 4))) {
      const b0 = frameBytes[cursor + 21] ?? 0;
      const b1 = frameBytes[cursor + 22] ?? 0;
      const b2 = frameBytes[cursor + 23] ?? 0;
      delay = (b0 << 4) | (b1 >> 4);
      padding = ((b1 & 0x0f) << 8) | b2;
    }
    return { kind: tag, frames, bytes, delay, padding };
  }

  // Fraunhofer's header sits at a fixed place, 32 bytes after the frame header.
  if (ascii(frameBytes, 36, 4) === 'VBRI') {
    return {
      kind: 'VBRI',
      bytes: readUint32be(frameBytes, 36 + 10),
      frames: readUint32be(frameBytes, 36 + 14),
      delay: null,
      padding: null,
    };
  }
  return null;
}

/** A decoder gives its first sound this many samples late, on top of the encoder's delay. */
export const MP3_DECODER_DELAY = 529;
