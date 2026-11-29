// Writes an M4A file around AAC access units, with its tags.
//
// The file starts with everything a player needs (`moov` before `mdat`), so it
// plays while it downloads. Its edit list tells the player to skip the
// encoder's delay: the sound starts at the sample the source starts at.

import type { AacResult } from '../codecs/aac-encoder';
import type { FileTags } from '../standard/tags';
import { type Bytes, concat, latin1, uint16be, uint32be, uint64be, utf8 } from './bytes';

type Part = Uint8Array;

const box = (type: string, ...parts: Part[]): Bytes => {
  const body = concat(parts);
  return concat([uint32be(body.length + 8), latin1(type), body]);
};
const fullBox = (type: string, version: number, flags: number, ...parts: Part[]): Bytes =>
  box(type, new Uint8Array([version, (flags >> 16) & 0xff, (flags >> 8) & 0xff, flags & 0xff]), ...parts);
const zeros = (count: number): Bytes => new Uint8Array(count);

/** An MPEG-4 descriptor: a tag, its size in four bytes of seven bits, its body. */
const descriptor = (tag: number, ...parts: Part[]): Bytes => {
  const body = concat(parts);
  const size = body.length;
  return concat([
    new Uint8Array([tag, 0x80 | ((size >> 21) & 0x7f), 0x80 | ((size >> 14) & 0x7f), 0x80 | ((size >> 7) & 0x7f), size & 0x7f]),
    body,
  ]);
};

const UNITY_MATRIX = concat([
  uint32be(0x00010000),
  uint32be(0),
  uint32be(0),
  uint32be(0),
  uint32be(0x00010000),
  uint32be(0),
  uint32be(0),
  uint32be(0),
  uint32be(0x40000000),
]);

// --- tags ------------------------------------------------------------------

const TEXT = 1;
const JPEG = 13;
const BINARY = 0;
const data = (type: number, ...parts: Part[]): Bytes => box('data', uint32be(type), uint32be(0), ...parts);
/** An iTunes text tag. A name that starts with `©` is written with the byte 0xA9. */
const text = (name: string, value: string): Bytes => box(name, data(TEXT, utf8(value)));
/** A tag iTunes has no name for, under a name of our own. */
const freeform = (name: string, value: string): Bytes =>
  box('----', fullBox('mean', 0, 0, latin1('com.apple.iTunes')), fullBox('name', 0, 0, latin1(name)), data(TEXT, utf8(value)));

/** The tags as an iTunes list, inside the boxes that hold one. Null when there is nothing to write. */
export function tagsBox(tags: FileTags | null): Bytes | null {
  if (!tags) return null;
  const items: Bytes[] = [];
  if (tags.title) items.push(text('©nam', tags.title));
  if (tags.artist) items.push(text('©ART', tags.artist), text('aART', tags.artist));
  if (tags.album) items.push(text('©alb', tags.album));
  if (tags.publisher) {
    items.push(text('©wrt', tags.publisher), text('cprt', tags.publisher), freeform('PUBLISHER', tags.publisher));
  }
  if (tags.year) items.push(text('©day', tags.year));
  if (tags.genre) items.push(text('©gen', tags.genre));
  if (tags.comment) items.push(text('©cmt', tags.comment));
  if (tags.link) items.push(freeform('URL', tags.link));
  items.push(box('trkn', data(BINARY, uint16be(0), uint16be(tags.track), uint16be(tags.trackTotal), uint16be(0))));
  if (tags.cover) items.push(box('covr', data(JPEG, tags.cover.bytes)));

  const handler = fullBox('hdlr', 0, 0, uint32be(0), latin1('mdir'), latin1('appl'), uint32be(0), uint32be(0), zeros(1));
  return box('udta', fullBox('meta', 0, 0, handler, box('ilst', ...items)));
}

// --- the file --------------------------------------------------------------

export interface M4aFile {
  /** The file, in the pieces to write one after another. */
  parts: Bytes[];
  /** Bytes of sound: the access units alone. */
  soundBytes: number;
  /** PCM frames a player plays, after it skips the encoder's delay. */
  playedFrames: number;
}

const FOUR_GB = 2 ** 32;

