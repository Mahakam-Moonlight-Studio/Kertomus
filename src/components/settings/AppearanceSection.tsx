import type { CSSProperties } from 'react';
import { useSettings } from '../../store';
import { useT } from '../../i18nReact';
import { UI_FONTS, sanitizeFontFamily, uiFontStack } from '../../lib/appearance';
import { Icon } from '../Icons';

type RangeStyle = CSSProperties & Record<'--fill', string>;

function fillStyle(value: number, min: number, max: number): RangeStyle {
  const pct = max > min ? Math.round(((value - min) / (max - min)) * 100) : 0;
  return { '--fill': `${Math.max(0, Math.min(100, pct))}%` };
}

// ---------------- Appearance ----------------
const THEMES: Array<{ id: string; name: string; kind: 'auto' | 'kertomus' | 'dark' | 'light'; sw: string[] }> = [
  { id: 'system', name: 'System', kind: 'auto', sw: ['#171512', '#f6f0e3', '#e0a62f'] },
  { id: 'scriptorium', name: 'Scriptorium', kind: 'kertomus', sw: ['#171512', '#27231e', '#e8ab2f'] },
  { id: 'parchment', name: 'Parchment', kind: 'kertomus', sw: ['#f6f0e3', '#efe6d5', '#b07a24'] },
  { id: 'dark-classic', name: 'Dark Classic', kind: 'dark', sw: ['#0b0d12', '#171b26', '#7c5cff'] },
  { id: 'midnight-ink', name: 'Midnight Ink', kind: 'dark', sw: ['#07090f', '#111522', '#7c5cff'] },
  { id: 'nord', name: 'Nord', kind: 'dark', sw: ['#2e3440', '#434c5e', '#88c0d0'] },
  { id: 'dracula', name: 'Dracula', kind: 'dark', sw: ['#282a36', '#343746', '#bd93f9'] },
  { id: 'solarized', name: 'Solarized', kind: 'dark', sw: ['#002b36', '#0a4250', '#b58900'] },
  { id: 'forest', name: 'Forest', kind: 'dark', sw: ['#0f1a14', '#1c2d23', '#3ddc84'] },
  { id: 'rose-dawn', name: 'Rose Dawn', kind: 'dark', sw: ['#1c1116', '#301e28', '#ff6f91'] },
  { id: 'ocean', name: 'Ocean', kind: 'dark', sw: ['#0a1520', '#142839', '#4cc9f0'] },
  { id: 'gruvbox', name: 'Gruvbox', kind: 'dark', sw: ['#1d2021', '#32302f', '#fabd2f'] },
  { id: 'catppuccin', name: 'Catppuccin', kind: 'dark', sw: ['#1e1e2e', '#313244', '#cba6f7'] },
  { id: 'sepia', name: 'Sepia', kind: 'light', sw: ['#f4ecd8', '#e4d6b8', '#8b5e34'] },
  { id: 'sandstone', name: 'Sandstone', kind: 'light', sw: ['#f7f2ea', '#efe6d8', '#b45309'] },
  { id: 'light-paper', name: 'Light Paper', kind: 'light', sw: ['#f7f7f5', '#f1f1ee', '#7048e8'] }
];

const ACCENTS = ['#e0a62f', '#7c5cff', '#4cc9f0', '#3ddc84', '#ffb703', '#ff6f91', '#e5484d', '#f5a623', '#06b6d4', '#8b5e34', '#e8e8e8'];

