// Getting at the person's files: a folder Raqim may write into, or files it can only read.
//
// Chrome and Edge give a page a folder to read and write. Firefox and Safari
// give it files to read. Everything else in Raqim asks this module what it has.
import { AUDIO_FILE } from '../audio/probe';
import { keep, recall } from './store';

export interface ListedFile {
  name: string;
  file: File;
  /** The file in its folder, when the folder was given for writing. */
  handle: FileSystemFileHandle | null;
}

export interface Folder {
  handle: FileSystemDirectoryHandle;
  name: string;
}

export interface Loaded {
  /** The folder the files are in, when Raqim may write into it. */
  folder: Folder | null;
  files: ListedFile[];
}

/** Whether this browser lets a page write into a folder the person chooses. */
export const canWriteFolders =
  typeof window !== 'undefined' &&
  typeof window.showDirectoryPicker === 'function' &&
  typeof FileSystemFileHandle !== 'undefined' &&
  'createWritable' in FileSystemFileHandle.prototype;

const LAST_FOLDER = 'last-folder';

const isAudio = (name: string) => AUDIO_FILE.test(name) && !name.startsWith('.');
const isAbort = (error: unknown) => error instanceof DOMException && error.name === 'AbortError';

export async function listFolder(handle: FileSystemDirectoryHandle): Promise<ListedFile[]> {
  const files: ListedFile[] = [];
  for await (const entry of handle.values()) {
    if (entry.kind === 'file' && isAudio(entry.name)) files.push({ name: entry.name, file: await entry.getFile(), handle: entry });
  }
  return files.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
}

async function allowed(handle: FileSystemDirectoryHandle, ask: boolean): Promise<boolean> {
  const mode = { mode: 'readwrite' } as const;
  if ((await handle.queryPermission(mode)) === 'granted') return true;
  return ask && (await handle.requestPermission(mode)) === 'granted';
}

async function openFolder(handle: FileSystemDirectoryHandle): Promise<Loaded> {
  void keep(LAST_FOLDER, handle);
  return { folder: { handle, name: handle.name }, files: await listFolder(handle) };
}

/** Asks for a folder to read and write. Null when the person closes the picker. */
export async function pickFolder(): Promise<Loaded | null> {
  const startIn = await lastFolder();
  try {
    const handle = await window.showDirectoryPicker({ id: 'raqim', mode: 'readwrite', ...(startIn ? { startIn } : {}) });
    return await openFolder(handle);
  } catch (error) {
    if (isAbort(error)) return null;
    throw error;
  }
}

/** The folder used last time, if this browser still holds it. */
export async function lastFolder(): Promise<FileSystemDirectoryHandle | null> {
  if (!canWriteFolders) return null;
  const kept = await recall(LAST_FOLDER);
  return kept instanceof FileSystemDirectoryHandle ? kept : null;
}

/** Opens the folder used last time again. Null when the person does not allow it, or the folder is gone. */
export async function reopenFolder(handle: FileSystemDirectoryHandle): Promise<Loaded | null> {
  try {
    if (!(await allowed(handle, true))) return null;
    return await openFolder(handle);
  } catch {
    return null;
  }
}

export function fromFileList(list: Iterable<File>): Loaded {
  const files = [...list]
    .filter((file) => isAudio(file.name))
    .map((file) => ({ name: file.name, file, handle: null }))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  return { folder: null, files };
}

/** Reads every file under a folder dropped on a browser that gives no folder handle. */
async function readEntry(entry: FileSystemEntry, into: File[]): Promise<void> {
  if (entry.isFile) {
    const fileEntry: FileSystemEntry & { file?: (done: (file: File) => void, fail: (error: unknown) => void) => void } = entry;
    await new Promise<void>((resolve) => {
      if (!fileEntry.file) return resolve();
      fileEntry.file(
        (file) => {
          into.push(file);
          resolve();
        },
        () => resolve(),
      );
    });
  } else if (entry.isDirectory) {
    const directory: FileSystemEntry & { createReader?: () => FileSystemDirectoryReader } = entry;
    const reader = directory.createReader?.();
    if (!reader) return;
    for (;;) {
      const batch = await new Promise<FileSystemEntry[]>((resolve) => reader.readEntries(resolve, () => resolve([])));
      if (!batch.length) break;
      // Only the folder itself is read, not the folders inside it: a recitation is one folder of files.
      for (const item of batch) if (item.isFile) await readEntry(item, into);
    }
  }
}

/**
 * What was dropped on the page: a folder Raqim may write into, where the
 * browser gives one and `write` asks for it; otherwise the files, to read.
 *
 * A drop's contents can only be read while the drop is being handled, so
 * everything is taken from it before the first pause.
 */
export async function fromDrop(data: DataTransfer, options: { write: boolean }): Promise<Loaded> {
  const items = [...data.items].filter((item) => item.kind === 'file');
  const files = [...data.files];
  const entries = items.map((item) => item.webkitGetAsEntry?.() ?? null);
  const only = items.length === 1 ? items[0] : undefined;
  const asHandle = canWriteFolders && only && 'getAsFileSystemHandle' in only ? only.getAsFileSystemHandle() : null;

  // One folder, on a browser that hands over the folder itself.
  const handle = await asHandle?.catch(() => null);
  if (handle instanceof FileSystemDirectoryHandle) {
    if (options.write && (await allowed(handle, true))) return openFolder(handle);
    return { folder: null, files: await listFolder(handle) };
  }

  if (entries.some((entry) => entry?.isDirectory)) {
    const found: File[] = [];
    for (const entry of entries) if (entry) await readEntry(entry, found);
    return fromFileList(found);
  }
  return fromFileList(files);
}

// --- writing ---------------------------------------------------------------

/** The names of everything in a folder: a new file never takes a name that is in use. */
export async function namesIn(folder: FileSystemDirectoryHandle): Promise<Set<string>> {
  const names = new Set<string>();
  for await (const name of folder.keys()) names.add(name);
  return names;
}

/** Writes a file, replacing what the handle held. The old content stays until the new is complete. */
export async function writeTo(handle: FileSystemFileHandle, content: Blob): Promise<void> {
  const writable = await handle.createWritable();
  try {
    await writable.write(content);
    await writable.close();
  } catch (error) {
    await writable.abort().catch(() => undefined);
    throw error;
  }
}

export async function createFile(folder: FileSystemDirectoryHandle, name: string, content: Blob): Promise<FileSystemFileHandle> {
  const handle = await folder.getFileHandle(name, { create: true });
  await writeTo(handle, content);
  return handle;
}

/** Renames a file inside its folder, and gives the handle of the renamed file. */
export async function renameIn(
  folder: FileSystemDirectoryHandle,
  handle: FileSystemFileHandle,
  newName: string,
): Promise<FileSystemFileHandle> {
  const movable: FileSystemFileHandle & { move?: (name: string) => Promise<void> } = handle;
  if (typeof movable.move === 'function') {
    try {
      await movable.move(newName);
      return handle;
    } catch {
      // Some systems refuse a move; the copy below does the same work.
    }
  }
  const oldName = handle.name;
  const renamed = await createFile(folder, newName, await handle.getFile());
  await folder.removeEntry(oldName);
  return renamed;
}

/** Hands a file to the person as a download. */
export function download(name: string, content: Blob): void {
  const url = URL.createObjectURL(content);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
