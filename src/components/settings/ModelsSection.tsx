import { useState } from 'react';
import { useData, useSettings, useUi, modelOverrideKey } from '../../store';
import { useT } from '../../i18nReact';
import { Icon } from '../Icons';
import { Switch } from '../Ui';
import { ModelSettingsModal } from '../ModelSettingsModal';
import { ModelPicker } from '../ModelPicker';
import { modelTier, resolveModelProfile, smartDefaults } from '../../lib/modelCaps';
import { COMBO_PROVIDER_ID, comboModelId, enabledCombos } from '../../lib/combos';
import type { ComboRow, Provider } from '../../types';

const keyOf = (providerId: string, model: string) => `${providerId}::${model}`;

function fmt(n: number | null | undefined): string {
  if (!n) return '—';
  if (n < 1000) return String(n);
  const k = n / 1000;
  return `${Number.isInteger(k) ? k : Math.round(k * 10) / 10}k`;
}

/**
 * Settings → Models (v1.2.3 Task 6).
 *
 * One table instead of a modal treasure hunt: every connected model with the
 * four capabilities the app actually acts on, plus Edit / Verify / Set default.
 * Values come from `resolveModelProfile`, so this table can never disagree with
 * the card in Providers or the composer.
 */
export function ModelsSection() {
  const t = useT();
  const ui = useUi();
  const settings = useSettings();
  const providers = useData((s) => s.providers);
  const combos = useData((s) => s.combos);
  const [editing, setEditing] = useState<{ provider: Provider; model: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const rows = providers.flatMap((p) =>
    (Array.isArray(p.models) ? p.models : []).map((m) => ({ provider: p, model: m }))
  );
  const currentRef = settings.defaultModelRef;
  const selected = currentRef ? keyOf(currentRef.providerId, currentRef.model) : '';

  /** Apply the probe-derived defaults (only when the user asked for them). */
  function applySmart(providerId: string, model: string) {
    if (!settings.smartDefaults) return;
    const caps = useSettings.getState().modelCaps[keyOf(providerId, model)]?.caps;
    if (!caps?.ok) return;
    const changes = smartDefaults(caps, { kind: providers.find((p) => p.id === providerId)?.kind || 'auto' });
    const s = useSettings.getState();
    for (const [k, v] of Object.entries(changes)) s.set(k as any, v as any);
  }

  function setDefault(providerId: string, model: string) {
    const s = useSettings.getState();
    s.set('defaultModelRef', { providerId, model });
    s.set('defaultModel', model);
    applySmart(providerId, model);
    ui.toast(t('models.defaultSet').replace('{model}', model), 'ok');
  }

  function setDefaultCombo(combo: ComboRow) {
    const s = useSettings.getState();
    const model = comboModelId(combo.id);
    s.set('defaultModelRef', { providerId: COMBO_PROVIDER_ID, model });
    s.set('defaultModel', model);
    ui.toast(t('models.defaultSet').replace('{model}', combo.name), 'ok');
  }

  async function verify(provider: Provider, model: string) {
    const key = keyOf(provider.id, model);
    setBusy(key);
    setErrors((prev) => { const next = { ...prev }; delete next[key]; return next; });
    try {
      const res = await window.inkwell.probeCapabilities({ ...provider, kind: provider.kind || 'auto' }, model);
      if (!res.ok || !res.data?.ok) {
        const message = res.error || res.data?.error || t('caps.fail');
        setErrors((prev) => ({ ...prev, [key]: message }));
        return;
      }
      await useSettings.getState().load();
      if (settings.defaultModelRef && keyOf(settings.defaultModelRef.providerId, settings.defaultModelRef.model) === key) {
        applySmart(provider.id, model);
      }
    } catch (err: any) {
      setErrors((prev) => ({ ...prev, [key]: err?.message || String(err) }));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="models-page desk-page">
      <header className="desk-head">
        <div className="desk-head-main">
          <h1 className="desk-title">
            <span className="desk-title-icon" aria-hidden="true"><Icon name="cpu" size={18} /></span>
            <span>{t('settings.models')}</span>
          </h1>
          <p className="desk-sub">{t('models.sub')}</p>
        </div>
      </header>

      <div className="models-config-grid">
        <section className="desk-panel" id="set-default-model" aria-labelledby="models-default-title">
          <div className="desk-panel-head">
            <div className="desk-panel-heading">
              <span className="desk-panel-icon" aria-hidden="true"><Icon name="target" size={15} /></span>
              <div>
                <h2 className="desk-panel-title" id="models-default-title">{t('models.default')}</h2>
                <p className="desk-panel-hint">{t('models.defaultHint')}</p>
              </div>
            </div>
          </div>
          <div className="desk-panel-body">
            <ModelPicker
              providers={providers}
              combos={enabledCombos(combos, providers)}
              onPickCombo={setDefaultCombo}
              value={currentRef?.model || null}
              placeholder={t('models.auto')}
              active={(provider, model) => selected === keyOf(provider.id, model)}
              onPick={(model, provider) => setDefault(provider.id, model)}
              autoLabel={t('models.auto')}
              autoActive={!currentRef}
              onAuto={() => {
                const s = useSettings.getState();
                s.set('defaultModelRef', null);
                s.set('defaultModel', null);
              }}
              triggerClassName="model-picker-trigger settings-model-trigger"
              ariaLabel={t('models.default')}
              align="left"
              width={420}
            />
          </div>
        </section>

        <section className="desk-panel models-smart-panel models-smart" id="set-smart-defaults" aria-labelledby="models-smart-title">
          <div className="desk-panel-head">
            <div className="desk-panel-heading">
              <span className="desk-panel-icon" aria-hidden="true"><Icon name="sparkle" size={15} /></span>
              <div>
                <h2 className="desk-panel-title" id="models-smart-title">{t('models.smartDefaults')}</h2>
                <p className="desk-panel-hint">{t('models.smartDefaultsHint')}</p>
              </div>
            </div>
            <div className="desk-panel-actions">
              <Switch
                checked={settings.smartDefaults}
                onChange={(v) => settings.set('smartDefaults', v)}
                label={t('models.smartDefaults')}
              />
            </div>
          </div>
        </section>
      </div>

      <section className="desk-panel models-catalog-panel" id="set-model-table" aria-labelledby="models-catalog-title">
        <div className="desk-panel-head">
          <div className="desk-panel-heading">
            <span className="desk-panel-icon" aria-hidden="true"><Icon name="cpu" size={15} /></span>
            <div>
              <h2 className="desk-panel-title" id="models-catalog-title">
                {t('models.catalog')} <span className="desk-count">{rows.length}</span>
              </h2>
              <p className="desk-panel-hint">{t('models.catalogHint')}</p>
            </div>
          </div>
        </div>
        <div className="desk-panel-body models-table-body">
          {rows.length === 0 ? (
            <div className="desk-empty">
              <span className="desk-empty-icon" aria-hidden="true"><Icon name="cpu" size={18} /></span>
              <div className="desk-empty-copy"><span>{t('models.none')}</span></div>
            </div>
          ) : (
            <div className="model-table-wrap">
              <table className="model-table">
                <colgroup>
                  <col style={{ width: '32%' }} />
                  <col style={{ width: '10%' }} />
                  <col style={{ width: '11%' }} />
                  <col style={{ width: '9%' }} />
                  <col style={{ width: '13%' }} />
                  <col style={{ width: '25%' }} />
                </colgroup>
                <thead>
                  <tr>
                    <th scope="col">{t('chat.model')}</th>
                    <th scope="col">{t('caps.rowContext')}</th>
                    <th scope="col">{t('caps.rowMaxOut')}</th>
                    <th scope="col">{t('caps.rowReasoning')}</th>
                    <th scope="col">{t('caps.rowCache')}</th>
                    <th scope="col" aria-label={t('models.actions')} />
                  </tr>
                </thead>
                <tbody>
                  {rows.map(({ provider, model }) => {
                    const key = keyOf(provider.id, model);
                    const profile = resolveModelProfile({
                      model,
                      kind: provider.kind || 'auto',
                      baseUrl: provider.baseUrl,
                      local: provider.local,
                      record: settings.modelCaps[key],
                      override: settings.modelOverrides[key],
                      defaultMaxTokens: settings.maxTokens,
                    });
                    const tier = modelTier(profile);
                    const isDefault = selected === key;
                    const cacheLabel =
                      profile.cache.mode === 'auto' ? t('caps.modeAuto')
                        : profile.cache.mode === 'explicit' ? t('caps.modeExplicit')
                          : profile.cache.mode === 'none' ? t('caps.modeNone')
                            : t('caps.modeUnknown');
                    return (
                      <tr key={key} className={isDefault ? 'is-default' : ''}>
                        <td className="mm" data-label={t('chat.model')}>
                          <div className="mm-model">
                            <span className={`mm-tier t-${tier.toLowerCase()}`} title={t('models.sub')}>
                              {tier}
                            </span>
                            <code title={model}>{model}</code>
                          </div>
                          <small title={provider.name}>{provider.name}</small>
                          {errors[key] && (
                            <span className="mm-error" title={errors[key]}>
                              <Icon name="x" size={11} /> {errors[key]}
                            </span>
                          )}
                        </td>
                        <td className="mono" data-label={t('caps.rowContext')}>
                          {profile.contextTokens ? `~${fmt(profile.contextTokens)}` : '—'}
                        </td>
                        <td className="mono" data-label={t('caps.rowMaxOut')}>
                          {fmt(profile.maxOutputTokens)}
                          {profile.maxOutputFromDefault && <small className="dim"> {t('caps.fromDefault')}</small>}
                        </td>
                        <td data-label={t('caps.rowReasoning')}>
                          <span className={`reason-dot ${profile.thinking}`} title={t('caps.rowReasoning')}>
                            {profile.thinking === 'yes' ? '✓' : profile.thinking === 'no' ? '✕' : '?'}
                          </span>
                        </td>
                        <td className="dim" data-label={t('caps.rowCache')}>{cacheLabel}</td>
                        <td className="acts" data-label={t('models.actions')}>
                          <div className="mm-actions">
                            {!isDefault && (
                              <button type="button" className="small ghost" onClick={() => setDefault(provider.id, model)}>
                                {t('models.setDefault')}
                              </button>
                            )}
                            <button
                              type="button"
                              className="small"
                              onClick={() => verify(provider, model)}
                              disabled={busy === key}
                              title={t('caps.verify')}
                              aria-label={t('caps.verify')}
                            >
                              <Icon name="bolt" size={12} /> {busy === key ? '…' : t('caps.verify')}
                            </button>
                            <button
                              type="button"
                              className="small ghost"
                              onClick={() => setEditing({ provider, model })}
                              title={t('models.edit')}
                              aria-label={t('models.edit')}
                            >
                              <Icon name="pencil" size={12} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {editing && (
        <ModelSettingsModal
          provider={editing.provider}
          model={editing.model}
          onClose={() => setEditing(null)}
          onSave={(ov) => {
            const mo = { ...useSettings.getState().modelOverrides };
            const k = modelOverrideKey(editing.provider.id, editing.model);
            if (ov) mo[k] = ov; else delete mo[k];
            useSettings.getState().set('modelOverrides', mo);
            setEditing(null);
            ui.toast(t('toast.saved'), 'ok');
          }}
        />
      )}
    </div>
  );
}
