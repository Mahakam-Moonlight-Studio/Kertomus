import { useEffect, useState } from 'react';
import { Modal } from './Ui';
import { useT } from '../i18nReact';
import { useUi, createProjectUi } from '../store';
import type { ContentRating, Project, WorkFormat } from '../types';
import { BookCover } from './BookCover';
import { Icon } from './Icons';
import { shrinkCover } from '../lib/cover';

const FORMATS: WorkFormat[] = ['short-story', 'novel', 'book', 'fanfic', 'script'];
const RATINGS: ContentRating[] = ['family', 'teen', 'mature'];
const GENRES = ['fantasy', 'romance', 'mystery', 'science-fiction', 'horror', 'literary', 'historical', 'thriller', 'adventure', 'young-adult'];

interface Draft {
  name: string;
  genre: string;
  format: WorkFormat;
  rating: ContentRating;
  targetChapters: number;
  targetWords: number;
  description: string;
  context: string;
  cover: string;
}

const EMPTY: Draft = {
  name: '',
  genre: '',
  format: 'novel',
  rating: 'teen',
  targetChapters: 12,
  targetWords: 0,
  description: '',
  context: '',
  cover: ''
};

/**
 * The project studio (v1.3.5).
 *
 * The old flow asked for a name in a one-line prompt and dropped you into an
 * empty page. This one asks the four things a book actually needs — a title, a
 * shelf label, a length and a face — while leaving the outline for later.
 */
