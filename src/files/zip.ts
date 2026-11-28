// Puts files into one ZIP file, for a browser that cannot write into a folder.
//
// The files are stored as they are: audio does not compress further. The ZIP
// is made of the files' own blobs with a few bytes between them, so nothing is
// copied into memory, however large the recitation is.
import { type Bytes, concat, utf8 } from '../audio/bytes';

export interface ZipEntry {
  name: string;
  blob: Blob;
  /** The CRC-32 of the blob's bytes. */
  crc32: number;
}

const u16 = (value: number): Bytes => new Uint8Array([value & 0xff, (value >>> 8) & 0xff]);
const u32 = (value: number): Bytes => new Uint8Array([value & 0xff, (value >>> 8) & 0xff, (value >>> 16) & 0xff, (value >>> 24) & 0xff]);
const u64 = (value: number): Bytes => concat([u32(value >>> 0), u32(Math.floor(value / 2 ** 32))]);

const LIMIT_32 = 0xffffffff;
const LIMIT_16 = 0xffff;
const STORED = 0;
const NAMES_ARE_UTF8 = 0x0800;
const ZIP64_FIELD = 0x0001;

/** A date as a ZIP file writes it: two seconds to the bit, from 1980. */
function dosTime(date: Date): { time: number; day: number } {
  return {
    time: (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1),
    day: (Math.max(0, date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate(),
  };
}

/**
 * `largeFrom` is the size from which the 64-bit form is used. It is 4 GB, where
 * the 32-bit form ends; a test lowers it to read the 64-bit form back.
 */
export function buildZip(entries: readonly ZipEntry[], date = new Date(), largeFrom = LIMIT_32): Blob {
  const { time, day } = dosTime(date);
  const parts: BlobPart[] = [];
  const directory: Bytes[] = [];
  let offset = 0;
  let large = entries.length >= LIMIT_16;

  for (const entry of entries) {
    const name = utf8(entry.name);
    const size = entry.blob.size;
    const bigSize = size >= largeFrom;
    const bigOffset = offset >= largeFrom;
    large ||= bigSize || bigOffset;

    const sizes = bigSize ? concat([u32(LIMIT_32), u32(LIMIT_32)]) : concat([u32(size), u32(size)]);
    const common = concat([
      u16(bigSize || bigOffset ? 45 : 20),
      u16(NAMES_ARE_UTF8),
      u16(STORED),
      u16(time),
      u16(day),
      u32(entry.crc32),
      sizes,
    ]);

    const localExtra = bigSize ? concat([u16(ZIP64_FIELD), u16(16), u64(size), u64(size)]) : new Uint8Array(0);
    const local = concat([u32(0x04034b50), common, u16(name.length), u16(localExtra.length), name, localExtra]);

    const centralFields = [...(bigSize ? [u64(size), u64(size)] : []), ...(bigOffset ? [u64(offset)] : [])];
    const centralBody = concat(centralFields);
    const centralExtra = centralBody.length ? concat([u16(ZIP64_FIELD), u16(centralBody.length), centralBody]) : new Uint8Array(0);
    directory.push(
      concat([
        u32(0x02014b50),
        u16(45),
        common,
        u16(name.length),
        u16(centralExtra.length),
        u16(0),
        u16(0),
        u16(0),
        u32(0),
        u32(bigOffset ? LIMIT_32 : offset),
        name,
        centralExtra,
      ]),
    );

    parts.push(local, entry.blob);
    offset += local.length + size;
  }

  const directoryBytes = concat(directory);
  const directoryStart = offset;
  large ||= directoryStart >= largeFrom || directoryBytes.length >= largeFrom;
  parts.push(directoryBytes);

  if (large) {
    parts.push(
      concat([
        u32(0x06064b50),
        u64(44),
        u16(45),
        u16(45),
        u32(0),
        u32(0),
        u64(entries.length),
        u64(entries.length),
        u64(directoryBytes.length),
        u64(directoryStart),
      ]),
      concat([u32(0x07064b50), u32(0), u64(directoryStart + directoryBytes.length), u32(1)]),
    );
  }
  const count = large ? LIMIT_16 : entries.length;
  parts.push(
    concat([
      u32(0x06054b50),
      u16(0),
      u16(0),
      u16(count),
      u16(count),
      u32(large ? LIMIT_32 : directoryBytes.length),
      u32(large ? LIMIT_32 : directoryStart),
      u16(0),
    ]),
  );
  return new Blob(parts, { type: 'application/zip' });
}
