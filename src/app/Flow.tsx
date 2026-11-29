import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { FieldId } from '../standard/file-name';
import { nameFields } from '../standard/file-name';
import { recitationIssues } from '../standard/recitation';
import { suggestReciters } from '../standard/reciter-detect';
import { surahNumbers } from '../standard/registry';
import { useI18n } from './i18n';
import { NOTE_LEVEL, planNames } from './plan';
import { rememberProducer } from './producers';
import { useSession } from './session';
import { CopiesStep } from './steps/CopiesStep';
import { FilesStep } from './steps/FilesStep';
import { RecitationStep } from './steps/RecitationStep';
import { ReviewStep } from './steps/ReviewStep';
import { TagsStep } from './steps/TagsStep';
import { Button, type DrawnField, FileName, Notice } from './ui';
import { useWork } from './useWork';

type StepId = 'files' | 'recitation' | 'tags' | 'review' | 'copies';

/** The name of surah 1 as it stands, with a placeholder for each field not described yet. */
function useExampleName(task: 'name' | 'copy', pointed: FieldId | null): DrawnField[] {
  const { t } = useI18n();
  const { session } = useSession();
  const { recitation, items, copy } = session;
  const first = surahNumbers[0];
  if (!first) return [];

  // When naming, the bitrate and the extension are the file's own: those of the first file stand in the example.
  const sample = items.find((item) => item.surah === first) ?? items[0];
  const bitrate = task === 'copy' ? copy.kbps : (sample?.facts.bitrateKbps ?? null);
  const extension = task === 'copy' ? `.${copy.format}` : (/\.[A-Za-z0-9]+$/.exec(sample?.name ?? '')?.[0].toLowerCase() ?? '.mp3');

  const fields = nameFields(
    {
      producerCode: recitation.producerCode,
      year: recitation.year,
      reciterCode: recitation.reciter?.code ?? '',
      riwayah: recitation.riwayah,
      wajhs: recitation.wajhs,
      bitrateKbps: bitrate ?? 0,
      effects: recitation.effects,
      surahNumber: first,
      extension,
    },
    session.riwayahForm,
  );
  const missing: Partial<Record<FieldId, boolean>> = {
    producer: !recitation.producerCode,
    reciter: !recitation.reciter?.code,
    bitrate: bitrate === null,
  };
  return [...fields, { id: 'extension' as const, text: extension }].map((field) => ({
    ...field,
    text: missing[field.id] ? t.fields[field.id].label : field.text,
    state: missing[field.id] ? 'empty' : field.id === pointed ? 'active' : 'known',
  }));
}

