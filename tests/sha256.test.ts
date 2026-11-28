import { createHash, randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { bytesSource } from '../src/audio/bytes';
import { Sha256, sha256, sha256OfBlob, sha256OfSource } from '../src/audio/sha256';

const reference = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

describe('sha256', () => {
  it('matches the known value of an empty input and of "abc"', () => {
    expect(sha256([])).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    expect(sha256([new TextEncoder().encode('abc')])).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });

  it('matches the reference at every length around a block', () => {
    for (const length of [1, 55, 56, 57, 63, 64, 65, 119, 120, 127, 128, 129, 1000]) {
      const bytes = new Uint8Array(randomBytes(length));
      expect(sha256([bytes])).toBe(reference(bytes));
    }
  });

  it('gives the same fingerprint however the input is cut', () => {
    const bytes = new Uint8Array(randomBytes(100_000));
    const hash = new Sha256();
    for (let at = 0; at < bytes.length; ) {
      const step = 1 + Math.floor(Math.random() * 300);
      hash.update(bytes.subarray(at, at + step));
      at += step;
    }
    expect(hash.digest()).toBe(reference(bytes));
  });

  it('fingerprints a source and a blob read in pieces', async () => {
    const bytes = new Uint8Array(randomBytes(3_000_000));
    expect(sha256OfSource(bytesSource(bytes))).toBe(reference(bytes));
    expect(await sha256OfBlob(new Blob([bytes]))).toBe(reference(bytes));
  });
});
