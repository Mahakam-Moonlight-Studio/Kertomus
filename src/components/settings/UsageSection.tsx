import { useEffect, useState } from 'react';
import { dbCall } from '../../store';
import { useT } from '../../i18nReact';
import { Icon } from '../Icons';

// ---------------- Token usage ----------------
interface UsageSummary {
  byModel: Array<{ model: string; messages: number; tin: number | null; tout: number | null; cached: number | null }>;
  byChat: Array<{ id: string; title: string; messages: number; tin: number | null; tout: number | null; cached: number | null }>;
  total: { messages: number; tin: number | null; tout: number | null; cached: number | null };
}

function fmtTok(n: number | null | undefined): string {
  if (n == null) return '—';
  return n >= 1000 ? n.toLocaleString(undefined, { maximumFractionDigits: 0 }) : String(n);
}

export function UsageSection() {
  const t = useT();
  const [sum, setSum] = useState<UsageSummary | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let alive = true;
    dbCall<UsageSummary>('usageSummary', {})
      .then((s) => { if (alive) setSum(s); })
      .catch(() => { if (alive) setSum(null); })
      .finally(() => { if (alive) setLoaded(true); });
    return () => { alive = false; };
  }, []);

  const hasData = !!sum && (sum.total?.tin != null || sum.total?.tout != null);

  return (
    <div id="set-usage-totals" className="usage-page desk-page">
      <header className="desk-head">
        <div className="desk-head-main">
          <h1 className="desk-title">
            <span className="desk-title-icon" aria-hidden="true"><Icon name="clock" size={18} /></span>
            <span>{t('usage.title')}</span>
          </h1>
          <p className="desk-sub">{t('usage.sub')}</p>
        </div>
      </header>

      {!loaded && (
        <section className="desk-panel" aria-busy="true">
          <div className="desk-panel-body">
            <div className="desk-empty">
              <span className="desk-empty-icon" aria-hidden="true"><Icon name="clock" size={18} /></span>
              <div className="desk-empty-copy"><span>…</span></div>
            </div>
          </div>
        </section>
      )}

      {loaded && !hasData && (
        <div className="desk-empty">
          <span className="desk-empty-icon" aria-hidden="true"><Icon name="clock" size={18} /></span>
          <div className="desk-empty-copy"><span>{t('usage.noData')}</span></div>
        </div>
      )}

      {loaded && hasData && sum && (
        <>
          <div className="desk-stats usage-stats">
            <div className="style-stat">
              <span className="style-stat-k">{t('usage.messages')}</span>
              <span className="style-stat-v">{fmtTok(sum.total?.messages)}</span>
            </div>
            <div className="style-stat">
              <span className="style-stat-k">{t('usage.in')}</span>
              <span className="style-stat-v">{fmtTok(sum.total?.tin)}</span>
            </div>
            <div className="style-stat">
              <span className="style-stat-k">{t('usage.out')}</span>
              <span className="style-stat-v">{fmtTok(sum.total?.tout)}</span>
            </div>
            <div className="style-stat" title={t('usage.cachedHint')}>
              <span className="style-stat-k">{t('usage.cached')}</span>
              <span className={`style-stat-v ${(sum.total?.cached ?? 0) > 0 ? 'ok' : ''}`}>
                {fmtTok(sum.total?.cached)}
              </span>
            </div>
          </div>

          <div className="usage-lists">
            <section className="desk-panel" aria-labelledby="usage-chats-title">
              <div className="desk-panel-head">
                <div className="desk-panel-heading">
                  <span className="desk-panel-icon" aria-hidden="true"><Icon name="chat" size={15} /></span>
                  <div>
                    <h2 className="desk-panel-title" id="usage-chats-title">
                      {t('usage.perChat')} <span className="desk-count">{sum.byChat.length}</span>
                    </h2>
                  </div>
                </div>
              </div>
              <div className="desk-panel-body">
                {sum.byChat.length === 0 ? (
                  <div className="hint">{t('usage.noData')}</div>
                ) : (
                  <div className="usage-rows">
                    {sum.byChat.map((c) => (
                      <div key={c.id} className="list-row usage-row">
                        <span className="t">
                          {c.title || '—'}
                          <small>{c.messages === 1 ? t('usage.msgOne') : t('usage.msgMany').replace('{n}', String(c.messages))}</small>
                        </span>
                        <span className="usage-row-tokens">
                          <span className="usage-token">↑ {fmtTok(c.tin)}</span>
                          <span className="usage-token">↓ {fmtTok(c.tout)}</span>
                          {(c.cached ?? 0) > 0 && (
                            <span className="tok-chip cached" title={t('usage.cachedHint')}>{fmtTok(c.cached)}</span>
                          )}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>

            <section className="desk-panel" aria-labelledby="usage-models-title">
              <div className="desk-panel-head">
                <div className="desk-panel-heading">
                  <span className="desk-panel-icon" aria-hidden="true"><Icon name="cpu" size={15} /></span>
                  <div>
                    <h2 className="desk-panel-title" id="usage-models-title">
                      {t('usage.perModel')} <span className="desk-count">{sum.byModel.length}</span>
                    </h2>
                  </div>
                </div>
              </div>
              <div className="desk-panel-body">
                {sum.byModel.length === 0 ? (
                  <div className="hint">{t('usage.noData')}</div>
                ) : (
                  <div className="usage-rows">
                    {sum.byModel.map((m) => (
                      <div key={m.model} className="list-row usage-row usage-row-model">
                        <span className="t">
                          {m.model}
                          <small>{m.messages === 1 ? t('usage.msgOne') : t('usage.msgMany').replace('{n}', String(m.messages))}</small>
                        </span>
                        <span className="usage-row-tokens">
                          <span className="usage-token">↑ {fmtTok(m.tin)}</span>
                          <span className="usage-token">↓ {fmtTok(m.tout)}</span>
                          {(m.cached ?? 0) > 0 && (
                            <span className="tok-chip cached" title={t('usage.cachedHint')}>{fmtTok(m.cached)}</span>
                          )}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
