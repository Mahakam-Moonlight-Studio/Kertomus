import { useEffect, useState } from 'react';
import { useData, dbCall, uid, useUi } from '../../store';
import { useT } from '../../i18nReact';
import { Icon } from '../Icons';
import { Modal, Switch } from '../Ui';
import { confirmDialog } from '../TextPrompt';
import type { McpRow, McpServerStatus } from '../../types';
import { TrustList } from './TrustList';

// ---------------- MCP ----------------
const npxArgs = (...args: string[]) => JSON.stringify(['-y', ...args]);

interface McpRecommendation {
  id: string;
  name: string;
  descKey: string;
  command: string;
  args: string;
  icon: Parameters<typeof Icon>[0]['name'];
  tone: 'vault' | 'files' | 'data' | 'web' | 'dev';
}

const MCP_RECOMMENDATIONS: McpRecommendation[] = [
  { id: 'obsidian', name: 'Obsidian vault', descKey: 'mcp.rec.obsidian', command: 'npx', args: npxArgs('@modelcontextprotocol/server-filesystem', 'C:\\path\\to\\YourVault'), icon: 'book', tone: 'vault' },
  { id: 'filesystem', name: 'Filesystem', descKey: 'mcp.rec.filesystem', command: 'npx', args: npxArgs('@modelcontextprotocol/server-filesystem', 'C:\\path\\to\\folder'), icon: 'folderOpen', tone: 'files' },
  { id: 'memory', name: 'Memory', descKey: 'mcp.rec.memory', command: 'npx', args: npxArgs('@modelcontextprotocol/server-memory'), icon: 'memory', tone: 'data' },
  { id: 'fetch', name: 'Fetch', descKey: 'mcp.rec.fetch', command: 'npx', args: npxArgs('@modelcontextprotocol/server-fetch'), icon: 'globe', tone: 'web' },
  { id: 'git', name: 'Git', descKey: 'mcp.rec.git', command: 'npx', args: npxArgs('@modelcontextprotocol/server-git'), icon: 'project', tone: 'dev' },
  { id: 'sqlite', name: 'SQLite', descKey: 'mcp.rec.sqlite', command: 'npx', args: npxArgs('@modelcontextprotocol/server-sqlite', 'C:\\path\\to\\data.db'), icon: 'server', tone: 'data' },
  { id: 'puppeteer', name: 'Puppeteer', descKey: 'mcp.rec.puppeteer', command: 'npx', args: npxArgs('@modelcontextprotocol/server-puppeteer'), icon: 'cpu', tone: 'web' }
];

/**
 * MCP servers (Task 13, desk layout v1.3.8).
 *
 * Definitions live in the database; the bridge lives in the main process. This
 * view is the honest window on both: what is stored, what is actually running,
 * how many tools each server reports, the last error and a filtered log. A
 * stored definition never starts a process — enabling is an explicit action
 * with a trust warning, because an MCP server runs as a local command.
 */
