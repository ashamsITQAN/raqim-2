import { useCallback, useEffect, useRef, useState } from 'react';
import { automaticWorkers, WorkerPool } from '../convert/pool';
import type { FileResult, Results, WorkContext } from './work';

export interface ActiveFile {
  id: string;
  name: string;
  share: number;
}

/** Runs a piece of work on a pool of workers and keeps what the page shows of it: each file's result, and what is in hand. */
export function useWork() {
  const [results, setResults] = useState<Results>(new Map());
  const [active, setActive] = useState<readonly ActiveFile[]>([]);
  const [running, setRunning] = useState(false);
  const [stopped, setStopped] = useState(false);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [finishedAt, setFinishedAt] = useState<number | null>(null);
  const pool = useRef<WorkerPool | null>(null);

  useEffect(() => () => pool.current?.dispose(), []);

  // Closing the page stops the work, so the browser asks first.
  useEffect(() => {
    if (!running) return;
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    addEventListener('beforeunload', ask);
    return () => removeEventListener('beforeunload', ask);
  }, [running]);

  /** A pool for work outside `start`, like fingerprinting for the data file. */
  const poolFor = useCallback((size: number) => {
    pool.current?.dispose();
    pool.current = new WorkerPool(size);
    return pool.current;
  }, []);

  const start = useCallback(
    async (atOnce: number | 'auto', run: (context: WorkContext) => Promise<void>) => {
      const size = atOnce === 'auto' ? automaticWorkers() : atOnce;
      const workers = poolFor(size);
      setResults(new Map());
      setActive([]);
      setStopped(false);
      setRunning(true);
      setStartedAt(Date.now());
      setFinishedAt(null);
      try {
        await run({
          pool: workers,
          atOnce: size,
          onResult: (id, result: FileResult) => setResults((current) => new Map(current).set(id, result)),
          onActive: (id, name, share) =>
            setActive((current) => {
              const others = current.filter((file) => file.id !== id);
              return share === null ? others : [...others, { id, name, share }].sort((a, b) => a.name.localeCompare(b.name));
            }),
        });
      } finally {
        setRunning(false);
        setActive([]);
        setFinishedAt(Date.now());
      }
    },
    [poolFor],
  );

  const stop = useCallback(() => {
    setStopped(true);
    pool.current?.cancel();
  }, []);

  const reset = useCallback(() => {
    setResults(new Map());
    setStartedAt(null);
    setFinishedAt(null);
    setStopped(false);
  }, []);

  return { results, active, running, stopped, startedAt, finishedAt, start, stop, reset, poolFor };
}

export type Work = ReturnType<typeof useWork>;
