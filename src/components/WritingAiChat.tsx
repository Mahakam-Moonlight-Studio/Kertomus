import { useEffect, useRef, useState } from 'react';
import { uid, useSettings, useUi } from '../store';
import { Provider, SkillRow } from '../types';
import { useT } from '../i18nReact';
import { Icon } from './Icons';
import {
  CHAT_MODES, buildModeBlock, buildSkillsBlock,
  type ChatMode
} from '../lib/prompt';
import { resolveThinking, thinkingSupport } from '../lib/modelCaps';
import {
  WRITING_ACTIONS,
  buildWritingPrompt,
  cleanModelProse,
  compareWritingText,
  isFeedbackAction,
  writingActionInstruction,
  writingChangeKind,
  type WritingAction,
  type WritingChangeKind,
  type WritingMode
} from '../lib/writingDesk';

export interface WritingTarget {
  id: string;
  index: number;
  text: string;
}

export interface WritingAiPreview {
  messageId: string;
  action: WritingAction | 'custom';
  kind: WritingChangeKind;
  targetId: string | null;
  targetIndex: number | null;
  source: string;
  text: string;
  streaming: boolean;
}

export interface WritingAiApply {
  messageId: string;
  action: WritingAction | 'custom';
  mode: WritingMode;
  targetId: string | null;
  targetIndex: number | null;
  source: string;
  text: string;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  action: WritingAction | 'custom';
  targetId: string | null;
  targetIndex: number | null;
  source: string;
  request?: string;
  text: string;
  status: 'streaming' | 'done' | 'error';
  error?: string;
  applied?: WritingMode;
  aborted?: boolean;
  mode?: ChatMode | null;
}

interface Props {
  chapterKey: string;
  chapterTitle: string;
  target: WritingTarget | null;
  provider: Provider | null;
  model: string | null;
  projectId: string | null;
  skills: SkillRow[];
  bibleBlock: string;
  notesBlock: string;
  markdownCanvas: boolean;
  onApply: (edit: WritingAiApply) => Promise<boolean>;
  onPreview: (preview: WritingAiPreview | null) => void;
}

const EMPTY: ChatMessage[] = [];
const DENSITY_KEY = 'kertomus.writing.chatDensity';
const THINK_KEY = 'kertomus.writing.think';
type ChatDensity = 'simple' | 'advance';
const MARKDOWN_CANVAS_SYSTEM = 'The open canvas is a Markdown source. When formatting helps, use Markdown (headings, bold, emphasis, lists, blockquotes, links) and return it inside the requested paragraph only. The Preview canvas renders that Markdown.';

function readDensity(): ChatDensity {
  if (typeof window === 'undefined') return 'simple';
  try {
    return window.localStorage.getItem(DENSITY_KEY) === 'advance' ? 'advance' : 'simple';
  } catch {
    return 'simple';
  }
}

function readThinkPref(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(THINK_KEY) === '1';
  } catch {
    return false;
  }
}

function excerpt(text: string, max = 150): string {
  const compact = String(text || '').replace(/\s+/g, ' ').trim();
  return compact.length > max ? compact.slice(0, max - 1) + '…' : compact;
}

/**
 * Paragraph-scoped AI editor (v1.3.8). One conversation per chapter: each turn
 * edits only the paragraph block it was sent, streams a word-level diff, and
 * can replace that block or insert the result as a new paragraph.
 */
