import { useEffect, useState } from 'react';
import { useData, useSettings, useUi, dbCall } from '../../store';
import { useT } from '../../i18nReact';
import { Icon } from '../Icons';
import { confirmDialog } from '../TextPrompt';

// ---------------- Styles (reply personas) ----------------
export function StylesSection() {
  const t = useT();
  const ui = useUi();
  const styles = useData((s) => s.styles);
  const activeStyleId = useSettings((s) => s.defaultStyleId);
  const [sel, setSel] = useState<string | null>(() => useSettings.getState().defaultStyleId);
  const [draft, setDraft] = useState<{ name: string; content: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const selected = styles.find((s) => s.id === sel) || null;
  const activeStyle = styles.find((s) => s.id === activeStyleId) || null;
  const customCount = styles.filter((s) => !s.builtin).length;
  const dirty = !!selected && !!draft && (draft.name !== selected.name || draft.content !== selected.content);

  // Start on the active style (or the first one) so the editor is never an
  // empty panel on first visit; recover the selection after a delete or reset.
  useEffect(() => {
    if (selected) return;
    const next = styles.find((s) => s.id === activeStyleId) || styles[0] || null;
    if (next) setSel(next.id);
    else if (sel !== null) setSel(null);
  }, [selected, styles, activeStyleId, sel]);

  // The editor draft follows the selected row (selection, save, duplicate, reset).
  useEffect(() => {
    setDraft(selected ? { name: selected.name, content: selected.content } : null);
  }, [selected?.id, selected?.name, selected?.content]);

  function pick(id: string | null) {
    if (id !== sel) setSel(id);
  }

  async function save() {
    if (!selected || !draft || !draft.name.trim() || busy) return;
    setBusy(true);
    try {
      await dbCall('saveStyle', { id: selected.id, name: draft.name.trim(), content: draft.content });
      await useData.getState().load();
      setDraft({ name: draft.name.trim(), content: draft.content });
      ui.toast(t('toast.saved'), 'ok');
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!selected || busy) return;
    if (selected.builtin) { ui.toast(t('style.builtinNoDelete'), 'error'); return; }
    if (!(await confirmDialog({ title: t('style.deleteConfirm'), danger: true, confirmLabel: t('confirm.delete'), cancelLabel: t('confirm.cancel') }))) return;
    try {
      await dbCall('deleteStyle', { id: selected.id });
      if (useSettings.getState().defaultStyleId === selected.id) {
        useSettings.getState().set('defaultStyleId', null);
      }
      await useData.getState().load();
      setSel(null);
    } catch (e: any) {
      ui.toast(e?.message || 'Delete failed', 'error');
    }
  }

  /** Fork any style (builtin included) into an editable custom copy. This is
   *  the only way to customise a builtin without flattening the original. */
  async function duplicate() {
    if (!selected || !draft || busy) return;
    setBusy(true);
    try {
      const row = await dbCall<any>('saveStyle', {
        id: null,
        name: `${draft.name.trim() || selected.name} (copy)`,
        content: draft.content
      });
      await useData.getState().load();
      setSel(row.id);
      ui.toast(t('style.duplicated'), 'ok');
    } finally {
      setBusy(false);
    }
  }

  async function create() {
    if (busy) return;
    setBusy(true);
    try {
      const row = await dbCall<any>('saveStyle', { id: null, name: 'New style', content: 'Describe how the assistant should write in this style…' });
      await useData.getState().load();
      setSel(row.id);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div id="set-default-style" className="styles-page desk-page">
      <header className="desk-head">
        <div className="desk-head-main">
          <h1 className="desk-title">
            <span className="desk-title-icon" aria-hidden="true"><Icon name="sparkle" size={18} /></span>
            {t('style.title')}
          </h1>
          <p className="desk-sub">{t('style.sub')}</p>
        </div>
        <div className="desk-actions">
          <button className="primary" onClick={create} disabled={busy}>
            <Icon name="plus" size={14} /> {t('style.new')}
          </button>
          {activeStyleId && (
            <button className="ghost" onClick={() => { useSettings.getState().set('defaultStyleId', null); ui.toast(t('style.cleared'), 'ok'); }}>
              <Icon name="x" size={14} /> {t('style.clearActive')}
            </button>
          )}
        </div>
      </header>

      <div className="styles-stats">
        <div className="style-stat">
          <span className="style-stat-k">{t('settings.styles')}</span>
          <b className="style-stat-v">{styles.length}</b>
        </div>
        <div className="style-stat">
          <span className="style-stat-k">{t('style.custom')}</span>
          <b className="style-stat-v">{customCount}</b>
        </div>
        <div className="style-stat style-stat-wide">
          <span className="style-stat-k">{t('style.pick')}</span>
          <b className="style-stat-v">{activeStyle ? activeStyle.name : t('style.none')}</b>
        </div>
      </div>

      <div className="styles-grid">
        <section className="card styles-library" aria-label={t('style.library')}>
          <div className="styles-library-head">
            <b>{t('style.library')}</b>
            <span className="count-badge">{styles.length}</span>
          </div>
          <div className="styles-list">
            {styles.map((s) => (
              <button
                key={s.id}
                type="button"
                className={`style-row ${s.id === sel ? 'active' : ''}`}
                onClick={() => pick(s.id)}
                aria-pressed={s.id === sel}
              >
                <span className="style-avatar" aria-hidden="true">{(s.name.trim()[0] || '?').toUpperCase()}</span>
                <span className="t">
                  <span className="style-row-name">{s.name}</span>
                  {/* Fragment preview: the first line of the instruction tells
                      two similarly named styles apart at a glance. */}
                  <small className="style-snippet">{(s.content || '').replace(/\s+/g, ' ').trim().slice(0, 90) || '—'}</small>
                </span>
                <span className="style-row-tags">
                  {s.id === activeStyleId && <span className="style-active-chip">{t('style.active')}</span>}
                  {s.builtin ? <span className="v-src builtin">{t('style.builtin')}</span> : <span className="v-src custom">{t('style.custom')}</span>}
                </span>
              </button>
            ))}
            {styles.length === 0 && <div className="hint styles-empty-hint">{t('style.noneYet')}</div>}
          </div>
        </section>

        <section className={`card styles-editor ${selected && draft ? '' : 'is-empty'}`} aria-label={t('style.editor')}>
          {!selected || !draft ? (
            <div className="styles-editor-empty">
              <span className="styles-empty-icon" aria-hidden="true"><Icon name="sparkle" size={24} /></span>
              <b>{t('style.pickOne')}</b>
              <button className="primary" onClick={create} disabled={busy}>
                <Icon name="plus" size={14} /> {t('style.new')}
              </button>
            </div>
          ) : (
            <>
              <div className="styles-editor-head">
                <div className="styles-editor-title">
                  <span className="styles-editor-kicker">{t('style.editor')}</span>
                  <input
                    aria-label={t('style.namePh')}
                    value={draft.name}
                    onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                    placeholder={t('style.namePh')}
                  />
                </div>
                <div className="styles-editor-tags">
                  {dirty && <span className="styles-dirty">{t('style.unsaved')}</span>}
                  {selected.id === activeStyleId && <span className="style-active-chip">{t('style.active')}</span>}
                  {selected.builtin ? <span className="v-src builtin">{t('style.builtin')}</span> : <span className="v-src custom">{t('style.custom')}</span>}
                </div>
              </div>
              <div className="styles-editor-body">
                <label className="styles-editor-label" htmlFor="style-instructions">{t('style.instructions')}</label>
                <p className="hint" id="style-instructions-hint">{t('style.systemHint')}</p>
                <textarea
                  id="style-instructions"
                  aria-describedby="style-instructions-hint"
                  value={draft.content}
                  onChange={(e) => setDraft({ ...draft, content: e.target.value })}
                  placeholder={t('style.contentPh')}
                />
              </div>
              <div className="styles-editor-foot">
                <div className="styles-editor-actions">
                  <button type="button" onClick={duplicate} disabled={busy}>
                    <Icon name="copy" size={13} /> {t('style.duplicate')}
                  </button>
                  {!selected.builtin && (
                    <button type="button" className="danger" onClick={remove} disabled={busy}>
                      <Icon name="trash" size={13} /> {t('confirm.delete')}
                    </button>
                  )}
                </div>
                <div className="styles-editor-actions">
                  <button type="button" className="primary" onClick={save} disabled={busy || !draft.name.trim() || !dirty}>
                    <Icon name="check" size={14} /> {t('story.save')}
                  </button>
                </div>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