export function Flow({ task }: { task: 'name' | 'copy' }) {
  const { t, language } = useI18n();
  const { session } = useSession();
  const work = useWork();
  const steps: StepId[] = ['files', 'recitation', 'tags', task === 'name' ? 'review' : 'copies'];
  const [at, setAt] = useState(0);
  const [pointed, setPointed] = useState<FieldId | null>(null);
  const [tried, setTried] = useState(false);
  const step = steps[at] ?? 'files';
  const example = useExampleName(task, step === 'recitation' ? pointed : null);

  // What stops the person from going on from each step.
  const usable = session.items.some((item) => item.surah);
  const issues = recitationIssues(session.recitation);
  const firstIssue = issues[0];
  const blocks: Record<StepId, string | null> = {
    files: !session.items.length ? t.files.need : !usable ? t.files.needUsable : null,
    recitation: firstIssue ? t.recitation.issues[firstIssue] : null,
    tags: session.writeTags && !session.recitation.producerName.trim() ? t.tags.publisherMissing : null,
    review: null,
    copies: null,
  };
  // Files that were all read cleanly need nothing from the person, so a recitation still to describe is shown at once.
  const [cameStraight, setCameStraight] = useState(false);
  const hadFiles = useRef(session.items.length > 0);
  const clean =
    session.items.length > 0 &&
    planNames(session.items, session.recitation, session.riwayahForm).every((row) =>
      row.notes.every((note) => NOTE_LEVEL[note.kind] === 'info'),
    );
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when files arrive, not when the description changes
  useEffect(() => {
    const has = session.items.length > 0;
    if (has && !hadFiles.current && at === 0 && clean && firstIssue) {
      setAt(1);
      setCameStraight(true);
    }
    if (!has) setCameStraight(false);
    hadFiles.current = has;
  }, [session.items.length]);

  const reachable = (index: number) => steps.slice(0, index).every((id) => !blocks[id]);
  const blocked = blocks[step];

  // Going back to an earlier step starts the last step's work afresh.
  const { reset, running } = work;
  useEffect(() => {
    if (at < steps.length - 1 && !running) reset();
  }, [at, steps.length, reset, running]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the step changes, without reading it
  useEffect(() => {
    setTried(false);
    setPointed(null);
    window.scrollTo({ top: 0 });
  }, [at]);

  const titles: Record<StepId, { title: string; intro: string }> = {
    files: { title: t.files.title, intro: task === 'name' ? t.files.introName : t.files.introCopy },
    recitation: { title: t.recitation.title, intro: t.recitation.intro },
    tags: { title: t.tags.title, intro: t.tags.intro },
    review: { title: t.review.title, intro: t.review.intro },
    copies: { title: t.copies.title, intro: t.copies.intro },
  };
  const Forward = language === 'ar' ? ChevronLeft : ChevronRight;
  const Backward = language === 'ar' ? ChevronRight : ChevronLeft;
  const nextStep = steps[at + 1];
  const lastStep = steps[steps.length - 1] ?? 'review';
  // With the files in and the recitation already described, the steps between have nothing left to ask.
  // Not when the files' names point at another reciter than the one kept from last time: that needs a look.
  const pointedAt = suggestReciters(
    session.items.map((item) => item.name),
    session.folder?.name ?? null,
  );
  const sameReciter = !pointedAt.length || pointedAt.some((reciter) => reciter.code === session.recitation.reciter?.code);
  const canSkip = at < steps.length - 2 && !blocked && (step !== 'files' || sameReciter) && reachable(steps.length - 1);
  const go = (index: number) => {
    rememberProducer(session.recitation.producerCode, session.recitation.producerName);
    setAt(index);
  };

  return (
    <>
      <nav className="crumb" aria-label={t.nav.back}>
        <a href="#/">{t.nav.back}</a>
        <Forward size={14} aria-hidden />
        <span>{task === 'name' ? t.flow.name : t.flow.copy}</span>
      </nav>

      <ol className="steps">
        {steps.map((id, index) => {
          const state = index === at ? 'current' : index < at ? 'done' : 'todo';
          return (
            <li key={id}>
              <button
                type="button"
                className="step"
                data-state={state}
                aria-current={index === at ? 'step' : undefined}
                disabled={work.running || !reachable(index)}
                onClick={() => go(index)}
              >
                <b>{(index + 1).toLocaleString(language === 'ar' ? 'ar-u-nu-arab' : 'en')}</b>
                {t.flow.steps[id]}
              </button>
            </li>
          );
        })}
      </ol>

      <div className="namebar">
        <span>{task === 'name' ? t.flow.exampleName : t.flow.exampleCopy}</span>
        <FileName fields={example} />
      </div>

      <section className="step-body" aria-labelledby="step-title">
        <header className="step-head">
          <h1 className="heading" id="step-title">
            {titles[step].title}
          </h1>
          <p className="prose-line">{titles[step].intro}</p>
        </header>

        {step === 'files' && <FilesStep task={task} />}
        {step === 'recitation' && cameStraight && (
          <Notice>
            {t.files.readClean(session.items.length)}{' '}
            <button type="button" className="link" onClick={() => setAt(0)}>
              {t.files.see}
            </button>
          </Notice>
        )}
        {step === 'recitation' && <RecitationStep onPoint={setPointed} showIssues={tried} />}
        {step === 'tags' && <TagsStep task={task} />}
        {step === 'review' && <ReviewStep work={work} />}
        {step === 'copies' && <CopiesStep work={work} />}
      </section>

      <div className="step-nav" data-blocked={tried && Boolean(blocked)}>
        <p className="hint" role={tried && blocked ? 'alert' : undefined}>
          {tried && blocked ? blocked : canSkip && step === 'files' ? t.flow.described : null}
        </p>
        {at > 0 && (
          <Button disabled={work.running} onClick={() => setAt(at - 1)}>
            <Backward size={16} aria-hidden />
            {t.flow.back}
          </Button>
        )}
        {canSkip && <Button onClick={() => go(steps.length - 1)}>{t.flow.skipTo(t.flow.steps[lastStep])}</Button>}
        {nextStep && (
          <Button
            kind="primary"
            onClick={() => {
              if (blocked) setTried(true);
              else go(at + 1);
            }}
          >
            {t.flow.next}: {t.flow.steps[nextStep]}
            <Forward size={16} aria-hidden />
          </Button>
        )}
      </div>
    </>
  );
}
