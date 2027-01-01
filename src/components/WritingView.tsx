import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { useData, useSettings, useUi, dbCall, createProjectUi } from '../store';
import { Chapter, Provider, StoryEntry, StoryKind } from '../types';
import { useMarkdown, hardenLinks } from '../markdown';
import { useT, translate } from '../i18nReact';
import { Icon } from './Icons';
import { buildNotesBlock } from '../lib/prompt';
import {
  cleanModelProse, compareWritingText, dumpActionFor, joinParagraphs,
  paragraphIndexAtCaret, paragraphStartOffset, splitParagraphs, applyMarkdownFormat,
  type MarkdownFormat
} from '../lib/writingDesk';
import { scoreAiSlop } from '../lib/aiSlop';
import { WritingPreview } from './WritingPreview';
import { RevisionTimeline } from './RevisionTimeline';
import { ModelPicker } from './ModelPicker';
import { comboModelId, enabledCombos, pickableModelIds, resolveModelSelection } from '../lib/combos';
import { WritingHome } from './WritingHome';
import { StoryImportModal } from './StoryImportModal';
import { guessKindFromName, type ParsedEntry, type SourceFile } from '../lib/storyImport';
import {
  WritingAiChat, type WritingAiApply, type WritingAiPreview, type WritingTarget
} from './WritingAiChat';

const wordCount = (s: string) => (s.trim() ? s.trim().split(/\s+/).length : 0);

/** Writing sprints: short, timed pushes with the clock in sight (v1.3.1). */
const SPRINT_CHOICES = [10, 15, 25, 50];

