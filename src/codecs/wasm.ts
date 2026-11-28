// Starts one of Raqim's WebAssembly codecs (built by encoders/build.sh).
//
// The codecs are C libraries built for WASI. They do no input or output of
// their own, so the few system calls the C library still imports are answered
// here with "nothing written" and "nothing to read".

export type CodecName = 'mp3-encoder' | 'aac-encoder' | 'mp3-decoder' | 'flac-decoder';

/** Where a codec's compiled module comes from: fetched on the page, read from disk in a test. */
export type ModuleLoader = (name: CodecName) => Promise<WebAssembly.Module>;

type Imports = Record<string, Record<string, WebAssembly.ImportValue>>;

export interface Codec {
  memory: WebAssembly.Memory;
  /** Calls an exported function. A pointer and a count are both plain numbers. */
  call(name: string, ...args: number[]): number;
}

const WASI_SUCCESS = 0;

export function startCodec(module: WebAssembly.Module, host: Record<string, WebAssembly.ImportValue> = {}): Codec {
  let memory: WebAssembly.Memory | undefined;
  const view = () => {
    if (!memory) throw new Error('The codec wrote before it started.');
    return new DataView(memory.buffer);
  };

  const wasi: Record<string, WebAssembly.ImportValue> = {
    // Reports every byte as written and drops it: the codecs only ever print a diagnostic.
    fd_write: (_fd: number, vectors: number, count: number, written: number) => {
      const data = view();
      let total = 0;
      for (let index = 0; index < count; index++) total += data.getUint32(vectors + index * 8 + 4, true);
      data.setUint32(written, total, true);
      return WASI_SUCCESS;
    },
    proc_exit: (code: number) => {
      throw new Error(`The codec stopped with code ${code}.`);
    },
  };

  const imports: Imports = { raqim: host };
  for (const item of WebAssembly.Module.imports(module)) {
    if (item.kind !== 'function' || item.module === 'raqim') continue;
    const group = imports[item.module] ?? {};
    imports[item.module] = group;
    group[item.name] = wasi[item.name] ?? (() => WASI_SUCCESS);
  }

  const { exports } = new WebAssembly.Instance(module, imports);
  if (!(exports.memory instanceof WebAssembly.Memory)) throw new Error('The codec exports no memory.');
  memory = exports.memory;
  if (typeof exports._initialize === 'function') exports._initialize();

  const exported = memory;
  return {
    memory: exported,
    call(name, ...args) {
      const fn = exports[name];
      if (typeof fn !== 'function') throw new Error(`The codec has no function ${name}.`);
      const result: unknown = fn(...args);
      return typeof result === 'number' ? result : 0;
    },
  };
}
