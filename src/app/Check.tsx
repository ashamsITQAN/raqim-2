import { ChevronLeft, ChevronRight } from 'lucide-react';
import { type DragEvent, useRef, useState } from 'react';
import type { AudioFacts } from '../audio/probe';
import { formatFromName, probeAudio } from '../audio/probe';
import { fromDrop, fromFileList, type Loaded } from '../files/access';
import { checkFileName, type NameCheck } from '../standard/file-name';
import { useI18n } from './i18n';
import { Button, drawChecked, FileName, Notice, Tag } from './ui';

interface Checked {
  check: NameCheck;
  /** What was measured from the file, when a file was given and not only its name. */
  facts: AudioFacts | null;
}

/** Where the file itself disagrees with its name: the standard counts that as an issue in the file. */
function disagreements(checked: Checked): { bitrate: [number, number] | null; format: [string, string] | null } {
  const { check, facts } = checked;
  if (!facts) return { bitrate: null, format: null };
  const named = check.parts.bitrateKbps;
  const namedFormat = formatFromName(check.name);
  return {
    bitrate: named !== undefined && facts.bitrateKbps !== null && named !== facts.bitrateKbps ? [named, facts.bitrateKbps] : null,
    format: facts.format !== 'other' && namedFormat !== 'other' && namedFormat !== facts.format ? [namedFormat, facts.format] : null,
  };
}

export function Check() {
  const { t, language } = useI18n();
  const [text, setText] = useState('');
  const [results, setResults] = useState<Checked[] | null>(null);
  const [over, setOver] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const Forward = language === 'ar' ? ChevronLeft : ChevronRight;

  const checkNames = () => {
    const names = text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    setResults(names.map((name) => ({ check: checkFileName(name), facts: null })));
  };
  const checkFiles = async (loaded: Loaded) => {
    setText(loaded.files.map((file) => file.name).join('\n'));
    setResults(
      await Promise.all(
        loaded.files.map(async (file) => ({ check: checkFileName(file.name), facts: await probeAudio(file.file, file.name) })),
      ),
    );
  };
  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    setOver(false);
    void fromDrop(event.dataTransfer, { write: false }).then(checkFiles);
  };
  const copy = (value: string, key: string) => {
    void navigator.clipboard.writeText(value).then(() => {
      setCopied(key);
      setTimeout(() => setCopied(null), 2000);
    });
  };

  const verdict = (checked: Checked): 'ok' | 'old' | 'wrong' => {
    const differs = disagreements(checked);
    if (checked.check.valid && !differs.bitrate && !differs.format) return 'ok';
    return checked.check.oldForm && !differs.bitrate && !differs.format ? 'old' : 'wrong';
  };
  const counts = { ok: 0, old: 0, wrong: 0 };
  for (const checked of results ?? []) counts[verdict(checked)]++;
  const corrected = (results ?? []).flatMap((checked) => (checked.check.corrected ? [checked.check.corrected] : []));

  return (
    <>
      <nav className="crumb" aria-label={t.nav.back}>
        <a href="#/">{t.nav.back}</a>
        <Forward size={14} aria-hidden />
        <span>{t.check.title}</span>
      </nav>

      <section className="step-body">
        <header className="step-head">
          <h1 className="heading">{t.check.title}</h1>
          <p className="prose-line">{t.check.intro}</p>
        </header>

        {/* biome-ignore lint/a11y/noStaticElementInteractions: a place to drop files on; the button beside it does the same from the keyboard */}
        <div
          className="grid gap-3"
          onDragOver={(event) => {
            event.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={onDrop}
        >
          <textarea
            className="input code"
            dir="ltr"
            spellCheck={false}
            aria-label={t.check.title}
            placeholder={t.check.placeholder}
            style={over ? { borderColor: 'var(--gold-line)', background: 'var(--gold-wash)' } : undefined}
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
          <div className="actions">
            <Button kind="primary" disabled={!text.trim()} onClick={checkNames}>
              {t.check.run}
            </Button>
            <Button onClick={() => input.current?.click()}>{t.check.chooseFiles}</Button>
            <span className="hint">{t.check.drop}</span>
            <input
              ref={input}
              type="file"
              multiple
              hidden
              onChange={(event) => {
                const list = [...(event.target.files ?? [])];
                event.target.value = '';
                void checkFiles(fromFileList(list));
              }}
            />
          </div>
        </div>

        {results && results.length > 0 && (
          <>
            <div className="summary-row" role="status">
              <Tag>{t.check.result(results.length)}</Tag>
              {counts.ok > 0 && <Tag level="ok">{t.check.follow(counts.ok)}</Tag>}
              {counts.old > 0 && <Tag level="warning">{t.check.oldForm(counts.old)}</Tag>}
              {counts.wrong > 0 && <Tag level="error">{t.check.wrong(counts.wrong)}</Tag>}
              {corrected.length > 0 && (
                <Button size="small" onClick={() => copy(corrected.join('\n'), 'all')}>
                  {copied === 'all' ? t.review.copied : t.check.copyAll}
                </Button>
              )}
            </div>
            {corrected.length > 0 && (
              <Notice>
                {t.check.toRename}{' '}
                <a className="link" href="#/name">
                  {t.flow.name}
                </a>
                .
              </Notice>
            )}

            <ol className="check-list">
              {results.map((checked, index) => {
                const { check } = checked;
                const result = verdict(checked);
                const differs = disagreements(checked);
                return (
                  // biome-ignore lint/suspicious/noArrayIndexKey: two lines may hold the same name, so the place in the list is part of the key
                  <li key={`${index}:${check.name}`} className="check-item" data-result={result}>
                    <FileName fields={drawChecked(check.fields)} size="small" label={check.name} />
                    {result === 'ok' && check.issues.length === 0 ? (
                      <span className="tags-row">
                        <Tag level="ok">{t.check.ok}</Tag>
                      </span>
                    ) : (
                      <ul className="check-issues">
                        {result === 'old' && (
                          <li>
                            <Tag level="warning">{t.check.isOldForm}</Tag>
                          </li>
                        )}
                        {check.issues.map((issue) => (
                          <li key={`${issue.code}:${issue.text}`}>
                            {issue.text && issue.field && <span className="code">{issue.text}</span>}
                            <span>{t.check.issues[issue.code]}</span>
                            {issue.fix && <span>{t.check.fix(issue.fix)}</span>}
                          </li>
                        ))}
                        {differs.bitrate && <li>{t.check.measuredBitrate(differs.bitrate[0], differs.bitrate[1])}</li>}
                        {differs.format && <li>{t.check.measuredFormat(differs.format[0], differs.format[1])}</li>}
                      </ul>
                    )}
                    {check.corrected && (
                      <div className="check-fixed">
                        <span>{t.check.corrected}</span>
                        <span className="code">{check.corrected}</span>
                        <Button size="small" onClick={() => copy(check.corrected ?? '', String(index))}>
                          {copied === String(index) ? t.review.copied : t.check.copy}
                        </Button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
          </>
        )}
      </section>
    </>
  );
}
