import { FileAudio, FileCheck, Tags } from 'lucide-react';
import { useState } from 'react';
import { canWriteFolders } from '../files/access';
import { buildFileName, type FieldId, type FileNameParts, nameFields } from '../standard/file-name';
import { surahNumbers } from '../standard/registry';
import { useI18n } from './i18n';
import { askForFolderOnArrival } from './steps/FilesStep';
import { type DrawnField, FileName, Notice } from './ui';

/** The example of the standard's own file name page. */
function exampleParts(): FileNameParts | null {
  const first = surahNumbers[0];
  if (!first) return null;
  return {
    producerCode: 'SC',
    year: '1447',
    reciterCode: 'ibrahim-dosari',
    riwayah: 'hafs_an_asim',
    wajhs: ['tawassut_al_munfasil'],
    bitrateKbps: 128,
    effects: true,
    surahNumber: first,
    extension: '.mp3',
  };
}

export function Home() {
  const { t } = useI18n();
  const [pointed, setPointed] = useState<FieldId | null>(null);
  const parts = exampleParts();
  const fields: DrawnField[] = parts
    ? [...nameFields(parts), { id: 'extension' as const, text: parts.extension }].map((field) => ({
        ...field,
        state: field.id === pointed ? 'active' : 'known',
      }))
    : [];

  const tasks = [
    { href: '#/name', icon: Tags, ...t.home.tasks.name },
    { href: '#/copy', icon: FileAudio, ...t.home.tasks.copy },
    { href: '#/check', icon: FileCheck, ...t.home.tasks.check },
  ];

  return (
    <>
      <section className="hero">
        <h1 className="title">{t.home.title}</h1>
        <p className="lead">{t.home.lead}</p>
      </section>

      <figure className="hero-figure" aria-label={parts ? buildFileName(parts) : undefined}>
        <div className="hero-row">
          <span>{t.home.before}</span>
          <p className="fname" data-size="large" dir="ltr">
            <span>
              <code data-state="empty" style={{ fontFamily: 'var(--font-mono)' }}>
                001.mp3
              </code>
            </span>
          </p>
        </div>
        <div className="hero-row">
          <span>{t.home.after}</span>
          <FileName fields={fields} size="large" lay onPoint={setPointed} />
        </div>
        <figcaption className="hero-read" aria-live="polite">
          {pointed ? (
            <>
              <strong>{t.fields[pointed].label}</strong>
              <span>{t.fields[pointed].says}</span>
            </>
          ) : (
            <span>{t.home.pointHint}</span>
          )}
        </figcaption>
      </figure>

      <section className="grid gap-4" style={{ marginTop: '2.5rem' }}>
        <h2 className="heading">{t.home.choose}</h2>
        <div className="task-grid">
          {tasks.map((task) => (
            <a key={task.href} className="task" href={task.href} onClick={task.href === '#/check' ? undefined : askForFolderOnArrival}>
              <task.icon size={22} strokeWidth={1.5} aria-hidden />
              <strong>{task.title}</strong>
              <span>{task.body}</span>
            </a>
          ))}
        </div>
      </section>

      <section className="grid gap-3" style={{ marginTop: '2rem' }}>
        <p className="prose-line">{t.home.privacy}</p>
        <Notice>{canWriteFolders ? t.home.writesFolders : t.home.givesZip}</Notice>
      </section>
    </>
  );
}
