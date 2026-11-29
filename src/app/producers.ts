// The producers this device has prepared files for: a code and the name that
// goes with it. Raqim keeps no list of its own, because the standard has none;
// this one is what the person typed before, so it is typed once.
import { keepSetting, recallSetting } from '../files/store';
import { PRODUCER_CODE } from '../standard/recitation';

export interface KnownProducer {
  code: string;
  name: string;
}

const KEPT = 'raqim.producers';
const MOST = 12;

export function knownProducers(): KnownProducer[] {
  const kept = recallSetting(KEPT);
  if (!Array.isArray(kept)) return [];
  return kept.flatMap((item: unknown) => {
    if (typeof item !== 'object' || item === null) return [];
    const { code, name } = item as Record<string, unknown>;
    return typeof code === 'string' && typeof name === 'string' && PRODUCER_CODE.test(code) && name.trim() ? [{ code, name }] : [];
  });
}

/** The name kept for a code, when there is one. */
export function producerNameFor(code: string): string | undefined {
  return knownProducers().find((producer) => producer.code === code)?.name;
}

/** Keeps a producer, the latest first. A code already kept takes its new name. */
export function rememberProducer(code: string, name: string): void {
  if (!PRODUCER_CODE.test(code) || !name.trim()) return;
  const others = knownProducers().filter((producer) => producer.code !== code);
  keepSetting(KEPT, [{ code, name: name.trim() }, ...others].slice(0, MOST));
}
