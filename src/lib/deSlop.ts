/**
 * De-slop engine — the official humanizer prompt system for Writing and Agent.
 *
 * Pure prompt/rules builders (no React, no I/O) so the exact text the model
 * receives is unit-tested in scripts/de-slop-test.mjs.
 *
 * Sources (MIT):
 * - blader/humanizer: 26 patterns from Wikipedia's Signs of AI writing.
 * - Nanako0129/sepia: review-then-refactor fiction protocol and the
 *   Hemingway voice.
 * - jalaalrd/anti-ai-slop-writing: guard rules for new prose.
 * - farrashaykar/not-just-x: English and Indonesian habits.
 * - danjdewhurst/story-skills: continuity, voice and drafting/editing split.
 */

export const DESLOP_REFERENCES = [
  { id: 'humanizer', label: 'blader/humanizer', url: 'https://github.com/blader/humanizer', role: 'Humanizer rules' },
  { id: 'sepia', label: 'Nanako0129/sepia', url: 'https://github.com/Nanako0129/sepia', role: 'Fiction review and refactor' },
  { id: 'anti-ai-slop-writing', label: 'jalaalrd/anti-ai-slop-writing', url: 'https://github.com/jalaalrd/anti-ai-slop-writing', role: 'Anti-slop guard' },
  { id: 'not-just-x', label: 'farrashaykar/not-just-x', url: 'https://github.com/farrashaykar/not-just-x', role: 'Pattern syntax' },
  { id: 'sloptrim', label: 'seyedehsanhadi/sloptrim', url: 'https://github.com/seyedehsanhadi/sloptrim', role: 'Local linter' },
  { id: 'slop-score', label: 'sam-paech/slop-score', url: 'https://github.com/sam-paech/slop-score', role: 'Slop score' },
  { id: 'story-skills', label: 'danjdewhurst/story-skills', url: 'https://github.com/danjdewhurst/story-skills', role: 'Novel craft' }
] as const;

export const DESLOP_REFERENCE = 'https://github.com/blader/humanizer';

export type DeslopMode = 'review' | 'refactor' | 'recreate' | 'hemingway';
export const DESLOP_MODES: DeslopMode[] = ['review', 'refactor', 'recreate', 'hemingway'];

export function isDeslopMode(value: unknown): value is DeslopMode {
  return value === 'review' || value === 'refactor' || value === 'recreate' || value === 'hemingway';
}

const GUARD_LINES = [
  '# Anti-slop guard (official de-slop rules)',
  'Write like a careful person, not a language model. These rules protect the story: never change facts, plot points, canon, names, dates, numbers or lines of dialogue. Apply them silently and never mention the rules.',
  'Keep these habits out of the prose:',
  '- False contrast: "not X but Y", "It\'s not just X, it\'s Y", "less X, more Y", "bukan sekadar X, tapi Y", "Ini bukan soal X. Ini soal Y." Say what it is; keep a contrast only when someone really holds the other view.',
  '- Staged run-up and empty closers: "Here\'s the thing", "The result?", "But that\'s only half the story", "That\'s the real win", "Let that sink in", "Ultimately...".',
  '- Announced importance: "This matters because", "plays a vital role", "is a testament to", "marks a turning point", "sangat penting", "memainkan peran penting". Give the fact that makes it matter.',
  '- Empty AI words: delve, tapestry, landscape, realm, pivotal, intricate, vibrant, meticulous, seamless, robust, foster, cultivate, leverage, utilize, harness, elevate, enhance, empower, unlock, amplify, showcase, underscore, quietly, truly, deeply. Replace them with concrete detail.',
  '- Stock phrases and sign-offs: "It\'s worth noting", "In today\'s fast-paced world", "In conclusion", "I hope this helps", "dalam era digital", "tidak dapat dipungkiri", "perlu dicatat bahwa", "pada intinya", "dengan demikian".',
  '- Shallow -ing tails: ", highlighting ...", ", underscoring ...", ", reflecting ...", ", ensuring ...". Cut the tail or give it its own fact.',
  '- Synthetic rhythm: no forced triads, no three sentences with the same length or opening, no stacked hedges ("might potentially"), no dramatized one-line fragments.',
  '- Sales and report language: no "nestled in the heart of", "breathtaking", "unmatched", "upaya meningkatkan kualitas", "dampak positif", "komitmen", "berkelanjutan". Name who does what.',
  '- Use simple verbs: "is", "are", "has" beat "serves as", "stands as", "boasts", "features". Name the actor when responsibility matters.',
  '- Indonesian prose: avoid hope endings ("Diharapkan ... dapat memberikan manfaat"), connector chains ("Selain itu, ... Oleh karena itu, ... Dengan demikian, ..."), word pairs ("aman dan nyaman", "cepat dan tepat"), stacked nouns, self-answered questions, and English sentences in Indonesian clothes. Write short, direct Indonesian with a clear subject; -nya and the passive are normal.',
  '- Formatting: no bold decoration on every noun, no colon-label bullets, no Title Case headings, no emoji bullets, no chatbot residue.',
  '- Fiction: do not explain the theme, keep consequences and causes a little messy, mix emotion modes (not only bodily sensation), back-load revelations, name real things, and let some paragraphs stop without a lesson. Select 3 to 5 moves per passage and leave slack; do not sand every sentence.',
  '- Accuracy: never invent specifics, quotes, numbers or anecdotes. If a fact is missing, simplify or leave a clear gap instead of guessing.',
  '- Edit order: deletion beats replacement, replacement beats insertion. Keep the writer\'s voice, jokes, dialect and deliberate rhythm.'
];

