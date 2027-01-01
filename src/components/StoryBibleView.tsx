import { useEffect, useMemo, useRef, useState } from 'react';
import { useData, useUi, dbCall, createProjectUi, openPromptInAgent } from '../store';
import { StoryEntry, StoryFile, StoryKind } from '../types';
import { useT } from '../i18nReact';
import { STORY_TEMPLATES, renderTemplate } from '../storyTemplates';
import { Icon, IconName } from './Icons';
import { confirmDialog } from './TextPrompt';
import { Modal } from './Ui';
import { formatBytes, guessKindFromName, type ParsedEntry } from '../lib/storyImport';
import { toStoryArray } from '../lib/storyData';
import { ProjectPickerBar } from './ProjectPickerBar';
import { FilePreviewModal } from './FilePreviewModal';
import { StoryImportModal } from './StoryImportModal';
import { EmptyState } from './EmptyState';
import { StoryBibleMap } from './StoryBibleMap';
import { useMarkdown, hardenLinks } from '../markdown';

const KINDS: StoryKind[] = ['world', 'location', 'character', 'item', 'lore'];
const KIND_ICON: Record<StoryKind, IconName> = { world: 'globe', location: 'pin', character: 'person', item: 'sword', lore: 'scroll' };

const wordCount = (s: string) => (s.trim().match(/\S+/g) || []).length;

function TagInput({ tags, onChange }: { tags: string[]; onChange: (t: string[]) => void }) {
  const t = useT();
  const [val, setVal] = useState('');
  return (
    <div className="tag-input-wrap">
      {tags.map((tg) => (
        <span key={tg} className="tag-chip">
          {tg}
          <button type="button" aria-label={t('story.removeTag').replace('{tag}', tg)} onClick={() => onChange(tags.filter((x) => x !== tg))}>×</button>
        </span>
      ))}
      <input
        value={val}
        placeholder={t('story.addTag')}
        onChange={(e) => setVal(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && val.trim()) {
            onChange([...tags, val.trim()]);
            setVal('');
          }
        }}
      />
    </div>
  );
}

