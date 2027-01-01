import { useEffect, useState } from 'react';
import { useData, useSettings, useUi, dbCall } from '../../store';
import { useT } from '../../i18nReact';
import { Icon } from '../Icons';
import { confirmDialog } from '../TextPrompt';
import { useVerifyStore } from '../../verifyStore';
import { ModelStatusBar } from '../ModelStatusBar';
import { ModelCapabilityCard } from '../ModelCapabilityCard';
import { SmartSetupCard } from './SmartSetupCard';
import { isLocalEndpoint } from '../../lib/modelCaps';
import type { Provider, ProviderPreset, PresetRefreshResult } from '../../types';

// ---------------- Providers ----------------
function ModelTagList({ provider, onRemove, onVerify }: {
  provider: Provider;
  onRemove: (p: Provider, model: string) => void;
  onVerify: (p: Provider, model: string) => void;
}) {
  const t = useT();
  const { results, pending } = useVerifyStore();
  const models = Array.isArray(provider.models) ? provider.models : [];
  return (
    <div className="model-tags">
      {models.map((m) => {
        const vkey = `${provider.id}::${m}`;
        const vr = results[vkey];
        const checking = pending.has(vkey);
        return (
          <span key={m} className={`model-tag ${checking ? 'checking' : ''}`}>
            {m}
            {vr && (
              <em className={vr.ok ? 'ok' : 'bad'} style={{ fontStyle: 'normal' }}>
                {vr.ok ? `${vr.latencyMs}ms` : t('providers.verifyFail')}
              </em>
            )}
            <button
              title={checking ? t('providers.verifying') : t('providers.verifyDetail')}
              disabled={checking}
              onClick={() => onVerify(provider, m)}
            >
              <Icon name="bolt" size={12} />
            </button>
            <button title="Remove" onClick={() => onRemove(provider, m)}><Icon name="x" size={12} /></button>
          </span>
        );
      })}
      {models.length === 0 && <span className="hint">{t('providers.fetch')} / {t('providers.addModel')}</span>}
    </div>
  );
}

function KeyValidation({ provider, onBefore }: { provider: Provider; onBefore?: () => Promise<boolean> }) {
  const t = useT();
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string; method: string } | null>(null);

  async function run() {
    setChecking(true);
    setResult(null);
    try {
      // Save first: validating used to run against the LAST persisted key, so a
      // freshly typed key was never tested — and the next store refresh put the
      // old (often empty) value back in the input, which looked like the key
      // had been wiped by the button.
      if (onBefore) {
        const saved = await onBefore();
        if (!saved) { setResult({ ok: false, message: t('providers.baseUrl') + ' is required', method: '' }); return; }
      }
      const res = await window.inkwell.validateKey({ ...provider, kind: (provider as any).kind || 'auto' });
      if (res.ok && res.data) {
        setResult({ ok: res.data.ok, message: res.data.message, method: res.data.method });
      } else {
        setResult({ ok: false, message: res.error || 'validation failed', method: '' });
      }
    } catch (err: any) {
      setResult({ ok: false, message: err?.message || String(err), method: '' });
    } finally {
      setChecking(false);
    }
  }

  return (
    <div className="key-validation">
      <button className="small" onClick={run} disabled={checking}>
        <Icon name="check" size={13} /> {checking ? t('providers.validating') : t('providers.validateKey')}
      </button>
      {result && (
        <span className={`key-result ${result.ok ? 'ok' : 'bad'}`} title={result.method}>
          <Icon name={result.ok ? 'check' : 'x'} size={12} /> {result.message}
        </span>
      )}
    </div>
  );
}

function VerifyFailures({ providerId }: { providerId: string }) {
  const { results } = useVerifyStore();
  const prefix = providerId + '::';
  const fails = Object.entries(results).filter(([k, v]) => !v.ok && k.startsWith(prefix));
  if (!fails.length) return null;
  return (
    <div className="hint" style={{ color: 'var(--danger, #e5484d)' }}>
      {fails.map(([k, v]) => (
        <div key={k}><Icon name="bolt" size={12} /> {k.slice(prefix.length)}: {v.error}</div>
      ))}
    </div>
  );
}

