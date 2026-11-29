import { useRef, useState } from 'react';
import { COVER_SIZE, makeCover } from './cover';
import { useI18n } from './i18n';
import { keepCover, useSession } from './session';
import { Button } from './ui';

/** Chooses the cover the files carry. It stands in the Recitation step and in the Tags step: both show the same cover. */
export function CoverField() {
  const { t } = useI18n();
  const { session, dispatch } = useSession();
  const { cover } = session;
  const [failed, setFailed] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  return (
    <div className="field" data-span="all">
      <span className="field-label">{t.tags.cover}</span>
      <div className="cover-row">
        <Button onClick={() => input.current?.click()}>{t.tags.coverChoose}</Button>
        {cover && (
          <Button
            kind="quiet"
            onClick={() => {
              dispatch({ type: 'cover', cover: null });
              keepCover(null);
            }}
          >
            {t.tags.coverRemove}
          </Button>
        )}
        <input
          ref={input}
          type="file"
          hidden
          accept="image/jpeg,image/png,image/webp"
          onChange={(event) => {
            const image = event.target.files?.[0];
            event.target.value = '';
            if (!image) return;
            setFailed(false);
            makeCover(image).then(
              (made) => {
                dispatch({ type: 'cover', cover: made });
                keepCover(made);
              },
              () => setFailed(true),
            );
          }}
        />
      </div>
      <p className="hint">
        {failed
          ? t.tags.coverFailed
          : cover
            ? [
                t.tags.coverWritten(Math.round(cover.bytes.length / 1024)),
                cover.original.width !== cover.original.height
                  ? t.tags.coverCropped
                  : cover.original.width < COVER_SIZE
                    ? t.tags.coverSmall
                    : '',
              ]
                .filter(Boolean)
                .join(' ')
            : t.tags.coverHint}
      </p>
    </div>
  );
}
