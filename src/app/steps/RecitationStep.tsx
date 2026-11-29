import { useMemo, useState } from 'react';
import type { FieldId } from '../../standard/file-name';
import { PRODUCER_CODE, type RecitationIssue, recitationIssues, STYLES, YEAR } from '../../standard/recitation';
import { suggestReciters } from '../../standard/reciter-detect';
import { findRiwayah, riwayahs, toggleWajh, wajhs } from '../../standard/registry';
import { CoverField } from '../CoverField';
import { useI18n } from '../i18n';
import { knownProducers } from '../producers';
import { ReciterPicker } from '../ReciterPicker';
import { useSession } from '../session';
import { Field, Notice, Switch, Toggle } from '../ui';

export function RecitationStep({ onPoint, showIssues }: { onPoint: (field: FieldId | null) => void; showIssues: boolean }) {
  const { t, language } = useI18n();
  const { session, dispatch } = useSession();
  const { recitation } = session;
  const set = (patch: Partial<typeof recitation>) => dispatch({ type: 'recitation', patch });
  const riwayah = findRiwayah(recitation.riwayah);
  const issues = recitationIssues(recitation);
  const has = (issue: RecitationIssue) => showIssues && issues.includes(issue);
  const [producers] = useState(knownProducers);
  const suggested = useMemo(
    () =>
      suggestReciters(
        [...session.items, ...session.removed].map((item) => item.name),
        session.folder?.name ?? null,
      ),
    [session.items, session.removed, session.folder],
  );

  return (
    <div className="grid gap-6">
      {session.named && !session.namedApplied && (
        <Notice tone="gold">
          {t.files.namedOffer}{' '}
          <button type="button" className="link" onClick={() => dispatch({ type: 'apply_named' })}>
            {t.files.useNames}
          </button>
        </Notice>
      )}

      <div className="form-grid">
        <ReciterPicker
          reciter={recitation.reciter}
          custom={recitation.reciterIsCustom}
          onChange={(reciter, custom) => set({ reciter, reciterIsCustom: custom })}
          onFocus={() => onPoint('reciter')}
          suggested={suggested}
        />

        <Field label={t.recitation.riwayah}>
          {({ id }) => (
            <select
              id={id}
              className="input"
              value={recitation.riwayah}
              onFocus={() => onPoint('riwayah')}
              onChange={(event) => set({ riwayah: event.target.value })}
            >
              {riwayahs.map((item) => (
                <option key={item.code} value={item.code}>
                  {language === 'ar' ? item.ar : item.en}
                </option>
              ))}
            </select>
          )}
        </Field>
        <div className="field">
          <span className="field-label">{t.recitation.riwayahForm}</span>
          <Toggle
            size="field"
            direction="ltr"
            label={t.recitation.riwayahForm}
            value={session.riwayahForm}
            onChange={(form) => {
              dispatch({ type: 'riwayah_form', form });
              onPoint('riwayah');
            }}
            options={[
              { value: 'short', label: <span className="code">{riwayah?.shortCode}</span> },
              { value: 'full', label: <span className="code">{riwayah?.fileCode}</span> },
            ]}
          />
        </div>

        <div className="field" data-span="all">
          <span className="field-label">{t.recitation.wajh}</span>
          <div className="choices">
            {wajhs.map((wajh) => (
              <button
                key={wajh.code}
                type="button"
                className="choice"
                aria-pressed={recitation.wajhs.includes(wajh.code)}
                onFocus={() => onPoint('wajh')}
                onClick={() => {
                  set({ wajhs: toggleWajh(recitation.wajhs, wajh.code) });
                  onPoint('wajh');
                }}
              >
                {language === 'ar' ? wajh.ar : wajh.en}
                <span className="code">{wajh.shortCode}</span>
              </button>
            ))}
          </div>
          <p className="hint">{t.recitation.wajhHint}</p>
        </div>

        <div className="field" data-span="all">
          <span className="field-label">{t.recitation.style}</span>
          <div className="choices">
            {STYLES.map((style) => (
              <button
                key={style}
                type="button"
                className="choice"
                aria-pressed={recitation.style === style}
                onClick={() => set({ style })}
                onFocus={() => onPoint(null)}
              >
                {t.recitation.styles[style]}
              </button>
            ))}
          </div>
          <p className="hint">{t.recitation.styleHint}</p>
        </div>

        {producers.length > 0 && (
          <div className="field" data-span="all">
            <span className="field-label">{t.recitation.producersKnown}</span>
            <div className="choices">
              {producers.map((producer) => (
                <button
                  key={producer.code}
                  type="button"
                  className="choice"
                  aria-pressed={recitation.producerCode === producer.code && recitation.producerName.trim() === producer.name}
                  onFocus={() => onPoint('producer')}
                  onClick={() => {
                    set({ producerCode: producer.code, producerName: producer.name });
                    onPoint('producer');
                  }}
                >
                  {producer.name}
                  <span className="code">{producer.code}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        <Field
          label={t.recitation.producerCode}
          hint={has('producer_code_invalid') ? t.recitation.issues.producer_code_invalid : t.recitation.producerCodeHint}
        >
          {({ id, describedBy }) => (
            <input
              id={id}
              className="input code"
              dir="ltr"
              maxLength={4}
              spellCheck={false}
              autoCapitalize="characters"
              aria-describedby={describedBy}
              aria-invalid={Boolean(recitation.producerCode) && !PRODUCER_CODE.test(recitation.producerCode)}
              value={recitation.producerCode}
              onFocus={() => onPoint('producer')}
              onChange={(event) => {
                const producerCode = event.target.value.toUpperCase().replace(/[^A-Z]/g, '');
                // A code used before brings its name, unless a name of the person's own is written.
                const name = recitation.producerName.trim();
                const free = !name || producers.some((producer) => producer.name === name);
                const kept = producers.find((producer) => producer.code === producerCode);
                set({ producerCode, ...(free && kept ? { producerName: kept.name } : {}) });
              }}
            />
          )}
        </Field>
        <Field label={t.recitation.year} hint={t.recitation.yearHint}>
          {({ id, describedBy }) => (
            <input
              id={id}
              className="input code"
              dir="ltr"
              inputMode="numeric"
              maxLength={4}
              aria-describedby={describedBy}
              aria-invalid={Boolean(recitation.year) && !YEAR.test(recitation.year)}
              value={recitation.year}
              onFocus={() => onPoint('producer')}
              onChange={(event) => set({ year: event.target.value.replace(/\D/g, '') })}
            />
          )}
        </Field>
        <Field label={t.recitation.producerName} hint={t.recitation.producerNameHint}>
          {({ id, describedBy }) => (
            <input
              id={id}
              className="input"
              aria-describedby={describedBy}
              value={recitation.producerName}
              onFocus={() => onPoint(null)}
              onChange={(event) => set({ producerName: event.target.value })}
            />
          )}
        </Field>

        {session.writeTags && <CoverField />}

        <div className="field" data-span="all">
          <Switch
            checked={recitation.effects}
            onChange={(effects) => {
              set({ effects });
              onPoint('effects');
            }}
            hint={t.recitation.effectsHint}
          >
            {t.recitation.effects}
          </Switch>
        </div>
      </div>
    </div>
  );
}