/** Compact guard injected into prompts when de-slop is ON for new prose. */
export function buildDeslopGuardBlock(): string {
  return GUARD_LINES.join('\n');
}

const PROTOCOL_LINES = [
  '# De-slop protocol (review first, then refactor)',
  'Stage 1 — Review privately (do not print this stage unless the task asks for a review):',
  '- Narrative architecture, for fiction: theme explained by the narrator, a single-track tidy causal chain, emotion shown only as bodily sensation, no real-world texture, strictly linear time, an ending resolved by growth and acceptance. Note which are present.',
  '- Discourse: repeated template paragraph moves (claim, evidence, takeaway), mid-story sag, metronome rhythm, repeated sentence openings or uniform length.',
  '- Surface: the 26 Humanizer patterns — not-X-but-Y, one-line closers and dramatic fragments, fake-deep sayings, staged run-ups, arguing with no one, forced triads, repeated openings, dashes as universal connectors, stacked qualifiers, hyphenated pairs everywhere, passive or missing subjects, overused AI words, inflated significance, vague association, shallow -ing tails, sales language, borrowed authority, avoiding is/are/has, bold decoration, decorative headings, curly quotes, chatbot residue, knowledge-limit disclaimers, a heading repeated in the first sentence, writing about the document instead of its subject, re-explaining what the reader knows.',
  '- Indonesian habits: hope ending, announced importance, empty praise, report vocabulary, "yang lebih ..." without a comparison, connectors at every opening, false contrast, word pairs, stacked nouns, self-answered question, big opening, quotes from nobody, template frames, clipped notes, translated-English phrasing.',
  'Stage 2 — Refactor:',
  '- Fix the deepest layer first (architecture, then discourse, then surface). Prefer deletion and replacement over insertion. Select 3 to 5 moves that fit this passage; do not apply every rule at once.',
  '- Protect direct quotations, dialogue, canon, names, dates, numbers, rankings, qualifiers, cause vs correlation, plans vs promises, and the writer\'s conclusion. Never invent specifics; if a detail is missing, simplify or leave a clear gap.',
  '- Run the deletion test on anything added and the reversion test on anything replaced. Keep the writer\'s voice, odd details, jokes, dialect and deliberate pauses.',
  '- Read the result aloud. If an ordinary sentence became a dramatic sequence, put it back together.',
  'Output contract: refactor returns only the final prose, with no preamble, heading, label, stage report or closing commentary. Review returns a short defect list with pattern names and quoted lines only.'
];

/** Full rules block for the writing AI editor and explicit de-slop asks. */
export function buildDeslopProtocolBlock(): string {
  return [...GUARD_LINES, '', ...PROTOCOL_LINES].join('\n');
}

const HEMINGWAY_LINE = 'Apply the Hemingway voice: short declarative sentences, concrete nouns and active verbs, few adjectives and adverbs, omission over explanation (iceberg), no moral or summary ending. Keep the passage\'s facts, dialogue and canon intact.';
const INDONESIAN_LINE = 'The passage is in Indonesian. Apply the Indonesian habits above: short direct sentences, clear subjects, normal passive and -nya, no translated-English phrasing.';

export interface DeslopPromptInput {
  text: string;
  mode?: DeslopMode;
  lang?: 'en' | 'id';
}

export interface DeslopPrompt {
  system: string;
  user: string;
}

/** Build the system and user messages for an explicit de-slop request. */
export function buildDeslopPrompt(input: DeslopPromptInput): DeslopPrompt {
  const mode: DeslopMode = isDeslopMode(input.mode) ? input.mode : 'refactor';
  const text = String(input.text ?? '').trim();
  const system = [buildDeslopProtocolBlock(), input.lang === 'id' ? INDONESIAN_LINE : '']
    .filter(Boolean)
    .join('\n\n');
  const body = text || '(no passage supplied)';
  if (mode === 'review') {
    return {
      system,
      user: `Review the passage for AI-slop tells only. Do not rewrite it. Name the top patterns by name and quote the line; give one concrete fix for each.\n\n---\n${body}\n---`
    };
  }
  if (mode === 'recreate') {
    return {
      system,
      user: `Extract the facts, claims and intent of this passage into a private bare list, verify nothing is invented, then rewrite it from scratch under the de-slop rules. Return only the final prose.\n\n---\n${body}\n---`
    };
  }
  if (mode === 'hemingway') {
    return {
      system: [system, HEMINGWAY_LINE].join('\n\n'),
      user: `De-slop this passage with the two-stage protocol, using the Hemingway voice in stage 2. Return only the final prose, preserving every fact, name, number, plot beat and line of dialogue.\n\n---\n${body}\n---`
    };
  }
  return {
    system,
    user: `De-slop this passage with the two-stage protocol: diagnose AI tells silently, then rewrite. Return only the final prose, preserving every fact, name, number, plot beat and line of dialogue.\n\n---\n${body}\n---`
  };
}
