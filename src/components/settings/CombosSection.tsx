import { useState } from 'react';
import { useData, useUi, dbCall } from '../../store';
import { useT } from '../../i18nReact';
import { Icon } from '../Icons';
import { confirmDialog } from '../TextPrompt';
import { comboEntryLabel, comboEntryReady, normalizeStrategy, providerModelsOf } from '../../lib/combos';
import type { ComboModel, ComboRow, ComboStrategy, Provider } from '../../types';

interface Draft {
  id?: string;
  name: string;
  strategy: ComboStrategy;
  models: ComboModel[];
}

/**
 * Settings → Combos (v1.3.8): named model groups with a routing strategy.
 * The main process resolves `combo:<id>` when a chat sends a request, so a
 * combo works anywhere a model is picked.
 */
export function CombosSection() {
  const t = useT();
  const ui = useUi();
  const combos = useData((s) => s.combos);
  const providers = useData((s) => s.providers);
  const [query, setQuery] = useState('');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [addProviderId, setAddProviderId] = useState('');
  const [addModel, setAddModel] = useState('');

  const usableProviders = providers.filter((p) => p.enabled && providerModelsOf(p).length > 0);
  const activeProvider: Provider | null =
    usableProviders.find((p) => p.id === addProviderId) || usableProviders[0] || null;
  const addModels = activeProvider ? providerModelsOf(activeProvider) : [];
  const activeModel = addModel && addModels.includes(addModel) ? addModel : (addModels[0] || '');

  async function reload() {
    await useData.getState().load();
  }

  function openCreate() {
    const first = usableProviders[0] || null;
    const firstModels = first ? providerModelsOf(first) : [];
    setDraft({ name: '', strategy: 'fallback', models: [] });
    setAddProviderId(first?.id || '');
    setAddModel(firstModels[0] || '');
  }

  function openEdit(combo: ComboRow) {
    setDraft({
      id: combo.id,
      name: combo.name,
      strategy: normalizeStrategy(combo.strategy),
      models: combo.models.map((m) => ({ ...m }))
    });
  }

  function addEntry() {
    if (!draft) return;
    if (!activeProvider || !activeModel) {
      ui.toast(t('combos.allDisabled'), 'error');
      return;
    }
    if (draft.models.some((m) => m.providerId === activeProvider.id && m.model === activeModel)) return;
    setDraft({ ...draft, models: [...draft.models, { providerId: activeProvider.id, model: activeModel }] });
  }

  function removeEntry(index: number) {
    if (!draft) return;
    setDraft({ ...draft, models: draft.models.filter((_, i) => i !== index) });
  }

  function moveEntry(index: number, delta: number) {
    if (!draft) return;
    const next = index + delta;
    if (next < 0 || next >= draft.models.length) return;
    const models = draft.models.slice();
    [models[index], models[next]] = [models[next], models[index]];
    setDraft({ ...draft, models });
  }

  async function save() {
    if (!draft || busy) return;
    const name = draft.name.trim();
    if (!name) { ui.toast(t('combos.errName'), 'error'); return; }
    if (!draft.models.length) { ui.toast(t('combos.errEmpty'), 'error'); return; }
    setBusy(true);
    try {
      await dbCall('saveCombo', {
        id: draft.id,
        name,
        strategy: draft.strategy,
        models: draft.models
      });
      await reload();
      setDraft(null);
      ui.toast(t('combos.saved'), 'ok');
    } catch (err: any) {
      ui.toast(err?.message || String(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function changeStrategy(combo: ComboRow, strategy: ComboStrategy) {
    try {
      await dbCall('saveCombo', {
        id: combo.id,
        name: combo.name,
        strategy,
        models: combo.models
      });
      await reload();
      ui.toast(t('combos.strategySet'), 'ok');
    } catch (err: any) {
      ui.toast(err?.message || String(err), 'error');
    }
  }

  async function copy(combo: ComboRow) {
    try {
      await dbCall('saveCombo', {
        name: t('combos.duplicateName').replace('{name}', combo.name),
        strategy: combo.strategy,
        models: combo.models
      });
      await reload();
      ui.toast(t('combos.copied'), 'ok');
    } catch (err: any) {
      ui.toast(err?.message || String(err), 'error');
    }
  }

  async function remove(combo: ComboRow) {
    const ok = await confirmDialog({
      title: t('combos.deleteTitle'),
      message: t('combos.deleteMsg'),
      danger: true,
      confirmLabel: t('confirm.delete'),
      cancelLabel: t('confirm.cancel')
    });
    if (!ok) return;
    try {
      await dbCall('deleteCombo', { id: combo.id });
      await reload();
      ui.toast(t('combos.deleted'), 'ok');
    } catch (err: any) {
      ui.toast(err?.message || String(err), 'error');
    }
  }

  const q = query.trim().toLowerCase();
  const filtered = q
    ? combos.filter((combo) =>
        combo.name.toLowerCase().includes(q)
        || combo.models.some((m) => comboEntryLabel(m, providers).toLowerCase().includes(q)))
    : combos;

  return (
    <div className="combos-page desk-page">
      <header className="desk-head">
        <div className="desk-head-main">
          <h1 className="desk-title">
            <span className="desk-title-icon" aria-hidden="true"><Icon name="project" size={18} /></span>
            <span>{t('settings.combos')}</span>
            <span className="desk-count">{combos.length}</span>
          </h1>
          <p className="desk-sub">{t('combos.sub')}</p>
        </div>
        <div className="desk-actions">
          <button type="button" className="primary" id="set-combo-create" onClick={openCreate}>
            <Icon name="plus" size={14} /> {t('combos.create')}
          </button>
        </div>
      </header>

      <section className="desk-panel combos-guide" aria-labelledby="combos-guide-title">
        <div className="desk-panel-head">
          <div className="desk-panel-heading">
            <span className="desk-panel-icon" aria-hidden="true"><Icon name="bolt" size={15} /></span>
            <div>
              <h2 className="desk-panel-title" id="combos-guide-title">{t('combos.guideTitle')}</h2>
            </div>
          </div>
        </div>
        <div className="desk-panel-body">
          <ul className="combo-guide-list">
            <li>
              <b>{t('combos.strategy.fallback')}</b>
              <span>{t('combos.guideFallback')}</span>
            </li>
            <li>
              <b>{t('combos.strategy.roundrobin')}</b>
              <span>{t('combos.guideRoundRobin')}</span>
            </li>
          </ul>
          <p className="hint">{t('combos.usedHint')}</p>
        </div>
      </section>

      {draft && (
        <section className="desk-panel combo-editor" id="set-combo-editor" aria-labelledby="combo-editor-title">
          <div className="desk-panel-head">
            <div className="desk-panel-heading">
              <span className="desk-panel-icon" aria-hidden="true"><Icon name="project" size={15} /></span>
              <div>
                <h2 className="desk-panel-title" id="combo-editor-title">
                  {draft.id ? t('combos.edit') : t('combos.create')}
                </h2>
                <p className="desk-panel-hint">{t('combos.usedHint')}</p>
              </div>
            </div>
          </div>
          <div className="desk-panel-body combo-editor-body">
            <div className="combo-fields">
              <div className="desk-field">
                <label htmlFor="combo-name">{t('combos.name')}</label>
                <input
                  id="combo-name"
                  value={draft.name}
                  placeholder={t('combos.namePh')}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                />
              </div>
              <div className="desk-field">
                <label htmlFor="combo-strategy">{t('combos.strategy')}</label>
                <select
                  id="combo-strategy"
                  value={draft.strategy}
                  onChange={(e) => setDraft({ ...draft, strategy: normalizeStrategy(e.target.value) })}
                >
                  <option value="fallback">{t('combos.strategy.fallback')}</option>
                  <option value="roundrobin">{t('combos.strategy.roundrobin')}</option>
                </select>
                <p className="hint">
                  {draft.strategy === 'roundrobin' ? t('combos.strategy.roundrobinHint') : t('combos.strategy.fallbackHint')}
                </p>
              </div>
            </div>

            <div className="combo-add-block">
              <div className="combo-models-label">{t('combos.addModel')}</div>
              {usableProviders.length > 0 ? (
                <div className="combo-add-row">
                  <div className="desk-field">
                    <label htmlFor="combo-add-provider">{t('combos.provider')}</label>
                    <select
                      id="combo-add-provider"
                      value={activeProvider?.id || ''}
                      onChange={(e) => { setAddProviderId(e.target.value); setAddModel(''); }}
                    >
                      {usableProviders.map((p) => (
                        <option key={p.id} value={p.id}>{p.name}</option>
                      ))}
                    </select>
                  </div>
                  <div className="desk-field">
                    <label htmlFor="combo-add-model">{t('combos.model')}</label>
                    <select
                      id="combo-add-model"
                      value={activeModel}
                      onChange={(e) => setAddModel(e.target.value)}
                    >
                      {addModels.map((m) => <option key={m} value={m}>{m}</option>)}
                    </select>
                  </div>
                  <button type="button" className="small" onClick={addEntry} disabled={!activeModel}>
                    <Icon name="plus" size={13} /> {t('combos.add')}
                  </button>
                </div>
              ) : (
                <div className="hint">{t('combos.noProviders')}</div>
              )}
            </div>

            <div className="combo-models-block">
              <div className="combo-models-label">
                {t('combos.models')} <span className="desk-count">{draft.models.length}</span>
              </div>
              {draft.models.length === 0 ? (
                <div className="desk-empty">
                  <span className="desk-empty-icon" aria-hidden="true"><Icon name="project" size={18} /></span>
                  <div className="desk-empty-copy"><span>{t('combos.noModelsYet')}</span></div>
                </div>
              ) : (
                <ol className="combo-entry-list">
                  {draft.models.map((entry, i) => {
                    const provider = providers.find((p) => p.id === entry.providerId);
                    const ready = comboEntryReady(entry, providers);
                    return (
                      <li key={`${entry.providerId}::${entry.model}`} className="combo-entry">
                        <span className="combo-entry-index" aria-hidden="true">{i + 1}</span>
                        <span className="combo-entry-name">
                          <b>{provider ? provider.name : entry.providerId}</b>
                          <code>{entry.model}</code>
                          {!ready && <span className="combo-entry-missing">{t('combos.missing')}</span>}
                        </span>
                        <span className="combo-entry-actions">
                          <button
                            type="button"
                            className="small ghost"
                            disabled={i === 0}
                            onClick={() => moveEntry(i, -1)}
                            title={t('combos.moveUp')}
                            aria-label={`${t('combos.moveUp')}: ${entry.model}`}
                          >
                            <Icon name="chevronUp" size={13} />
                          </button>
                          <button
                            type="button"
                            className="small ghost"
                            disabled={i === draft.models.length - 1}
                            onClick={() => moveEntry(i, 1)}
                            title={t('combos.moveDown')}
                            aria-label={`${t('combos.moveDown')}: ${entry.model}`}
                          >
                            <Icon name="chevronDown" size={13} />
                          </button>
                          <button
                            type="button"
                            className="small ghost danger"
                            onClick={() => removeEntry(i)}
                            title={t('combos.remove')}
                            aria-label={`${t('combos.remove')}: ${entry.model}`}
                          >
                            <Icon name="x" size={13} />
                          </button>
                        </span>
                      </li>
                    );
                  })}
                </ol>
              )}
            </div>

            <div className="combo-editor-foot">
              <button type="button" className="ghost" onClick={() => setDraft(null)}>{t('combos.cancel')}</button>
              <button type="button" className="primary" id="set-combo-save" onClick={() => { void save(); }} disabled={busy}>
                <Icon name="check" size={14} /> {t('combos.save')}
              </button>
            </div>
          </div>
        </section>
      )}

      <section className="desk-panel combos-list-panel" id="set-combos-list" aria-labelledby="combos-list-title">
        <div className="desk-panel-head">
          <div className="desk-panel-heading">
            <span className="desk-panel-icon" aria-hidden="true"><Icon name="project" size={15} /></span>
            <div>
              <h2 className="desk-panel-title" id="combos-list-title">
                {t('combos.listTitle')} <span className="desk-count">{filtered.length}</span>
              </h2>
            </div>
          </div>
          <div className="desk-panel-actions">
            <div className="combo-search">
              <Icon name="search" size={13} />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t('combos.search')}
                aria-label={t('combos.search')}
              />
              {query && (
                <button
                  type="button"
                  className="small ghost"
                  onClick={() => setQuery('')}
                  aria-label={t('confirm.cancel')}
                >
                  <Icon name="x" size={12} />
                </button>
              )}
            </div>
          </div>
        </div>
        <div className="desk-panel-body combos-body">
          {combos.length === 0 ? (
            <div className="desk-empty combo-empty">
              <span className="desk-empty-icon" aria-hidden="true"><Icon name="project" size={18} /></span>
              <div className="desk-empty-copy">
                <b>{t('combos.empty')}</b>
                <span>{t('combos.usedHint')}</span>
              </div>
              <button type="button" className="small primary" onClick={openCreate}>
                <Icon name="plus" size={13} /> {t('combos.create')}
              </button>
            </div>
          ) : filtered.length === 0 ? (
            <div className="desk-empty">
              <span className="desk-empty-icon" aria-hidden="true"><Icon name="search" size={18} /></span>
              <div className="desk-empty-copy"><span>{t('combos.emptySearch')}</span></div>
            </div>
          ) : (
            <ul className="combo-cards">
              {filtered.map((combo) => {
                const first = combo.models.slice(0, 3);
                const rest = combo.models.length - first.length;
                const restTitle = combo.models.slice(3).map((m) => comboEntryLabel(m, providers)).join('\n');
                return (
                  <li key={combo.id} className="combo-card">
                    <span className="combo-card-icon" aria-hidden="true"><Icon name="project" size={18} /></span>
                    <div className="combo-card-main">
                      <div className="combo-card-name">{combo.name}</div>
                      <div className="combo-chips">
                        {combo.models.length === 0 && <span className="hint">{t('combos.noModelsYet')}</span>}
                        {first.map((entry) => {
                          const ready = comboEntryReady(entry, providers);
                          const label = comboEntryLabel(entry, providers);
                          return (
                            <span
                              key={`${entry.providerId}::${entry.model}`}
                              className={`combo-chip ${ready ? '' : 'missing'}`}
                              title={ready ? label : `${label} · ${t('combos.missing')}`}
                            >
                              {label}{!ready && ` · ${t('combos.missing')}`}
                            </span>
                          );
                        })}
                        {rest > 0 && <span className="combo-chip more" title={restTitle}>+{rest} {t('combos.more')}</span>}
                      </div>
                    </div>
                    <div className="combo-card-side">
                      <select
                        className="combo-strategy-select"
                        value={combo.strategy}
                        aria-label={`${t('combos.strategy')}: ${combo.name}`}
                        onChange={(e) => { void changeStrategy(combo, normalizeStrategy(e.target.value)); }}
                      >
                        <option value="fallback">{t('combos.strategy.fallback')}</option>
                        <option value="roundrobin">{t('combos.strategy.roundrobin')}</option>
                      </select>
                      <div className="combo-card-actions">
                        <button
                          type="button"
                          className="small ghost"
                          onClick={() => { void copy(combo); }}
                          title={t('combos.copy')}
                          aria-label={`${t('combos.copy')}: ${combo.name}`}
                        >
                          <Icon name="copy" size={13} />
                        </button>
                        <button
                          type="button"
                          className="small ghost"
                          onClick={() => openEdit(combo)}
                          title={t('combos.edit')}
                          aria-label={`${t('combos.edit')}: ${combo.name}`}
                        >
                          <Icon name="pencil" size={13} />
                        </button>
                        <button
                          type="button"
                          className="small ghost danger"
                          onClick={() => { void remove(combo); }}
                          title={t('combos.deleteTitle')}
                          aria-label={`${t('combos.deleteTitle')} ${combo.name}`}
                        >
                          <Icon name="trash" size={13} />
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
