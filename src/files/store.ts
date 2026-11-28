// What Raqim remembers on this device between visits: the last description of
// a recitation, and the last folder. Nothing here leaves the browser.

const DATABASE = 'raqim';
const STORE = 'kept';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB is not available.'));
  });
}

/** Reads a value kept under a key. Undefined when there is none, or when the browser keeps nothing. */
export async function recall(key: string): Promise<unknown> {
  try {
    const database = await open();
    return await new Promise((resolve) => {
      const request = database.transaction(STORE).objectStore(STORE).get(key);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(undefined);
    });
  } catch {
    return undefined;
  }
}

/** Keeps a value under a key. A browser that refuses is not an error: Raqim works without its memory. */
export async function keep(key: string, value: unknown): Promise<void> {
  try {
    const database = await open();
    await new Promise<void>((resolve) => {
      const transaction = database.transaction(STORE, 'readwrite');
      if (value === undefined) transaction.objectStore(STORE).delete(key);
      else transaction.objectStore(STORE).put(value, key);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => resolve();
      transaction.onabort = () => resolve();
    });
  } catch {
    // Private windows and locked-down browsers keep nothing.
  }
}

/** Reads JSON kept in localStorage. Undefined when it is missing or unreadable. */
export function recallSetting(key: string): unknown {
  try {
    const text = localStorage.getItem(key);
    return text === null ? undefined : JSON.parse(text);
  } catch {
    return undefined;
  }
}

export function keepSetting(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // The same: a full or blocked store only means the setting is not remembered.
  }
}
