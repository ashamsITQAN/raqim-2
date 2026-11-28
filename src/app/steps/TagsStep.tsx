import { ImageIcon } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { surahNumbers } from '../../standard/registry';
import { albumOf, artistOf, DEFAULT_GENRE, fileTags, recitationTags, type TagOverrides } from '../../standard/tags';
import { COVER_SIZE, makeCover } from '../cover';
import { useI18n } from '../i18n';
import { keepCover, useSession } from '../session';
import { Button, Field, Notice, Switch } from '../ui';

/** A blob address for the cover, made when the cover changes and let go when it is replaced. */
export function useCoverUrl(bytes: Uint8Array<ArrayBuffer> | undefined): string | null {
  const url = useMemo(() => (bytes ? URL.createObjectURL(new Blob([bytes], { type: 'image/jpeg' })) : null), [bytes]);
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );
  return url;
}

export function TagsStep({ task }: { task: 'name' | 'copy' }) {
  const { t } = useI18n();
  const { session, dispatch } = useSession();
  const { recitation, tagOverrides, cover, writeTags } = session;
  const [coverFailed, setCoverFailed] = useState(false);
  const coverInput = useRef<HTMLInputElement>(null);
  const coverUrl = useCoverUrl(cover?.bytes);

  const first = surahNumbers[0];
  const tags = first ? fileTags(recitationTags(recitation, tagOverrides, cover), first) : null;
  const set = (patch: Partial<TagOverrides>) => dispatch({ type: 'tags', patch });

  const text = (
    key: keyof TagOverrides,
    label: string,
    placeholder: string,
    options: { hint?: string; direction?: 'ltr' | 'rtl'; wide?: boolean } = {},
  ) => (
    <Field label={label} hint={options.hint} span={options.wide ? 'two' : undefined}>
      {({ id, describedBy }) => (
        <input
          id={id}
          className="input"
          dir={options.direction ?? 'auto'}
          aria-describedby={describedBy}
          placeholder={placeholder}
          value={tagOverrides[key]}
          onChange={(event) => set({ [key]: event.target.value })}
        />
      )}
    </Field>
  );

  return (
    <div className="grid gap-6">
      <Switch checked={writeTags} onChange={(on) => dispatch({ type: 'write_tags', on })} hint={writeTags ? undefined : t.tags.writeOff}>
        {t.tags.write}
      </Switch>

      {writeTags && tags && (
        <>
          <figure className="grid gap-2">
            <figcaption className="hint">{t.tags.asPlayed}</figcaption>
            <div className="player">
              <div className="player-cover">
                {coverUrl ? <img src={coverUrl} alt="" /> : <ImageIcon size={22} strokeWidth={1.4} aria-hidden />}
              </div>
              <div className="player-text">
                {/* Each line takes the direction of its own text, and lines up with the page. */}
                <strong>
                  <bdi>{tags.title}</bdi>
                </strong>
                <span>
                  <bdi>{tags.artist}</bdi>
                </span>
                <span>
                  <bdi>{tags.album}</bdi>
                </span>
                <small>
                  {[tags.publisher, tags.year, tags.genre, `${tags.track}/${tags.trackTotal}`].filter(Boolean).map((part, index) => (
                    <span key={part}>
                      {index > 0 && ', '}
                      <bdi>{part}</bdi>
                    </span>
                  ))}
                </small>
              </div>
            </div>
          </figure>

          {!recitation.producerName.trim() && <Notice tone="stop">{t.tags.publisherMissing}</Notice>}
          {task === 'name' && <Notice>{t.tags.mp3Only}</Notice>}

          <div className="form-grid">
            {/* The artist and the album start in Arabic, so they are written from the right. */}
            {text('artist', t.tags.artist, artistOf(recitation), { direction: 'rtl', wide: true })}
            {text('album', t.tags.album, albumOf(recitation), { direction: 'rtl', wide: true })}
            {text('link', t.tags.link, 'https://', { hint: t.tags.linkHint, direction: 'ltr' })}
            {text('comment', t.tags.comment, '', { hint: t.tags.commentHint })}
            {text('year', t.tags.year, '', { direction: 'ltr' })}
            {text('genre', t.tags.genre, DEFAULT_GENRE, { direction: 'ltr' })}

            <div className="field" data-span="all">
              <span className="field-label">{t.tags.cover}</span>
              <div className="cover-row">
                <Button onClick={() => coverInput.current?.click()}>{t.tags.coverChoose}</Button>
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
                  ref={coverInput}
                  type="file"
                  hidden
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(event) => {
                    const image = event.target.files?.[0];
                    event.target.value = '';
                    if (!image) return;
                    setCoverFailed(false);
                    makeCover(image).then(
                      (made) => {
                        dispatch({ type: 'cover', cover: made });
                        keepCover(made);
                      },
                      () => setCoverFailed(true),
                    );
                  }}
                />
              </div>
              <p className="hint">
                {coverFailed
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
          </div>
        </>
      )}
    </div>
  );
}