export function AppearanceSection() {
  const t = useT();
  const settings = useSettings();
  return (
    <div className="appearance-page desk-page">
      <header className="desk-head">
        <div className="desk-head-main">
          <h1 className="desk-title">
            <span className="desk-title-icon" aria-hidden="true"><Icon name="sparkle" size={18} /></span>
            <span>{t('settings.appearance')}</span>
          </h1>
          <p className="desk-sub">{t('appearance.sub')}</p>
        </div>
      </header>

      <section className="desk-panel" id="set-theme" aria-labelledby="appearance-theme-title">
        <div className="desk-panel-head">
          <div className="desk-panel-heading">
            <span className="desk-panel-icon" aria-hidden="true"><Icon name="sparkle" size={15} /></span>
            <div>
              <h2 className="desk-panel-title" id="appearance-theme-title">{t('appearance.theme')}</h2>
            </div>
          </div>
        </div>
        <div className="desk-panel-body">
          <div className="brand-look">
            <span className="brand-look-icon" aria-hidden="true"><Icon name="sparkle" size={16} /></span>
            <div className="brand-look-copy">
              <b>{t('appearance.brandLook')}</b>
              <div className="hint">{t('appearance.brandLookHint')}</div>
            </div>
            <button
              type="button"
              className="small"
              onClick={() => {
                settings.set('theme', 'scriptorium');
                settings.set('accent', '#e0a62f');
              }}
            >
              <Icon name="sparkle" size={13} /> {t('appearance.brandLookApply')}
            </button>
          </div>
          <div className="theme-grid">
            {THEMES.map((th) => {
              const active = settings.theme === th.id;
              return (
                <button
                  type="button"
                  key={th.id}
                  className={`theme-swatch ${active ? 'active' : ''}`}
                  aria-pressed={active}
                  onClick={() => settings.set('theme', th.id)}
                >
                  {active && <span className="theme-check" aria-hidden="true"><Icon name="check" size={11} /></span>}
                  <span className="sw" aria-hidden="true">
                    {th.sw.map((c, i) => <i key={i} style={{ background: c }} />)}
                  </span>
                  <span className="nm">{th.name}</span>
                  <span className="md">{t(`appearance.kind.${th.kind}`)}</span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      <section className="desk-panel" id="set-ui-font" aria-labelledby="appearance-font-title">
        <div className="desk-panel-head">
          <div className="desk-panel-heading">
            <span className="desk-panel-icon" aria-hidden="true"><Icon name="quill" size={15} /></span>
            <div>
              <h2 className="desk-panel-title" id="appearance-font-title">{t('appearance.uiFont')}</h2>
              <p className="desk-panel-hint">{t('appearance.uiFontHint')}</p>
            </div>
          </div>
        </div>
        <div className="desk-panel-body">
          <div className="font-grid">
            {UI_FONTS.map((font) => {
              const active = settings.uiFont === font.id;
              return (
                <button
                  type="button"
                  key={font.id}
                  className={`font-choice ${active ? 'active' : ''}`}
                  aria-pressed={active}
                  onClick={() => settings.set('uiFont', font.id)}
                  title={font.preview}
                >
                  <b style={{ fontFamily: uiFontStack(font.id, settings.uiFontCustom) }}>Aa</b>
                  <span>{t(font.labelKey)}</span>
                </button>
              );
            })}
          </div>
          {settings.uiFont === 'custom' && (
            <div className="desk-field appearance-custom-font">
              <label htmlFor="appearance-custom-font">{t('appearance.font.customHint')}</label>
              <input
                id="appearance-custom-font"
                value={settings.uiFontCustom}
                onChange={(e) => settings.set('uiFontCustom', sanitizeFontFamily(e.target.value))}
                placeholder="'Atkinson Hyperlegible', 'Segoe UI', sans-serif"
                maxLength={160}
              />
            </div>
          )}
          <div className="font-sample" style={{ fontFamily: uiFontStack(settings.uiFont, settings.uiFontCustom) }}>
            {t('appearance.font.sample')}
          </div>
        </div>
      </section>

      <div className="appearance-reading-grid">
        <section className="desk-panel" id="set-accent" aria-labelledby="appearance-accent-title">
          <div className="desk-panel-head">
            <div className="desk-panel-heading">
              <span className="desk-panel-icon" aria-hidden="true"><Icon name="tag" size={15} /></span>
              <div>
                <h2 className="desk-panel-title" id="appearance-accent-title">{t('appearance.accent')}</h2>
                <p className="desk-panel-hint">{t('appearance.accentHint')}</p>
              </div>
            </div>
          </div>
          <div className="desk-panel-body">
            <div className="accent-row">
              {ACCENTS.map((c) => {
                const active = settings.accent === c;
                return (
                  <button
                    type="button"
                    key={c}
                    className={`accent-dot ${active ? 'active' : ''}`}
                    style={{ background: c }}
                    aria-label={`${t('appearance.accent')} ${c}`}
                    aria-pressed={active}
                    title={c}
                    onClick={() => settings.set('accent', c)}
                  />
                );
              })}
            </div>
          </div>
        </section>

        <section className="desk-panel" id="set-font-size" aria-labelledby="appearance-fontsize-title">
          <div className="desk-panel-head">
            <div className="desk-panel-heading">
              <span className="desk-panel-icon" aria-hidden="true"><Icon name="file" size={15} /></span>
              <div>
                <h2 className="desk-panel-title" id="appearance-fontsize-title">{t('appearance.font')}</h2>
              </div>
            </div>
          </div>
          <div className="desk-panel-body">
            <div className="desk-range-block">
              <div className="desk-range-head end">
                <span className="desk-value-chip">{settings.chatFontSize}px</span>
              </div>
              <input
                id="appearance-chat-font-size"
                className="desk-range"
                type="range"
                min={12}
                max={20}
                value={settings.chatFontSize}
                aria-label={t('appearance.font')}
                aria-valuetext={`${settings.chatFontSize}px`}
                style={fillStyle(settings.chatFontSize, 12, 20)}
                onChange={(e) => settings.set('chatFontSize', Number(e.target.value))}
              />
              <div className="desk-range-scale" aria-hidden="true">
                <span>12px</span>
                <span>20px</span>
              </div>
            </div>
          </div>
        </section>
      </div>

      <section className="desk-panel" id="set-motion" aria-labelledby="appearance-motion-title">
        <div className="desk-panel-head">
          <div className="desk-panel-heading">
            <span className="desk-panel-icon" aria-hidden="true"><Icon name="refresh" size={15} /></span>
            <div>
              <h2 className="desk-panel-title" id="appearance-motion-title">{t('appearance.motion')}</h2>
              <p className="desk-panel-hint">{t('appearance.motionHint')}</p>
            </div>
          </div>
        </div>
        <div className="desk-panel-body">
          <div className="desk-field appearance-motion-field">
            <select
              value={settings.motion}
              aria-label={t('appearance.motion')}
              onChange={(e) => settings.set('motion', e.target.value as 'system' | 'full' | 'reduced')}
            >
              <option value="system">{t('appearance.motion.system')}</option>
              <option value="full">{t('appearance.motion.full')}</option>
              <option value="reduced">{t('appearance.motion.reduced')}</option>
            </select>
          </div>
        </div>
      </section>
    </div>
  );
}