export function NewProjectModal({
  open,
  onClose,
  onCreated
}: {
  open: boolean;
  onClose: () => void;
  onCreated?: (project: Project) => void;
}) {
  const t = useT();
  const ui = useUi();
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(false);

  useEffect(() => {
    if (open) {
      setDraft(EMPTY);
      setBusy(false);
      setPicking(false);
    }
  }, [open]);

  if (!open) return null;

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));

  async function pickCover() {
    if (picking) return;
    if (!window.inkwell?.pickImage) {
      ui.toast(t('projects.coverFailed'), 'error');
      return;
    }
    setPicking(true);
    try {
      const picked = await window.inkwell.pickImage();
      if (!picked?.dataUrl) return;
      const small = await shrinkCover(picked.dataUrl);
      set('cover', small);
    } catch {
      ui.toast(t('projects.coverFailed'), 'error');
    } finally {
      setPicking(false);
    }
  }

  async function create() {
    const name = draft.name.trim();
    if (!name || busy) return;
    setBusy(true);
    try {
      const project = await createProjectUi(name, {
        genre: draft.genre.trim(),
        format: draft.format,
        rating: draft.rating,
        target_chapters: Math.max(0, Math.round(draft.targetChapters) || 0),
        target_words: Math.max(0, Math.round(draft.targetWords) || 0),
        description: draft.description.trim(),
        context: draft.context,
        cover: draft.cover
      });
      ui.toast(t('projects.created').replace('{name}', name), 'ok');
      onCreated?.(project as Project);
      onClose();
    } catch (e: any) {
      ui.toast(e?.message || String(e), 'error');
    } finally {
      setBusy(false);
    }
  }

  const preview: Project = {
    id: 'preview',
    name: draft.name.trim() || t('writing.newNovel'),
    description: draft.description,
    context: '',
    format: draft.format,
    rating: draft.rating,
    genre: draft.genre,
    cover: draft.cover
  };

  return (
    <Modal
      title={t('projects.newTitle')}
      onClose={() => { if (!busy) onClose(); }}
      width={900}
      footer={(
        <>
          <button className="ghost" onClick={onClose} disabled={busy}>{t('confirm.cancel')}</button>
          <span style={{ flex: 1 }} />
          <button className="primary" onClick={() => { void create(); }} disabled={busy || !draft.name.trim()}>
            <Icon name="book" size={14} /> {busy ? t('writing.saving') : t('projects.create')}
          </button>
        </>
      )}
    >
      <div className="np-layout">
        <aside className="np-cover-col">
          <div className="np-cover-label">{t('projects.cover')}</div>
          <BookCover project={preview} size="lg" />
          <div className="np-cover-actions">
            <button className="small" onClick={() => { void pickCover(); }} disabled={picking}>
              <Icon name="upload" size={13} /> {picking ? t('writing.saving') : draft.cover ? t('projects.coverChange') : t('projects.coverPick')}
            </button>
            {draft.cover && (
              <button className="small ghost" onClick={() => set('cover', '')}>{t('projects.coverRemove')}</button>
            )}
          </div>
          <p className="hint">{t('projects.coverHint')}</p>
        </aside>

        <div className="np-form">
          <p className="np-sub">{t('projects.newSub')}</p>

          <div className="np-field">
            <label htmlFor="np-name">{t('projects.name')}</label>
            <input
              id="np-name"
              value={draft.name}
              onChange={(e) => set('name', e.target.value)}
              placeholder={t('projects.namePh')}
              maxLength={140}
              autoFocus
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void create(); } }}
            />
          </div>

          <div className="np-field">
            <label htmlFor="np-genre">{t('projects.genre')}</label>
            <input
              id="np-genre"
              list="np-genres"
              value={draft.genre}
              onChange={(e) => set('genre', e.target.value)}
              placeholder={t('projects.genrePh')}
              maxLength={60}
            />
            <datalist id="np-genres">
              {GENRES.map((g) => <option key={g} value={t('genre.' + g)} />)}
            </datalist>
            <div className="hint">{t('projects.genreHint')}</div>
          </div>

          <div className="np-field">
            <label htmlFor="np-description">{t('projects.description')}</label>
            <input
              id="np-description"
              value={draft.description}
              onChange={(e) => set('description', e.target.value)}
              placeholder={t('projects.taglinePh')}
              maxLength={200}
            />
          </div>

          <div className="np-field">
            <span className="np-field-label" id="np-format-label">{t('projects.format')}</span>
            <div className="np-seg np-seg-format" role="group" aria-labelledby="np-format-label">
              {FORMATS.map((f) => (
                <button
                  key={f}
                  type="button"
                  className={draft.format === f ? 'on' : ''}
                  aria-pressed={draft.format === f}
                  onClick={() => set('format', f)}
                >
                  {t('projects.format.' + f)}
                </button>
              ))}
            </div>
          </div>

          <div className="np-row">
            <div className="np-field">
              <label htmlFor="np-chapters">{t('projects.targetChapters')}</label>
              <div className="np-stepper">
                <button
                  type="button"
                  onClick={() => set('targetChapters', Math.max(0, draft.targetChapters - 1))}
                  aria-label={`${t('projects.targetChapters')} −`}
                >−</button>
                <input
                  id="np-chapters"
                  type="number"
                  min={0}
                  max={999}
                  value={draft.targetChapters}
                  onChange={(e) => set('targetChapters', Math.max(0, Math.min(999, Number(e.target.value) || 0)))}
                />
                <button
                  type="button"
                  onClick={() => set('targetChapters', Math.min(999, draft.targetChapters + 1))}
                  aria-label={`${t('projects.targetChapters')} +`}
                >+</button>
              </div>
            </div>
            <div className="np-field">
              <label htmlFor="np-words">{t('projects.targetWords')}</label>
              <input
                id="np-words"
                type="number"
                min={0}
                step={1000}
                value={draft.targetWords}
                onChange={(e) => set('targetWords', Math.max(0, Number(e.target.value) || 0))}
              />
            </div>
          </div>
          <div className="hint np-hint-tight">{t('projects.targetWordsHint')}</div>

          <div className="np-field">
            <span className="np-field-label" id="np-rating-label">{t('projects.rating')}</span>
            <div className="np-seg np-seg-rating" role="group" aria-labelledby="np-rating-label">
              {RATINGS.map((r) => (
                <button
                  key={r}
                  type="button"
                  className={draft.rating === r ? 'on' : ''}
                  aria-pressed={draft.rating === r}
                  onClick={() => set('rating', r)}
                >
                  {t('projects.rating.' + r)}
                </button>
              ))}
            </div>
            <div className="hint">{t('projects.ratingHint')}</div>
          </div>

          <details className="np-more">
            <summary>{t('projects.context')}</summary>
            <textarea
              rows={4}
              value={draft.context}
              onChange={(e) => set('context', e.target.value)}
              placeholder={t('projects.context')}
            />
          </details>
        </div>
      </div>
    </Modal>
  );
}
