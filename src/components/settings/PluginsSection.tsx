import { useEffect, useState } from 'react';
import { useData, useUi, dbCall, uid } from '../../store';
import { useT } from '../../i18nReact';
import { Icon } from '../Icons';
import { Switch } from '../Ui';
import { TrustList } from './TrustList';

// ---------------- Plugins ----------------
const SAMPLE_PLUGIN = `// Kertomus plugin example
context.registerHook('message:new', (payload) => {
  context.log('New AI message in chat ' + payload.chatId);
});
context.registerCommand('greet', () => {
  context.toast('Hello from plugin!');
});`;

export function PluginsSection({ logs, reloadLogs }: { logs: string[]; reloadLogs: () => void }) {
  const t = useT();
  const ui = useUi();
  const { plugins } = useData();
  const [sel, setSel] = useState<string | null>(null);
  const current = plugins.find((p) => p.id === sel) || null;
  const [draft, setDraft] = useState<{ name: string; code: string }>({ name: '', code: '' });
  const [loaded, setLoaded] = useState<any[]>([]);

  useEffect(() => {
    if (current) setDraft({ name: current.name, code: current.code });
  }, [sel]);

  const refreshLoaded = () => {
    window.inkwell.listLoadedPlugins().then((r) => setLoaded(r.data || [])).catch(() => {});
  };
  useEffect(refreshLoaded, [plugins]);

  async function save() {
    await dbCall('savePlugin', { id: current?.id || uid(), name: draft.name || 'plugin', code: draft.code, enabled: current ? Number(current.enabled) === 1 : true });
    await useData.getState().load();
    await window.inkwell.reloadPlugins();
    refreshLoaded();
    reloadLogs();
    ui.toast(t('plugins.saved'), 'ok');
  }

  const totalCommands = loaded.reduce((n, l) => n + (Array.isArray(l.commands) ? l.commands.length : 0), 0);

  return (
    <div id="set-plugins-list" className="plugins-page desk-page">
      <header className="desk-head">
        <div className="desk-head-main">
          <h1 className="desk-title">
            <span className="desk-title-icon" aria-hidden="true"><Icon name="plug" size={18} /></span>
            <span>{t('settings.plugins')}</span>
          </h1>
          <p className="desk-sub">{t('plugins.sub')}</p>
        </div>
        <div className="desk-actions">
          <button
            type="button"
            className="ghost"
            onClick={async () => {
              const r = await window.inkwell.reloadPlugins();
              setLoaded(r.data || []);
              reloadLogs();
              ui.toast(t('plugins.reload'), 'ok');
            }}
          >
            <Icon name="refresh" size={14} /> {t('plugins.reload')}
          </button>
          <button
            type="button"
            className="primary"
            onClick={async () => {
              const id = uid();
              await dbCall('savePlugin', { id, name: 'new-plugin', code: SAMPLE_PLUGIN, enabled: 1 });
              await useData.getState().load();
              setSel(id);
            }}
          >
            <Icon name="plus" size={14} /> {t('plugins.add')}
          </button>
        </div>
      </header>

      <div className="desk-stats plugins-stats">
        <div className="style-stat">
          <span className="style-stat-k">{t('plugins.stats.installed')}</span>
          <span className="style-stat-v">{plugins.length}</span>
        </div>
        <div className="style-stat">
          <span className="style-stat-k">{t('plugins.stats.loaded')}</span>
          <span className="style-stat-v">{loaded.length}</span>
        </div>
        <div className="style-stat">
          <span className="style-stat-k">{t('plugins.stats.commands')}</span>
          <span className="style-stat-v">{totalCommands}</span>
        </div>
      </div>

      <div className="plugins-workbench">
        <div className="plugins-col">
          <section className="desk-panel plugins-list-panel" aria-labelledby="plugins-list-title">
            <div className="desk-panel-head">
              <div className="desk-panel-heading">
                <span className="desk-panel-icon" aria-hidden="true"><Icon name="plug" size={15} /></span>
                <div>
                  <h2 className="desk-panel-title" id="plugins-list-title">
                    {t('plugins.list')} <span className="desk-count">{plugins.length}</span>
                  </h2>
                  <p className="desk-panel-hint">{t('plugins.listHint')}</p>
                </div>
              </div>
            </div>
            <div className="desk-panel-body plugins-list-body">
              {plugins.length === 0 && (
                <div className="desk-empty">
                  <span className="desk-empty-icon" aria-hidden="true"><Icon name="plug" size={18} /></span>
                  <div className="desk-empty-copy"><span>{t('plugins.empty')}</span></div>
                </div>
              )}
              {plugins.map((p) => {
                const info = loaded.find((l) => l.id === p.id);
                const summary = [...(info?.commands || []), ...(info?.hooks || [])].join(', ');
                return (
                  <div
                    className={`list-row plugin-row ${sel === p.id ? 'selected' : ''}`}
                    key={p.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => setSel(p.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSel(p.id);
                      }
                    }}
                  >
                    <span className="plugin-row-icon" aria-hidden="true"><Icon name="plug" size={14} /></span>
                    <span className="plugin-row-main">
                      <span className="t">{p.name}</span>
                      <small>{summary || t('plugins.notLoaded')}</small>
                    </span>
                    <span className="plugin-row-switch" onClick={(e) => e.stopPropagation()} title={t('plugins.enabled')}>
                      <Switch
                        checked={Number(p.enabled) === 1}
                        onChange={async (v) => {
                          await dbCall('savePlugin', { id: p.id, name: p.name, code: p.code, enabled: v });
                          await useData.getState().load();
                          await window.inkwell.reloadPlugins();
                          refreshLoaded();
                          reloadLogs();
                        }}
                        label={t('plugins.enabled')}
                      />
                    </span>
                    <button
                      type="button"
                      className="small"
                      onClick={(e) => { e.stopPropagation(); setSel(p.id); }}
                      title={t('models.edit')}
                      aria-label={t('models.edit')}
                    >
                      <Icon name="pencil" size={13} />
                    </button>
                    <button
                      type="button"
                      className="small danger"
                      onClick={async (e) => {
                        e.stopPropagation();
                        await dbCall('deletePlugin', { id: p.id });
                        if (sel === p.id) setSel(null);
                        await useData.getState().load();
                        await window.inkwell.reloadPlugins();
                        refreshLoaded();
                      }}
                      title={t('plugins.delete')}
                      aria-label={t('plugins.delete')}
                    >
                      <Icon name="trash" size={13} />
                    </button>
                  </div>
                );
              })}

              {loaded.length > 0 && (
                <div className="plugin-loaded">
                  <div className="plugin-loaded-head">
                    <span>{t('plugins.commandsTitle')}</span>
                    <span className="desk-count">{totalCommands}</span>
                  </div>
                  {loaded.map((l) => (
                    <div key={l.id} className="plugin-loaded-row">
                      <div className="plugin-loaded-info">
                        <b>{l.name}</b>
                        <small>{(l.hooks || []).join(', ') || '—'}</small>
                      </div>
                      <div className="plugin-loaded-commands">
                        {(l.commands || []).map((c: string) => (
                          <button
                            type="button"
                            key={c}
                            className="small"
                            onClick={() => window.inkwell.runPlugin(l.id, c)}
                          >
                            <Icon name="send" size={12} /> {c}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          <section className="desk-panel plugins-logs-panel" id="set-plugin-logs" aria-labelledby="plugins-logs-title">
            <div className="desk-panel-head">
              <div className="desk-panel-heading">
                <span className="desk-panel-icon" aria-hidden="true"><Icon name="file" size={15} /></span>
                <div>
                  <h2 className="desk-panel-title" id="plugins-logs-title">{t('plugins.logs')}</h2>
                </div>
              </div>
              <div className="desk-panel-actions">
                <button
                  type="button"
                  className="small ghost"
                  onClick={reloadLogs}
                  title={t('data.refresh')}
                  aria-label={t('data.refresh')}
                >
                  <Icon name="refresh" size={13} />
                </button>
              </div>
            </div>
            <div className="desk-panel-body plugin-logs-body">
              <pre className="plugin-logs">{logs.join('\n') || '—'}</pre>
            </div>
          </section>
        </div>

        <div className="plugins-col">
          <section className={`desk-panel plugins-editor-panel ${current ? '' : 'is-empty'}`} aria-labelledby="plugins-editor-title">
            <div className="desk-panel-head">
              <div className="desk-panel-heading">
                <span className="desk-panel-icon" aria-hidden="true"><Icon name="pencil" size={15} /></span>
                <div>
                  <h2 className="desk-panel-title" id="plugins-editor-title">
                    {t('plugins.editor')}
                    {current && <span className="desk-count">{current.name}</span>}
                  </h2>
                </div>
              </div>
            </div>
            <div className="desk-panel-body">
              {current ? (
                <div className="plugin-editor">
                  <div className="desk-field">
                    <label htmlFor="plugin-name">{t('plugins.name')}</label>
                    <input
                      id="plugin-name"
                      value={draft.name}
                      onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                    />
                  </div>
                  <div className="desk-field">
                    <label htmlFor="plugin-code">{t('plugins.code')}</label>
                    <textarea
                      id="plugin-code"
                      rows={14}
                      value={draft.code}
                      onChange={(e) => setDraft({ ...draft, code: e.target.value })}
                    />
                  </div>
                  <div className="plugin-editor-foot">
                    <button type="button" className="primary" onClick={save}>
                      <Icon name="check" size={14} /> {t('plugins.save')}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="plugin-editor-empty">
                  <span className="desk-empty-icon" aria-hidden="true"><Icon name="plug" size={20} /></span>
                  <b>{t('plugins.editor')}</b>
                  <span>{t('plugins.editorEmpty')}</span>
                </div>
              )}
            </div>
          </section>
          <TrustList kind="plugin" version={plugins} />
        </div>
      </div>
    </div>
  );
}
