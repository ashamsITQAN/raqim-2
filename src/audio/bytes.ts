// Small helpers for reading and writing bytes.

/** Bytes that own their buffer, which is what a Blob, a hash and a WebAssembly memory copy accept. */
export type Bytes = Uint8Array<ArrayBuffer>;

export function concat(parts: readonly Uint8Array[]): Bytes {
  const size = parts.reduce((total, part) => total + part.length, 0);
  const out = new Uint8Array(size);
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

/** The bytes of a text that is ASCII or Latin-1, one byte for each character. */
export function latin1(text: string): Bytes {
  const out = new Uint8Array(text.length);
  for (let index = 0; index < text.length; index++) out[index] = text.charCodeAt(index) & 0xff;
  return out;
}

export function ascii(bytes: Uint8Array, start: number, length: number): string {
  let text = '';
  for (let index = start; index < start + length && index < bytes.length; index++) {
    text += String.fromCharCode(bytes[index] ?? 0);
  }
  return text;
}

export const utf8 = (text: string): Bytes => new TextEncoder().encode(text);

export function uint32be(value: number): Bytes {
  return new Uint8Array([(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff]);
}

export function uint16be(value: number): Bytes {
  return new Uint8Array([(value >>> 8) & 0xff, value & 0xff]);
}

export function uint64be(value: number): Bytes {
  return concat([uint32be(Math.floor(value / 2 ** 32)), uint32be(value >>> 0)]);
}

export function readUint32be(bytes: Uint8Array, at: number): number {
  return (((bytes[at] ?? 0) << 24) | ((bytes[at + 1] ?? 0) << 16) | ((bytes[at + 2] ?? 0) << 8) | (bytes[at + 3] ?? 0)) >>> 0;
}

export function readUint64be(bytes: Uint8Array, at: number): number {
  return readUint32be(bytes, at) * 2 ** 32 + readUint32be(bytes, at + 4);
}

/** A size written in four bytes of seven bits each, as ID3v2 writes its sizes. */
export function readSynchsafe(bytes: Uint8Array, at: number): number {
  return (
    (((bytes[at] ?? 0) & 0x7f) << 21) |
    (((bytes[at + 1] ?? 0) & 0x7f) << 14) |
    (((bytes[at + 2] ?? 0) & 0x7f) << 7) |
    ((bytes[at + 3] ?? 0) & 0x7f)
  );
}

export function synchsafe(value: number): Bytes {
  return new Uint8Array([(value >> 21) & 0x7f, (value >> 14) & 0x7f, (value >> 7) & 0x7f, value & 0x7f]);
}

export const hex = (bytes: Uint8Array): string => Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');

/**
 * A file read a piece at a time, without waiting. A worker reads a File this
 * way, and a test reads a buffer; the decoders need it because they ask for
 * bytes in the middle of their work.
 */
export interface ByteSource {
  readonly size: number;
  /** The bytes from `position`, at most `length` of them; fewer at the end of the file. */
  read(position: number, length: number): Bytes;
}

export function bytesSource(bytes: Uint8Array): ByteSource {
  return {
    size: bytes.length,
    read: (position, length) => bytes.slice(position, position + length),
  };
}
