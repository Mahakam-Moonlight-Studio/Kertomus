import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { useData, useSettings } from '../../store';
import { useT } from '../../i18nReact';
import { LANGS, type Lang } from '../../i18n';
import { Icon } from '../Icons';

type RangeStyle = CSSProperties & Record<'--fill', string>;

function fillStyle(value: number, min: number, max: number): RangeStyle {
  const pct = max > min ? Math.round(((value - min) / (max - min)) * 100) : 0;
  return { '--fill': `${Math.max(0, Math.min(100, pct))}%` };
}

/**
 * General is the calm front door: language, simple/advanced chat controls,
 * interface scale, and a compact studio snapshot. Appearance keeps the
 * expressive choices (theme, type, colours); this page keeps the choices
 * every writer needs first.
 */
export function GeneralSection() {
  const t = useT();
  const settings = useSettings();
  const providers = useData((s) => s.providers);
  const projects = useData((s) => s.projects);

  const enabledProviders = providers.filter((p) => p.enabled);
  const modelCount = enabledProviders.reduce(
    (n, p) => n + (Array.isArray(p.models) ? p.models.length : 0),
    0
  );

  // Native zoom rescales the whole window, including the slider under the
  // pointer. Keep the slider live while dragging and commit the zoom once on
  // release so the control never moves out from under the pointer.
  const [scaleDraft, setScaleDraft] = useState(() => Math.round(settings.uiScale * 100));
  const draftRef = useRef(scaleDraft);
  const draggingRef = useRef(false);
  const scaleTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (draggingRef.current) return;
    const pct = Math.round(settings.uiScale * 100);
    draftRef.current = pct;
    setScaleDraft(pct);
  }, [settings.uiScale]);

  useEffect(() => () => {
    if (scaleTimerRef.current !== null) window.clearTimeout(scaleTimerRef.current);
  }, []);

  function commitScale() {
    if (scaleTimerRef.current !== null) {
      window.clearTimeout(scaleTimerRef.current);
      scaleTimerRef.current = null;
    }
    const pct = draftRef.current;
    if (Math.abs(settings.uiScale - pct / 100) > 0.0001) settings.set('uiScale', pct / 100);
  }

  function onScaleInput(value: number) {
    draftRef.current = value;
    setScaleDraft(value);
    if (draggingRef.current) return;
    if (scaleTimerRef.current !== null) window.clearTimeout(scaleTimerRef.current);
    scaleTimerRef.current = window.setTimeout(() => {
      scaleTimerRef.current = null;
      if (!draggingRef.current) commitScale();
    }, 180);
  }

  return (
    <div className="general-settings general-page desk-page">
      <header className="desk-head">
        <div className="desk-head-main">
          <h1 className="desk-title">
            <span className="desk-title-icon" aria-hidden="true"><Icon name="settings" size={18} /></span>
            <span>{t('settings.general')}</span>
          </h1>
          <p className="desk-sub">{t('general.sub')}</p>
        </div>
      </header>

      <section className="desk-panel" id="set-language" aria-labelledby="general-language-title">
        <div className="desk-panel-head">
          <div className="desk-panel-heading">
            <span className="desk-panel-icon" aria-hidden="true"><Icon name="chat" size={15} /></span>
            <div>
              <h2 className="desk-panel-title" id="general-language-title">{t('appearance.language')}</h2>
              <p className="desk-panel-hint">{t('appearance.languageHint')}</p>
            </div>
          </div>
        </div>
        <div className="desk-panel-body">
          <div className="desk-field general-language-field">
            <select
              value={settings.lang}
              onChange={(e) => settings.set('lang', e.target.value as Lang)}
              aria-label={t('appearance.language')}
            >
              {LANGS.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
            </select>
          </div>
        </div>
      </section>

      <section className="desk-panel" id="set-advance-mode" aria-labelledby="general-advance-title">
        <div className="desk-panel-head">
          <div className="desk-panel-heading">
            <span className="desk-panel-icon" aria-hidden="true"><Icon name="sparkle" size={15} /></span>
            <div>
              <h2 className="desk-panel-title" id="general-advance-title">{t('general.chatControls')}</h2>
              <p className="desk-panel-hint">{t('general.chatControlsHint')}</p>
            </div>
          </div>
        </div>
        <div className="desk-panel-body">
          <label className="general-advance-toggle" htmlFor="general-advance-mode">
            <input
              id="general-advance-mode"
              type="checkbox"
              checked={settings.settingsMode === 'advanced'}
              onChange={(e) => settings.set('settingsMode', e.target.checked ? 'advanced' : 'simple')}
            />
            <span className="general-advance-copy">
              <b>{t('general.advanceMode')}</b>
              <small>{t('general.advanceModeHint')}</small>
            </span>
          </label>
        </div>
      </section>

      <section className="desk-panel" id="set-ui-layout" aria-labelledby="general-layout-title">
        <div className="desk-panel-head">
          <div className="desk-panel-heading">
            <span className="desk-panel-icon" aria-hidden="true"><Icon name="panelLeft" size={15} /></span>
            <div>
              <h2 className="desk-panel-title" id="general-layout-title">{t('appearance.uiLayout')}</h2>
              <p className="desk-panel-hint">{t('general.layoutHint')}</p>
            </div>
          </div>
        </div>
        <div className="desk-panel-body">
          <div className="desk-range-block">
            <div className="desk-range-head">
              <label htmlFor="general-ui-scale">{t('appearance.uiScale')}</label>
              <span className="desk-value-chip">{scaleDraft}%</span>
            </div>
            <input
              id="general-ui-scale"
              className="desk-range"
              type="range"
              min={85}
              max={125}
              step={5}
              value={scaleDraft}
              aria-valuetext={`${scaleDraft}%`}
              style={fillStyle(scaleDraft, 85, 125)}
              onChange={(e) => onScaleInput(Number(e.target.value))}
              onPointerDown={(e) => {
                draggingRef.current = true;
                if (scaleTimerRef.current !== null) {
                  window.clearTimeout(scaleTimerRef.current);
                  scaleTimerRef.current = null;
                }
                if (e.currentTarget.setPointerCapture) e.currentTarget.setPointerCapture(e.pointerId);
              }}
              onPointerUp={() => {
                draggingRef.current = false;
                commitScale();
              }}
              onPointerCancel={() => {
                draggingRef.current = false;
                commitScale();
              }}
              onKeyUp={() => commitScale()}
              onBlur={() => {
                draggingRef.current = false;
                commitScale();
              }}
            />
            <div className="desk-range-scale" aria-hidden="true">
              <span>85%</span>
              <span>100%</span>
              <span>125%</span>
            </div>
          </div>
          <div className="general-layout-grid">
            <div className="desk-field">
              <label htmlFor="general-density">{t('appearance.density')}</label>
              <select
                id="general-density"
                value={settings.uiDensity}
                onChange={(e) => settings.set('uiDensity', e.target.value as 'comfortable' | 'compact')}
              >
                <option value="comfortable">{t('appearance.density.comfortable')}</option>
                <option value="compact">{t('appearance.density.compact')}</option>
              </select>
            </div>
            <div className="desk-range-block">
              <div className="desk-range-head">
                <label htmlFor="general-radius">{t('appearance.radius')}</label>
                <span className="desk-value-chip">{settings.uiRadius}px</span>
              </div>
              <input
                id="general-radius"
                className="desk-range"
                type="range"
                min={4}
                max={18}
                value={settings.uiRadius}
                aria-valuetext={`${settings.uiRadius}px`}
                style={fillStyle(settings.uiRadius, 4, 18)}
                onChange={(e) => settings.set('uiRadius', Number(e.target.value))}
              />
              <div className="desk-range-scale" aria-hidden="true">
                <span>4px</span>
                <span>18px</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="desk-panel" id="set-general-overview" aria-labelledby="general-overview-title">
        <div className="desk-panel-head">
          <div className="desk-panel-heading">
            <span className="desk-panel-icon" aria-hidden="true"><Icon name="book" size={15} /></span>
            <div>
              <h2 className="desk-panel-title" id="general-overview-title">{t('general.overview')}</h2>
              <p className="desk-panel-hint">{t('general.overviewHint')}</p>
            </div>
          </div>
        </div>
        <div className="desk-panel-body">
          <div className="general-facts">
            <div className="general-fact">
              <span>{t('general.version')}</span>
              <b>{settings.version ? `v${settings.version}` : '…'}</b>
            </div>
            <div className="general-fact">
              <span>{t('general.providers')}</span>
              <b>{enabledProviders.length}</b>
            </div>
            <div className="general-fact">
              <span>{t('general.models')}</span>
              <b>{modelCount}</b>
            </div>
            <div className="general-fact">
              <span>{t('app.projects')}</span>
              <b>{projects.length}</b>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
