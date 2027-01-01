import { useEffect, useRef } from 'react';
import { hardenLinks, useMarkdown } from '../markdown';
import { useT } from '../i18nReact';
import { AI_SLOP_REFERENCE, type AiSlopResult, type SlopDimension } from '../lib/aiSlop';
import { DESLOP_REFERENCE } from '../lib/deSlop';
import { Icon } from './Icons';

const SLOP_PARTS: SlopDimension[] = ['words', 'contrast', 'trigrams'];

interface Props {
  title: string;
  wordCount: number;
  paraCount: number;
  content: string;
  slop: AiSlopResult;
  pending: boolean;
  onOpenChapter: () => void;
}

/**
 * Read-only Preview canvas (v1.3.8). Renders the chapter as sanitized Markdown
 * (so Agent-canvas formatting shows here) and shows the local AI Slop score
 * beside the result, with a link back to the reference pattern catalogue.
 */
export function WritingPreview({ title, wordCount, paraCount, content, slop, pending, onOpenChapter }: Props) {
  const t = useT();
  const html = useMarkdown(content || '');
  const mdRef = useRef<HTMLDivElement | null>(null);
  const readMinutes = Math.max(1, Math.round(wordCount / 220));

  useEffect(() => {
    if (mdRef.current) hardenLinks(mdRef.current);
  }, [html]);

  const topHits = slop.hits.slice(0, 8);
  return (
    <div className="write-preview" data-canvas="preview">
      <article className="wp-paper">
        {pending && (
          <div className="wp-pending" role="status">
            <Icon name="sparkle" size={12} />
            <span>{t('writing.previewPending')}</span>
            <button type="button" className="small" onClick={onOpenChapter}>{t('writing.previewOpenChapter')}</button>
          </div>
        )}
        <div className="wp-kicker">{t('writing.previewKicker')}</div>
        <h2 className="wp-title">{title.trim() || t('writing.untitled')}</h2>
        <div className="wp-meta">
          {t('writing.words').replace('{n}', wordCount.toLocaleString())}
          <span>·</span>
          {t('writing.paraCount').replace('{n}', String(paraCount))}
          <span>·</span>
          {t('writing.readTime').replace('{n}', String(readMinutes))}
        </div>
        {content.trim() ? (
          <div className="write-preview-md" ref={mdRef} dangerouslySetInnerHTML={{ __html: html }} />
        ) : (
          <p className="wp-empty">{t('writing.previewEmpty')}</p>
        )}
      </article>

      <aside className={`wp-slop is-${slop.label}`} aria-label={t('writing.slop.title')} data-slop-label={slop.label}>
        <div className="wp-slop-head">
          <div>
            <div className="wp-slop-kicker"><Icon name="sparkle" size={11} /> {t('writing.slop.title')}</div>
            <div className="wp-slop-labeltext">{t('writing.slop.label.' + slop.label)}</div>
          </div>
          <div className="wp-slop-score" data-slop-score={slop.score}>
            {slop.score}<small>/100</small>
          </div>
        </div>
        <div className="wp-slop-meter" role="meter" aria-label={t('writing.slop.title')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={slop.score}>
          <i style={{ width: `${slop.score}%` }} />
        </div>
        <div className="wp-slop-breakdown" aria-label={t('writing.slop.breakdownLabel')}>
          {SLOP_PARTS.map((key) => {
            const part = slop.breakdown[key];
            return (
              <div key={key} className="wp-slop-dim" data-slop-dim={key} title={t('writing.slop.dim.' + key)}>
                <span>{t('writing.slop.dim.' + key)}</span>
                <span className="wp-slop-dim-bar" aria-hidden="true"><i style={{ width: `${part.score}%` }} /></span>
                <b>{part.score}</b>
              </div>
            );
          })}
        </div>
        <p className="wp-slop-count">
          {slop.hits.length
            ? t('writing.slop.hits').replace('{n}', String(slop.hits.length))
            : t('writing.slop.clean')}
        </p>
        <p className="wp-slop-note">{t('writing.slop.note')}</p>
        {topHits.length > 0 && (
          <ul className="wp-slop-hits">
            {topHits.map((hit) => (
              <li key={hit.id}>
                <span className="wp-slop-id">{hit.id}</span>
                <span className="wp-slop-name">
                  {hit.name}
                  <em>{t('writing.slop.cat.' + hit.category)}</em>
                </span>
                <span className="wp-slop-x">×{hit.count}</span>
              </li>
            ))}
          </ul>
        )}
        <button
          type="button"
          className="link wp-slop-ref"
          onClick={() => { void window.inkwell.openExternal(AI_SLOP_REFERENCE); }}
        >
          {t('writing.slop.reference')}
        </button>
        <button
          type="button"
          className="link wp-slop-ref"
          onClick={() => { void window.inkwell.openExternal(DESLOP_REFERENCE); }}
        >
          {t('writing.slop.deslopReference')}
        </button>
      </aside>
    </div>
  );
}