export function StoryBibleView() {
  const t = useT();
  const ui = useUi();
  const { story, activeProjectId, projects, chapters } = useData();
  const [kind, setKind] = useState<StoryKind>('world');
  const [view, setView] = useState<'list' | 'map'>('list');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ title: string; content: string; tags: string[]; links: string[] } | null>(null);
  const [dirty, setDirty] = useState(false);

  // ---- v1.2: attached reference files ----
  const [files, setFiles] = useState<StoryFile[]>([]);
  const [preview, setPreview] = useState<{ name: string; content: string; bytes: number } | null>(null);
  // Bible entries are Markdown too. Write/Preview keeps the source editable
  // while letting a stat block or a character sheet read like a document.
  const [contentMode, setContentMode] = useState<'write' | 'preview'>('write');
  const mdRef = useRef<HTMLDivElement | null>(null);
  const inspectorMdRef = useRef<HTMLDivElement | null>(null);
  const [fileDragOver, setFileDragOver] = useState(false);
  const [attaching, setAttaching] = useState(false);
  // ---- v1.2: bulk import ----
  const [importFiles, setImportFiles] = useState<{ name: string; content: string }[] | null>(null);

  const scoped = useMemo(
    () => story.filter((e) => !activeProjectId || e.project_id === activeProjectId),
    [story, activeProjectId]
  );
  const project = projects.find((p) => p.id === activeProjectId) || null;

  const refreshFiles = async () => {
    if (!activeProjectId) { setFiles([]); return; }
    try {
      const rows = await dbCall<StoryFile[]>('listStoryFiles', { projectId: activeProjectId });
      setFiles(rows || []);
    } catch { setFiles([]); }
  };

  useEffect(() => {
    let cancelled = false;
    if (!activeProjectId) { setFiles([]); return; }
    dbCall<StoryFile[]>('listStoryFiles', { projectId: activeProjectId })
      .then((rows) => { if (!cancelled) setFiles(rows || []); })
      .catch(() => { if (!cancelled) setFiles([]); });
    return () => { cancelled = true; };
  }, [activeProjectId]);

  const filesByEntry = useMemo(() => {
    const map = new Map<string, StoryFile[]>();
    for (const f of files) {
      if (!f.story_id) continue;
      const arr = map.get(f.story_id) || [];
      arr.push(f);
      map.set(f.story_id, arr);
    }
    return map;
  }, [files]);

  // Search spans title, content, tags AND attached file names.
  const q = query.trim().toLowerCase();
  const list = scoped
    .filter((e) => e.kind === kind)
    .filter((e) => {
      if (!q) return true;
      const names = (filesByEntry.get(e.id) || []).map((f) => f.name.toLowerCase());
      return (
        e.title.toLowerCase().includes(q) ||
        String(e.content).toLowerCase().includes(q) ||
        toStoryArray(e.tags).some((tg) => tg.toLowerCase().includes(q)) ||
        names.some((n) => n.includes(q))
      );
    });
  // Progress strip: what this project actually HAS, so an empty bible reads as
  // "nothing written yet" instead of a dead list.
  const projectChapters = chapters.filter((c) => !activeProjectId || c.project_id === activeProjectId);
  const doneChapters = projectChapters.filter((c) => c.status === 'done').length;
  const filledEntries = scoped.filter((e) => e.content.trim().length > 80).length;
  const progressPct = scoped.length ? Math.round((filledEntries / scoped.length) * 100) : 0;
  const selected = story.find((e) => e.id === selectedId) || null;
  const entryFiles = selectedId ? (filesByEntry.get(selectedId) || []) : [];
  const entryHtml = useMarkdown(view === 'map' && selected ? selected.content : (draft?.content || ''));

  useEffect(() => {
    if (view === 'list' && contentMode === 'preview' && mdRef.current) hardenLinks(mdRef.current);
    if (view === 'map' && inspectorMdRef.current) hardenLinks(inspectorMdRef.current);
  }, [entryHtml, contentMode, selectedId, view]);

  useEffect(() => {
    if (selected) {
      setDraft({
        title: selected.title,
        content: selected.content,
        tags: toStoryArray(selected.tags),
        links: toStoryArray(selected.links)
      });
      setDirty(false);
      setContentMode('write');
    } else {
      setDraft(null);
      setDirty(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  async function selectEntry(id: string | null) {
    if (dirty && !(await confirmDialog({ title: t('confirm.discard'), danger: true, confirmLabel: t('confirm.discardChanges'), cancelLabel: t('confirm.keepEditing') }))) return;
    setSelectedId(id);
  }

  async function switchKind(k: StoryKind) {
    if (dirty && !(await confirmDialog({ title: t('confirm.discard'), danger: true, confirmLabel: t('confirm.discardChanges'), cancelLabel: t('confirm.keepEditing') }))) return;
    setKind(k);
  }

  async function switchView(next: 'list' | 'map') {
    if (next === view) return;
    if (dirty && !(await confirmDialog({ title: t('confirm.discard'), danger: true, confirmLabel: t('confirm.discardChanges'), cancelLabel: t('confirm.keepEditing') }))) return;
    if (dirty && selected) {
      setDraft({
        title: selected.title,
        content: selected.content,
        tags: toStoryArray(selected.tags),
        links: toStoryArray(selected.links)
      });
      setDirty(false);
    }
    setView(next);
  }

  async function persistLinks(entry: StoryEntry, links: string[]): Promise<boolean> {
    try {
      await dbCall('updateStory', {
        id: entry.id,
        title: entry.title,
        content: entry.content,
        tags: toStoryArray(entry.tags),
        links
      });
      await useData.getState().reloadStory();
      if (selectedId === entry.id) setDraft((prev) => (prev ? { ...prev, links } : prev));
      return true;
    } catch (e: unknown) {
      ui.toast(e instanceof Error ? e.message : 'Save failed', 'error');
      return false;
    }
  }

  async function addEntryLink(fromId: string, toId: string) {
    const from = story.find((e) => e.id === fromId);
    const to = story.find((e) => e.id === toId);
    if (!from || !to || fromId === toId) return;
    const links = toStoryArray(from.links);
    if (links.includes(toId)) {
      ui.toast(t('story.mapLinkExists'), 'info');
      return;
    }
    if (await persistLinks(from, [...links, toId])) {
      ui.toast(t('story.mapLinked').replace('{from}', from.title).replace('{to}', to.title), 'ok');
    }
  }

  async function removeEntryLink(fromId: string, toId: string) {
    const from = story.find((e) => e.id === fromId);
    if (!from) return;
    const links = toStoryArray(from.links).filter((id) => id !== toId);
    if (await persistLinks(from, links)) ui.toast(t('story.mapUnlinked'), 'ok');
  }

  async function ensureProject(): Promise<string> {
    if (activeProjectId) return activeProjectId;
    const p = await createProjectUi('Untitled project');
    return p.id as string;
  }

  async function createEntry(k: StoryKind = kind) {
    const projectId = await ensureProject();
    const count = scoped.filter((e) => e.kind === k).length + 1;
    const row = await dbCall<StoryEntry>('createStory', {
      projectId,
      kind: k,
      title: 'New ' + k + ' ' + count,
      content: renderTemplate(k, {}),
      tags: [],
      links: []
    });
    await useData.getState().reloadStory();
    setKind(k);
    setSelectedId(row.id);
  }

  async function save() {
    if (!selected || !draft) return;
    if (!draft.title.trim()) return;
    try {
      await dbCall('updateStory', { id: selected.id, title: draft.title.trim(), content: draft.content, tags: draft.tags, links: draft.links });
      await useData.getState().reloadStory();
      setDirty(false);
      ui.toast(t('story.saved'), 'ok');
    } catch (e: any) {
      ui.toast(e?.message || 'Save failed', 'error');
    }
  }

  async function remove() {
    if (!selected || !(await confirmDialog({ title: t('confirm.deleteEntry'), danger: true, confirmLabel: t('confirm.delete'), cancelLabel: t('confirm.cancel') }))) return;
    await dbCall('deleteStory', { id: selected.id });
    setSelectedId(null);
    await useData.getState().reloadStory();
    await refreshFiles();
  }

  function askAi() {
    if (!selected || !draft) return;
    const attached = entryFiles.length ? `\n\nAttached reference files: ${entryFiles.map((f) => f.name).join(', ')} (use read_story_file to read them).` : '';
    const prompt = `Here is my story entry "${draft.title}" (${selected.kind}):\n\n${draft.content}${attached}\n\nPlease review it, then use your story tools to improve or expand the entry if you find gaps.`;
    // Story tools live in Agent, not Chat: send the request there so the model
    // can actually read the entry it was asked about.
    void openPromptInAgent(prompt);
  }

  // ---------------------------------------------------------- attachments --

  async function attachContents(rows: { name: string; content: string }[]) {
    if (!selected) { ui.toast(t('story.selectFirst'), 'error'); return; }
    if (!rows.length) { ui.toast(t('story.attachEmpty'), 'error'); return; }
    setAttaching(true);
    let ok = 0;
    let lastError = '';
    for (const row of rows) {
      try {
        await dbCall('attachStoryFile', {
          projectId: selected.project_id,
          storyId: selected.id,
          name: row.name,
          content: row.content
        });
        ok++;
      } catch (e: any) { lastError = e?.message || String(e); }
    }
    setAttaching(false);
    await refreshFiles();
    if (ok) ui.toast(t('story.attachDone').replace('{n}', String(ok)), 'ok');
    if (lastError) ui.toast(lastError, 'error');
  }

  async function attachPaths(paths: string[]) {
    if (!paths.length) return;
    const rows = await window.inkwell.readFiles(paths, 2_000_000);
    if (!rows.length) { ui.toast(t('story.attachTooBig'), 'error'); return; }
    await attachContents(rows);
  }

  async function pickAttach() {
    if (!selected) { ui.toast(t('story.selectFirst'), 'error'); return; }
    const paths = await window.inkwell.pickFiles();
    await attachPaths(paths);
  }

  async function handleEditorDrop(e: React.DragEvent) {
    if (!e.dataTransfer?.files?.length) return;
    e.preventDefault();
    e.stopPropagation();
    setFileDragOver(false);
    if (!selected) { ui.toast(t('story.selectFirst'), 'error'); return; }
    const paths: string[] = [];
    for (const f of Array.from(e.dataTransfer.files)) {
      const p = window.inkwell.pathForFile?.(f) || '';
      if (p) paths.push(p);
    }
    if (paths.length) {
      // Only the real dropped Files are granted; their paths come from webUtils.
      await window.inkwell.grantDroppedFiles(Array.from(e.dataTransfer.files));
      await attachPaths(paths);
      return;
    }
    // Plain-browser fallback (no absolute path available): read in memory.
    const rows: { name: string; content: string }[] = [];
    for (const f of Array.from(e.dataTransfer.files).slice(0, 10)) {
      if (f.size > 2_000_000) continue;
      try { rows.push({ name: f.name, content: await f.text() }); } catch { /* unreadable */ }
    }
    await attachContents(rows);
  }

  async function openPreview(file: StoryFile) {
    try {
      const row = await dbCall<{ name: string; content: string }>('getStoryFile', { id: file.id });
      setPreview({ name: row.name, content: row.content, bytes: file.bytes });
    } catch (e: any) {
      ui.toast(e?.message || 'Could not read the file', 'error');
    }
  }

  async function removeFile(file: StoryFile) {
    if (!(await confirmDialog({ title: t('story.removeFileConfirm'), danger: true, confirmLabel: t('confirm.delete'), cancelLabel: t('confirm.cancel') }))) return;
    await dbCall('deleteStoryFile', { id: file.id });
    await refreshFiles();
  }

  // --------------------------------------------------------------- import --

  async function pickImportFiles() {
    const paths = await window.inkwell.pickFiles();
    if (!paths.length) return;
    const rows = await window.inkwell.readFiles(paths, 2_000_000);
    if (!rows.length) { ui.toast(t('story.attachTooBig'), 'error'); return; }
    setImportFiles(rows);
  }

  const importDefaultKind: StoryKind =
    (importFiles?.map((f) => guessKindFromName(f.name)).find(Boolean) as StoryKind | undefined) || kind;

  async function runImport(entries: ParsedEntry[]): Promise<boolean> {
    try {
      const projectId = await ensureProject();
      const res = await dbCall<{ imported: number }>('importStoryEntries', { projectId, entries });
      await useData.getState().reloadStory();
      await refreshFiles();
      ui.toast(t('story.importDone').replace('{n}', String(res?.imported ?? entries.length)), 'ok');
      setQuery('');
      return true;
    } catch (e: any) {
      ui.toast(e?.message || t('story.importFailed'), 'error');
      return false;
    }
  }

  const linkedEntries = (draft?.links || [])
    .map((id) => story.find((e) => e.id === id))
    .filter(Boolean) as StoryEntry[];
  const linkable = scoped.filter((e) => e.id !== selectedId && !(draft?.links || []).includes(e.id));
  const selectedLinks = selected ? toStoryArray(selected.links) : [];
  const selectedLinked = selectedLinks
    .map((id) => story.find((e) => e.id === id))
    .filter(Boolean) as StoryEntry[];
  const selectedLinkable = selected
    ? scoped.filter((e) => e.id !== selected.id && !selectedLinks.includes(e.id))
    : [];

  const emptyHero = (
    <div className="empty-state story-empty bible-empty">
      <span className="story-empty-mark" aria-hidden="true"><Icon name="globe" size={22} /></span>
      <h2>{t('story.emptyTitle')}</h2>
      <p>{t('story.emptySub')}</p>
      <div className="bible-empty-grid">
        {KINDS.map((k) => (
          <button key={k} type="button" className={`bible-kind-card kind-${k}`} onClick={() => { void createEntry(k); }}>
            <span className="bkc-icon" aria-hidden="true"><Icon name={KIND_ICON[k]} size={18} /></span>
            <span className="bkc-copy">
              <b>{t('story.' + k)}</b>
              <small>{STORY_TEMPLATES[k] ? t('story.templateInc') : ''}</small>
            </span>
            <span className="bkc-plus" aria-hidden="true"><Icon name="plus" size={13} /></span>
          </button>
        ))}
      </div>
    </div>
  );

  return (
    <div className="page bible-page">
      <header className="bible-head desk-head">
        <div className="desk-head-main">
          <h1 className="desk-title bible-title">
            <span className="desk-title-icon" aria-hidden="true"><Icon name="globe" size={18} /></span>
            <span>{t('story.title')}</span>
            {project
              ? <span className="bible-project-pill">{project.name}</span>
              : <span className="bible-project-pill is-empty">{t('story.noProject')}</span>}
          </h1>
          <p className="desk-sub">{t('story.sub')}</p>
        </div>
      </header>

      <div className="bible-toolbar">
        <ProjectPickerBar />
        <div className="bible-tools">
          <div className="bible-search">
            <span className="bible-search-ic" aria-hidden="true"><Icon name="search" size={13} /></span>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('story.search')}
              aria-label={t('story.search')}
            />
            {query && (
              <button type="button" className="bible-search-clear" aria-label={t('app.clearSearch')} onClick={() => setQuery('')}>
                <Icon name="x" size={12} />
              </button>
            )}
          </div>
          <div className="bible-view-switch" role="group" aria-label={t('story.viewLabel')}>
            <button type="button" className={view === 'list' ? 'on' : ''} aria-pressed={view === 'list'} onClick={() => { void switchView('list'); }}>
              <Icon name="list" size={13} /> {t('story.viewList')}
            </button>
            <button type="button" className={view === 'map' ? 'on' : ''} aria-pressed={view === 'map'} onClick={() => { void switchView('map'); }}>
              <Icon name="graph" size={13} /> {t('story.viewMap')}
            </button>
          </div>
          {view === 'map' && (
            <div className="bible-map-actions">
              <button type="button" className="primary" onClick={() => { void createEntry(kind); }}><Icon name="plus" size={14} /> {t('story.new')}</button>
              <button type="button" className="ghost" onClick={() => { void pickImportFiles(); }} title={t('story.importHint')}>
                <Icon name="download" size={14} /> {t('story.import')}
              </button>
            </div>
          )}
        </div>
      </div>

      {view === 'map' ? (
        scoped.length === 0 ? (
          <div className="bible-map-empty">{emptyHero}</div>
        ) : (
          <div className={`bible-map-layout ${selected ? 'has-inspector' : ''}`.trim()}>
            <StoryBibleMap
              key={activeProjectId || 'none'}
              entries={scoped}
              projectId={activeProjectId}
              projectName={project?.name || null}
              selectedId={selectedId}
              query={query}
              onSelect={(id) => { void selectEntry(id); }}
              onLink={async (fromId, toId) => { await addEntryLink(fromId, toId); }}
            />
            {selected && (
              <aside className="bible-inspector" aria-label={t('story.mapInspector')}>
                <div className="bible-inspector-top">
                  <span className={`bible-kind-badge kind-${selected.kind}`}>
                    <Icon name={KIND_ICON[selected.kind]} size={13} /> {t('story.' + selected.kind)}
                  </span>
                  <button
                    type="button"
                    className="bible-icon-btn"
                    aria-label={t('story.closeDetails')}
                    title={t('story.closeDetails')}
                    onClick={() => { void selectEntry(null); }}
                  >
                    <Icon name="x" size={14} />
                  </button>
                </div>
                <h2 className="bible-inspector-title">{selected.title}</h2>
                <div className="bible-inspector-meta">
                  <span>{wordCount(selected.content).toLocaleString()}w</span>
                  {entryFiles.length > 0 && (
                    <span><Icon name="paperclip" size={11} /> {entryFiles.length}</span>
                  )}
                </div>
                {toStoryArray(selected.tags).length > 0 && (
                  <div className="bible-inspector-tags">
                    {toStoryArray(selected.tags).map((tag) => <span key={tag} className="tag-chip">{tag}</span>)}
                  </div>
                )}
                <div className="bible-inspector-actions">
                  <button type="button" className="primary" onClick={() => { void switchView('list'); }}>
                    <Icon name="pencil" size={14} /> {t('story.mapEdit')}
                  </button>
                </div>
                <div className="bible-inspector-section">
                  <label><Icon name="link" size={13} /> {t('story.related')}</label>
                  <div className="bible-related-list">
                    {selectedLinked.map((e) => (
                      <span key={e.id} className="bible-link-chip">
                        <button type="button" className="blc-open" onClick={() => { void selectEntry(e.id); }}>
                          <Icon name={KIND_ICON[e.kind] || 'file'} size={12} />
                          <span>{e.title}</span>
                        </button>
                        <button
                          type="button"
                          className="blc-x"
                          aria-label={t('story.removeLink')}
                          title={t('story.removeLink')}
                          onClick={() => { void removeEntryLink(selected.id, e.id); }}
                        >
                          <Icon name="x" size={10} />
                        </button>
                      </span>
                    ))}
                    {selectedLinked.length === 0 && <span className="hint">{t('story.relatedHint')}</span>}
                  </div>
                  <select
                    value=""
                    aria-label={t('story.linkAdd')}
                    onChange={(e) => { if (e.target.value) void addEntryLink(selected.id, e.target.value); }}
                  >
                    <option value="">{t('story.linkAdd')}</option>
                    {selectedLinkable.map((e) => (
                      <option key={e.id} value={e.id}>[{t('story.' + e.kind)}] {e.title}</option>
                    ))}
                  </select>
                </div>
                <div className="bible-inspector-preview story-md" ref={inspectorMdRef} dangerouslySetInnerHTML={{ __html: entryHtml }} />
              </aside>
            )}
          </div>
        )
      ) : (
        <div className="story-grid">
          <aside className="story-list bible-library">
            <div className="bible-library-head">
              <span className="bible-library-title">{t('story.entries')}</span>
              <span className="bible-library-count">{scoped.length}</span>
            </div>
            <div className="kind-tabs">
              {KINDS.map((k) => (
                <button
                  key={k}
                  type="button"
                  className={`kind-tab kind-${k} ${k === kind ? 'active' : ''}`.trim()}
                  aria-pressed={k === kind}
                  onClick={() => { void switchKind(k); }}
                >
                  <Icon name={KIND_ICON[k]} size={13} />
                  <span>{t('story.' + k)}</span>
                  <span className="count">{scoped.filter((e) => e.kind === k).length}</span>
                </button>
              ))}
            </div>
            <div className="story-actions">
              <button type="button" className="primary" onClick={() => { void createEntry(kind); }}><Icon name="plus" size={14} /> {t('story.new')}</button>
              <button type="button" className="ghost" onClick={() => { void pickImportFiles(); }} title={t('story.importHint')} aria-label={t('story.import')}>
                <Icon name="download" size={14} /> {t('story.import')}
              </button>
            </div>
            <div className="story-progress">
              <div className="sp-head">
                <span>{t('story.progress')}</span>
                <span className="sp-pct">{progressPct}%</span>
              </div>
              <div className="sp-bar"><span style={{ width: `${progressPct}%` }} /></div>
              <div className="sp-chips">
                {KINDS.map((k) => (
                  <span key={k} className={`sp-chip kind-${k}`}>
                    <Icon name={KIND_ICON[k]} size={10} /> {t('story.' + k)}
                    <b>{scoped.filter((e) => e.kind === k).length}</b>
                  </span>
                ))}
                <span className="sp-chip kind-chapter" title={t('story.progress')}>
                  <Icon name="book" size={10} /> <b>{doneChapters}/{projectChapters.length}</b>
                </span>
              </div>
            </div>
            {list.length === 0 && (
              <EmptyState
                compact
                icon={q ? 'search' : KIND_ICON[kind]}
                title={q ? t('empty.noMatches') : t('empty.storyTitle')}
                description={q ? t('story.searchEmpty') : t('story.nothing')}
              />
            )}
            <div className="bible-entry-list">
              {list.map((e) => {
                const n = filesByEntry.get(e.id)?.length || 0;
                return (
                  <div
                    key={e.id}
                    role="button"
                    tabIndex={0}
                    aria-pressed={e.id === selectedId}
                    className={`story-item ${e.id === selectedId ? 'active' : ''}`.trim()}
                    onClick={() => { void selectEntry(e.id); }}
                    onKeyDown={(ev) => {
                      if (ev.key === 'Enter' || ev.key === ' ') {
                        ev.preventDefault();
                        void selectEntry(e.id);
                      }
                    }}
                    draggable
                    onDragStart={(ev) => {
                      ev.dataTransfer.setData('application/x-openplot-story', JSON.stringify({ id: e.id }));
                      ev.dataTransfer.effectAllowed = 'copy';
                    }}
                    title={t('chat.dropHint')}
                  >
                    <span className={`si-mark kind-${e.kind}`} aria-hidden="true"><Icon name={KIND_ICON[e.kind]} size={13} /></span>
                    <div className="si-copy">
                      <div className="t">{e.title}</div>
                      <div className="k">
                        {t('story.' + e.kind)}
                        <span className="wc"> · {wordCount(e.content).toLocaleString()}w</span>
                        {n > 0 && <span className="wc attach-count" title={t('story.attachments')}> · <Icon name="paperclip" size={10} /> {n}</span>}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </aside>
          <section
            className={`story-editor ${fileDragOver ? 'file-drag-over' : ''}`.trim()}
            onDragOver={(e) => {
              if (!e.dataTransfer?.types?.includes('Files')) return;
              e.preventDefault();
              setFileDragOver(true);
            }}
            onDragLeave={(e) => { if (e.currentTarget === e.target) setFileDragOver(false); }}
            onDrop={handleEditorDrop}
          >
            {fileDragOver && <div className="file-drop-overlay"><Icon name="paperclip" size={22} /><span>{t('story.fileDrop')}</span></div>}
            {!selected || !draft ? (
              emptyHero
            ) : (
              <>
                <div className="head bible-editor-head">
                  <div className="bible-editor-title">
                    <span className={`bible-kind-badge kind-${selected.kind}`}>
                      <Icon name={KIND_ICON[selected.kind]} size={13} /> {t('story.' + selected.kind)}
                    </span>
                    <input
                      value={draft.title}
                      onChange={(e) => { setDraft({ ...draft, title: e.target.value }); setDirty(true); }}
                      placeholder={t('story.titleField')}
                      aria-label={t('story.titleField')}
                    />
                  </div>
                  <div className="bible-editor-actions">
                    <button type="button" className="primary" onClick={() => { void save(); }} disabled={!dirty}>
                      <Icon name="check" size={14} /> {t('story.save')}
                    </button>
                    <button type="button" className="danger" onClick={() => { void remove(); }} aria-label={t('story.delete')} title={t('story.delete')}>
                      <Icon name="trash" size={14} />
                    </button>
                  </div>
                </div>

                <div className="bible-tags-row">
                  <span className="bible-field-label">{t('story.tags')}</span>
                  <TagInput tags={draft.tags} onChange={(tags) => { setDraft({ ...draft, tags }); setDirty(true); }} />
                </div>

                <div className="bible-content-card">
                  <div className="story-content-head">
                    <label>{t('story.content')}</label>
                    <div className="story-mode" role="group" aria-label={t('story.content')}>
                      <button type="button" className={contentMode === 'write' ? 'on' : ''} aria-pressed={contentMode === 'write'} onClick={() => setContentMode('write')}>
                        <Icon name="pencil" size={12} /> {t('story.write')}
                      </button>
                      <button type="button" className={contentMode === 'preview' ? 'on' : ''} aria-pressed={contentMode === 'preview'} onClick={() => setContentMode('preview')}>
                        <Icon name="book" size={12} /> {t('story.preview')}
                      </button>
                    </div>
                  </div>
                  {contentMode === 'preview' ? (
                    <div className="story-md" ref={mdRef} dangerouslySetInnerHTML={{ __html: entryHtml }} />
                  ) : (
                    <textarea
                      value={draft.content}
                      onChange={(e) => { setDraft({ ...draft, content: e.target.value }); setDirty(true); }}
                      placeholder={t('story.content') + '…'}
                    />
                  )}
                  <div className="hint story-md-hint">{t('story.mdHint')}</div>
                </div>

                <div className="card attach-card">
                  <div className="attach-head">
                    <label><Icon name="paperclip" size={14} /> {t('story.attachments')}</label>
                    <button type="button" className="small ghost" onClick={() => { void pickAttach(); }} disabled={attaching}>
                      <Icon name="plus" size={13} /> {t('story.attachFile')}
                    </button>
                  </div>
                  {entryFiles.length === 0 ? (
                    <div className="hint">{t('story.attachHint')}</div>
                  ) : (
                    <div className="attach-list">
                      {entryFiles.map((f) => (
                        <span key={f.id} className="attach-file-chip" title={`${f.name} · ${formatBytes(f.bytes)}`}>
                          <button type="button" className="attach-open" onClick={() => { void openPreview(f); }}>
                            <span className={`file-badge ${/\.(md|markdown|mdx)$/i.test(f.name) ? 'md' : /\.(txt|text)$/i.test(f.name) ? 'txt' : 'doc'}`}>
                              {/\.(md|markdown|mdx)$/i.test(f.name) ? 'MD' : /\.(txt|text)$/i.test(f.name) ? 'TXT' : 'DOC'}
                            </span>
                            <span className="n">{f.name}</span>
                            <span className="sz">{formatBytes(f.bytes)}</span>
                          </button>
                          <button type="button" className="x" aria-label={t('story.removeFile')} onClick={() => { void removeFile(f); }}>
                            <Icon name="x" size={11} />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="card bible-related-card">
                  <label><Icon name="link" size={13} /> {t('story.related')}</label>
                  <div className="bible-related-list">
                    {linkedEntries.map((e) => (
                      <span key={e.id} className="bible-link-chip">
                        <button type="button" className="blc-open" onClick={() => { void selectEntry(e.id); }}>
                          <Icon name={KIND_ICON[e.kind] || 'file'} size={12} />
                          <span>{e.title}</span>
                        </button>
                        <button
                          type="button"
                          className="blc-x"
                          aria-label={t('story.removeLink')}
                          title={t('story.removeLink')}
                          onClick={() => {
                            setDraft({ ...draft, links: draft.links.filter((x) => x !== e.id) });
                            setDirty(true);
                          }}
                        >
                          <Icon name="x" size={10} />
                        </button>
                      </span>
                    ))}
                    {linkedEntries.length === 0 && <span className="hint">{t('story.relatedHint')}</span>}
                  </div>
                  <select
                    value=""
                    aria-label={t('story.linkAdd')}
                    onChange={(e) => {
                      if (e.target.value) { setDraft({ ...draft, links: [...draft.links, e.target.value] }); setDirty(true); }
                    }}
                  >
                    <option value="">{t('story.linkAdd')}</option>
                    {linkable.map((e) => (
                      <option key={e.id} value={e.id}>[{t('story.' + e.kind)}] {e.title}</option>
                    ))}
                  </select>
                </div>
                <div className="bible-ai-row">
                  <button type="button" className="ghost" onClick={askAi}><Icon name="sparkle" size={13} /> {t('story.askAi')}</button>
                  <span className="hint">{t('story.aiHint')}</span>
                </div>
              </>
            )}
          </section>
        </div>
      )}

      {preview && (
        <FilePreviewModal
          name={preview.name}
          kind="story"
          bytes={preview.bytes}
          content={preview.content}
          onClose={() => setPreview(null)}
        />
      )}

      {importFiles && (
        <StoryImportModal
          files={importFiles}
          existingTitles={scoped.map((e) => e.title)}
          defaultKind={importDefaultKind}
          onClose={() => setImportFiles(null)}
          onImport={runImport}
        />
      )}
    </div>
  );
}
