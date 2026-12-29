import { useState } from 'react';
import { useData, useSettings, useUi, dbCall } from '../../store';
import { useT } from '../../i18nReact';
import { Icon } from '../Icons';
import { Switch } from '../Ui';
import { confirmDialog } from '../TextPrompt';

// ---------------- Memory ----------------
export function MemorySection() {
  const t = useT();
  const { memories } = useData();
  const settings = useSettings();
  const [val, setVal] = useState('');

  async function add() {
    const v = val.trim();
    if (!v) return;
    await dbCall('addMemory', { content: v, source: 'manual' });
    await useData.getState().load();
    setVal('');
  }

  return (
    <div className="memory-page desk-page">
      <header className="desk-head">
        <div className="desk-head-main">
          <h1 className="desk-title">
            <span className="desk-title-icon" aria-hidden="true"><Icon name="memory" size={18} /></span>
            <span>{t('settings.memory')}</span>
          </h1>
          <p className="desk-sub">{t('memory.sub')}</p>
        </div>
      </header>

      <div className="desk-stats memory-stats">
        <div className="style-stat">
          <span className="style-stat-k">{t('memory.saved')}</span>
          <span className="style-stat-v">{memories.length}</span>
        </div>
        <div className="style-stat">
          <span className="style-stat-k">{t('memory.autoShort')}</span>
          <span className={`style-stat-v ${settings.autoMemory ? 'ok' : ''}`}>
            {settings.autoMemory ? t('memory.autoOn') : t('memory.autoOff')}
          </span>
        </div>
      </div>

      <section className="desk-panel" id="set-memory-auto">
        <div className="memory-auto-row">
          <span className="desk-panel-icon" aria-hidden="true"><Icon name="memory" size={15} /></span>
          <div className="memory-auto-copy">
            <b>{t('memory.auto')}</b>
            <span className="hint">{t('memory.autoHint')}</span>
          </div>
          <Switch
            checked={settings.autoMemory}
            onChange={(v) => settings.set('autoMemory', v)}
            label={t('memory.auto')}
          />
        </div>
      </section>

      <section className="desk-panel" id="set-memory-list" aria-labelledby="memory-list-title">
        <div className="desk-panel-head">
          <div className="desk-panel-heading">
            <span className="desk-panel-icon" aria-hidden="true"><Icon name="book" size={15} /></span>
            <div>
              <h2 className="desk-panel-title" id="memory-list-title">
                {t('memory.saved')} <span className="desk-count">{memories.length}</span>
              </h2>
            </div>
          </div>
        </div>
        <div className="desk-panel-body">
          <div className="memory-add-row">
            <input
              value={val}
              placeholder={t('memory.add')}
              aria-label={t('memory.add')}
              onChange={(e) => setVal(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') add(); }}
            />
            <button type="button" className="primary" onClick={add}>
              <Icon name="plus" size={14} /> {t('memory.addBtn')}
            </button>
          </div>

          {memories.length === 0 && (
            <div className="desk-empty">
              <span className="desk-empty-icon" aria-hidden="true"><Icon name="memory" size={18} /></span>
              <div className="desk-empty-copy"><span>{t('memory.empty')}</span></div>
            </div>
          )}

          {memories.length > 0 && (
            <div className="memory-list">
              {memories.map((m) => (
                <div className="memory-item" key={m.id}>
                  <span className="memory-item-icon" aria-hidden="true">
                    <Icon name={m.source === 'agent' ? 'sparkle' : 'memory'} size={14} />
                  </span>
                  <div className="memory-item-main">
                    <div className="c">{m.content}</div>
                    <div className="src">{m.source}</div>
                  </div>
                  <button
                    type="button"
                    className="small danger ghost"
                    title={t('memory.delete')}
                    aria-label={t('memory.delete')}
                    onClick={async () => {
                      await dbCall('deleteMemory', { id: m.id });
                      useData.getState().load();
                    }}
                  >
                    <Icon name="trash" size={13} />
                  </button>
                </div>
              ))}
            </div>
          )}

          {memories.length > 0 && (
            <div className="memory-foot">
              <button
                type="button"
                className="danger"
                onClick={async () => {
                  if (!(await confirmDialog({ title: t('memory.clearConfirm'), danger: true, confirmLabel: t('confirm.delete'), cancelLabel: t('confirm.cancel') }))) return;
                  await dbCall('clearMemories', {});
                  await useData.getState().load();
                  useUi.getState().toast(t('memory.cleared'), 'ok');
                }}
              >
                <Icon name="trash" size={14} /> {t('memory.clearAll')}
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
