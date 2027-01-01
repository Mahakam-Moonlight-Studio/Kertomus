import { useEffect, useMemo, useRef, useState } from 'react';
import { useT } from '../i18nReact';
import type { ComboRow, Provider } from '../types';
import { Popover } from './Ui';
import { Icon } from './Icons';
import { groupModelCount, groupModels } from '../lib/modelGroups';
import { isLocalEndpoint } from '../lib/modelCaps';
import { comboEntryLabel, comboModelId, comboUsable } from '../lib/combos';

/**
 * One model picker for every desk. It searches as you type and keeps each
 * provider/API-key connection in its own section, so two keys never turn into
 * one undifferentiated list of model names.
 */
export function ModelPicker({
  providers,
  value,
  onPick,
  combos = [],
  onPickCombo,
  placeholder,
  triggerClassName = 'model-picker-trigger',
  triggerTitle,
  ariaLabel,
  align = 'right',
  width = 380,
  className = '',
  active,
  autoLabel,
  autoActive,
  onAuto,
  disabled
}: {
  providers: Provider[];
  value?: string | null;
  onPick: (model: string, provider: Provider) => void;
  placeholder?: string;
  triggerClassName?: string;
  triggerTitle?: string;
  ariaLabel?: string;
  align?: 'left' | 'right';
  width?: number;
  className?: string;
  /** Settings can disambiguate the same model id on two providers. */
  active?: (provider: Provider, model: string) => boolean;
  autoLabel?: string;
  autoActive?: boolean;
  onAuto?: () => void;
  disabled?: boolean;
  /** Model combos offered above the provider groups. */
  combos?: ComboRow[];
  onPickCombo?: (combo: ComboRow) => void;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  const groups = useMemo(
    () => groupModels(providers, query, { enabledOnly: true }),
    [providers, query]
  );
  const comboList = useMemo(() => {
    if (!onPickCombo) return [];
    const q = query.trim().toLowerCase();
    return combos
      .filter((combo) => comboUsable(combo, providers))
      .filter((combo) => !q
        || combo.name.toLowerCase().includes(q)
        || combo.models.some((m) => `${m.providerId}/${m.model}`.toLowerCase().includes(q)));
  }, [combos, providers, query, onPickCombo]);
  const count = groupModelCount(groups) + comboList.length;
  const comboValue = useMemo(
    () => (onPickCombo ? combos.find((c) => comboModelId(c.id) === value) : undefined),
    [combos, value, onPickCombo]
  );

  useEffect(() => {
    if (!open) return;
    setQuery('');
    const raf = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(raf);
  }, [open]);

  function pick(provider: Provider, model: string) {
    setOpen(false);
    onPick(model, provider);
  }

  function pickCombo(combo: ComboRow) {
    setOpen(false);
    onPickCombo?.(combo);
  }

  const label = comboValue?.name || value || placeholder || t('model.choose');

  return (
    <div className={`model-picker ${className}`.trim()}>
      <button
        type="button"
        className={triggerClassName}
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={ariaLabel || t('model.choose')}
        title={triggerTitle || (value ? (comboValue?.name || value) : t('composer.noModelsTitle'))}
        disabled={disabled}
      >
        <span className="mp-trigger-label">{label}</span>
        <Icon name="chevronDown" size={12} />
      </button>
      <Popover open={open} onClose={() => setOpen(false)} align={align} width={width}>
        <div className="model-picker-menu">
          <div className="mp-search">
            <Icon name="search" size={13} />
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('model.searchPlaceholder')}
              aria-label={t('model.searchPlaceholder')}
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return;
                e.preventDefault();
                if (comboList.length > 0 && groups.length === 0) pickCombo(comboList[0]);
                else {
                  const hit = groups[0];
                  if (hit) pick(hit.provider, hit.models[0]);
                }
              }}
            />
            {query && (
              <button
                type="button"
                className="small ghost"
                aria-label={t('confirm.cancel')}
                onClick={() => { setQuery(''); inputRef.current?.focus(); }}
              >
                <Icon name="x" size={12} />
              </button>
            )}
          </div>

          {onAuto && (
            <button
              type="button"
              className={`mp-auto ${autoActive ? 'active' : ''}`}
              onClick={() => { setOpen(false); onAuto(); }}
            >
              <Icon name="sparkle" size={13} />
              <span>{autoLabel || t('models.auto')}</span>
              {autoActive && <Icon name="check" size={13} />}
            </button>
          )}

          <div className="mp-list" role="listbox" aria-label={t('model.choose')}>
            {comboList.length > 0 && (
              <section className="mp-provider mp-combos">
                <div className="mp-provider-head">
                  <span className="mp-dot combo" aria-hidden="true" />
                  <span className="mp-provider-name">{t('settings.combos')}</span>
                  <span className="mp-provider-count">{comboList.length}</span>
                </div>
                {comboList.map((combo) => {
                  const isActive = value === comboModelId(combo.id);
                  const entries = combo.models.map((m) => comboEntryLabel(m, providers)).join(' → ');
                  return (
                    <button
                      type="button"
                      role="option"
                      aria-selected={isActive}
                      key={combo.id}
                      className={`mp-model mp-combo ${isActive ? 'active' : ''}`}
                      onClick={() => pickCombo(combo)}
                      title={`${combo.name} · ${entries}`}
                    >
                      <span className="mp-model-name mp-combo-name">
                        <Icon name="project" size={12} />
                        <span>{combo.name}</span>
                        <span className="mp-combo-count">{combo.models.length}</span>
                      </span>
                      <span className="mp-combo-meta">
                        {t(combo.strategy === 'roundrobin' ? 'combos.strategy.roundrobin' : 'combos.strategy.fallback')}
                      </span>
                      {isActive && <Icon name="check" size={13} />}
                    </button>
                  );
                })}
              </section>
            )}
            {groups.map(({ provider, models }) => (
              <section className="mp-provider" key={provider.id}>
                <div className="mp-provider-head">
                  <span className="mp-dot" aria-hidden="true" />
                  <span className="mp-provider-name">{provider.name}</span>
                  {isLocalEndpoint(provider.baseUrl, provider.local) && (
                    <span className="mp-local" data-testid="model-picker-local" title={t('providers.localHint')}>
                      <Icon name="cpu" size={9} /> {t('chat.localBadge')}
                    </span>
                  )}
                  <span className="mp-provider-count">
                    {t(models.length === 1 ? 'model.providerOne' : 'model.providerModels').replace('{n}', String(models.length))}
                  </span>
                </div>
                {models.map((model) => {
                  const isActive = active ? active(provider, model) : model === value;
                  return (
                    <button
                      type="button"
                      role="option"
                      aria-selected={isActive}
                      key={`${provider.id}::${model}`}
                      className={`mp-model ${isActive ? 'active' : ''}`}
                      onClick={() => pick(provider, model)}
                      title={`${provider.name} · ${model}`}
                    >
                      <span className="mp-model-name">{model}</span>
                      {isActive && <Icon name="check" size={13} />}
                    </button>
                  );
                })}
              </section>
            ))}
          </div>

          {count === 0 && (
            <div className="mp-empty">
              <Icon name="cpu" size={18} />
              <span>{query.trim() ? t('model.noMatches') : t('model.noModels')}</span>
            </div>
          )}
          <div className="mp-foot">
            <span>{t('model.groupedHint')}</span>
            {query.trim() && <span>{count} {t(count === 1 ? 'model.resultOne' : 'model.results')}</span>}
          </div>
        </div>
      </Popover>
    </div>
  );
}