export function WritingAiChat({
  chapterKey, chapterTitle, target, provider, model, projectId, skills, bibleBlock, notesBlock, markdownCanvas, onApply, onPreview
}: Props) {
  const t = useT();
  const ui = useUi();
  const settings = useSettings();
  const [threads, setThreads] = useState<Record<string, ChatMessage[]>>({});
  const [input, setInput] = useState('');
  const [streamId, setStreamId] = useState<string | null>(null);
  const [applyingId, setApplyingId] = useState<string | null>(null);
  const [density, setDensity] = useState<ChatDensity>(readDensity);
  const [thinkOn, setThinkOn] = useState<boolean>(readThinkPref);
  const [mode, setMode] = useState<ChatMode | null>(null);
  const [skillOff, setSkillOff] = useState<string[]>([]);
  const [bibleOn, setBibleOn] = useState(true);
  const [notesOn, setNotesOn] = useState(true);
  const threadRef = useRef<HTMLDivElement | null>(null);
  const reqRef = useRef<string | null>(null);
  // The OpenAI streaming path returns the partial text without an aborted
  // flag, so the chat remembers which request the writer stopped.
  const stoppedRef = useRef<Set<string>>(new Set());
  const chapterRef = useRef(chapterKey);
  const onPreviewRef = useRef(onPreview);
  chapterRef.current = chapterKey;
  onPreviewRef.current = onPreview;

  const messages = threads[chapterKey] || EMPTY;
  const busy = streamId !== null;
  const targetText = target?.text ?? '';
  const canAct = !!targetText.trim() && !!provider && !!model;
  const thinkCapsKey = provider && model ? `${provider.id}::${model}` : '';
  const capsRecord = thinkCapsKey ? settings.modelCaps[thinkCapsKey] : undefined;
  const thinkSupport = thinkingSupport(model || '', { kind: provider?.kind || 'auto', record: capsRecord });
  const thinkShown = thinkSupport !== 'no' || settings.thinkingUi === 'always';
  const thinkContext = capsRecord?.caps?.contextTokens ?? 0;
  const thinkResolved = resolveThinking(
    thinkSupport,
    thinkOn,
    Math.max(4096, settings.thinkingBudget || 4096),
    thinkContext
  );
  const thinkActive = thinkResolved.enabled;
  const thinkTitle = thinkSupport === 'no'
    ? t('think.capNo')
    : thinkOn
      ? t('writing.thinkOnTitle')
      : t('writing.thinkOffTitle');

  function pickDensity(next: ChatDensity) {
    setDensity(next);
    try { window.localStorage.setItem(DENSITY_KEY, next); } catch { /* private mode */ }
  }

  function pickThink(next: boolean) {
    setThinkOn(next);
    try { window.localStorage.setItem(THINK_KEY, next ? '1' : '0'); } catch { /* private mode */ }
  }

  function toggleSkill(id: string) {
    setSkillOff((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  const patch = (chapterId: string, id: string, next: Partial<ChatMessage>) => {
    setThreads((prev) => {
      const list = prev[chapterId] || [];
      return { ...prev, [chapterId]: list.map((m) => (m.id === id ? { ...m, ...next } : m)) };
    });
  };

  // Switching chapter ends the old stream and closes its live preview. The
  // conversation stays in memory so going back keeps the thread.
  useEffect(() => {
    setInput('');
    setStreamId(null);
    onPreviewRef.current(null);
    const id = reqRef.current;
    reqRef.current = null;
    if (id) {
      stoppedRef.current.add(id);
      try { void window.inkwell.abort(id); } catch { /* already done */ }
    }
    setThreads((prev) => {
      let changed = false;
      const next: Record<string, ChatMessage[]> = {};
      for (const [key, list] of Object.entries(prev)) {
        next[key] = list.map((m) => {
          if (m.status !== 'streaming') return m;
          changed = true;
          return { ...m, status: 'done' as const, aborted: true };
        });
      }
      return changed ? next : prev;
    });
  }, [chapterKey]);

  useEffect(() => () => {
    const id = reqRef.current;
    if (id) {
      stoppedRef.current.add(id);
      try { void window.inkwell.abort(id); } catch { /* already done */ }
    }
  }, []);

  // Keep the newest turn in view while the model streams.
  useEffect(() => {
    const el = threadRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [messages]);

  async function cancel() {
    const id = reqRef.current;
    if (!id) return;
    stoppedRef.current.add(id);
    try { await window.inkwell.abort(id); } catch { /* already finished */ }
  }

  async function runAction(action: WritingAction | 'custom', custom = '') {
    if (busy) return;
    if (!provider || !model) { ui.toast(t('writing.noModel'), 'error'); return; }
    if (action !== 'custom' && !canAct) { ui.toast(t('writing.empty'), 'info'); return; }
    const instruction = action === 'custom' ? custom.trim() : writingActionInstruction(action);
    if (!instruction) return;
    const activeMode = action === 'custom' ? mode : null;
    const selectedSkills = skills.filter((s) => !skillOff.includes(s.id));
    const skillBlock = buildSkillsBlock(selectedSkills.map(({ id, name, description, content, enabled }) => ({
      id, name, description, content, enabled
    }))) || '';
    const modeBlock = activeMode ? buildModeBlock(activeMode) : '';

    const chapterId = chapterKey;
    const reqId = 'write-' + uid();
    const messageId = 'wa-' + uid();
    const targetId = target?.id ?? null;
    const targetIndex = target?.index ?? null;
    const userMsg: ChatMessage = {
      id: 'wu-' + uid(), role: 'user', action, targetId, targetIndex, source: targetText,
      mode: activeMode,
      request: action === 'custom' ? instruction : undefined, text: instruction, status: 'done'
    };
    const assistantMsg: ChatMessage = {
      id: messageId, role: 'assistant', action, targetId, targetIndex, source: targetText,
      text: '', status: 'streaming'
    };

    setThreads((prev) => ({ ...prev, [chapterId]: [...(prev[chapterId] || []), userMsg, assistantMsg] }));
    setInput('');
    setStreamId(messageId);
    reqRef.current = reqId;

    onPreviewRef.current(null);
    const prompt = buildWritingPrompt({ action, instruction, paragraph: targetText, paragraphIndex: targetIndex, chapterTitle });
    const feedback = isFeedbackAction(action);
    const emitPreview = (text: string, streaming: boolean) => {
      if (feedback || chapterRef.current !== chapterId) return;
      onPreviewRef.current({
        messageId, action, kind: writingChangeKind(targetText, text, action),
        targetId, targetIndex, source: targetText, text, streaming
      });
    };

    let acc = '';
    const off = window.inkwell.onAiChunk(({ reqId: rid, chunk }) => {
      if (rid !== reqId || chapterRef.current !== chapterId) return;
      if (chunk.type === 'text' && chunk.text) {
        acc += chunk.text;
        const live = cleanModelProse(acc);
        patch(chapterId, messageId, { text: live });
        emitPreview(live, true);
      }
    });

    try {
      const res = await window.inkwell.generate({
        reqId,
        provider: {
          id: provider.id,
          name: provider.name,
          baseUrl: provider.baseUrl,
          enabled: true,
          models: provider.models as string[],
          kind: provider.kind
        },
        model,
        messages: [
          {
            role: 'system',
            content: [
              prompt.system,
              modeBlock,
              bibleOn ? bibleBlock : '',
              notesOn ? notesBlock : '',
              skillBlock,
              markdownCanvas ? MARKDOWN_CANVAS_SYSTEM : ''
            ].filter(Boolean).join('\n\n')
          },
          { role: 'user', content: prompt.user }
        ],
        temperature: 0.7,
        maxTokens: Math.max(1200, Math.min(8000, settings.maxTokens)),
        topP: 1,
        thinkingEnabled: thinkResolved.enabled,
        thinkingBudget: thinkResolved.budget,
        thinkingLevel: thinkResolved.enabled ? 'high' : 'off',
        toolsEnabled: false,
        projectId
      });
      if (!res.ok) throw new Error(res.error || t('writing.failed'));
      const aborted = !!res.data?.aborted || stoppedRef.current.delete(reqId);
      const finalText = cleanModelProse(res.data?.text || acc);
      if (chapterRef.current === chapterId) {
        patch(chapterId, messageId, { text: finalText, status: 'done', aborted });
        if (feedback) {
          // no board preview for feedback
        } else if (finalText.trim()) {
          emitPreview(finalText, false);
        } else {
          onPreviewRef.current(null);
        }
      }
    } catch (e) {
      if (chapterRef.current === chapterId) {
        const msg = e instanceof Error ? e.message : String(e);
        patch(chapterId, messageId, { status: 'error', error: msg || t('writing.failed') });
        onPreviewRef.current(null);
        ui.toast(`${t('writing.failed')}: ${msg}`, 'error');
      }
    } finally {
      off();
      stoppedRef.current.delete(reqId);
      if (reqRef.current === reqId) {
        reqRef.current = null;
        setStreamId(null);
      }
    }
  }

  async function applyMessage(msg: ChatMessage, mode: WritingMode) {
    if (msg.status !== 'done' || !msg.text.trim() || msg.applied || applyingId) return;
    setApplyingId(msg.id);
    try {
      const ok = await onApply({
        messageId: msg.id,
        action: msg.action,
        mode,
        targetId: msg.targetId,
        targetIndex: msg.targetIndex,
        source: msg.source,
        text: msg.text
      });
      if (ok) {
        patch(chapterRef.current, msg.id, { applied: mode });
        onPreviewRef.current(null);
      }
    } finally {
      setApplyingId(null);
    }
  }

  async function copyResult(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      ui.toast(t('writing.copied'), 'ok');
    } catch {
      ui.toast(t('chat.copyFailed'), 'error');
    }
  }

  function actionLabel(action: WritingAction | 'custom'): string {
    return action === 'custom' ? t('writing.custom') : t('writing.' + action);
  }

  function targetLabel(index: number | null): string {
    return index == null ? t('writing.newParagraph') : t('writing.paragraphN').replace('{n}', String(index + 1));
  }

  function renderUser(msg: ChatMessage) {
    return (
      <div key={msg.id} className="wa-msg is-user">
        <div className="wa-msg-top">
          <span className="wa-chip">{actionLabel(msg.action)}</span>
          {msg.mode && <span className="wa-chip wa-mode-chip">{t('mode.' + msg.mode)}</span>}
          <span className="wa-where">{targetLabel(msg.targetIndex)}</span>
        </div>
        {msg.request && <p className="wa-request">{msg.request}</p>}
        {msg.source.trim()
          ? <p className="wa-quote">{excerpt(msg.source, 170)}</p>
          : !msg.request ? <p className="wa-request">{t('writing.newParagraph')}</p> : null}
      </div>
    );
  }

  function renderAssistant(msg: ChatMessage) {
    const feedback = isFeedbackAction(msg.action);
    const streaming = msg.status === 'streaming';
    const hasResult = msg.text.trim().length > 0;
    const hasSource = msg.source.trim().length > 0;
    const comparing = !feedback && hasResult;
    const comparison = comparing ? compareWritingText(msg.source, msg.text, msg.action) : null;
    const action = msg.action;

    return (
      <div key={msg.id} className={`wa-msg is-assistant ${streaming ? 'is-streaming' : ''} ${msg.status === 'error' ? 'is-error' : ''}`}
        data-message-id={msg.id}>
        <div className="wa-msg-top">
          <span className="wa-ai-mark" aria-hidden="true"><Icon name="sparkle" size={11} /></span>
          <span className="wa-action-name">{actionLabel(action)}</span>
          <span className="wa-where">{targetLabel(msg.targetIndex)}</span>
          {comparison && (
            <span className={`wa-change-badge is-${comparison.kind}`}>
              {t('writing.change.' + comparison.kind)}
            </span>
          )}
        </div>

        {msg.status === 'error' ? (
          <div className="write-error" role="alert">{msg.error || t('writing.failed')}</div>
        ) : feedback ? (
          hasResult ? (
            <div className={`wa-critique ${streaming ? 'is-live' : ''}`}>{msg.text}</div>
          ) : !streaming ? (
            <div className="write-error" role="alert">{t('writing.emptyResult')}</div>
          ) : (
            <div className="wa-thinking" aria-label={t('writing.thinking')}>
              <span>{t('writing.thinking')}</span><i /><i /><i />
            </div>
          )
        ) : comparison ? (
          <>
            <div className="write-diff wa-diff" aria-label={t('writing.diffLabel')}>
              {comparison.parts.map((part, i) => part.kind === 'same'
                ? <span key={i}>{part.text}</span>
                : part.kind === 'add'
                  ? <ins key={i} className="diff-add">{part.text}</ins>
                  : <del key={i} className="diff-del">{part.text}</del>)}
              {streaming && <span className="wa-caret" aria-hidden="true" />}
            </div>
            <div className="diff-legend wa-legend">
              <span className="add">+ {comparison.added.toLocaleString()} {t('writing.diffAdded')}</span>
              <span className="del">− {comparison.removed.toLocaleString()} {t('writing.diffRemoved')}</span>
              {streaming && <span className="wa-live-flag">{t('writing.streaming')}</span>}
            </div>
          </>
        ) : !streaming ? (
          <div className="write-error" role="alert">{t('writing.emptyResult')}</div>
        ) : (
          <div className="wa-thinking" aria-label={t('writing.thinking')}>
            <span>{t('writing.thinking')}</span><i /><i /><i />
          </div>
        )}

        {msg.status === 'done' && (
          <div className="wr-actions wa-actions">
            {!feedback && hasResult && !msg.applied && (
              <>
                {!hasSource && action !== 'continue' && (
                  <button type="button" className="small primary" disabled={applyingId === msg.id}
                    onClick={() => { void applyMessage(msg, 'insert'); }}>
                    {t('writing.insertParagraph')}
                  </button>
                )}
                {action === 'continue' && (
                  <button type="button" className="small primary" disabled={applyingId === msg.id}
                    onClick={() => { void applyMessage(msg, 'insertAfter'); }}>
                    {t('writing.insertAfter')}
                  </button>
                )}
                {hasSource && action !== 'continue' && (
                  <button type="button" className="small primary" disabled={applyingId === msg.id}
                    onClick={() => { void applyMessage(msg, 'replace'); }}>
                    {t('writing.replaceParagraph')}
                  </button>
                )}
                {hasSource && (
                  <button type="button" className="small" disabled={applyingId === msg.id}
                    onClick={() => { void applyMessage(msg, 'insertAfter'); }}>
                    {t('writing.insertAfter')}
                  </button>
                )}
              </>
            )}
            {msg.applied && (
              <span className="wa-applied">
                <Icon name="check" size={11} /> {t(msg.applied === 'replace' ? 'writing.appliedReplace' : 'writing.appliedInsert')}
              </span>
            )}
            {hasResult && (
              <button type="button" className="small ghost" onClick={() => { void copyResult(msg.text); }}>
                {t('writing.copy')}
              </button>
            )}
          </div>
        )}
        {msg.status === 'done' && msg.aborted && <div className="wa-aborted">{t('writing.stopped')}</div>}
      </div>
    );
  }

  return (
    <div className="write-chat">
      <div className="wa-density-row">
        <div className="wa-density" role="group" aria-label={t('writing.chatDensityLabel')}>
          <button type="button" className={`wa-density-btn ${density === 'simple' ? 'on' : ''}`}
            aria-pressed={density === 'simple'} onClick={() => pickDensity('simple')}>
            {t('writing.chatSimple')}
          </button>
          <button type="button" className={`wa-density-btn ${density === 'advance' ? 'on' : ''}`}
            aria-pressed={density === 'advance'} onClick={() => pickDensity('advance')}>
            {t('writing.chatAdvance')}
          </button>
        </div>
        {density === 'simple' && <span className="wa-density-hint">{t('writing.chatSimpleHint')}</span>}
      </div>

      {density === 'advance' && (
        <div className="wa-adv" data-writing-adv>
          <div className="wa-adv-row">
            <label className="wa-adv-field">
              <span>{t('mode.label')}</span>
              <select
                value={mode ?? ''}
                onChange={(e) => setMode(CHAT_MODES.find((m) => m === e.target.value) ?? null)}
                aria-label={t('writing.chatModeLabel')}
              >
                <option value="">{t('mode.off')}</option>
                {CHAT_MODES.map((m) => <option key={m} value={m}>{t('mode.' + m)}</option>)}
              </select>
            </label>
            {(bibleBlock || notesBlock) && (
              <div className="wa-ctx" role="group" aria-label={t('writing.chatCtxLabel')}>
                {bibleBlock && (
                  <button type="button" className={`chip wa-ctx-chip ${bibleOn ? 'on' : ''}`}
                    aria-pressed={bibleOn} onClick={() => setBibleOn((v) => !v)}>
                    {t('writing.chatBibleCtx')}
                  </button>
                )}
                {notesBlock && (
                  <button type="button" className={`chip wa-ctx-chip ${notesOn ? 'on' : ''}`}
                    aria-pressed={notesOn} onClick={() => setNotesOn((v) => !v)}>
                    {t('writing.chatNotesCtx')}
                  </button>
                )}
              </div>
            )}
          </div>
          <div className="wa-skills">
            <span className="wa-adv-label">{t('writing.chatSkills')}</span>
            {skills.length ? skills.map((s) => {
              const on = !skillOff.includes(s.id);
              return (
                <button key={s.id} type="button" className={`chip wa-skill-chip ${on ? 'on' : ''}`}
                  aria-pressed={on} onClick={() => toggleSkill(s.id)}
                  title={s.description || s.name}>
                  {s.name}
                </button>
              );
            }) : <span className="wa-adv-empty">{t('writing.chatNoSkills')}</span>}
          </div>
          <p className="wa-adv-note">{mode ? t('mode.' + mode + 'Hint') : t('writing.chatModeNote')}</p>
        </div>
      )}

      <div className="wa-thread" ref={threadRef} role="log" aria-live="polite" aria-label={t('writing.threadLabel')}>
        {!messages.length && (
          <div className="write-ai-empty">
            <span className="we-icon"><Icon name="sparkle" size={14} /></span>
            <p><strong>{t('writing.aiEmptyTitle')}</strong><br />{t('writing.aiEmpty')}</p>
            <div className="legend">
              <span className="add">+ {t('writing.diffAdded')}</span>
              <span className="del">− {t('writing.diffRemoved')}</span>
            </div>
          </div>
        )}
        {messages.map((msg) => (msg.role === 'user' ? renderUser(msg) : renderAssistant(msg)))}
      </div>

      <div className="wa-compose">
        <div className="wa-target" title={targetText || t('writing.newParagraph')}>
          <Icon name="quill" size={11} />
          <span className="wa-target-name">{target ? targetLabel(target.index) : t('writing.noParagraph')}</span>
          <span className="wa-target-snip">
            {targetText.trim() ? excerpt(targetText, 64) : t('writing.targetEmpty')}
          </span>
        </div>

        <div className="write-ai-actions" role="group" aria-label={t('writing.actionsLabel')}>
          {WRITING_ACTIONS.map((a) => (
            <button key={a} type="button" className={`chip wa-action wa-action-${a}`}
              disabled={busy || !canAct}
              title={t('writing.actionHint.' + a)}
              onClick={() => { void runAction(a); }}>
              {t('writing.' + a)}
            </button>
          ))}
        </div>

        {thinkShown && (
          <div className="wa-think-row">
            <button
              type="button"
              className={`wa-think-btn ${thinkActive ? 'on' : ''}`}
              aria-pressed={thinkActive}
              disabled={!provider || !model || thinkSupport === 'no'}
              title={thinkTitle}
              onClick={() => pickThink(!thinkOn)}
              data-writing-think
            >
              <Icon name="brain" size={12} /> {t('writing.thinkBtn')}
              {thinkSupport === 'unknown' && (
                <span className="wa-think-unknown" aria-label={t('think.unverifiedTitle')}>?</span>
              )}
              <span className="wa-think-state">{thinkActive ? t('composer.on') : t('composer.off')}</span>
            </button>
            <span className="wa-think-hint">
              {thinkSupport === 'no' ? t('think.capNo') : t('writing.thinkHint')}
            </span>
          </div>
        )}

        <div className="wa-input-row">
          <textarea className="wa-input" rows={2} value={input} disabled={busy}
            placeholder={t('writing.customPh')} aria-label={t('writing.askLabel')}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                if (!busy && input.trim()) void runAction('custom', input);
              }
            }} />
          {busy ? (
            <button type="button" className="small wa-stop" onClick={() => { void cancel(); }}
              title={t('writing.cancel')} aria-label={t('writing.cancel')}>
              <Icon name="stop" size={12} /> {t('writing.cancel')}
            </button>
          ) : (
            <button type="button" className="small primary wa-send" disabled={!input.trim() || !provider || !model}
              onClick={() => { void runAction('custom', input); }}
              title={t('writing.send')} aria-label={t('writing.send')}>
              <Icon name="send" size={12} /> {t('writing.send')}
            </button>
          )}
        </div>
        <p className="wa-hint">{t('writing.chatHint')}</p>
      </div>
    </div>
  );
}
