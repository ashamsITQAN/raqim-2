import { X } from 'lucide-react';
import { type KeyboardEvent, useEffect, useId, useMemo, useRef, useState } from 'react';
import { toReciterCode } from '../standard/recitation';
import { type Reciter, searchReciters } from '../standard/registry';
import { useI18n } from './i18n';
import { Button, Field } from './ui';

const SPECS_ISSUES = 'https://github.com/marqoom-specs/specs/issues/new';

interface Props {
  reciter: Reciter | null;
  custom: boolean;
  onChange: (reciter: Reciter | null, custom: boolean) => void;
  onFocus?: () => void;
  /** Reciters the names of the files point at, offered above the search. */
  suggested?: readonly Reciter[];
}

/** Chooses the reciter from the registry by any of the reciter's names, or writes in one the registry lacks. */
export function ReciterPicker({ reciter, custom, onChange, onFocus, suggested = [] }: Props) {
  const { t, language } = useI18n();
  const labelId = useId();

  if (custom) {
    const value = reciter ?? { code: '', ar: '', en: null };
    const set = (patch: Partial<Reciter>) => onChange({ ...value, ...patch }, true);
    const proposal = `${SPECS_ISSUES}?title=${encodeURIComponent(`Add a reciter: ${value.en ?? value.ar}`)}&body=${encodeURIComponent(
      `Reciter registry (https://marqoom-specs.com/docs/audio/registries#reciters)\n\nCode: ${value.code}\nArabic name: ${value.ar}\nEnglish name: ${value.en ?? ''}\n`,
    )}`;
    return (
      // biome-ignore lint/a11y/noStaticElementInteractions: only notes that one of its fields took the focus
      <div className="form-grid" data-span="all" onFocus={onFocus}>
        <Field label={t.recitation.reciterArabic}>
          {({ id }) => (
            <input id={id} className="input" dir="rtl" lang="ar" value={value.ar} onChange={(event) => set({ ar: event.target.value })} />
          )}
        </Field>
        <Field label={t.recitation.reciterEnglish}>
          {({ id }) => (
            <input
              id={id}
              className="input"
              dir="ltr"
              lang="en"
              value={value.en ?? ''}
              onChange={(event) => {
                const english = event.target.value;
                // The code follows the English name until the person writes a code of their own.
                const follows = value.code === toReciterCode(value.en ?? '');
                set({ en: english || null, ...(follows ? { code: toReciterCode(english) } : {}) });
              }}
            />
          )}
        </Field>
        <Field label={t.recitation.reciterCode} hint={t.recitation.reciterCodeHint}>
          {({ id, describedBy }) => (
            <input
              id={id}
              className="input code"
              dir="ltr"
              spellCheck={false}
              aria-describedby={describedBy}
              value={value.code}
              onChange={(event) => set({ code: event.target.value.toLowerCase().replace(/[^a-z-]/g, '') })}
            />
          )}
        </Field>
        <div className="field" data-span="all">
          <div className="actions">
            <Button size="small" onClick={() => onChange(null, false)}>
              {t.recitation.reciterFromRegistry}
            </Button>
            <a className="link hint" href={proposal} target="_blank" rel="noreferrer">
              {t.recitation.reciterPropose}
            </a>
          </div>
          <p className="hint">{t.recitation.reciterProposeHint}</p>
        </div>
      </div>
    );
  }

  if (reciter) {
    const others = suggested.some((item) => item.code === reciter.code) ? [] : suggested;
    return (
      <div className="field" data-span="all">
        <span className="field-label" id={labelId}>
          {t.recitation.reciter}
        </span>
        {/* biome-ignore lint/a11y/useSemanticElements: one line naming the chosen reciter, not a set of fields */}
        <div className="chosen" role="group" aria-labelledby={labelId}>
          <div>
            <strong lang={language === 'ar' ? 'ar' : 'en'}>{language === 'ar' ? reciter.ar : (reciter.en ?? reciter.ar)}</strong>
            <small lang={language === 'ar' ? 'en' : 'ar'}>{language === 'ar' ? reciter.en : reciter.ar}</small>
            <span className="code">{reciter.code}</span>
          </div>
          <Button kind="quiet" size="small" aria-label={t.recitation.reciterSearch} onClick={() => onChange(null, false)}>
            <X size={16} aria-hidden />
          </Button>
        </div>
        {others.length > 0 && (
          <div className="suggested" data-after>
            <span className="hint">{t.recitation.reciterOther}</span>
            <div className="choices">
              {others.map((other) => (
                <button key={other.code} type="button" className="choice" onClick={() => onChange(other, false)}>
                  {language === 'ar' ? other.ar : (other.en ?? other.ar)}
                  <span className="code">{other.code}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <Search onChoose={(chosen) => onChange(chosen, false)} onCustom={() => onChange(null, true)} onFocus={onFocus} suggested={suggested} />
  );
}

function Search({
  onChoose,
  onCustom,
  onFocus,
  suggested,
}: {
  onChoose: (reciter: Reciter) => void;
  onCustom: () => void;
  onFocus: (() => void) | undefined;
  suggested: readonly Reciter[];
}) {
  const { t, language } = useI18n();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const listId = useId();
  const listRef = useRef<HTMLDivElement>(null);
  const found = useMemo(() => searchReciters(query, 40), [query]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when another reciter becomes the active one
  useEffect(() => {
    listRef.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const onKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setOpen(true);
      setActive((current) => (found.length ? (current + (event.key === 'ArrowDown' ? 1 : found.length - 1)) % found.length : 0));
    } else if (event.key === 'Enter' && open) {
      const chosen = found[active];
      if (chosen) {
        event.preventDefault();
        onChoose(chosen);
      }
    } else if (event.key === 'Escape') {
      setOpen(false);
    }
  };

  return (
    <Field label={t.recitation.reciter} span="all">
      {({ id }) => (
        <>
          {suggested.length > 0 && (
            <div className="suggested">
              <span className="hint">{t.recitation.reciterSuggested}</span>
              <div className="choices">
                {suggested.map((reciter) => (
                  <button key={reciter.code} type="button" className="choice" onClick={() => onChoose(reciter)}>
                    {language === 'ar' ? reciter.ar : (reciter.en ?? reciter.ar)}
                    <span className="code">{reciter.code}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="combo">
            <input
              id={id}
              className="input"
              role="combobox"
              aria-expanded={open}
              aria-controls={listId}
              aria-autocomplete="list"
              aria-activedescendant={open && found[active] ? `${listId}-${found[active].code}` : undefined}
              autoComplete="off"
              placeholder={t.recitation.reciterSearch}
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setActive(0);
                setOpen(true);
              }}
              onFocus={() => {
                setOpen(true);
                onFocus?.();
              }}
              onBlur={() => setOpen(false)}
              onKeyDown={onKey}
            />
            {open && (
              // The list follows the ARIA combobox pattern: the focus stays in the field, and the field names the active option.
              <div className="combo-list" id={listId} role="listbox" ref={listRef}>
                {found.map((reciter, index) => (
                  <div
                    key={reciter.code}
                    id={`${listId}-${reciter.code}`}
                    role="option"
                    tabIndex={-1}
                    aria-selected={index === active}
                    className="combo-item"
                    data-active={index === active}
                    // The pointer chooses before the input loses its focus and closes the list.
                    onPointerDown={(event) => {
                      event.preventDefault();
                      onChoose(reciter);
                    }}
                    onPointerEnter={() => setActive(index)}
                  >
                    <span>{language === 'ar' ? reciter.ar : (reciter.en ?? reciter.ar)}</span>
                    <span className="code">{reciter.code}</span>
                    <small>{language === 'ar' ? reciter.en : reciter.ar}</small>
                  </div>
                ))}
                {!found.length && <div className="combo-empty">{t.recitation.reciterNone}</div>}
              </div>
            )}
          </div>
          <p className="hint">
            <button type="button" className="link" onClick={onCustom}>
              {t.recitation.reciterMissing}
            </button>
          </p>
        </>
      )}
    </Field>
  );
}
