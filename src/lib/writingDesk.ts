import { diffCounts, diffWords, type DiffPart } from './textDiff';
import { buildDeslopGuardBlock, buildDeslopProtocolBlock } from './deSlop';

/** Writing AI editor actions. Rewrites return prose; critique returns feedback. */
export type WritingAction =
  | 'critique'
  | 'humanize'
  | 'deslop'
  | 'rephrase'
  | 'concise'
  | 'expand'
  | 'shrink'
  | 'dramatic'
  | 'polish'
  | 'continue';

export type WritingMode = 'replace' | 'insertAfter' | 'insert';
export type WritingChangeKind = 'add' | 'delete' | 'edit';
export type WritingDumpAction = 'delete' | 'replace' | 'edit' | 'rephrase' | 'expand' | 'shrink';

export const WRITING_ACTIONS: WritingAction[] = [
  'critique',
  'humanize',
  'deslop',
  'rephrase',
  'concise',
  'expand',
  'shrink',
  'dramatic',
  'polish',
  'continue'
];

export const WRITING_INSTRUCTIONS: Record<WritingAction, string> = {
  critique:
    'Give a focused critique of this paragraph: its strengths, the three biggest problems, and one concrete fix for each. Do not rewrite the paragraph.',
  humanize:
    'Rewrite this paragraph so it reads as naturally written by a human: vary sentence rhythm, remove stiff or machine-like phrasing, and keep the meaning and every plot detail. Return only the rewritten paragraph.',
  deslop:
    'De-slop this paragraph with the two-stage review-then-refactor protocol: diagnose the AI tells silently, then rewrite the paragraph so it reads like a careful human wrote it. Keep every fact, name, number, plot beat and line of dialogue. Return only the rewritten paragraph.',
  rephrase:
    'Rewrite this paragraph with the same meaning and information, in clearer, more natural prose. Return only the rewritten paragraph.',
  concise:
    'Rewrite this paragraph tightly and economically: cut filler, repetition and unnecessary words while keeping the voice and every plot point. Return only the rewritten paragraph.',
  expand:
    'Expand this paragraph to about 1.5 times its length with concrete sensory detail, interiority and action, keeping every existing plot point. Return only the expanded paragraph.',
  shrink:
    'Cut this paragraph to about 60% of its length, keeping every plot point, character beat and line of dialogue that matters. Return only the shortened paragraph.',
  dramatic:
    'Rewrite this paragraph with stronger tension and emotional force: sharpen verbs, stakes, pacing and imagery without adding new plot facts. Return only the rewritten paragraph.',
  polish:
    'Line-edit this paragraph for grammar, clarity, rhythm and word choice while preserving the voice, meaning and every plot detail. Return only the revised paragraph.',
  continue:
    'Write the next paragraph that follows naturally from this one. Match its voice, tense and point of view, keep the same scene moving, and return only the new paragraph.'
};

export const WRITING_SYSTEM = [
  'You are a professional line editor and writing partner for a novelist.',
  'The writer works paragraph by paragraph. Edit ONLY the paragraph supplied as context: never rewrite, return, or summarise the whole chapter.',
  'Never invent plot, characters, or facts that are not in the paragraph or the supplied story bible.',
  'Write in the language of the paragraph; if the paragraph is empty, use the language and tone of the supplied context.',
  'For a rewrite, return only the final prose: no preamble, headings, labels, quotation marks around the whole answer, or closing commentary.',
  'For a critique, return concise, concrete feedback with strengths, problems, and fixes; do not rewrite the paragraph.'
].join('\n');

export function isFeedbackAction(action: WritingAction | 'custom'): boolean {
  return action === 'critique';
}

export function writingActionInstruction(action: WritingAction | 'custom', custom = ''): string {
  if (action === 'custom') return String(custom || '').trim();
  return WRITING_INSTRUCTIONS[action] || '';
}

/** Strip wrapped code fences and surrounding whitespace from model prose. */
export function cleanModelProse(raw: string): string {
  let text = String(raw ?? '').replace(/\r\n?/g, '\n').trim();
  if (/^```[^\n]*\n/.test(text)) text = text.replace(/^```[^\n]*\n/, '');
  if (/\n```$/.test(text)) text = text.replace(/\n```$/, '');
  const fence = /^```[^\n]*\n([\s\S]*?)\n```$/.exec(text);
  if (fence) text = fence[1].trim();
  return text.trim();
}

/** Blank-line paragraphs. Single line breaks stay soft breaks inside a block. */
export function splitParagraphs(content: string): string[] {
  const normalized = String(content ?? '').replace(/\r\n?/g, '\n');
  const parts = normalized.split(/\n[ \t]*\n+/).map((p) => p.trim()).filter(Boolean);
  return parts.length ? parts : [''];
}

