import { FolderOpen } from 'lucide-react';
import { type DragEvent, useEffect, useRef, useState } from 'react';
import { canWriteFolders, fromDrop, fromFileList, type Loaded, lastFolder, pickFolder, reopenFolder } from '../../files/access';
import { surahField } from '../../standard/file-name';
import { FileTable } from '../FileTable';
import { useI18n } from '../i18n';
import { planNames, summarize } from '../plan';
import { readItems, useSession } from '../session';
import { Button, Notice, Tag } from '../ui';

type Problem = 'none' | 'empty' | 'refused';

// The start page's choice is also the choice to give a folder: the press that brought the person here opens the picker.
let askOnArrival = false;
export function askForFolderOnArrival(): void {
  askOnArrival = true;
}

/** A hook for getting files into the session, from a picker or a drop. */
export function useFileIntake() {
  const { dispatch } = useSession();
  const [problem, setProblem] = useState<Problem>('none');

  const take = async (load: () => Promise<Loaded | null>) => {
    setProblem('none');
    try {
      const loaded = await load();
      if (!loaded) return;
      if (!loaded.files.length) {
        setProblem('empty');
        return;
      }
      dispatch({ type: 'reading', count: loaded.files.length });
      dispatch({ type: 'loaded', folder: loaded.folder, items: await readItems(loaded) });
    } catch {
      dispatch({ type: 'clear_files' });
      setProblem('refused');
    }
  };
  return { take, problem };
}

export function FilesStep({ task }: { task: 'name' | 'copy' }) {
  const { t } = useI18n();
  const { session, dispatch } = useSession();
  const { take, problem } = useFileIntake();
  const [over, setOver] = useState(false);
  const [last, setLast] = useState<FileSystemDirectoryHandle | null>(null);
  const filesInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void lastFolder().then(setLast);
  }, []);

  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    setOver(false);
    void take(() => fromDrop(event.dataTransfer, { write: true }));
  };
  const chooseFolder = () => {
    if (canWriteFolders) void take(pickFolder);
    else folderInput.current?.click();
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: runs once, on arriving from the start page
  useEffect(() => {
    if (!askOnArrival) return;
    askOnArrival = false;
    // A browser that no longer counts the press as the person's refuses, and the buttons below are still there.
    if (!session.items.length && session.reading === null && canWriteFolders) void take(pickFolder);
  }, []);

  const inputs = (
    <>
      <input
        ref={filesInput}
        type="file"
        multiple
        hidden
        accept="audio/*,.mp3,.m4a,.wav,.flac,.opus,.ogg,.aac"
        onChange={(event) => {
          const list = [...(event.target.files ?? [])];
          event.target.value = '';
          void take(async () => fromFileList(list));
        }}
      />
      {/* Firefox and Safari give a folder's files to read, through this attribute. */}
      <input
        ref={(input) => {
          folderInput.current = input;
          input?.setAttribute('webkitdirectory', '');
        }}
        type="file"
        multiple
        hidden
        onChange={(event) => {
          const list = [...(event.target.files ?? [])];
          event.target.value = '';
          void take(async () => fromFileList(list));
        }}
      />
    </>
  );

  if (session.reading !== null) {
    return (
      <div className="dropzone" role="status">
        <p>{t.files.reading(session.reading)}</p>
      </div>
    );
  }

  if (!session.items.length) {
    return (
      <>
        {/* biome-ignore lint/a11y/noStaticElementInteractions: a place to drop a folder on; the buttons inside do the same from the keyboard */}
        <div
          className="dropzone"
          data-over={over}
          onDragOver={(event) => {
            event.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={onDrop}
        >
          <FolderOpen size={28} strokeWidth={1.4} aria-hidden style={{ color: 'var(--gold)' }} />
          <div className="dropzone-actions">
            <Button kind="primary" onClick={chooseFolder}>
              {t.files.chooseFolder}
            </Button>
            <Button onClick={() => filesInput.current?.click()}>{t.files.chooseFiles}</Button>
            {last && <Button onClick={() => void take(() => reopenFolder(last))}>{t.files.reopen(last.name)}</Button>}
          </div>
          <p className="hint">{over ? t.files.dropNow : t.files.drop}</p>
          {inputs}
        </div>
        {problem === 'empty' && <Notice tone="stop">{t.files.none}</Notice>}
        {problem === 'refused' && <Notice tone="stop">{t.files.refused}</Notice>}
        <Notice>{canWriteFolders ? t.home.writesFolders : t.home.givesZip}</Notice>
      </>
    );
  }

  // In this step the table shows what was read from the files; the names come later.
  const rows = planNames(session.items, session.recitation, session.riwayahForm);
  const summary = summarize(rows);
  const total = session.items.length + session.removed.length;
  const missingSurahs = rows.filter((row) => !row.item.surah).length;

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: other files can be dropped on the list; "Choose other files" does the same from the keyboard
    <div className="grid gap-4" onDragOver={(event) => event.preventDefault()} onDrop={onDrop}>
      <div className="summary-row">
        {session.folder && <Tag>{t.files.inFolder(session.folder.name)}</Tag>}
        <Tag>{session.removed.length ? t.files.shown(session.items.length, total) : t.files.count(summary.files)}</Tag>
        {summary.missing.length === 0 ? (
          <Tag level="ok">{t.files.whole}</Tag>
        ) : (
          <Tag level="info" title={summary.missing.map(surahField).join(', ')}>
            {t.files.missing(
              summary.missing.length,
              // A recitation short of a few surahs names them; a folder of a few files has too many to name.
              summary.missing.length <= 12 ? summary.missing.map(surahField).join(', ') : '',
            )}
          </Tag>
        )}
        {missingSurahs > 0 && <Tag level="error">{t.files.blocked(missingSurahs)}</Tag>}
        <Button size="small" onClick={() => dispatch({ type: 'clear_files' })}>
          {t.files.change}
        </Button>
      </div>
      {session.named && session.namedApplied && (
        <Notice tone="gold">{session.named.oldForm ? t.files.fromOldNames : t.files.fromNames}</Notice>
      )}
      {task === 'name' && canWriteFolders && !session.folder && <Notice>{t.files.filesOnly}</Notice>}
      <FileTable rows={rows} mode="files" />
      {inputs}
    </div>
  );
}
