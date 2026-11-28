// A few workers that take jobs in turn: as many surahs at a time as the device can encode.
import type { Job, JobResult, WorkerReply, WorkerRequest } from './jobs';

/** Thrown to a job that was waiting or running when the work was stopped. */
export class Cancelled extends Error {
  constructor() {
    super('cancelled');
    this.name = 'Cancelled';
  }
}

interface Pending {
  id: number;
  job: Job;
  transfer: Transferable[];
  onProgress: ((share: number) => void) | undefined;
  resolve: (result: JobResult) => void;
  reject: (error: Error) => void;
}

interface Seat {
  worker: Worker;
  running: Pending | null;
}

/** How many surahs to encode at once when the person does not say: one less than the cores, six at most. */
export function automaticWorkers(cores: number = navigator.hardwareConcurrency || 2): number {
  return Math.max(1, Math.min(6, cores - 1));
}

export class WorkerPool {
  private readonly seats: Seat[] = [];
  private readonly waiting: Pending[] = [];
  private nextId = 1;
  private stopped = false;

  constructor(private readonly size: number) {}

  /** True once the pool was stopped: it takes no more jobs. */
  get isStopped(): boolean {
    return this.stopped;
  }

  run(job: Job, onProgress?: (share: number) => void, transfer: Transferable[] = []): Promise<JobResult> {
    if (this.stopped) return Promise.reject(new Cancelled());
    return new Promise((resolve, reject) => {
      this.waiting.push({ id: this.nextId++, job, transfer, onProgress, resolve, reject });
      this.dispatch();
    });
  }

  /** Stops every job at once, and refuses the jobs that come after. Work that starts again uses a new pool. */
  cancel(): void {
    this.stopped = true;
    const stopped = [...this.waiting, ...this.seats.flatMap((seat) => (seat.running ? [seat.running] : []))];
    this.waiting.length = 0;
    for (const seat of this.seats) seat.worker.terminate();
    this.seats.length = 0;
    for (const pending of stopped) pending.reject(new Cancelled());
  }

  dispose(): void {
    this.cancel();
  }

  private dispatch(): void {
    while (this.waiting.length) {
      let seat = this.seats.find((item) => !item.running);
      if (!seat && this.seats.length < this.size) {
        seat = this.open();
        this.seats.push(seat);
      }
      if (!seat) return;
      const pending = this.waiting.shift();
      if (!pending) return;
      seat.running = pending;
      const request: WorkerRequest = { id: pending.id, job: pending.job };
      seat.worker.postMessage(request, pending.transfer);
    }
  }

  private open(): Seat {
    const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    const seat: Seat = { worker, running: null };

    const finish = (settle: (pending: Pending) => void) => {
      const pending = seat.running;
      seat.running = null;
      if (pending) settle(pending);
      this.dispatch();
    };

    worker.addEventListener('message', (event: MessageEvent<WorkerReply>) => {
      const reply = event.data;
      if (seat.running?.id !== reply.id) return;
      switch (reply.type) {
        case 'progress':
          seat.running.onProgress?.(reply.share);
          break;
        case 'done':
          finish((pending) => pending.resolve(reply.result));
          break;
        case 'failed':
          finish((pending) => pending.reject(new Error(reply.message)));
          break;
        default: {
          const _exhaustive: never = reply;
          return _exhaustive;
        }
      }
    });
    worker.addEventListener('error', (event) => {
      // A worker that broke is replaced; the next job opens a new one.
      worker.terminate();
      this.seats.splice(this.seats.indexOf(seat), 1);
      finish((pending) => pending.reject(new Error(event.message || 'The worker stopped.')));
    });
    return seat;
  }
}