export function joinParagraphs(paragraphs: string[]): string {
  return paragraphs
    .map((p) => String(p ?? '').replace(/\r\n?/g, '\n').trim())
    .filter(Boolean)
    .join('\n\n');
}

/** Start offset of a paragraph in the normalised joined chapter content. */
export function paragraphStartOffset(paragraphs: string[], index: number): number {
  if (index <= 0) return 0;
  const before = joinParagraphs(paragraphs.slice(0, index));
  return before ? before.length + 2 : 0;
}

/**
 * Put a rewrite or new prose back into the paragraph list. `replace` swaps the
 * target block; `insert` fills an empty target (or inserts after it); `insertAfter`
 * adds the result right after the target. The result never touches other blocks.
 */
export function applyParagraphText(
  paragraphs: string[],
  targetIndex: number | null,
  text: string,
  mode: WritingMode
): string[] {
  const next = paragraphs.length ? paragraphs.slice() : [''];
  const cleaned = cleanModelProse(text);
  if (!cleaned) return next;
  const inserted = splitParagraphs(cleaned).filter((p) => p.trim());
  if (!inserted.length) return next;

  if (mode === 'replace') {
    if (targetIndex == null || targetIndex < 0 || targetIndex >= next.length) return next;
    next.splice(targetIndex, 1, ...inserted);
    return next;
  }

  if (mode === 'insert' && targetIndex != null && targetIndex >= 0 && targetIndex < next.length && !next[targetIndex].trim()) {
    next.splice(targetIndex, 1, ...inserted);
    return next;
  }

  if (next.length === 1 && !next[0].trim()) return inserted;
  const at = targetIndex != null && targetIndex >= 0 && targetIndex < next.length ? targetIndex + 1 : next.length;
  next.splice(at, 0, ...inserted);
  return next;
}

export function writingChangeKind(source: string, result: string, action: WritingAction | 'custom'): WritingChangeKind {
  if (action === 'continue') return 'add';
  if (!String(source || '').trim()) return 'add';
  if (!String(result || '').trim()) return 'delete';
  return 'edit';
}

export interface WritingComparison {
  kind: WritingChangeKind;
  parts: DiffPart[];
  added: number;
  removed: number;
  text: string;
}

/** Word-level comparison for the live preview and the chat result card. */
export function compareWritingText(
  source: string,
  result: string,
  action: WritingAction | 'custom'
): WritingComparison {
  const before = cleanModelProse(source);
  const after = cleanModelProse(result);
  const kind = writingChangeKind(before, after, action);
  let parts: DiffPart[];
  if (kind === 'delete') parts = diffWords(before, '');
  else if (!after) parts = [];
  else if (kind === 'add') parts = [{ kind: 'add', text: after }];
  else parts = diffWords(before, after);
  const counts = diffCounts(parts);
  return { kind, parts, added: counts.added, removed: counts.removed, text: after };
}

export function dumpActionFor(action: WritingAction | 'custom'): WritingDumpAction {
  if (action === 'rephrase' || action === 'expand' || action === 'shrink') return action;
  return 'edit';
}

export interface WritingPromptInput {
  action: WritingAction | 'custom';
  instruction?: string;
  paragraph: string;
  paragraphIndex?: number | null;
  chapterTitle?: string;
}

export interface WritingPrompt {
  system: string;
  user: string;
}

/** Build the system + user messages for one paragraph-scoped writing request. */
/** Paragraph index for the caret in the raw Blank/Agent canvas. */
export function paragraphIndexAtCaret(text: string, caret: number): number {
  const value = String(text ?? '').replace(/\r\n?/g, '\n');
  const pos = Math.max(0, Math.min(value.length, Math.floor(caret || 0)));
  const parts = value.slice(0, pos).split(/\n[ \t]*\n+/);
  if (parts.every((p) => !p.trim())) return 0;
  return Math.max(0, parts.length - 1);
}

export type MarkdownFormat = 'bold' | 'italic' | 'heading' | 'strike' | 'quote' | 'ul' | 'ol' | 'code' | 'link' | 'hr';

export interface MarkdownEdit {
  value: string;
  selectionStart: number;
  selectionEnd: number;
}

