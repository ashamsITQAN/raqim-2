// The work a page hands to a worker, and what comes back.
import type { FileTags } from '../standard/tags';
import type { CodecModules, Target } from './convert';

export type Job =
  /** Make a copy of a WAV, MP3 or FLAC source, reading it a piece at a time. */
  | {
      kind: 'copy';
      file: Blob;
      fileName: string;
      target: Target;
      tags: FileTags | null;
      modules: CodecModules;
      /** True when the page fingerprints the source itself, beside the worker, so the worker only encodes. */
      sourceFingerprinted?: boolean;
    }
  /** Make a copy from sound the browser already decoded. `file` is the source, for its fingerprint. */
  | {
      kind: 'copy_decoded';
      file: Blob;
      sampleRate: number;
      channels: Float32Array[];
      target: Target;
      tags: FileTags | null;
      modules: CodecModules;
    }
  /** Write new tags on an MP3, keeping its sound. */
  | { kind: 'retag'; file: Blob; tags: FileTags }
  /** Fingerprint a file as it is. */
  | { kind: 'fingerprint'; file: Blob };

/** A file a worker made, with what identifies it. */
export interface Written {
  blob: Blob;
  sha256: string;
  /** The checksum a ZIP file keeps for it. */
  crc32: number;
}

export type JobResult =
  | {
      kind: 'copy';
      written: Written;
      /** The fingerprint of the source: the copy's origin. Null when the page fingerprints it. */
      sourceSha256: string | null;
      bitrateKbps: number;
      durationMs: number;
      sampleRateHz: number;
      channels: number;
    }
  | { kind: 'retag'; written: Written; sourceSha256: string }
  | { kind: 'fingerprint'; sha256: string; crc32: number };

export type WorkerRequest = { id: number; job: Job };

export type WorkerReply =
  | { id: number; type: 'progress'; share: number }
  | { id: number; type: 'done'; result: JobResult }
  | { id: number; type: 'failed'; message: string };