function hostOf(raw: string): string {
  try {
    return new URL(raw.includes('://') ? raw : `https://${raw}`).host.toLowerCase();
  } catch {
    return '';
  }
}

function presetInitials(name: string): string {
  const words = name.replace(/\(.*?\)/g, '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '?';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

export function ProvidersSection() {
  const t = useT();
  const ui = useUi();
  const settings = useSettings();
  const { providers } = useData();
  const [list, setList] = useState<Provider[]>([]);
  const [manualModel, setManualModel] = useState<Record<string, string>>({});
  const [presets, setPresets] = useState<ProviderPreset[]>([]);
  const [selectedPreset, setSelectedPreset] = useState('');
  const [query, setQuery] = useState('');
  const results = useVerifyStore((s) => s.results);
  const verifying = useVerifyStore((s) => s.verifying);

  useEffect(() => setList((cur) => providers.map((p) => {
    const local = cur.find((x) => x.id === p.id);
    if (!local) return { ...p };
    // Keep what the user is typing. A store refresh (validation, fetch models,
    // a health sweep) used to overwrite an unsaved key, name or endpoint with
    // the stored row, which made the API key look like it vanished.
    return {
      ...p,
      name: local.name,
      baseUrl: local.baseUrl,
      // The stored key never reaches the renderer; `local.apiKey` is only what
      // the user has typed here since the card mounted.
      apiKey: local.apiKey || '',
      kind: local.kind,
      local: local.local
    };
  })), [providers]);

  useEffect(() => {
    window.inkwell.providerPresets().then((r) => setPresets(r.data || [])).catch(() => {});
  }, []);

  async function addCustom(kind: 'openai' | 'anthropic') {
    await dbCall('createProvider', {
      name: kind === 'anthropic' ? 'Anthropic-compatible' : 'OpenAI-compatible',
      baseUrl: kind === 'anthropic' ? 'https://api.anthropic.com/v1' : 'https://api.openai.com/v1',
      apiKey: '',
      models: [],
      kind,
      local: false
    });
    await useData.getState().load();
  }

  async function persist(p: Provider): Promise<boolean> {
    if (!p.baseUrl.trim()) {
      ui.toast(t('providers.baseUrl') + ' is required', 'error');
      return false;
    }
    await dbCall('updateProvider', {
      // null means "keep the stored key" — an empty string would wipe it.
      id: p.id, name: p.name, baseUrl: p.baseUrl.trim(),
      apiKey: p.apiKey && p.apiKey.trim() ? p.apiKey : null,
      enabled: p.enabled === true || p.enabled === 1, models: Array.isArray(p.models) ? p.models : [],
      kind: (p as any).kind || 'auto', local: !!p.local
    });
    await useData.getState().load();
    return true;
  }

  async function test(p: Provider) {
    if (!(await persist(p))) return;
    ui.toast(t('providers.fetching'));
    const res = await window.inkwell.fetchModels({ ...p, kind: (p as any).kind || 'auto' });
    if (res.ok && res.data) {
      setList((ls) => ls.map((x) => (x.id === p.id ? { ...x, models: res.data! } : x)));
      await dbCall('updateProvider', {
        // null means "keep the stored key" — an empty string would wipe it.
      id: p.id, name: p.name, baseUrl: p.baseUrl.trim(),
      apiKey: p.apiKey && p.apiKey.trim() ? p.apiKey : null,
        enabled: p.enabled === true || p.enabled === 1, models: res.data, kind: (p as any).kind || 'auto', local: !!p.local
      });
      await useData.getState().load();
      ui.toast(`${t('providers.testOk')} — ${res.data.length} models`, 'ok');
    } else {
      ui.toast(`${t('providers.testFail')}: ${res.error}`, 'error');
    }
  }

  async function remove(id: string) {
    if (!(await confirmDialog({ title: t('providers.delete') + '?', danger: true, confirmLabel: t('confirm.delete'), cancelLabel: t('confirm.cancel') }))) return;
    await dbCall('deleteProvider', { id });
    await useData.getState().load();
    ui.toast(t('toast.deleted'), 'ok');
  }

  async function addPreset(pr: ProviderPreset | undefined) {
    if (!pr) return;
    await dbCall('createProvider', {
      name: pr.name, baseUrl: pr.baseUrl, apiKey: '',
      models: pr.models.map((m) => m.id), kind: pr.kind,
      // Presets that point at loopback/LAN are local automatically; a preset
      // behind a public tunnel can still be marked by hand afterwards.
      local: isLocalEndpoint(pr.baseUrl)
    });
    await useData.getState().load();
    ui.toast(`${pr.name} — ${pr.needsKey ? t('providers.presetKeyNeeded') : t('providers.presetLocal')}`, 'ok');
  }

  async function verifyOneModel(p: Provider, model: string) {
    await useVerifyStore.getState().verify(p, model);
  }

  async function verifyAll() {
    if (!providers.length) return;
    const enabled = providers.filter((p) => p.enabled);
    if (!enabled.reduce((a, p) => a + (Array.isArray(p.models) ? p.models.length : 0), 0)) {
      ui.toast(t('providers.verifyNone'), 'error');
      return;
    }
    ui.toast(t('providers.verifyAllRunning'));
    await useVerifyStore.getState().verifyAll(enabled);
    const rs = useVerifyStore.getState().results;
    // Count only models belonging to the providers just verified —
    // Object.values(rs) also holds stale entries from deleted providers,
    // which skewed the ok/total ratio.
    const entries = enabled
      .flatMap((p) => (Array.isArray(p.models) ? p.models : []).map((m) => rs[`${p.id}::${m}`]))
      .filter(Boolean);
    const okCount = entries.filter((e) => e.ok).length;
    ui.toast(`${t('providers.verifyAllDone')}: ${okCount}/${entries.length} ${t('providers.verifyOk')}`, okCount === entries.length ? 'ok' : 'error');
  }

  async function resetHealth() {
    if (!(await confirmDialog({ title: t('health.resetConfirm'), danger: true, confirmLabel: t('confirm.ok'), cancelLabel: t('confirm.cancel') }))) return;
    useVerifyStore.getState().clear();
    ui.toast(t('health.resetDone'), 'ok');
  }

  // Verify just ONE provider (reuses the same capped sweep + global Stop).
  async function verifyProvider(p: Provider) {
    const models = Array.isArray(p.models) ? p.models : [];
    if (!models.length) { ui.toast(`${p.name}: ${t('providers.verifyNone')}`, 'error'); return; }
    ui.toast(`${t('providers.verifyAllRunning')} — ${p.name}`);
    await useVerifyStore.getState().verifyAll([p]);
    const rs = useVerifyStore.getState().results;
    const entries = models.map((m) => rs[`${p.id}::${m}`]).filter(Boolean);
    const okCount = entries.filter((e) => e.ok).length;
    ui.toast(`${p.name}: ${okCount}/${entries.length} ${t('providers.verifyOk')}`, okCount === entries.length ? 'ok' : 'error');
  }

  async function refreshPresets() {
    ui.toast(t('providers.refreshing'));
    const res = await window.inkwell.refreshPresets(providers.map((p) => ({ ...p, kind: (p as any).kind || 'auto' })));
    if (res.ok && res.data) {
      window.inkwell.providerPresets().then((r) => setPresets(r.data || [])).catch(() => {});
      const failed = res.data.filter((r: PresetRefreshResult) => !r.ok);
      if (failed.length) {
        ui.toast(`${t('providers.refreshPartial')}: ${failed.map((f: PresetRefreshResult) => f.presetName).join(', ')}`, 'error');
      } else {
        ui.toast(t('providers.refreshDone'), 'ok');
      }
    } else {
      ui.toast(`${t('providers.refreshFail')}: ${res.error}`, 'error');
    }
  }

  function addManualModel(p: Provider) {
    const m = (manualModel[p.id] || '').trim();
    if (!m) return;
    setList((ls) => ls.map((x) => (x.id === p.id && !(x.models as string[]).includes(m) ? { ...x, models: [...(x.models as string[]), m] } : x)));
    setManualModel((s) => ({ ...s, [p.id]: '' }));
  }

  function removeModel(p: Provider, model: string) {
    setList((ls) => ls.map((x) => (x.id === p.id ? { ...x, models: (x.models as string[]).filter((mm) => mm !== model) } : x)));
  }

  function statusOf(p: Provider): { tone: 'ok' | 'bad' | 'warn' | 'off' | 'idle'; text: string } {
    const models = Array.isArray(p.models) ? p.models : [];
    const ok = models.filter((m) => results[`${p.id}::${m}`]?.ok).length;
    const fail = models.filter((m) => results[`${p.id}::${m}`] && !results[`${p.id}::${m}`]?.ok).length;
    if (!p.enabled) return { tone: 'off', text: t('providers.statusOff') };
    if (fail) return { tone: 'bad', text: t('providers.statusFailed').replace('{n}', String(fail)) };
    if (ok) return { tone: 'ok', text: t('providers.statusWorking').replace('{n}', String(ok)) };
    if (models.length) return { tone: 'idle', text: t('providers.statusModels').replace('{n}', String(models.length)) };
    return { tone: 'warn', text: t('providers.statusNoModels') };
  }

  function presetAdded(pr: ProviderPreset): boolean {
    const host = hostOf(pr.baseUrl);
    return !!host && providers.some((p) => hostOf(p.baseUrl) === host);
  }

  const q = query.trim().toLowerCase();
  const filteredProviders = q
    ? list.filter((p) =>
        [p.name, p.baseUrl, (p as any).kind || '', p.local ? 'local' : '', ...(Array.isArray(p.models) ? p.models : [])]
          .join(' ')
          .toLowerCase()
          .includes(q))
    : list;
  const filteredPresets = q
    ? presets.filter((pr) =>
        [pr.name, pr.baseUrl, ...pr.models.map((m) => m.id)].join(' ').toLowerCase().includes(q))
    : presets;
  const apiPresets = filteredPresets.filter((pr) => pr.needsKey);
  const localPresets = filteredPresets.filter((pr) => !pr.needsKey);
  const selectedPresetObj = presets.find((x) => x.id === selectedPreset);

  function renderPresetGroup(title: string, group: ProviderPreset[]) {
    if (!group.length) return null;
    return (
      <div className="provider-preset-group">
        <h3 className="provider-group-title">
          {title} <span className="desk-count">{group.length}</span>
        </h3>
        <div className="preset-grid">
          {group.map((pr) => {
            const added = presetAdded(pr);
            return (
              <button
                type="button"
                key={pr.id}
                className={`preset-card ${added ? 'is-added' : ''}`}
                onClick={() => { void addPreset(pr); }}
                title={pr.baseUrl}
                aria-label={`${added ? t('providers.added') : t('providers.add')}: ${pr.name}`}
              >
                <span className="preset-logo" aria-hidden="true">{presetInitials(pr.name)}</span>
                <span className="preset-copy">
                  <b>{pr.name}</b>
                  <span className="preset-meta">
                    {pr.kind === 'anthropic' ? 'Anthropic' : 'OpenAI'}
                    {' · '}
                    {t('providers.statusModels').replace('{n}', String(pr.models.length))}
                  </span>
                </span>
                <span className={`preset-badge ${added ? 'added' : ''}`}>
                  <Icon name={added ? 'check' : 'plus'} size={11} />
                  {added ? t('providers.added') : t('providers.add')}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="providers-page desk-page">
      <header className="desk-head">
        <div className="desk-head-main">
          <h1 className="desk-title">
            <span className="desk-title-icon" aria-hidden="true"><Icon name="plug" size={18} /></span>
            <span>{t('settings.providers')}</span>
            <span className="desk-count">{list.length}</span>
          </h1>
          <p className="desk-sub">{t('providers.sub')}</p>
        </div>
        <div className="desk-actions providers-head-actions">
          <div className="providers-search">
            <Icon name="search" size={13} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('providers.search')}
              aria-label={t('providers.search')}
            />
            {query && (
              <button type="button" className="small ghost" onClick={() => setQuery('')} aria-label={t('confirm.cancel')}>
                <Icon name="x" size={12} />
              </button>
            )}
          </div>
          <button type="button" className="primary" id="set-provider-add-custom" onClick={() => { void addCustom('openai'); }}>
            <Icon name="plus" size={14} /> {t('providers.addOpenAi')}
          </button>
          <button type="button" className="ghost" onClick={() => { void addCustom('anthropic'); }}>
            <Icon name="plus" size={14} /> {t('providers.addAnthropic')}
          </button>
        </div>
      </header>

      {/* Guided path: preset → key → test → default model → verify. */}
      <SmartSetupCard />

      <section className="desk-panel provider-gallery" aria-labelledby="provider-gallery-title">
        <div className="desk-panel-head">
          <div className="desk-panel-heading">
            <span className="desk-panel-icon" aria-hidden="true"><Icon name="server" size={15} /></span>
            <div>
              <h2 className="desk-panel-title" id="provider-gallery-title">
                {t('providers.gallery')} <span className="desk-count">{presets.length}</span>
              </h2>
              <p className="desk-panel-hint">{t('providers.galleryHint')}</p>
            </div>
          </div>
          <div className="desk-panel-actions">
            <button type="button" className="small ghost" onClick={() => { void refreshPresets(); }} title={t('providers.refreshHint')}>
              <Icon name="refresh" size={13} /> {t('providers.refresh')}
            </button>
          </div>
        </div>
        <div className="desk-panel-body">
          <div className="provider-quick-row" id="set-provider-preset">
            <label htmlFor="provider-quick-select" className="provider-quick-label">{t('providers.presets')}</label>
            <div className="provider-quick-controls">
              <select
                id="provider-quick-select"
                value={selectedPreset}
                onChange={(e) => setSelectedPreset(e.target.value)}
              >
                <option value="">— {t('providers.presets')} —</option>
                {presets.map((pr) => (
                  <option key={pr.id} value={pr.id}>{pr.name}</option>
                ))}
              </select>
              <button
                type="button"
                className="primary"
                id="set-provider-add"
                disabled={!selectedPreset}
                onClick={() => { void addPreset(selectedPresetObj); }}
              >
                <Icon name="plus" size={14} /> {t('providers.add')}
              </button>
            </div>
          </div>
          {selectedPresetObj && (
            <div className="model-tags provider-quick-models">
              {selectedPresetObj.models.map((m) => (
                <span key={m.id} className="model-tag" title={m.note}>{m.id}</span>
              ))}
            </div>
          )}

          {apiPresets.length > 0 && renderPresetGroup(t('providers.group.api'), apiPresets)}
          {localPresets.length > 0 && renderPresetGroup(t('providers.group.local'), localPresets)}
          {presets.length > 0 && apiPresets.length === 0 && localPresets.length === 0 && (
            <div className="desk-empty">
              <span className="desk-empty-icon" aria-hidden="true"><Icon name="search" size={18} /></span>
              <div className="desk-empty-copy"><span>{t('providers.noMatches')}</span></div>
            </div>
          )}
          <div className="hint provider-gallery-hint">{t('providers.presetsHint')}</div>
        </div>
      </section>

      <section className="desk-panel provider-connected-panel" aria-labelledby="provider-connected-title">
        <div className="desk-panel-head">
          <div className="desk-panel-heading">
            <span className="desk-panel-icon" aria-hidden="true"><Icon name="plug" size={15} /></span>
            <div>
              <h2 className="desk-panel-title" id="provider-connected-title">
                {t('providers.connected')} <span className="desk-count">{list.length}</span>
              </h2>
            </div>
          </div>
          <div className="desk-panel-actions">
            {verifying ? (
              <button
                type="button"
                className="small danger"
                onClick={() => useVerifyStore.getState().stopVerifyAll()}
                title={t('providers.verifyStopHint')}
              >
                <Icon name="x" size={13} /> {t('providers.verifyStop')}
              </button>
            ) : (
              <button
                type="button"
                className="small"
                id="set-provider-verify-all"
                onClick={() => { void verifyAll(); }}
                title={t('providers.verifyAllHint')}
              >
                <Icon name="check" size={13} /> {t('providers.verifyAll')}
              </button>
            )}
            <button
              type="button"
              className="small ghost"
              onClick={() => { void resetHealth(); }}
              title={t('health.resetHint')}
            >
              <Icon name="trash" size={13} /> {t('health.reset')}
            </button>
          </div>
        </div>
        <div className="desk-panel-body provider-connected-body">
          {list.length === 0 ? (
            <div className="desk-empty">
              <span className="desk-empty-icon" aria-hidden="true"><Icon name="plug" size={18} /></span>
              <div className="desk-empty-copy">
                <b>{t('providers.empty')}</b>
                <span>{t('providers.galleryHint')}</span>
              </div>
            </div>
          ) : filteredProviders.length === 0 ? (
            <div className="desk-empty">
              <span className="desk-empty-icon" aria-hidden="true"><Icon name="search" size={18} /></span>
              <div className="desk-empty-copy"><span>{t('providers.noMatches')}</span></div>
            </div>
          ) : (
            <>
              <div className="provider-tiles">
                {filteredProviders.map((p) => {
                  const st = statusOf(p);
                  const modelCount = Array.isArray(p.models) ? p.models.length : 0;
                  return (
                    <button
                      type="button"
                      key={p.id}
                      className={`provider-tile ${p.enabled ? '' : 'is-off'}`}
                      onClick={() => {
                        const el = document.getElementById(`provider-card-${p.id}`);
                        if (el) el.scrollIntoView({ block: 'start', behavior: 'smooth' });
                      }}
                      title={`${p.name} · ${p.baseUrl}`}
                      aria-label={`${p.name} — ${st.text}. ${t('providers.editHint')}`}
                    >
                      <span className="provider-tile-logo" aria-hidden="true">{presetInitials(p.name)}</span>
                      <span className="provider-tile-copy">
                        <b className="provider-tile-name">{p.name}</b>
                        <span className={`provider-status ${st.tone}`}>{st.text}</span>
                        <span className="provider-tile-meta">
                          {p.kind === 'anthropic' ? 'Anthropic' : p.kind === 'openai' ? 'OpenAI' : t('providers.kind.auto')}
                          {' · '}
                          {t('providers.statusModels').replace('{n}', String(modelCount))}
                          {p.local ? ` · ${t('chat.localBadge')}` : ''}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="provider-editors">
                {filteredProviders.map((p) => (
                  <div className="provider-card" id={`provider-card-${p.id}`} key={p.id}>
                    <div className="head">
                      <input type="checkbox" checked={!!p.enabled} onChange={(e) => setList((ls) => ls.map((x) => (x.id === p.id ? { ...x, enabled: e.target.checked } : x)))} title={t('providers.enabled')} />
                      <input
                        style={{ flex: 1 }}
                        value={p.name}
                        onChange={(e) => setList((ls) => ls.map((x) => (x.id === p.id ? { ...x, name: e.target.value } : x)))}
                      />
                      <button className="small" onClick={() => test(p)}>{t('providers.test')}</button>
                      <button className="small" onClick={() => verifyProvider(p)} disabled={verifying}
                        title={t('providers.verifyOneHint')} aria-label={t('providers.verifyOne')}>
                        <Icon name="bolt" size={13} />
                      </button>
                      <button className="small danger" onClick={() => remove(p.id)}><Icon name="trash" size={13} /></button>
                    </div>
                    <div className={`provider-lane ${p.local ? 'is-local' : 'is-api'}`} data-testid="provider-lane" title={t('providers.laneHint')}>
                      <span className="pl-label">{t('providers.promptLane')}</span>
                      <span className="pl-value">
                        <Icon name={p.local ? 'cpu' : 'bolt'} size={11} />
                        {p.local ? t('providers.laneLocal') : t('providers.laneApi')}
                      </span>
                    </div>
                    <div className="grid">
                      <div>
                        <label>{t('providers.baseUrl')}</label>
                        <input value={p.baseUrl} onChange={(e) => setList((ls) => ls.map((x) => (x.id === p.id ? { ...x, baseUrl: e.target.value } : x)))} />
                      </div>
                      <div>
                        <label>{t('providers.apiKey')}</label>
                        <input
                          type="password"
                          value={p.apiKey}
                          placeholder={p.hasKey ? '•••••••• saved' : ''}
                          autoComplete="off"
                          onChange={(e) => setList((ls) => ls.map((x) => (x.id === p.id ? { ...x, apiKey: e.target.value } : x)))}
                        />
                        {p.hasKey && !p.apiKey && <div className="hint">{t('providers.keyStored')}</div>}
                      </div>
                      <div className="full">
                        <label>{t('providers.kind')}</label>
                        <select value={(p as any).kind || 'auto'} onChange={(e) => setList((ls) => ls.map((x) => (x.id === p.id ? { ...x, kind: e.target.value as Provider['kind'] } : x)))}>
                          <option value="auto">{t('providers.kind.auto')}</option>
                          <option value="openai">{t('providers.kind.openai')}</option>
                          <option value="anthropic">{t('providers.kind.anthropic')}</option>
                        </select>
                      </div>
                      <div className="full">
                        <label className="toggle" style={{ marginTop: 4 }}>
                          <input
                            data-testid="provider-local"
                            type="checkbox"
                            checked={!!p.local}
                            onChange={(e) => setList((ls) => ls.map((x) => (x.id === p.id ? { ...x, local: e.target.checked } : x)))}
                          />
                          <Icon name="cpu" size={13} /> {t('providers.local')}
                        </label>
                        <div className="hint">{t('providers.localHint')}</div>
                      </div>
                    </div>
                    <KeyValidation provider={p} onBefore={() => persist(p)} />
                    {(Array.isArray(p.models) ? p.models : []).length > 0 && (
                      <ModelCapabilityCard provider={p} preferredModel={settings.defaultModel} />
                    )}
                    <label style={{ marginTop: 8 }}>{t('providers.models')}</label>
                    <ModelTagList provider={p} onRemove={removeModel} onVerify={verifyOneModel} />
                    <VerifyFailures providerId={p.id} />
                    {(Array.isArray(p.models) ? p.models : []).length > 0 && (
                      <div className="model-status-list">
                        {(Array.isArray(p.models) ? p.models : []).slice(0, 8).map((m) => (
                          <div key={m} className="model-status-row">
                            <code>{m}</code>
                            <ModelStatusBar providerId={p.id} model={m} />
                          </div>
                        ))}
                        <div className="hint" style={{ marginTop: 4 }}>{t('health.disclaimer')}</div>
                      </div>
                    )}
                    <div className="row" style={{ marginTop: 8 }}>
                      <input
                        placeholder={t('providers.addModel')}
                        value={manualModel[p.id] || ''}
                        onChange={(e) => setManualModel((s) => ({ ...s, [p.id]: e.target.value }))}
                        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addManualModel(p); } }}
                      />
                      <button className="small" onClick={() => addManualModel(p)}><Icon name="plus" size={13} /></button>
                      <button className="small" data-testid="provider-save" onClick={() => persist(p)}><Icon name="check" size={13} /> {t('toast.saved')}</button>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
