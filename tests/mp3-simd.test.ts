import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { concat } from '../src/audio/bytes';
import { sha256 } from '../src/audio/sha256';
import { Mp3Encoder } from '../src/codecs/mp3-encoder';

const load = (name: string) => new WebAssembly.Module(readFileSync(new URL(`../src/codecs/wasm/${name}.wasm`, import.meta.url)));

describe('the MP3 encoder built with vector instructions', () => {
  it('writes the same bytes as the plain one', () => {
    const frames = 44100 * 4;
    const left = new Float32Array(frames);
    const right = new Float32Array(frames);
    let state = 7;
    for (let index = 0; index < frames; index++) {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      left[index] = Math.sin(index / 23) * 0.4 + (state / 2 ** 32 - 0.5) * 0.2;
      right[index] = Math.sin(index / 31) * 0.4;
    }
    const encode = (name: string, quality: 0 | 2) => {
      const encoder = Mp3Encoder.open(load(name), { sourceRate: 44100, kbps: 128, quality });
      encoder.push([left, right]);
      return sha256([concat(encoder.finish().parts)]);
    };
    for (const quality of [0, 2] as const) expect(encode('mp3-encoder-simd', quality)).toBe(encode('mp3-encoder', quality));
  });
});
