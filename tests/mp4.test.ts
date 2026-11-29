import { describe, expect, it } from 'vitest';
import { buildM4a } from '../src/audio/mp4';

describe('an M4A file', () => {
  it('holds a surah as long as al-Baqarah', () => {
    // Two and a half hours at 44.1 kHz: about 390,000 access units, more than a call takes as arguments.
    const count = 390_000;
    const unit = new Uint8Array(4);
    const file = buildM4a(
      {
        accessUnits: Array.from({ length: count }, () => unit),
        config: new Uint8Array([0x12, 0x10]),
        sampleRate: 44100,
        frameLength: 1024,
        delay: 2048,
        inputFrames: count * 1024 - 2048,
      },
      null,
    );
    expect(file.soundBytes).toBe(count * 4);
    expect(file.playedFrames).toBe(count * 1024 - 2048);
    const head = file.parts[1];
    if (!head) throw new Error('The file has no moov box.');
    const text = new TextDecoder('latin1').decode(head);
    const sizes = text.indexOf('stsz');
    const view = new DataView(head.buffer, head.byteOffset, head.byteLength);
    // After the box's name: version and flags, one size for all (0), the count, then each size.
    expect(view.getUint32(sizes + 12)).toBe(count);
    expect(view.getUint32(sizes + 16 + (count - 1) * 4)).toBe(4);
    const chunks = text.indexOf('stco');
    expect(view.getUint32(chunks + 8)).toBe(Math.ceil(count / 43));
  });
});
