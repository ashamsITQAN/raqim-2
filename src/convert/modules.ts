// Fetches and compiles the codecs once for the page. A compiled module is handed to every worker that needs it.

import type { CodecName } from '../codecs/wasm';
import aacEncoderUrl from '../codecs/wasm/aac-encoder.wasm?url';
import flacDecoderUrl from '../codecs/wasm/flac-decoder.wasm?url';
import mp3DecoderUrl from '../codecs/wasm/mp3-decoder.wasm?url';
import mp3EncoderUrl from '../codecs/wasm/mp3-encoder.wasm?url';
import type { CodecModules } from './convert';

const urls: Record<CodecName, string> = {
  'mp3-encoder': mp3EncoderUrl,
  'aac-encoder': aacEncoderUrl,
  'mp3-decoder': mp3DecoderUrl,
  'flac-decoder': flacDecoderUrl,
};

const compiled = new Map<CodecName, Promise<WebAssembly.Module>>();

function load(name: CodecName): Promise<WebAssembly.Module> {
  let module = compiled.get(name);
  if (!module) {
    module = fetch(urls[name])
      .then((response) => {
        if (!response.ok) throw new Error(`Could not load ${name} (${response.status}).`);
        return response.arrayBuffer();
      })
      .then((bytes) => WebAssembly.compile(bytes));
    // A failed load is tried again the next time, not remembered.
    module.catch(() => compiled.delete(name));
    compiled.set(name, module);
  }
  return module;
}

export async function loadCodecs(names: readonly CodecName[]): Promise<CodecModules> {
  const modules: CodecModules = {};
  await Promise.all(
    names.map(async (name) => {
      modules[name] = await load(name);
    }),
  );
  return modules;
}

/**
 * Decodes a whole file with the browser's own decoder, for a format Raqim does
 * not read a piece at a time (M4A, Ogg, Opus). The whole sound is in memory, so
 * one file is decoded at a time.
 */
let decoding: Promise<unknown> = Promise.resolve();
export function decodeWithBrowser(file: Blob): Promise<{ sampleRate: number; channels: Float32Array[] }> {
  const result = decoding.then(async () => {
    const context = new OfflineAudioContext(1, 1, 44100);
    const buffer = await context.decodeAudioData(await file.arrayBuffer());
    const channels: Float32Array[] = [];
    for (let channel = 0; channel < Math.min(2, buffer.numberOfChannels); channel++) {
      channels.push(buffer.getChannelData(channel).slice());
    }
    return { sampleRate: buffer.sampleRate, channels };
  });
  decoding = result.catch(() => undefined);
  return result;
}