function clockText(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

const BIBLE_KINDS: StoryKind[] = ['world', 'location', 'character', 'item', 'lore'];

type ParaBlock = { id: string; text: string };
type CanvasKind = 'preview' | 'chapter' | 'blank' | 'agent';

const CANVAS_TABS: { id: CanvasKind; icon: 'book' | 'list' | 'pencil' | 'sparkle' }[] = [
  { id: 'preview', icon: 'book' },
  { id: 'chapter', icon: 'list' },
  { id: 'blank', icon: 'pencil' },
  { id: 'agent', icon: 'sparkle' }
];

const MARKDOWN_TOOLS: { format: MarkdownFormat; glyph?: string; icon?: 'link' }[] = [
  { format: 'bold', glyph: 'B' },
  { format: 'italic', glyph: 'I' },
  { format: 'heading', glyph: 'H' },
  { format: 'strike', glyph: 'S' },
  { format: 'quote', glyph: '>' },
  { format: 'ul', glyph: '•' },
  { format: 'ol', glyph: '1.' },
  { format: 'code', glyph: '</>' },
  { format: 'link', icon: 'link' },
  { format: 'hr', glyph: '—' }
];

/**
 * Writing workspace (v1.3.0): the manuscript board in the middle, the chapter
 * list on the left and an AI editor on the right. Unlike the chat workspaces it
 * has no sessions of its own — the chapter being edited is the session, so the
 * text you were writing is still there when you come back.
 */
export function WritingView() {
  const t = useT();
  const ui = useUi();
  const settings = useSettings();
  const chapters = useData((s) => s.chapters);
  const projects = useData((s) => s.projects);
  const providers = useData((s) => s.providers);
  const combos = useData((s) => s.combos);
  const skills = useData((s) => s.skills);
  const notes = useData((s) => s.notes);
  const activeProjectId = useData((s) => s.activeProjectId);
  const story = useData((s) => s.story);
  const writingChapterRequest = useData((s) => s.writingChapterRequest);
  const lastWritingChapterId = useData((s) => s.writingChapterId);

  // Coming back from Settings remounts this view; start on the page that was
  // open instead of quietly jumping to chapter one.
  const [selectedId, setSelectedId] = useState<string | null>(lastWritingChapterId);
  const [title, setTitle] = useState('');
  const [blocks, setBlocks] = useState<ParaBlock[]>([{ id: 'p-init', text: '' }]);
  const [activeBlockId, setActiveBlockId] = useState<string | null>('p-init');
  const [canvas, setCanvas] = useState<CanvasKind>('chapter');
  const [rawDraft, setRawDraft] = useState('');
  const rawRef = useRef<HTMLTextAreaElement | null>(null);
  const [aiPreview, setAiPreview] = useState<WritingAiPreview | null>(null);
  const [dismissedPreviewId, setDismissedPreviewId] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [model, setModel] = useState<string | null>(null);
  // Novel switcher: a panel over the board so changing project or chapter
  // never means leaving the draft.
  const [pickerOpen, setPickerOpen] = useState(false);
  // The left rail has two shelves: the manuscript and the bible. The bible is
  // no longer a separate page you visit and leave; it reads beside the page.
  const [leftTab, setLeftTab] = useState<'chapters' | 'bible'>('chapters');
  const [bibleQuery, setBibleQuery] = useState('');
  const [bibleKind, setBibleKind] = useState<StoryKind | 'all'>('all');
  const [bibleId, setBibleId] = useState<string | null>(null);
  const [bibleEditing, setBibleEditing] = useState(false);
  const [bibleDraft, setBibleDraft] = useState({ title: '', content: '' });
  const [bibleImportFiles, setBibleImportFiles] = useState<SourceFile[] | null>(null);
  const bibleMdRef = useRef<HTMLDivElement | null>(null);
  // Focus mode: the page and nothing else.
  const [focusMode, setFocusMode] = useState(false);
  // Chapter-scoped revision history: the board is where rewrites happen, so
  // the timeline belongs one click away from the draft.
  const [timelineOpen, setTimelineOpen] = useState(false);
  // Sprint timer: prepared in place, then a countdown that never blocks the
  // editor. Word progress is the difference from the count when it started.
  const [sprintOpen, setSprintOpen] = useState(false);
  const [sprintMinutes, setSprintMinutes] = useState(25);
  const [sprintEnd, setSprintEnd] = useState<number | null>(null);
  const [sprintLeft, setSprintLeft] = useState(0);
  const [sprintBase, setSprintBase] = useState(0);
  const blockRefs = useRef<Map<string, HTMLTextAreaElement>>(new Map());
  const nextIdRef = useRef(1);
  const pendingFocusRef = useRef<{ id: string; caret: number } | null>(null);
  const content = useMemo(() => joinParagraphs(blocks.map((b) => b.text)), [blocks]);
  const blocksRef = useRef<ParaBlock[]>(blocks);
  blocksRef.current = blocks;
  const activeBlock = blocks.find((b) => b.id === activeBlockId) || blocks[0] || null;
  const activeIndex = activeBlock ? blocks.findIndex((b) => b.id === activeBlock.id) : -1;
  const aiTarget: WritingTarget | null = activeBlock
    ? { id: activeBlock.id, index: Math.max(0, activeIndex), text: activeBlock.text }
    : null;
  const slop = useMemo(() => scoreAiSlop(content), [content]);
  const contentRef = useRef(content);
  useEffect(() => { contentRef.current = content; }, [content]);

  const scoped = useMemo(
    () => chapters
      .filter((c) => !activeProjectId || c.project_id === activeProjectId)
      .sort((a, b) => a.position - b.position),
    [chapters, activeProjectId]
  );
  const selected = scoped.find((c) => c.id === selectedId) || null;
  const project = projects.find((p) => p.id === activeProjectId) || null;
  // Writing has no chat row to carry per-chat /skill state, so it uses the
  // Writing category's globally enabled skills. This is what makes the category
  // functional instead of a label only Settings can see.
  const writingSkills = useMemo(
    () => skills.filter((s) => Number(s.enabled) === 1 && (!s.category || s.category === 'writing')),
    [skills]
  );
  // Planning notes from Chat ride in the AI editor's system prompt, so a
  // revision follows the plan without the writer pasting it in again.
  const writingNotes = useMemo(
    () => notes.filter((n) => Number(n.included) === 1 && (!n.project_id || n.project_id === activeProjectId)),
    [notes, activeProjectId]
  );
  const notesBlock = useMemo(() => buildNotesBlock(writingNotes) || '', [writingNotes]);
  const novels = useMemo(
    () => [...projects].sort((a, b) => a.name.localeCompare(b.name)),
    [projects]
  );
  const chaptersOf = (projectId: string) =>
    chapters.filter((c) => c.project_id === projectId).sort((a, b) => a.position - b.position);

  // ---- Canvas switching: Blank/Agent share one raw textarea, split by blank lines ----
  function syncRawToBlocks(value: string, caret: number) {
    const parts = splitParagraphs(value);
    const prev = blocksRef.current;
    const next = parts.map((text, i) => ({ id: prev[i]?.id || newBlockId(), text }));
    blocksRef.current = next;
    setBlocks(next);
    setRawDraft(value);
    const idx = Math.min(next.length - 1, Math.max(0, paragraphIndexAtCaret(value, caret)));
    if (next[idx]) setActiveBlockId(next[idx].id);
    setDirty(true);
  }

  function switchCanvas(next: CanvasKind) {
    if (next === canvas) return;
    if (next === 'blank' || next === 'agent') setRawDraft(content);
    setCanvas(next);
  }

  function handleRawChange(e: React.ChangeEvent<HTMLTextAreaElement>) {
    syncRawToBlocks(e.target.value, e.target.selectionStart ?? e.target.value.length);
  }

  function handleRawSelect(e: React.SyntheticEvent<HTMLTextAreaElement>) {
    const el = e.currentTarget;
    const idx = Math.min(blocksRef.current.length - 1, Math.max(0, paragraphIndexAtCaret(el.value, el.selectionStart ?? 0)));
    const block = blocksRef.current[idx];
    if (block && block.id !== activeBlockId) setActiveBlockId(block.id);
  }

  function formatRawMarkdown(format: MarkdownFormat) {
    const el = rawRef.current;
    if (!el) return;
    const edit = applyMarkdownFormat(el.value, el.selectionStart ?? 0, el.selectionEnd ?? 0, format);
    syncRawToBlocks(edit.value, edit.selectionStart);
    window.setTimeout(() => {
      const fresh = rawRef.current;
      if (!fresh) return;
      fresh.focus();
      fresh.setSelectionRange(edit.selectionStart, edit.selectionEnd);
    }, 0);
  }

  useEffect(() => {
    if (canvas !== 'blank' && canvas !== 'agent') return;
    const el = rawRef.current;
    if (!el) return;
    const end = el.value.length;
    el.focus();
    el.setSelectionRange(end, end);
    const idx = Math.min(blocksRef.current.length - 1, Math.max(0, paragraphIndexAtCaret(el.value, end)));
    const block = blocksRef.current[idx];
    if (block) setActiveBlockId(block.id);
  }, [canvas]);

  // ---- Story bible rail ----
  const bibleScoped = useMemo(
    () => story.filter((e) => !activeProjectId || e.project_id === activeProjectId),
    [story, activeProjectId]
  );
  const bibleList = useMemo(() => {
    const q = bibleQuery.trim().toLowerCase();
    return bibleScoped
      .filter((e) => bibleKind === 'all' || e.kind === bibleKind)
      .filter((e) => !q || e.title.toLowerCase().includes(q) || e.content.toLowerCase().includes(q))
      .sort((a, b) => a.title.localeCompare(b.title));
  }, [bibleScoped, bibleKind, bibleQuery]);
  const bibleEntry: StoryEntry | null = bibleScoped.find((e) => e.id === bibleId) || null;
  const bibleHtml = useMarkdown(bibleEntry?.content || '');
  const bibleBlock = useMemo(
    () => (bibleEntry ? `## Story Bible — ${bibleEntry.title} (${bibleEntry.kind})\n${bibleEntry.content}` : ''),
    [bibleEntry]
  );

  useEffect(() => {
    if (bibleMdRef.current) hardenLinks(bibleMdRef.current);
  }, [bibleHtml, bibleId]);

  // A different novel has a different bible; keeping the old entry selected
  // would show a character from another book beside this manuscript.
  useEffect(() => {
    setBibleId(null);
    setBibleEditing(false);
  }, [activeProjectId]);

  useEffect(() => {
    if (!focusMode) return;
    // Focus means the page and nothing else, including the app rail. Restore
    // the exact prior state on exit (or unmount) so a deliberately hidden
    // sidebar is not forced open by leaving focus.
    const sidebarWasHidden = useUi.getState().sidebarHidden;
    if (!sidebarWasHidden) useUi.getState().setSidebarHidden(true);
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setFocusMode(false); };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      if (!sidebarWasHidden) useUi.getState().setSidebarHidden(false);
    };
  }, [focusMode]);

  // Escape closes the novel switcher like any other panel.
  useEffect(() => {
    if (!pickerOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setPickerOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pickerOpen]);

  // Countdown. A ref-held end time keeps the interval stable while typing; the
  // toast reports only words added since the sprint began.
  useEffect(() => {
    if (!sprintEnd) return;
    const tick = () => {
      const left = sprintEnd - Date.now();
      setSprintLeft(Math.max(0, left / 1000));
      if (left > 0) return;
      const words = Math.max(0, wordCount(contentRef.current) - sprintBase);
      setSprintEnd(null);
      setSprintOpen(false);
      // Read the live language/toast stores so this timer is not torn down and
      // rebuilt on every keystroke (the hook closures change each render).
      const msg = translate(useSettings.getState().lang, 'sprint.done').replace('{n}', words.toLocaleString());
      useUi.getState().toast(msg, 'ok');
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [sprintEnd, sprintBase]);

  function startSprint() {
    setSprintBase(wordCount(content));
    setSprintLeft(sprintMinutes * 60);
    setSprintEnd(Date.now() + sprintMinutes * 60_000);
  }

  // Open the first chapter so the board is never empty for no reason.
  useEffect(() => {
    if (selectedId && scoped.some((c) => c.id === selectedId)) return;
    setSelectedId(scoped[0]?.id || null);
  }, [scoped, selectedId]);

  // A click in the sidebar's novel tree lands here as a one-shot request. This
  // must run AFTER the first-chapter effect: both fire on a project switch, and
  // the last state write wins. The request is the more specific instruction.
  useEffect(() => {
    if (!writingChapterRequest) return;
    if (activeProjectId !== writingChapterRequest.projectId) {
      useData.getState().setActiveProject(writingChapterRequest.projectId);
      return;
    }
    setSelectedId(writingChapterRequest.chapterId);
    // This is an instruction, not a mode. Leaving it in the store made every
    // later visit to Writing replay the old chapter jump (and dragged the shelf
    // straight back onto the board). Consume it after the selection lands.
    useData.setState({ writingChapterRequest: null });
  }, [writingChapterRequest?.at, activeProjectId]);

  // Keep the store in step with the page actually open. A settings detour (or
  // any other remount) can then restore it without asking the user to find the
  // chapter again.
  useEffect(() => {
    if (selectedId) useData.getState().setWritingChapter(selectedId);
  }, [selectedId]);

  function newBlockId(): string {
    return 'p' + (nextIdRef.current++);
  }

  function loadBlocks(raw: string) {
    const next = splitParagraphs(raw).map((text) => ({ id: newBlockId(), text }));
    blocksRef.current = next;
    setBlocks(next);
    setRawDraft(joinParagraphs(next.map((b) => b.text)));
    setActiveBlockId(next[0]?.id ?? null);
    setAiPreview(null);
    setDismissedPreviewId(null);
    pendingFocusRef.current = null;
  }

  // Load the draft only when the chapter changes. A save reloads the chapter
  // rows, and that refresh must never overwrite what is still being typed.
  useEffect(() => {
    const ch = useData.getState().chapters.find((c) => c.id === selectedId);
    setTitle(ch?.title || '');
    loadBlocks(ch?.content || '');
    setDirty(false);
  }, [selectedId]);

  // Keep every paragraph block as tall as its prose, even when the window or
  // the side panels change width.
  useEffect(() => {
    const resize = () => {
      blockRefs.current.forEach((el) => {
        if (!el || !el.isConnected) return;
        el.style.height = 'auto';
        el.style.height = el.scrollHeight + 'px';
      });
    };
    resize();
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, [blocks, selectedId, aiPreview, focusMode]);

  // A split or a new block asks for focus after React commits the new rows.
  useEffect(() => {
    const want = pendingFocusRef.current;
    if (!want) return;
    const el = blockRefs.current.get(want.id);
    if (!el) return;
    pendingFocusRef.current = null;
    el.focus();
    const pos = Math.min(want.caret, el.value.length);
    el.setSelectionRange(pos, pos);
  }, [blocks]);

  useEffect(() => {
    setDismissedPreviewId(null);
  }, [aiPreview?.messageId]);

  const models = useMemo(() => pickableModelIds(providers, combos), [providers, combos]);
  useEffect(() => {
    if (!models.length) return;
    if (model && models.includes(model)) return;
    setModel(settings.defaultModel && models.includes(settings.defaultModel) ? settings.defaultModel : models[0]);
  }, [models, model, settings.defaultModel]);
  const provider: Provider | null = useMemo(
    () => resolveModelSelection(model, providers, combos).provider,
    [providers, combos, model]
  );

  // ---- saving ----
  const dirtyRef = useRef(false);
  dirtyRef.current = dirty;

  async function save() {
    if (!selected || !dirtyRef.current || saving) return;
    setSaving(true);
    try {
      await dbCall('updateChapter', {
        id: selected.id,
        title: title.trim() || t('writing.untitled'),
        content
      });
      await useData.getState().reloadChapters();
      setDirty(false);
    } catch (e: any) {
      ui.toast(e?.message || String(e), 'error');
    } finally {
      setSaving(false);
    }
  }
  const saveRef = useRef(save);
  saveRef.current = save;

  async function openTimeline() {
    if (!selectedId) return;
    if (dirty) await save();
    setTimelineOpen(true);
  }

  // Restore writes the chapter row directly; the board's draft loads only when
  // the chapter id changes, so sync it here explicitly.
  async function handleTimelineRestored(chapterId: string) {
    await useData.getState().reloadChapters();
    if (selectedId !== chapterId) return;
    const fresh = useData.getState().chapters.find((c) => c.id === chapterId);
    if (!fresh) return;
    setTitle(fresh.title);
    loadBlocks(fresh.content);
    setDirty(false);
  }

  // Debounced autosave: the board is for writing, not for remembering to save.
  useEffect(() => {
    if (!dirty) return;
    const timer = setTimeout(() => { void saveRef.current(); }, 1200);
    return () => clearTimeout(timer);
  }, [dirty, content, title]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void saveRef.current();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  /** Switching chapters saves the current draft first — autosave may not have
   *  fired yet, and losing a paragraph to a click is not acceptable. */
  async function openChapter(id: string) {
    await save();
    setSelectedId(id);
  }

  /** Jump to a novel (and optionally a chapter inside it) from the switcher,
   *  saving the current draft first so the switch cannot lose a paragraph. */
  async function openFromPicker(projectId: string, chapterId: string | null) {
    await save();
    useData.getState().setActiveProject(projectId);
    setSelectedId(chapterId);
    setPickerOpen(false);
  }

  async function newChapter() {
    let projectId = activeProjectId;
    if (!projectId) {
      const p = await createProjectUi('Untitled project');
      projectId = p.id;
    }
    try {
      const row = await dbCall<Chapter>('createChapter', {
        projectId,
        title: t('writing.chapterN').replace('{n}', String(scoped.length + 1)),
        content: '',
        status: 'draft'
      });
      await useData.getState().reloadChapters();
      setSelectedId(row.id);
    } catch (e: any) {
      ui.toast(e?.message || String(e), 'error');
    }
  }

  // ---- Bible rail actions ----
  function openBibleEntry(entry: StoryEntry) {
    setBibleId(entry.id);
    setBibleEditing(false);
  }

  function beginBibleEdit() {
    if (!bibleEntry) return;
    setBibleDraft({ title: bibleEntry.title, content: bibleEntry.content });
    setBibleEditing(true);
  }

  async function saveBibleEntry() {
    if (!bibleEntry || !bibleDraft.title.trim()) return;
    try {
      await dbCall('updateStory', {
        id: bibleEntry.id,
        title: bibleDraft.title.trim(),
        content: bibleDraft.content,
        tags: bibleEntry.tags,
        links: bibleEntry.links
      });
      await useData.getState().reloadStory();
      setBibleEditing(false);
      ui.toast(t('writing.bibleSaved'), 'ok');
    } catch (e: any) {
      ui.toast(e?.message || String(e), 'error');
    }
  }

  /** Markdown/TXT/JSON/CSV files go straight into the open novel's bible,
   *  without leaving the page or detouring through the full Story Bible. */
  async function pickBibleImport() {
    try {
      const paths = await window.inkwell.pickFiles();
      if (!paths.length) return;
      const rows = await window.inkwell.readFiles(paths, 2_000_000);
      if (!rows.length) { ui.toast(t('story.attachTooBig'), 'error'); return; }
      setBibleQuery('');
      setBibleKind('all');
      setBibleId(null);
      setBibleEditing(false);
      setBibleImportFiles(rows);
    } catch (e: any) {
      ui.toast(e?.message || t('story.importFailed'), 'error');
    }
  }

  async function runBibleImport(entries: ParsedEntry[]): Promise<boolean> {
    if (!activeProjectId) return false;
    try {
      const res = await dbCall<{ imported: number }>('importStoryEntries', {
        projectId: activeProjectId,
        entries
      });
      await useData.getState().reloadStory();
      const first = entries[0];
      const fresh = first
        ? useData.getState().story.find((e) => e.project_id === activeProjectId && e.title === first.title)
        : null;
      if (fresh) openBibleEntry(fresh);
      ui.toast(t('story.importDone').replace('{n}', String(res?.imported ?? entries.length)), 'ok');
      return true;
    } catch (e: any) {
      ui.toast(e?.message || t('story.importFailed'), 'error');
      return false;
    }
  }

  /** Put a canon link at the caret so the sentence can point at the entry
   *  without copying a whole character sheet into the prose. */
  function insertBibleLink() {
    if (!bibleEntry) return;
    if (!selected) { ui.toast(t('writing.noChapter'), 'error'); return; }
    const token = `[[${bibleEntry.title}]]`;
    if (canvas === 'blank' || canvas === 'agent') {
      const el = rawRef.current;
      const start = el?.selectionStart ?? rawDraft.length;
      const end = el?.selectionEnd ?? start;
      const next = rawDraft.slice(0, start) + token + rawDraft.slice(end);
      syncRawToBlocks(next, start + token.length);
      window.setTimeout(() => {
        const fresh = rawRef.current;
        fresh?.focus();
        fresh?.setSelectionRange(start + token.length, start + token.length);
      }, 0);
      ui.toast(t('writing.bibleInserted'), 'ok');
      return;
    }
    const block = blocks.find((b) => b.id === activeBlockId) || blocks[0];
    if (!block) return;
    const el = blockRefs.current.get(block.id);
    const start = el?.selectionStart ?? block.text.length;
    const end = el?.selectionEnd ?? start;
    const nextText = block.text.slice(0, start) + token + block.text.slice(end);
    setBlocks((prev) => prev.map((b) => (b.id === block.id ? { ...b, text: nextText } : b)));
    setActiveBlockId(block.id);
    setDirty(true);
    window.setTimeout(() => {
      const fresh = blockRefs.current.get(block.id);
      fresh?.focus();
      fresh?.setSelectionRange(start + token.length, start + token.length);
    }, 0);
    ui.toast(t('writing.bibleInserted'), 'ok');
  }

  async function changeStatus(status: Chapter['status']) {
    if (!selected) return;
    try {
      await dbCall('updateChapter', { id: selected.id, status });
      await useData.getState().reloadChapters();
    } catch (e: any) {
      ui.toast(e?.message || String(e), 'error');
    }
  }

  // ---- Paragraph blocks ----
  function updateBlock(id: string, text: string) {
    setBlocks((prev) => prev.map((b) => (b.id === id ? { ...b, text } : b)));
    setActiveBlockId(id);
    setDirty(true);
  }

  function autoGrow(el: HTMLTextAreaElement) {
    el.style.height = 'auto';
    el.style.height = el.scrollHeight + 'px';
  }

  function splitBlock(block: ParaBlock, before: string, after: string) {
    const index = blocks.findIndex((b) => b.id === block.id);
    if (index < 0) return;
    const id = newBlockId();
    const next = blocks.slice();
    next.splice(index, 1, { ...block, text: before }, { id, text: after });
    setBlocks(next);
    setActiveBlockId(id);
    pendingFocusRef.current = { id, caret: 0 };
    setDirty(true);
  }

  function handleParaKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>, block: ParaBlock) {
    if (e.key === 'Enter' && !e.shiftKey) {
      if (e.nativeEvent.isComposing) return;
      e.preventDefault();
      const el = e.currentTarget;
      const start = el.selectionStart ?? block.text.length;
      const end = el.selectionEnd ?? start;
      splitBlock(block, block.text.slice(0, start), block.text.slice(end));
      return;
    }
    if (e.key === 'Backspace' && !e.shiftKey && block.text === '' && blocks.length > 1) {
      const index = blocks.findIndex((b) => b.id === block.id);
      if (index < 0) return;
      e.preventDefault();
      const prev = blocks[index - 1];
      setBlocks(blocks.filter((b) => b.id !== block.id));
      setDirty(true);
      if (prev) {
        setActiveBlockId(prev.id);
        pendingFocusRef.current = { id: prev.id, caret: prev.text.length };
      }
    }
  }

  function handleParaPaste(e: React.ClipboardEvent<HTMLTextAreaElement>, block: ParaBlock) {
    const clip = e.clipboardData.getData('text/plain');
    if (!/\r?\n[ \t]*\r?\n/.test(clip)) return;
    const parts = splitParagraphs(clip);
    if (parts.length < 2) return;
    const index = blocks.findIndex((b) => b.id === block.id);
    if (index < 0) return;
    e.preventDefault();
    const el = e.currentTarget;
    const start = el.selectionStart ?? block.text.length;
    const end = el.selectionEnd ?? start;
    const before = block.text.slice(0, start);
    const after = block.text.slice(end);
    const lastId = newBlockId();
    const middle = parts.slice(1, -1).map((text) => ({ id: newBlockId(), text }));
    const lastText = parts[parts.length - 1] + after;
    const next = [
      ...blocks.slice(0, index),
      { ...block, text: before + parts[0] },
      ...middle,
      { id: lastId, text: lastText },
      ...blocks.slice(index + 1)
    ];
    setBlocks(next);
    setActiveBlockId(lastId);
    pendingFocusRef.current = { id: lastId, caret: parts[parts.length - 1].length };
    setDirty(true);
  }

  function addParagraph() {
    const id = newBlockId();
    setBlocks((prev) => [...prev, { id, text: '' }]);
    setActiveBlockId(id);
    pendingFocusRef.current = { id, caret: 0 };
  }

  // ---- AI editor: apply / insert one paragraph ----
  async function applyAiEdit(edit: WritingAiApply): Promise<boolean> {
    if (!selected) return false;
    const cleaned = cleanModelProse(edit.text);
    const inserted = splitParagraphs(cleaned).filter((p) => p.trim());
    if (!inserted.length) { ui.toast(t('writing.emptyResult'), 'error'); return false; }

    const targetIndex = edit.targetId ? blocks.findIndex((b) => b.id === edit.targetId) : -1;
    const target = targetIndex >= 0 ? blocks[targetIndex] : null;
    let nextBlocks: ParaBlock[];
    let focusId: string | null = null;

    if (edit.mode === 'replace') {
      if (!target) { ui.toast(t('writing.targetMissing'), 'error'); return false; }
      const original = target.text.trim();
      const replacement = joinParagraphs(inserted);
      if (original && original !== replacement) {
        const startOffset = paragraphStartOffset(blocks.map((b) => b.text), targetIndex);
        try {
          await dbCall('addTextDump', {
            projectId: selected.project_id,
            chapterId: selected.id,
            chapterTitle: title.trim() || selected.title,
            source: 'writing',
            action: dumpActionFor(edit.action),
            scope: 'passage',
            original,
            replacement,
            startOffset,
            endOffset: startOffset + original.length
          });
        } catch { /* recovery is a safety net, not a blocker */ }
      }
      const replacements = inserted.map((text, i) => ({ id: i === 0 ? target.id : newBlockId(), text }));
      nextBlocks = [...blocks.slice(0, targetIndex), ...replacements, ...blocks.slice(targetIndex + 1)];
      focusId = target.id;
    } else if (edit.mode === 'insert' && target && !target.text.trim()) {
      const replacements = inserted.map((text, i) => ({ id: i === 0 ? target.id : newBlockId(), text }));
      nextBlocks = [...blocks.slice(0, targetIndex), ...replacements, ...blocks.slice(targetIndex + 1)];
      focusId = target.id;
    } else {
      const insertedBlocks = inserted.map((text) => ({ id: newBlockId(), text }));
      if (blocks.length === 1 && !blocks[0].text.trim()) {
        nextBlocks = insertedBlocks;
      } else {
        const at = targetIndex >= 0 ? targetIndex + 1 : blocks.length;
        nextBlocks = [...blocks.slice(0, at), ...insertedBlocks, ...blocks.slice(at)];
      }
      focusId = insertedBlocks[0]?.id ?? null;
    }

    const nextContent = joinParagraphs(nextBlocks.map((b) => b.text));
    blocksRef.current = nextBlocks;
    setBlocks(nextBlocks);
    if (canvas === 'blank' || canvas === 'agent') setRawDraft(nextContent);
    if (focusId) setActiveBlockId(focusId);
    setAiPreview(null);
    setDismissedPreviewId(null);
    setDirty(true);

    // Apply is an explicit keep action, so persist it at once instead of
    // waiting for the debounce; a failure leaves the dirty flag for autosave.
    try {
      await dbCall('updateChapter', {
        id: selected.id,
        title: title.trim() || t('writing.untitled'),
        content: nextContent
      });
      await useData.getState().reloadChapters();
      setDirty(false);
      ui.toast(t(edit.mode === 'replace' ? 'writing.applied' : 'writing.inserted'), 'ok');
    } catch (e: unknown) {
      ui.toast(e instanceof Error ? e.message : String(e), 'error');
    }
    return true;
  }

  function previewLabel(preview: WritingAiPreview): string {
    if (preview.action === 'continue' || !preview.source.trim()) return t('writing.change.add');
    if (!preview.text.trim()) return t('writing.change.edit');
    return t('writing.change.' + compareWritingText(preview.source, preview.text, preview.action).kind);
  }

  function renderPreview(preview: WritingAiPreview, afterTarget: boolean, gutter: number | string) {
    const isNew = preview.action === 'continue' || !preview.source.trim();
    const comparison = compareWritingText(preview.source, preview.text, preview.action);
    const parts = isNew
      ? (preview.text.trim() ? [{ kind: 'add' as const, text: preview.text }] : [])
      : comparison.parts;
    const streaming = preview.streaming;
    const indexLabel = afterTarget
      ? t('writing.newParagraph')
      : t('writing.paragraphN').replace('{n}', String((preview.targetIndex ?? 0) + 1));
    return (
      <div className={`write-para is-ai-preview ${isNew ? 'is-add' : 'is-edit'}`} data-preview-id={preview.messageId}>
        <span className="write-para-num" aria-hidden="true">{gutter}</span>
        <div className="write-para-body">
          <div className="write-para-head">
            <span className="write-para-kicker">{indexLabel}</span>
            {!afterTarget && (
              <span className="write-para-target"><Icon name="sparkle" size={10} /> {t('writing.aiTarget')}</span>
            )}
            <span className={`wa-change-badge is-${isNew ? 'add' : comparison.kind}`}>{previewLabel(preview)}</span>
            {streaming && <span className="wa-live-flag">{t('writing.streaming')}</span>}
          </div>
          {preview.text.trim() ? (
            <>
              <div className="write-para-diff" aria-label={t('writing.diffLabel')}>
                {parts.map((part, i) => part.kind === 'same'
                  ? <span key={i}>{part.text}</span>
                  : part.kind === 'add'
                    ? <ins key={i} className="diff-add">{part.text}</ins>
                    : <del key={i} className="diff-del">{part.text}</del>)}
                {streaming && <span className="wa-caret" aria-hidden="true" />}
              </div>
              <div className="diff-legend wa-legend">
                <span className="add">+ {comparison.added.toLocaleString()} {t('writing.diffAdded')}</span>
                {!isNew && <span className="del">− {comparison.removed.toLocaleString()} {t('writing.diffRemoved')}</span>}
              </div>
            </>
          ) : (
            <div className="wa-thinking" aria-label={t('writing.thinking')}>
              <span>{t('writing.thinking')}</span><i /><i /><i />
            </div>
          )}
          <div className="write-para-ai-foot">
            <span>{streaming ? t('writing.previewLive') : t('writing.previewReady')}</span>
            <button type="button" className="link wa-hide-preview" onClick={() => setDismissedPreviewId(preview.messageId)}>
              {t('writing.hidePreview')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // No novel selected means the shelf, not an empty board with a disabled
  // toolbar. The board only earns its chrome once there is a book to write in.
  if (!project) return <WritingHome />;

  const targetChapters = Number(project.target_chapters) || 0;
  const totalWords = scoped.reduce((n, c) => n + wordCount(c.content), 0);
  const chapterPct = targetChapters > 0 ? Math.min(100, Math.round((scoped.length / targetChapters) * 100)) : 0;
  const targetWords = Number(project.target_words) || 0;
  const wordPct = targetWords > 0 ? Math.min(100, Math.round((totalWords / targetWords) * 100)) : 0;
  const readMinutes = Math.max(1, Math.round(totalWords / 220));
  const bibleImportDefaultKind: StoryKind =
    (bibleImportFiles?.map((f) => guessKindFromName(f.name)).find(Boolean) as StoryKind | undefined)
    || (bibleKind === 'all' ? 'lore' : bibleKind);

  return (
    <div className={`page write-page ${focusMode ? 'is-focus' : ''}`}>
      <header className="write-head">
        <div className="write-head-title">
          <h1>{project.name}</h1>
          <p className="sub">
            {[project.genre, t('projects.format.' + (project.format || 'novel'))].filter(Boolean).join(' · ')}
            <span className="dot"> · </span>
            {t('writing.words').replace('{n}', totalWords.toLocaleString())}
            <span className="dot"> · </span>
            {t('writing.readTime').replace('{n}', String(readMinutes))}
          </p>
          <div className="write-goal">
            <span className="wg-label">
              {targetChapters > 0
                ? t('writing.progressChapters').replace('{done}', String(scoped.length)).replace('{target}', String(targetChapters))
                : t('writing.chaptersTab') + ' ' + scoped.length}
            </span>
            {targetChapters > 0 && <span className="wg-bar"><i style={{ width: `${chapterPct}%` }} /></span>}
            {targetWords > 0 && (
              <>
                <span className="wg-label">{t('writing.wordsOf').replace('{words}', totalWords.toLocaleString()).replace('{target}', targetWords.toLocaleString())}</span>
                <span className="wg-bar"><i style={{ width: `${wordPct}%` }} /></span>
              </>
            )}
          </div>
        </div>
        <div className="write-head-right">
          <button className={`small ${focusMode ? 'primary' : 'ghost'}`} onClick={() => setFocusMode((v) => !v)}
            title={focusMode ? t('writing.focusExit') : t('writing.focusHint')} aria-pressed={focusMode}>
            <Icon name={focusMode ? 'expand' : 'panelLeft'} size={13} /> {focusMode ? t('writing.focusExit') : t('writing.focus')}
          </button>
          <button className={`small ${pickerOpen ? 'primary' : ''}`} onClick={() => setPickerOpen((v) => !v)}
            title={t('writing.switchHint')} aria-expanded={pickerOpen}>
            <Icon name="folder" size={13} /> {t('writing.projects')}
            {project ? ` · ${project.name}` : ''}
          </button>
          <span className={`write-status ${dirty ? 'dirty' : ''}`}>
            {saving ? t('writing.saving') : dirty ? t('writing.unsaved') : t('writing.saved')}
          </span>
          <button className={`small ${sprintOpen ? 'primary' : 'ghost'}`} onClick={() => setSprintOpen((v) => !v)}
            title={t('sprint.hint')} aria-expanded={sprintOpen}>
            <Icon name="flame" size={13} /> {t('sprint.button')}
          </button>
          <button className="small ghost" onClick={() => { void openTimeline(); }} disabled={!selected}
            title={t('revision.openHint')}>
            <Icon name="clock" size={13} /> {t('revision.open')}
          </button>
          <button className="primary" onClick={() => { void save(); }} disabled={!selected || !dirty}>
            {t('writing.save')}
          </button>
        </div>
      </header>

      {pickerOpen && (
        <div className="write-picker-wrap" onClick={() => setPickerOpen(false)}>
          <div className="write-picker" role="dialog" aria-label={t('writing.projects')}
            onClick={(e) => e.stopPropagation()}>
            <div className="wp-head">
              <span>{t('writing.projects')}</span>
              <button className="small ghost" aria-label={t('confirm.cancel')} onClick={() => setPickerOpen(false)}>
                <Icon name="x" size={13} />
              </button>
            </div>
            <div className="wp-list">
              {novels.map((p) => {
                const list = chaptersOf(p.id);
                return (
                  <div key={p.id} className={`wp-project ${p.id === activeProjectId ? 'active' : ''}`}>
                    <button className="wp-project-name" onClick={() => { void openFromPicker(p.id, list[0]?.id || null); }}>
                      <Icon name="project" size={13} />
                      <span className="wp-name">{p.name}</span>
                      <em>{list.length}</em>
                    </button>
                    {list.length > 0 && (
                      <div className="wp-chapters">
                        {list.map((c) => (
                          <button key={c.id} className={`wp-chapter ${c.id === selectedId ? 'active' : ''} ${c.id === selectedId && p.id === activeProjectId ? 'current' : ''}`}
                            onClick={() => { void openFromPicker(p.id, c.id); }}>
                            <span className="wc-title">{c.title}</span>
                            <em>{wordCount(c.content)}</em>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
              {!novels.length && <div className="hint">{t('writing.noProjects')}</div>}
            </div>
          </div>
        </div>
      )}

      <div className="write-body">
        <aside className="write-chapters" aria-label={leftTab === 'chapters' ? t('writing.chapters') : t('writing.bibleTab')}>
          <div className="write-rail-tabs" role="tablist">
            <button role="tab" aria-selected={leftTab === 'chapters'}
              className={leftTab === 'chapters' ? 'on' : ''}
              onClick={() => setLeftTab('chapters')}>
              <Icon name="book" size={12} /> {t('writing.chaptersTab')} <em>{scoped.length}</em>
            </button>
            <button role="tab" aria-selected={leftTab === 'bible'}
              className={leftTab === 'bible' ? 'on' : ''}
              onClick={() => setLeftTab('bible')}>
              <Icon name="scroll" size={12} /> {t('writing.bibleTab')} <em>{bibleScoped.length}</em>
            </button>
          </div>

          {leftTab === 'bible' && (
            <div className="bible-rail-head">
              <button className="small ghost" onClick={() => { void pickBibleImport(); }}
                title={t('story.importHint')} aria-label={t('story.import')}>
                <Icon name="download" size={11} /> {t('story.import')}
              </button>
            </div>
          )}

          {leftTab === 'chapters' ? (
            <>
              <div className="write-chapters-head">
                <span>{t('writing.chapters')}</span>
                <button className="small ghost" onClick={() => { void newChapter(); }}
                  title={t('writing.newChapter')} aria-label={t('writing.newChapter')}>
                  <Icon name="plus" size={12} />
                </button>
              </div>
              {scoped.map((c) => (
                <button key={c.id} className={`write-chapter ${c.id === selectedId ? 'active' : ''}`}
                  onClick={() => { void openChapter(c.id); }}>
                  <span className={`wc-dot ${c.status}`} aria-hidden="true" />
                  <span className="wc-title">{c.title}</span>
                  <span className="wc-words">{wordCount(c.content)}</span>
                </button>
              ))}
              {!scoped.length && <div className="hint">{t('writing.noChapters')}</div>}
            </>
          ) : bibleEditing && bibleEntry ? (
            <div className="bible-edit">
              <input value={bibleDraft.title} onChange={(e) => setBibleDraft({ ...bibleDraft, title: e.target.value })}
                placeholder={t('story.titleField')} aria-label={t('story.titleField')} />
              <textarea rows={10} value={bibleDraft.content}
                onChange={(e) => setBibleDraft({ ...bibleDraft, content: e.target.value })}
                placeholder={t('story.content') + '…'} />
              <div className="bible-actions">
                <button className="small primary" onClick={() => { void saveBibleEntry(); }} disabled={!bibleDraft.title.trim()}>
                  <Icon name="check" size={12} /> {t('writing.bibleSave')}
                </button>
                <button className="small ghost" onClick={() => setBibleEditing(false)}>{t('writing.bibleCancel')}</button>
              </div>
            </div>
          ) : bibleEntry ? (
            <div className="bible-detail">
              <div className="bible-detail-head">
                <button className="small ghost bible-back" onClick={() => setBibleId(null)} aria-label={t('app.clearSearch')}>
                  <Icon name="chevronRight" size={12} />
                </button>
                <span className={`bible-kind kind-${bibleEntry.kind}`}>{t('story.' + bibleEntry.kind)}</span>
              </div>
              <h4>{bibleEntry.title}</h4>
              <div className="bible-md" ref={bibleMdRef} dangerouslySetInnerHTML={{ __html: bibleHtml }} />
              <div className="bible-actions">
                <button className="small" onClick={insertBibleLink} title={t('writing.bibleInsert')}>
                  <Icon name="plus" size={12} /> {t('writing.bibleInsert')}
                </button>
                <button className="small ghost" onClick={beginBibleEdit}>
                  <Icon name="pencil" size={12} /> {t('writing.bibleEdit')}
                </button>
                <button className="small ghost" onClick={() => useData.getState().navigate('story')}>
                  <Icon name="book" size={12} /> {t('writing.bibleOpen')}
                </button>
              </div>
            </div>
          ) : (
            <div className="bible-rail">
              <input value={bibleQuery} onChange={(e) => setBibleQuery(e.target.value)}
                placeholder={t('writing.bibleSearch')} aria-label={t('writing.bibleSearch')} />
              <select value={bibleKind} onChange={(e) => setBibleKind(e.target.value as StoryKind | 'all')}
                aria-label={t('writing.bibleAll')}>
                <option value="all">{t('writing.bibleAll')}</option>
                {BIBLE_KINDS.map((k) => <option key={k} value={k}>{t('story.' + k)}</option>)}
              </select>
              <div className="bible-list">
                {bibleList.map((e) => (
                  <button key={e.id} className="bible-row" onClick={() => openBibleEntry(e)}>
                    <span className="br-title">{e.title}</span>
                    <span className={`br-kind kind-${e.kind}`}>{t('story.' + e.kind)}</span>
                  </button>
                ))}
                {!bibleList.length && <div className="hint">{bibleScoped.length ? t('writing.bibleEmpty') : t('story.nothing')}</div>}
              </div>
              {bibleScoped.length > 0 && <div className="hint">{bibleList.length ? t('writing.biblePick') : t('writing.bibleHint')}</div>}
              <button className="small ghost" onClick={() => useData.getState().navigate('story')}>
                <Icon name="book" size={12} /> {t('writing.bibleOpen')}
              </button>
            </div>
          )}
        </aside>

        <section className="write-board">
          {selected ? (
            <>
              {sprintOpen && (
                <div className={`write-sprint ${sprintEnd ? 'running' : ''}`} role="group" aria-label={t('sprint.title')}>
                  <Icon name="flame" size={14} />
                  {sprintEnd ? (
                    <>
                      <b className="ws-time">{clockText(sprintLeft)}</b>
                      <span className="ws-words">
                        {t('sprint.words').replace('{n}', Math.max(0, wordCount(content) - sprintBase).toLocaleString())}
                      </span>
                      <span className="spacer" />
                      <button className="small ghost" onClick={() => { setSprintEnd(null); setSprintOpen(false); }}>
                        {t('sprint.stop')}
                      </button>
                    </>
                  ) : (
                    <>
                      <span className="ws-title">{t('sprint.title')}</span>
                      {SPRINT_CHOICES.map((m) => (
                        <button key={m} className={`small ${sprintMinutes === m ? 'primary' : 'ghost'}`}
                          onClick={() => setSprintMinutes(m)}>
                          {t('sprint.min').replace('{n}', String(m))}
                        </button>
                      ))}
                      <span className="spacer" />
                      <button className="small primary" onClick={startSprint}>{t('sprint.start')}</button>
                    </>
                  )}
                </div>
              )}
              <div className="write-board-head">
                <input className="write-title" value={title}
                  placeholder={t('writing.untitled')}
                  aria-label={t('writing.chapterTitleLabel')}
                  onChange={(e) => { setTitle(e.target.value); setDirty(true); }} />
                <span className="write-board-meta">
                  {t('writing.paraCount').replace('{n}', String(blocks.filter((b) => b.text.trim()).length))}
                </span>
              </div>
              <div className="write-canvas-row">
                <div className="write-canvas-tabs" role="tablist" aria-label={t('writing.canvasLabel')}>
                  {CANVAS_TABS.map((tab) => (
                    <button key={tab.id} type="button" role="tab" aria-selected={canvas === tab.id}
                      className={`write-canvas-tab ${canvas === tab.id ? 'on' : ''}`}
                      title={t('writing.canvas.' + tab.id + 'Hint')}
                      onClick={() => switchCanvas(tab.id)} data-canvas-tab={tab.id}>
                      <Icon name={tab.icon} size={12} /> {t('writing.canvas.' + tab.id)}
                    </button>
                  ))}
                </div>
                <button type="button" className={`write-slop-pill is-${slop.label}`} onClick={() => switchCanvas('preview')}
                  title={t('writing.slop.open')}
                  aria-label={`${t('writing.slop.title')}: ${slop.score} / 100, ${t('writing.slop.label.' + slop.label)}`}>
                  <Icon name="sparkle" size={11} />
                  <span>{t('writing.slop.badge')}</span>
                  <b>{slop.score}</b><em>/100</em>
                </button>
              </div>
              <div className="write-paper-scroll">
                {canvas === 'preview' ? (
                  <WritingPreview
                    title={title}
                    wordCount={wordCount(content)}
                    paraCount={blocks.filter((b) => b.text.trim()).length}
                    content={content}
                    slop={slop}
                    pending={!!aiPreview && dismissedPreviewId !== aiPreview.messageId}
                    onOpenChapter={() => switchCanvas('chapter')}
                  />
                ) : canvas === 'chapter' ? (
                  <>
                    <div className="write-paras">
                      {blocks.map((block, i) => {
                        const previewForBlock = aiPreview && aiPreview.targetId === block.id ? aiPreview : null;
                        const previewNew = previewForBlock
                          ? (previewForBlock.action === 'continue' || !previewForBlock.source.trim())
                          : false;
                        const previewHidden = previewForBlock ? dismissedPreviewId === previewForBlock.messageId : false;
                        const previewInPlace = !!previewForBlock && !previewHidden && !(previewNew && block.text.trim());
                        const previewAfter = !!previewForBlock && !previewHidden && previewNew && !!block.text.trim();
                        return (
                          <Fragment key={block.id}>
                            {previewInPlace && previewForBlock
                              ? renderPreview(previewForBlock, false, i + 1)
                              : (
                                <div className={`write-para ${activeBlockId === block.id ? 'is-active' : ''}`}
                                  data-block-id={block.id} data-para={i + 1}>
                                  <span className="write-para-num" aria-hidden="true">{i + 1}</span>
                                  <div className="write-para-body">
                                    <div className="write-para-head">
                                      <span className="write-para-kicker">{t('writing.paragraphN').replace('{n}', String(i + 1))}</span>
                                      {activeBlockId === block.id && (
                                        <span className="write-para-target"><Icon name="sparkle" size={10} /> {t('writing.aiTarget')}</span>
                                      )}
                                    </div>
                                    <textarea
                                      ref={(el) => {
                                        if (!el) { blockRefs.current.delete(block.id); return; }
                                        blockRefs.current.set(block.id, el);
                                        autoGrow(el);
                                      }}
                                      className="write-text"
                                      value={block.text}
                                      rows={1}
                                      spellCheck
                                      placeholder={i === 0 ? t('writing.placeholder') : t('writing.newParagraphPh')}
                                      aria-label={t('writing.paragraphN').replace('{n}', String(i + 1))}
                                      onFocus={() => setActiveBlockId(block.id)}
                                      onClick={() => setActiveBlockId(block.id)}
                                      onChange={(e) => { updateBlock(block.id, e.target.value); autoGrow(e.currentTarget); }}
                                      onKeyDown={(e) => handleParaKeyDown(e, block)}
                                      onPaste={(e) => handleParaPaste(e, block)}
                                      onBlur={() => { void save(); }}
                                    />
                                  </div>
                                </div>
                              )}
                            {previewAfter && previewForBlock && renderPreview(previewForBlock, true, '+')}
                          </Fragment>
                        );
                      })}
                    </div>
                    <button type="button" className="write-add-para" onClick={addParagraph}>
                      <Icon name="plus" size={12} /> {t('writing.addParagraph')}
                    </button>
                  </>
                ) : (
                  <div className={`write-raw-wrap is-${canvas}`}>
                    {canvas === 'agent' && (
                      <div className="wmd-toolbar" role="toolbar" aria-label={t('writing.md.toolbar')}>
                        {MARKDOWN_TOOLS.map((tool) => (
                          <button key={tool.format} type="button" className={`wmd-btn wmd-${tool.format}`}
                            title={t('writing.md.' + tool.format)}
                            aria-label={t('writing.md.' + tool.format)}
                            onClick={() => formatRawMarkdown(tool.format)}>
                            {tool.icon
                              ? <Icon name={tool.icon} size={12} />
                              : <span aria-hidden="true">{tool.glyph}</span>}
                          </button>
                        ))}
                        <span className="wmd-divider" aria-hidden="true" />
                        <button type="button" className="small wmd-preview-btn" onClick={() => switchCanvas('preview')}
                          title={t('writing.canvas.previewHint')}>
                          <Icon name="book" size={12} /> {t('writing.canvas.preview')}
                        </button>
                      </div>
                    )}
                    <div className="write-raw-meta">
                      <span>
                        <Icon name={canvas === 'agent' ? 'sparkle' : 'pencil'} size={11} />
                        {canvas === 'agent' ? t('writing.md.hint') : t('writing.canvas.blankHint')}
                      </span>
                      <span className="write-raw-target">{t('writing.md.target')}</span>
                    </div>
                    <textarea ref={rawRef} className={`write-raw ${canvas === 'agent' ? 'is-markdown' : ''}`} value={rawDraft}
                      spellCheck
                      placeholder={canvas === 'agent' ? t('writing.canvas.agentPlaceholder') : t('writing.canvas.blankPlaceholder')}
                      aria-label={canvas === 'agent' ? t('writing.canvas.agentLabel') : t('writing.canvas.blankLabel')}
                      onChange={handleRawChange}
                      onSelect={handleRawSelect}
                      onClick={handleRawSelect}
                      onKeyUp={handleRawSelect}
                      onBlur={() => { void save(); }} />
                  </div>
                )}
              </div>
              <div className="write-foot">
                <span>{t('writing.words').replace('{n}', wordCount(content).toLocaleString())}</span>
                <span className="write-foot-read">{t('writing.readTime').replace('{n}', String(Math.max(1, Math.round(wordCount(content) / 220))))}</span>
                <span className="write-foot-paras">{t('writing.paraCount').replace('{n}', String(blocks.filter((b) => b.text.trim()).length))}</span>
                <label className="write-status-inline">
                  <span>{t('writing.status')}</span>
                  <select value={selected.status} onChange={(e) => { void changeStatus(e.target.value as Chapter['status']); }}
                    aria-label={t('writing.status')}>
                    <option value="draft">{t('chapters.draft')}</option>
                    <option value="revising">{t('chapters.revising')}</option>
                    <option value="done">{t('chapters.done')}</option>
                  </select>
                </label>
              </div>
            </>
          ) : (
            <div className="write-empty">{t('writing.noChapters')}</div>
          )}
        </section>

        <aside className="write-ai" aria-label={t('writing.ai')}>
          <div className="write-ai-head">
            <span className="wa-ai-mark" aria-hidden="true"><Icon name="sparkle" size={14} /></span>
            <span>{t('writing.ai')}</span>
          </div>
          <p className="hint">{t('writing.aiHint')}</p>

          {bibleEntry && (
            <div className="write-bible-chip" title={t('writing.bibleContextOn')}>
              <Icon name="scroll" size={12} />
              <span>{bibleEntry.title}</span>
              <button onClick={() => setBibleId(null)} aria-label={t('writing.bibleContextOff')}>
                <Icon name="x" size={10} />
              </button>
            </div>
          )}

          {models.length > 0 ? (
            <ModelPicker
              providers={providers}
              combos={enabledCombos(combos, providers)}
              onPickCombo={(c) => setModel(comboModelId(c.id))}
              value={model}
              onPick={(m) => setModel(m)}
              triggerClassName="write-model model-picker-trigger"
              placeholder={t('chat.noModel')}
              ariaLabel={t('chat.model')}
              className="write-model-picker"
              width={370}
            />
          ) : (
            <div className="hint">{t('writing.noModel')}</div>
          )}

          <WritingAiChat
            chapterKey={selected?.id || 'none'}
            chapterTitle={title.trim() || selected?.title || t('writing.untitled')}
            target={selected ? aiTarget : null}
            provider={provider}
            model={model}
            projectId={activeProjectId}
            skills={writingSkills}
            bibleBlock={bibleBlock}
            notesBlock={notesBlock}
            markdownCanvas={canvas === 'agent'}
            onApply={applyAiEdit}
            onPreview={setAiPreview}
          />
        </aside>
      </div>

      {bibleImportFiles && (
        <StoryImportModal
          files={bibleImportFiles}
          existingTitles={bibleScoped.map((e) => e.title)}
          defaultKind={bibleImportDefaultKind}
          onClose={() => setBibleImportFiles(null)}
          onImport={runBibleImport}
        />
      )}

      {timelineOpen && selectedId && (
        <RevisionTimeline
          projectId={activeProjectId}
          chapterId={selectedId}
          onClose={() => setTimelineOpen(false)}
          onRestored={handleTimelineRestored}
        />
      )}
    </div>
  );
}