export function McpSection() {
  const t = useT();
  const ui = useUi();
  const { mcpServers } = useData();
  const [rows, setRows] = useState<McpRow[]>([]);
  const [status, setStatus] = useState<Record<string, McpServerStatus>>({});
  const [logOpen, setLogOpen] = useState<string | null>(null);
  const [logs, setLogs] = useState<string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [trustTick, setTrustTick] = useState(0);

  useEffect(() => setRows(mcpServers.map((m) => ({ ...m }))), [mcpServers]);

  async function refreshStatus() {
    try {
      const res = await window.inkwell.mcpList();
      const map: Record<string, McpServerStatus> = {};
      for (const s of res?.data || []) map[s.id] = s;
      setStatus(map);
    } catch { /* plain-browser dev has no bridge */ }
  }
  useEffect(() => { refreshStatus(); }, [mcpServers]);

  async function save(row: McpRow, overrides: Partial<McpRow> = {}) {
    const merged = { ...row, ...overrides };
    let args = merged.args || '[]';
    try { JSON.parse(args); } catch { ui.toast(t('mcp.badArgs'), 'error'); args = '[]'; }
    let env = merged.env || '{}';
    try { JSON.parse(env); } catch { ui.toast(t('mcp.badEnv'), 'error'); env = '{}'; }
    await dbCall('saveMcpServer', {
      id: merged.id, name: merged.name, command: merged.command,
      args, env, enabled: Number(merged.enabled) === 1
    });
    await useData.getState().load();
    // The registry follows the database: enabling starts the process now, and
    // disabling stops it (no restart of the app required).
    try { await window.inkwell.mcpSync(); } catch { /* bridge missing */ }
    setTrustTick((n) => n + 1);
    await refreshStatus();
  }

  async function addServer(def: { name: string; command: string; args: string }) {
    await dbCall('saveMcpServer', { id: uid(), name: def.name, command: def.command, args: def.args, env: '{}', enabled: false });
    await useData.getState().load();
  }

  async function addEmptyServer() {
    await addServer({
      name: 'new-server',
      command: 'npx',
      args: npxArgs('@modelcontextprotocol/server-filesystem', '/path/to/dir')
    });
  }

  async function remove(row: McpRow) {
    const ok = await confirmDialog({
      title: t('mcp.deleteTitle'),
      message: t('mcp.deleteBody').replace('{name}', row.name),
      danger: true,
      confirmLabel: t('confirm.delete'),
      cancelLabel: t('confirm.cancel')
    });
    if (!ok) return;
    await dbCall('deleteMcpServer', { id: row.id });
    await useData.getState().load();
    try { await window.inkwell.mcpSync(); } catch { /* bridge missing */ }
    await refreshStatus();
  }

  async function restart(id: string) {
    setBusy(id);
    try {
      const res = await window.inkwell.mcpRestart(id);
      if (res?.error) ui.toast(res.error, 'error');
      else ui.toast(t('mcp.restarted'), 'ok');
      setTrustTick((n) => n + 1);
      await refreshStatus();
    } finally {
      setBusy(null);
    }
  }

  async function openLogs(id: string) {
    try {
      const res = await window.inkwell.mcpLogs(id);
      setLogs(res?.data || []);
    } catch { setLogs([]); }
    setLogOpen(id);
  }

  async function setEnabled(row: McpRow, next: boolean) {
    await save(row, { enabled: next ? 1 : 0 });
    if (!next) return;
    // The main process is the trust gate: enabling a stored command asks there.
    // If that prompt is cancelled the row has no runtime status — put the
    // switch back off so the stored flag never disagrees with reality.
    try {
      const res = await window.inkwell.mcpList();
      const started = (res?.data || []).some((s) => s.id === row.id);
      if (!started) {
        await dbCall('saveMcpServer', {
          id: row.id, name: row.name, command: row.command,
          args: row.args, env: row.env || '{}', enabled: false
        });
        await useData.getState().load();
        await refreshStatus();
        ui.toast(t('mcp.startCanceled'), 'error');
      }
    } catch { /* bridge missing */ }
  }

  function isDirty(row: McpRow) {
    const saved = mcpServers.find((m) => m.id === row.id) || row;
    return saved.name !== row.name || saved.command !== row.command
      || saved.args !== row.args || (saved.env || '{}') !== (row.env || '{}');
  }

  const statusLabel = (s?: McpServerStatus) => t('mcp.st.' + (s?.status || 'stopped'));
  const available = MCP_RECOMMENDATIONS.filter((r) => !mcpServers.some((m) => m.name === r.name));
  const connectedCount = rows.filter((m) => status[m.id]?.status === 'connected').length;
  const totalTools = rows.reduce((n, m) => n + (status[m.id]?.status === 'connected' ? (status[m.id]?.tools || 0) : 0), 0);

  return (
    <div id="set-mcp-list" className="mcp-page desk-page">
      <header className="desk-head">
        <div className="desk-head-main">
          <h1 className="desk-title">
            <span className="desk-title-icon" aria-hidden="true"><Icon name="server" size={18} /></span>
            <span>{t('settings.mcp')}</span>
          </h1>
          <p className="desk-sub">{t('mcp.sub')}</p>
        </div>
        <div className="desk-actions">
          <button
            type="button"
            className="ghost"
            onClick={async () => { await window.inkwell.mcpSync().catch(() => {}); setTrustTick((n) => n + 1); await refreshStatus(); }}
          >
            <Icon name="refresh" size={13} /> {t('mcp.refresh')}
          </button>
          <button type="button" className="primary" onClick={() => { void addEmptyServer(); }}>
            <Icon name="plus" size={14} /> {t('mcp.add')}
          </button>
        </div>
      </header>

      <div className="mcp-stats">
        <div className="style-stat">
          <span className="style-stat-k">{t('mcp.stats.configured')}</span>
          <span className="style-stat-v">{rows.length}</span>
        </div>
        <div className="style-stat">
          <span className="style-stat-k">{t('mcp.stats.connected')}</span>
          <span className="style-stat-v">{connectedCount}</span>
        </div>
        <div className="style-stat style-stat-wide">
          <span className="style-stat-k">{t('mcp.stats.tools')}</span>
          <span className="style-stat-v">{totalTools}</span>
        </div>
      </div>

      <section className="mcp-panel" aria-labelledby="mcp-servers-heading">
        <div className="mcp-panel-head">
          <h2 className="mcp-panel-title" id="mcp-servers-heading">
            {t('mcp.yourServers')} <span className="desk-count">{rows.length}</span>
          </h2>
        </div>
        <div className="mcp-panel-body">
          {rows.length === 0 && (
            <div className="mcp-empty">
              <span className="mcp-empty-icon" aria-hidden="true"><Icon name="server" size={20} /></span>
              <div className="mcp-empty-copy">
                <b>{t('mcp.emptyTitle')}</b>
                <span>{t('mcp.none')}</span>
              </div>
            </div>
          )}

          {rows.map((m) => {
            const s = status[m.id];
            const enabled = Number(m.enabled) === 1;
            const running = s?.status === 'connected' || s?.status === 'starting';
            const statusKey = s?.status || 'stopped';
            const dirty = isDirty(m);
            return (
              <article className={`mcp-server-card ${enabled ? 'on' : 'off'}`} key={m.id}>
                <div className="mcp-server-top">
                  <div className="mcp-server-state">
                    <span className={`mcp-dot ${statusKey}`} title={statusLabel(s)} aria-label={statusLabel(s)} />
                    <span className={`mcp-state-pill ${statusKey}`}>
                      {statusLabel(s)}{enabled && s ? ` · ${t('mcp.toolCount').replace('{n}', String(s.tools))}` : ''}
                    </span>
                  </div>
                  <input
                    className="mcp-name-input"
                    value={m.name}
                    aria-label={t('mcp.name')}
                    onChange={(e) => setRows((rs) => rs.map((x) => (x.id === m.id ? { ...x, name: e.target.value } : x)))}
                  />
                  {dirty && <span className="mcp-dirty">{t('mcp.unsaved')}</span>}
                  <div className="mcp-card-actions">
                    <button
                      type="button"
                      className="small ghost"
                      disabled={busy === m.id || !enabled}
                      title={t('mcp.restart')}
                      aria-label={t('mcp.restart')}
                      onClick={() => { void restart(m.id); }}
                    >
                      <Icon name="refresh" size={13} />
                    </button>
                    <button
                      type="button"
                      className="small ghost"
                      onClick={() => { void openLogs(m.id); }}
                      title={t('mcp.logs')}
                      aria-label={t('mcp.logs')}
                    >
                      <Icon name="file" size={13} />
                    </button>
                    <button
                      type="button"
                      className="small primary mcp-save-btn"
                      onClick={() => { void save(m); }}
                      title={t('mcp.save')}
                      aria-label={t('mcp.save')}
                    >
                      <Icon name="check" size={13} /> {t('mcp.save')}
                    </button>
                    <button
                      type="button"
                      className="small danger"
                      onClick={() => { void remove(m); }}
                      title={t('mcp.delete')}
                      aria-label={t('mcp.delete')}
                    >
                      <Icon name="trash" size={13} />
                    </button>
                  </div>
                  <span className="mcp-enabled-wrap" title={t('mcp.enabled')}>
                    <Switch checked={enabled} onChange={(v) => { void setEnabled(m, v); }} label={t('mcp.enabled')} />
                  </span>
                </div>

                <div className="mcp-server-fields">
                  <div className="mcp-field">
                    <label>{t('mcp.command')}</label>
                    <input
                      value={m.command}
                      onChange={(e) => setRows((rs) => rs.map((x) => (x.id === m.id ? { ...x, command: e.target.value } : x)))}
                    />
                  </div>
                  <div className="mcp-field">
                    <label>{t('mcp.args')}</label>
                    <input
                      value={m.args}
                      onChange={(e) => setRows((rs) => rs.map((x) => (x.id === m.id ? { ...x, args: e.target.value } : x)))}
                    />
                  </div>
                  <div className="mcp-field mcp-field-env">
                    <label>{t('mcp.env')}</label>
                    <input
                      value={m.env || '{}'}
                      onChange={(e) => setRows((rs) => rs.map((x) => (x.id === m.id ? { ...x, env: e.target.value } : x)))}
                    />
                  </div>
                </div>

                {enabled && running && !s?.lastError && (
                  <div className="hint mcp-live-hint">{t('mcp.liveHint').replace('{n}', String(s?.tools || 0))}</div>
                )}
                {s?.lastError && <div className="mcp-error"><Icon name="x" size={12} /> <span>{s.lastError}</span></div>}
              </article>
            );
          })}
        </div>
      </section>

      <section className="mcp-panel mcp-recs-panel" aria-labelledby="mcp-recommended-heading">
        <div className="mcp-panel-head">
          <div>
            <h2 className="mcp-panel-title" id="mcp-recommended-heading">
              {t('mcp.recommended')} <span className="desk-count">{available.length}</span>
            </h2>
            <p className="mcp-panel-hint">{t('mcp.recommendedHint')}</p>
          </div>
        </div>
        <div className="mcp-panel-body">
          <div className="mcp-recs">
            {available.map((r) => (
              <button type="button" key={r.id} className="mcp-rec" onClick={() => { void addServer(r); }}>
                <span className={`mcp-rec-icon tone-${r.tone}`} aria-hidden="true"><Icon name={r.icon} size={16} /></span>
                <span className="mcp-rec-copy">
                  <span className="mcp-rec-name">{r.name}</span>
                  <span className="mcp-rec-desc">{t(r.descKey)}</span>
                  <span className="mcp-rec-add"><Icon name="plus" size={11} /> {t('mcp.add')}</span>
                </span>
              </button>
            ))}
            {available.length === 0 && (
              <div className="hint mcp-all-added">{t('mcp.allAdded')}</div>
            )}
          </div>
        </div>
      </section>

      <TrustList kind="mcp" version={`${mcpServers.map((m) => `${m.id}:${m.enabled}:${m.args}`).join(',')}|${trustTick}`} />

      {logOpen && (
        <Modal title={t('mcp.logs')} onClose={() => setLogOpen(null)} width={620}>
          {logs.length === 0
            ? <div className="hint">{t('mcp.noLogs')}</div>
            : <pre className="mcp-logs">{logs.join('\n')}</pre>}
        </Modal>
      )}
    </div>
  );
}
