import { X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { automaticWorkers } from '../../convert/pool';
import { canWriteFolders, download, namesIn } from '../../files/access';
import { dataFileName } from '../../standard/data-file';
import { recitationTags } from '../../standard/tags';
import { FileTable } from '../FileTable';
import { useI18n } from '../i18n';
import { copiesFolder, planCopies } from '../plan';
import { BITRATES, useSession } from '../session';
import { Button, Field, NameText, Notice, Toggle } from '../ui';
import type { Work } from '../useWork';
import { makeCopies, type Output, outputsOf, workable, zipOf } from '../work';
import { DataFileButton, Progress } from './ReviewStep';

/** A size as a person reads it. */
function sizeText(bytes: number, t: ReturnType<typeof useI18n>['t']): string {
  return bytes >= 1048576 ? t.copies.megabytes((bytes / 1048576).toFixed(1)) : t.copies.kilobytes(Math.max(1, Math.round(bytes / 1024)));
}

export function CopiesStep({ work }: { work: Work }) {
  const { t, language } = useI18n();
  const { session, dispatch } = useSession();
  const { recitation, riwayahForm, items, folder, copy } = session;
  const [existing, setExisting] = useState<ReadonlySet<string> | null>(null);
  const [savedIn, setSavedIn] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [playing, setPlaying] = useState<{ output: Output; url: string } | null>(null);

  useEffect(
    () => () => {
      if (playing) URL.revokeObjectURL(playing.url);
    },
    [playing],
  );

  const target = useMemo(
    () => ({ format: copy.format, kbps: copy.kbps, mp3Quality: copy.mp3Quality }),
    [copy.format, copy.kbps, copy.mp3Quality],
  );
  const folderName = copiesFolder(target, recitation.effects);
  const set = (patch: Partial<typeof copy>) => dispatch({ type: 'copy', patch });
  const finished = !work.running && work.results.size > 0;

  // The copies already in the folder are left alone, so work that was stopped can be taken up again.
  useEffect(() => {
    let current = true;
    setExisting(null);
    if (!folder || work.running) return;
    folder.handle
      .getDirectoryHandle(folderName)
      .then(namesIn, () => new Set<string>())
      .then((names) => {
        if (current) setExisting(names);
      });
    return () => {
      current = false;
    };
  }, [folder, folderName, work.running]);

  // Another format or bitrate is other work: what the last run made is no longer what the table is about.
  const { reset } = work;
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the target changes, without reading it
  useEffect(() => {
    reset();
    setSavedIn(null);
    setPlaying(null);
  }, [target, reset]);

  const rows = useMemo(
    () => planCopies(items, recitation, riwayahForm, target, existing),
    [items, recitation, riwayahForm, target, existing],
  );
  const todo = workable(rows).filter((row) => !row.notes.some((note) => note.kind === 'copy_exists'));
  const tags = session.writeTags ? recitationTags(recitation, session.tagOverrides, session.cover) : null;
  const cores = navigator.hardwareConcurrency || 2;
  const outputs = outputsOf(work.results);

  const start = async () => {
    setFailure(null);
    let into: FileSystemDirectoryHandle | null = null;
    let root: string | null = null;
    try {
      if (folder) {
        into = await folder.handle.getDirectoryHandle(folderName, { create: true });
        root = folder.name;
      } else if (canWriteFolders) {
        const chosen = await window.showDirectoryPicker({ id: 'raqim-copies', mode: 'readwrite' });
        into = await chosen.getDirectoryHandle(folderName, { create: true });
        root = chosen.name;
      }
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError'))
        setFailure(error instanceof Error ? error.message : String(error));
      return;
    }
    setSavedIn(root);
    await work.start(copy.atOnce, (context) => makeCopies({ rows, target, tags, into }, context));
  };

  const leftOut = rows.filter((row) => row.blocked).length;
  const count = (kind: string) => [...work.results.values()].filter((result) => result.outcome.kind === kind).length;
  const seconds = work.startedAt && work.finishedAt ? Math.round((work.finishedAt - work.startedAt) / 1000) : null;
  const elapsed =
    seconds === null
      ? ''
      : seconds < 90
        ? t.copies.summary.seconds(Math.max(1, seconds))
        : t.copies.summary.minutes((seconds / 60).toFixed(1));

  return (
    <div className="grid gap-6">
      <div className="form-grid">
        <div className="field">
          <span className="field-label">{t.copies.format}</span>
          <Toggle
            size="field"
            direction="ltr"
            label={t.copies.format}
            value={copy.format}
            onChange={(format) => set({ format })}
            options={[
              { value: 'm4a', label: t.copies.formats.m4a.name },
              { value: 'mp3', label: t.copies.formats.mp3.name },
            ]}
          />
          <p className="hint">{t.copies.formats[copy.format].says}</p>
        </div>
        <Field label={t.copies.bitrate}>
          {({ id }) => (
            <select
              id={id}
              className="input code"
              disabled={work.running}
              value={copy.kbps}
              onChange={(event) => set({ kbps: Number(event.target.value) })}
            >
              {BITRATES.map((kbps) => (
                <option key={kbps} value={kbps}>
                  {t.table.kbps(kbps)}
                </option>
              ))}
            </select>
          )}
        </Field>
        {copy.format === 'mp3' && (
          <Field label={t.copies.quality} hint={t.copies.qualityHint}>
            {({ id, describedBy }) => (
              <select
                id={id}
                className="input"
                aria-describedby={describedBy}
                disabled={work.running}
                value={copy.mp3Quality}
                onChange={(event) => set({ mp3Quality: event.target.value === '2' ? 2 : 0 })}
              >
                <option value={0}>{t.copies.qualities.careful}</option>
                <option value={2}>{t.copies.qualities.standard}</option>
              </select>
            )}
          </Field>
        )}
        <Field label={t.copies.atOnce} hint={t.copies.cores(cores)}>
          {({ id, describedBy }) => (
            <select
              id={id}
              className="input"
              aria-describedby={describedBy}
              disabled={work.running}
              value={copy.atOnce}
              onChange={(event) => set({ atOnce: event.target.value === 'auto' ? 'auto' : Number(event.target.value) })}
            >
              <option value="auto">{t.copies.automatic(automaticWorkers())}</option>
              {[1, 2, 3, 4, 5, 6, 7, 8].map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>

      {playing && (
        <div className="playbar">
          <NameText name={playing.output.fileName} />
          <span className="hint code">{sizeText(playing.output.sizeBytes, t)}</span>
          <Button kind="quiet" size="small" aria-label={t.copies.stopPlaying} onClick={() => setPlaying(null)}>
            <X size={16} aria-hidden />
          </Button>
          <audio controls autoPlay src={playing.url} aria-label={playing.output.fileName}>
            <track kind="captions" />
          </audio>
        </div>
      )}

      <FileTable
        rows={rows}
        mode="copies"
        results={work.results}
        locked={work.running}
        onPlay={(output) => setPlaying({ output, url: URL.createObjectURL(output.blob) })}
        playing={playing?.output.fileName ?? null}
      />

      {work.running ? (
        <Progress work={work} total={todo.length} />
      ) : (
        <div className="grid gap-4">
          {finished && (
            <Notice tone={count('failed') ? 'stop' : 'done'}>
              {work.stopped ? t.copies.summary.stopped(elapsed) : t.copies.summary.finished(elapsed)}{' '}
              {[
                t.copies.summary.made(count('copied')),
                count('copied_as_is') ? t.copies.summary.copiedAsIs(count('copied_as_is')) : '',
                count('exists') ? t.copies.summary.exists(count('exists')) : '',
                leftOut ? t.copies.summary.unfit(leftOut) : '',
                count('failed') ? t.copies.summary.failed(count('failed')) : '',
              ]
                .filter(Boolean)
                .join(language === 'ar' ? '، ' : ', ')}
              . {savedIn && t.copies.savedIn(savedIn, folderName)}
            </Notice>
          )}
          {failure && <Notice tone="stop">{t.errors.unexpected(failure)}</Notice>}

          {todo.length > 0 ? (
            <>
              <p className="prose-line">
                {folder ? t.copies.into(folderName, folder.name) : canWriteFolders ? t.copies.intoChosen(folderName) : t.copies.intoZip}
              </p>
              <div className="actions">
                <Button kind="primary" onClick={() => void start()}>
                  {t.copies.start(todo.length)}
                </Button>
              </div>
            </>
          ) : (
            !finished && <p className="prose-line">{t.copies.startNone}</p>
          )}
          <div className="takeaways">
            {finished && !savedIn && outputs.length > 0 && (
              <div className="takeaway">
                <Button onClick={() => download(dataFileName(recitation).replace(/\.json$/, `_${folderName}.zip`), zipOf(outputs))}>
                  {t.copies.zip}
                </Button>
                <p className="hint">{t.copies.intoZip}</p>
              </div>
            )}
            <DataFileButton work={work} />
          </div>
          <p className="hint" style={{ maxWidth: '72ch' }}>
            {t.copies.timing}
          </p>
        </div>
      )}
    </div>
  );
}