export function buildM4a(aac: AacResult, tags: FileTags | null): M4aFile {
  const { accessUnits, sampleRate, frameLength, delay, config } = aac;
  const count = accessUnits.length;
  const sizes = accessUnits.map((unit) => unit.length);
  const soundBytes = sizes.reduce((total, size) => total + size, 0);
  const largest = sizes.reduce((max, size) => Math.max(max, size), 0);

  const mediaFrames = count * frameLength;
  const playedFrames = Math.min(aac.inputFrames, Math.max(0, mediaFrames - delay));
  const seconds = mediaFrames / sampleRate || 1;

  // About a second of sound in each chunk, as players expect.
  const perChunk = Math.max(1, Math.round(sampleRate / frameLength));
  const chunkStarts: number[] = [];
  for (let unit = 0, at = 0; unit < count; unit++) {
    if (unit % perChunk === 0) chunkStarts.push(at);
    at += sizes[unit] ?? 0;
  }
  const lastChunk = count % perChunk;

  const sampleEntry = box(
    'mp4a',
    zeros(6),
    uint16be(1), // reserved, data reference
    zeros(8), // version, revision, vendor
    uint16be(2),
    uint16be(16), // channels, bits
    zeros(4), // compression, packet size
    // A rate too large for sixteen bits is written as 0; the decoder reads it from the config.
    uint32be((sampleRate <= 0xffff ? sampleRate : 0) * 0x10000),
    fullBox(
      'esds',
      0,
      0,
      descriptor(
        3,
        uint16be(1),
        zeros(1),
        descriptor(
          4,
          new Uint8Array([0x40, 0x15]), // MPEG-4 audio, an audio stream
          new Uint8Array([(largest >> 16) & 0xff, (largest >> 8) & 0xff, largest & 0xff]),
          uint32be(Math.round((largest * 8 * sampleRate) / frameLength)), // the largest bitrate
          uint32be(Math.round((soundBytes * 8) / seconds)), // the average bitrate
          descriptor(5, config),
        ),
        descriptor(6, new Uint8Array([2])),
      ),
    ),
  );

  const samplesToChunks = fullBox(
    'stsc',
    0,
    0,
    uint32be(lastChunk && chunkStarts.length > 1 ? 2 : 1),
    uint32be(1),
    uint32be(lastChunk && chunkStarts.length === 1 ? lastChunk : perChunk),
    uint32be(1),
    ...(lastChunk && chunkStarts.length > 1 ? [uint32be(chunkStarts.length), uint32be(lastChunk), uint32be(1)] : []),
  );

  const sizeTable = new Uint8Array(sizes.length * 4);
  const sizeView = new DataView(sizeTable.buffer);
  for (const [index, size] of sizes.entries()) sizeView.setUint32(index * 4, size);

  const moov = (soundStart: number, wide: boolean): Bytes => {
    // Each table is joined into one part: a long surah has hundreds of thousands of entries, more than a call takes as arguments.
    const offsets = concat(chunkStarts.map((start) => (wide ? uint64be(soundStart + start) : uint32be(soundStart + start))));
    const sampleTable = box(
      'stbl',
      fullBox('stsd', 0, 0, uint32be(1), sampleEntry),
      fullBox('stts', 0, 0, uint32be(1), uint32be(count), uint32be(frameLength)),
      samplesToChunks,
      fullBox('stsz', 0, 0, uint32be(0), uint32be(count), sizeTable),
      fullBox(wide ? 'co64' : 'stco', 0, 0, uint32be(chunkStarts.length), offsets),
    );
    const media = box(
      'mdia',
      fullBox('mdhd', 0, 0, uint32be(0), uint32be(0), uint32be(sampleRate), uint32be(mediaFrames), uint16be(0x55c4), uint16be(0)),
      fullBox('hdlr', 0, 0, uint32be(0), latin1('soun'), zeros(12), latin1('SoundHandler\0')),
      box('minf', fullBox('smhd', 0, 0, zeros(4)), box('dinf', fullBox('dref', 0, 0, uint32be(1), fullBox('url ', 0, 1))), sampleTable),
    );
    // Play `playedFrames`, starting `delay` samples into the media.
    const edits = box('edts', fullBox('elst', 0, 0, uint32be(1), uint32be(playedFrames), uint32be(delay), uint16be(1), uint16be(0)));
    const trackHeader = fullBox(
      'tkhd',
      0,
      7,
      uint32be(0),
      uint32be(0),
      uint32be(1),
      uint32be(0),
      uint32be(playedFrames),
      zeros(8),
      uint16be(0),
      uint16be(0),
      uint16be(0x0100),
      uint16be(0),
      UNITY_MATRIX,
      uint32be(0),
      uint32be(0),
    );
    const movieHeader = fullBox(
      'mvhd',
      0,
      0,
      uint32be(0),
      uint32be(0),
      uint32be(sampleRate),
      uint32be(playedFrames),
      uint32be(0x00010000),
      uint16be(0x0100),
      zeros(10),
      UNITY_MATRIX,
      zeros(24),
      uint32be(2),
    );
    const tagBox = tagsBox(tags);
    return box('moov', movieHeader, box('trak', trackHeader, edits, media), ...(tagBox ? [tagBox] : []));
  };

  const ftyp = box('ftyp', latin1('M4A '), uint32be(0), latin1('M4A '), latin1('mp42'), latin1('isom'));
  // The offsets inside moov depend on moov's own size, which does not change with their values.
  const head = ftyp.length + moov(0, false).length;
  const wide = head + 16 + soundBytes >= FOUR_GB;
  const mdatHeader = wide
    ? concat([uint32be(1), latin1('mdat'), uint64be(soundBytes + 16)])
    : concat([uint32be(soundBytes + 8), latin1('mdat')]);
  const finalMoov = moov(ftyp.length + moov(0, wide).length + mdatHeader.length, wide);

  return { parts: [ftyp, finalMoov, mdatHeader, ...accessUnits], soundBytes, playedFrames };
}