/** Wrap or prefix the selection with Markdown, returning the new selection. */
export function applyMarkdownFormat(value: string, start: number, end: number, format: MarkdownFormat): MarkdownEdit {
  const text = String(value ?? '');
  const from = Math.max(0, Math.min(text.length, Math.floor(start || 0)));
  const to = Math.max(from, Math.min(text.length, Math.floor(end || 0)));
  const selected = text.slice(from, to);
  const replace = (next: string, selStart: number, selEnd: number): MarkdownEdit => ({
    value: text.slice(0, from) + next + text.slice(to),
    selectionStart: from + selStart,
    selectionEnd: from + selEnd
  });

  const inline = (before: string, after: string, placeholder: string): MarkdownEdit => {
    const inner = selected || placeholder;
    return replace(before + inner + after, before.length, before.length + inner.length);
  };

  if (format === 'bold') return inline('**', '**', 'bold text');
  if (format === 'italic') return inline('*', '*', 'italic text');
  if (format === 'strike') return inline('~~', '~~', 'strike text');
  if (format === 'code') return inline('`', '`', 'code');
  if (format === 'link') {
    const label = selected || 'link text';
    const url = 'url';
    const snippet = `[${label}](${url})`;
    const urlStart = 1 + label.length + 2;
    return replace(snippet, urlStart, urlStart + url.length);
  }
  if (format === 'hr') {
    const before = text.slice(0, from);
    const after = text.slice(to);
    const lead = before && !before.endsWith('\n') ? '\n\n' : before ? (before.endsWith('\n\n') ? '' : '\n') : '';
    const trail = after && !after.startsWith('\n') ? '\n\n' : after ? (after.startsWith('\n\n') ? '' : '\n') : '';
    const snippet = `${lead}---${trail}`;
    return replace(snippet, snippet.length, snippet.length);
  }

  const lineStart = text.lastIndexOf('\n', from - 1) + 1;
  const nextBreak = text.indexOf('\n', to);
  const lineEnd = nextBreak < 0 ? text.length : nextBreak;
  const block = text.slice(lineStart, lineEnd);
  const lines = block.split('\n');
  const linesHave = (re: RegExp) => lines.every((line) => re.test(line));
  let nextLines: string[] = lines;
  if (format === 'heading') {
    const heading = /^(#{1,6})\s+/.exec(lines[0] || '');
    if (heading && lines.length === 1) nextLines = [lines[0].slice(heading[0].length)];
    else nextLines = lines.map((line, i) => (i === 0 ? `## ${line.replace(/^#{1,6}\s+/, '')}` : line));
  } else if (format === 'quote') {
    nextLines = linesHave(/^> /) ? lines.map((line) => line.replace(/^> /, '')) : lines.map((line) => `> ${line}`);
  } else if (format === 'ul') {
    nextLines = linesHave(/^- /) ? lines.map((line) => line.replace(/^- /, '')) : lines.map((line) => line.replace(/^(?:[-*]|\d+\.)\s+/, '')).map((line) => `- ${line}`);
  } else if (format === 'ol') {
    nextLines = linesHave(/^\d+\. /) ? lines.map((line) => line.replace(/^\d+\. /, '')) : lines.map((line, i) => `${i + 1}. ${line.replace(/^(?:[-*]|\d+\.)\s+/, '')}`);
  }
  const nextBlock = nextLines.join('\n');
  const caret = format === 'heading' && block === '' ? lineStart + nextBlock.length + 1 : lineStart + nextBlock.length;
  return {
    value: text.slice(0, lineStart) + nextBlock + text.slice(lineEnd),
    selectionStart: Math.min(text.length + (nextBlock.length - block.length), caret),
    selectionEnd: Math.min(text.length + (nextBlock.length - block.length), caret)
  };
}

export function buildWritingPrompt(input: WritingPromptInput): WritingPrompt {
  const paragraph = String(input.paragraph ?? '').replace(/\r\n?/g, '\n').trim();
  const hasParagraph = paragraph.length > 0;
  const instruction = writingActionInstruction(input.action, input.instruction);
  const lines: string[] = [];

  if (input.action === 'critique') {
    lines.push(`Task: ${instruction}`);
  } else if (input.action === 'continue') {
    lines.push(`Task: ${hasParagraph
      ? instruction
      : 'Write the opening paragraph for this chapter. Follow the project context and return only the paragraph.'}`);
  } else if (input.action === 'custom') {
    lines.push(`Task: ${instruction || 'Revise this paragraph.'}`);
    if (!hasParagraph) lines.push('The current paragraph is empty. Write the new paragraph this request asks for.');
  } else {
    lines.push(`Task: ${instruction}`);
  }

  if (input.chapterTitle?.trim()) lines.push(`Chapter: ${input.chapterTitle.trim()}`);

  if (hasParagraph) {
    const label = input.paragraphIndex != null ? `Paragraph ${input.paragraphIndex + 1}` : 'Paragraph';
    lines.push(`---\n${label}:\n${paragraph}\n---`);
  } else if (input.action !== 'custom') {
    lines.push('The paragraph is empty.');
  }

  const system = input.action === 'deslop'
    ? [WRITING_SYSTEM, buildDeslopProtocolBlock()].join('\n\n')
    : input.action === 'humanize'
      ? [WRITING_SYSTEM, buildDeslopGuardBlock()].join('\n\n')
      : WRITING_SYSTEM;
  return { system, user: lines.join('\n\n') };
}
