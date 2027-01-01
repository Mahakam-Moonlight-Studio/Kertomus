/**
 * Writing desk tests (headless): paragraph blocks, paragraph-scoped prompts,
 * streamed diff comparison and insert/replace behaviour.
 *
 * Run: node scripts/writing-desk-test.mjs
 */
import { loadTs } from './lib/load-ts.mjs';

const {
  WRITING_ACTIONS, WRITING_SYSTEM, WRITING_INSTRUCTIONS,
  splitParagraphs, joinParagraphs, paragraphStartOffset, applyParagraphText,
  cleanModelProse, compareWritingText, writingChangeKind, buildWritingPrompt,
  dumpActionFor, writingActionInstruction, isFeedbackAction,
  paragraphIndexAtCaret, applyMarkdownFormat
} = await loadTs('src/lib/writingDesk.ts');

const results = [];
const check = (name, ok, extra = '') => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? ' — ' + extra : ''}`);
};
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

check('actions cover the writing set', ['humanize', 'deslop', 'rephrase', 'critique', 'expand', 'shrink', 'concise', 'dramatic', 'polish', 'continue']
  .every((a) => WRITING_ACTIONS.includes(a)) && WRITING_ACTIONS.length === 10);

check('instructions exist for every action', WRITING_ACTIONS.every((a) => WRITING_INSTRUCTIONS[a] && WRITING_INSTRUCTIONS[a].length > 20));
check('critique is feedback, the rest are prose', isFeedbackAction('critique') && !isFeedbackAction('rephrase') && !isFeedbackAction('continue'));

check('split: empty chapter still has one editable block', eq(splitParagraphs(''), ['']) && eq(splitParagraphs('   \n\n  '), ['']));
check('split: blank lines separate blocks, single newlines stay inside', eq(splitParagraphs('First line.\nSecond line.\n\nNext block.\n\n\nThird.'),
  ['First line.\nSecond line.', 'Next block.', 'Third.']));
check('split/join round-trips normalised prose', joinParagraphs(splitParagraphs('One.\r\n\r\nTwo.\r\n\r\nThree.')) === 'One.\n\nTwo.\n\nThree.');
check('join drops empty extra blocks', joinParagraphs(['One', '', 'Two', '  ']) === 'One\n\nTwo');

check('cleanModelProse strips code fences', cleanModelProse('```text\nA quiet line.\n```') === 'A quiet line.');
check('cleanModelProse strips an unclosed opening fence while streaming', cleanModelProse('```\nA quiet') === 'A quiet');
check('cleanModelProse keeps ordinary prose intact', cleanModelProse('  "Hello," she said.  ') === '"Hello," she said.');

const base = ['Alpha paragraph.', 'Beta paragraph.', 'Gamma paragraph.'];
check('replace touches only the target block', eq(applyParagraphText(base, 1, 'Beta revised.', 'replace'),
  ['Alpha paragraph.', 'Beta revised.', 'Gamma paragraph.']));
check('replace accepts multiple paragraphs in one block', eq(applyParagraphText(base, 1, 'Beta one.\n\nBeta two.', 'replace'),
  ['Alpha paragraph.', 'Beta one.', 'Beta two.', 'Gamma paragraph.']));
check('insert after puts new prose directly below the target', eq(applyParagraphText(base, 1, 'New block.', 'insertAfter'),
  ['Alpha paragraph.', 'Beta paragraph.', 'New block.', 'Gamma paragraph.']));
check('insert fills an empty target block', eq(applyParagraphText(['Alpha.', ''], 1, 'Filled.', 'insert'), ['Alpha.', 'Filled.']));
check('insert on the empty placeholder replaces it', eq(applyParagraphText([''], 0, 'Opening.', 'insert'), ['Opening.']));
check('insert after with no target appends', eq(applyParagraphText(base, null, 'Ending.', 'insertAfter'),
  ['Alpha paragraph.', 'Beta paragraph.', 'Gamma paragraph.', 'Ending.']));
check('replace with missing target leaves blocks alone', eq(applyParagraphText(base, 99, 'Nope.', 'replace'), base));
check('replace with empty result leaves blocks alone', eq(applyParagraphText(base, 0, '   ', 'replace'), base));
check('apply never mutates its input', (() => { const copy = base.slice(); applyParagraphText(base, 1, 'X', 'replace'); return eq(base, copy); })());

check('start offset matches joined content', (() => {
  const joined = joinParagraphs(base);
  return paragraphStartOffset(base, 1) === joined.indexOf('Beta paragraph.')
    && paragraphStartOffset(base, 2) === joined.indexOf('Gamma paragraph.')
    && paragraphStartOffset(base, 0) === 0;
})());

check('change kind: rewrite is edit, new paragraph is add', writingChangeKind('Old text.', 'New text.', 'rephrase') === 'edit'
  && writingChangeKind('Old text.', 'Next text.', 'continue') === 'add'
  && writingChangeKind('', 'Opening text.', 'custom') === 'add'
  && writingChangeKind('Old text.', '', 'rephrase') === 'delete');

const cmp = compareWritingText('Mira counted the lanterns.', 'Mira carefully counted the lanterns.', 'rephrase');
check('compare: word diff separates same, added and removed words', cmp.kind === 'edit'
  && cmp.parts.some((p) => p.kind === 'add' && p.text.includes('carefully'))
  && cmp.added === 1 && cmp.removed === 0);
const added = compareWritingText('Mira counted the lanterns.', 'Mira counted the lanterns.\n\nNight fell.', 'continue');
check('compare: continue is an added block', added.kind === 'add' && added.parts.length === 1
  && added.parts[0].kind === 'add' && added.added > 0 && added.removed === 0);
const removed = compareWritingText('Old sentence.', '', 'shrink');
check('compare: empty rewrite is a deletion', removed.kind === 'delete' && removed.removed > 0 && removed.added === 0);

const prompt = buildWritingPrompt({
  action: 'humanize',
  paragraph: 'The old sentence was stiff.',
  paragraphIndex: 2,
  chapterTitle: 'Low Tide'
});
check('prompt: names the paragraph and chapter', /Paragraph 3/.test(prompt.user) && /Low Tide/.test(prompt.user)
  && /The old sentence was stiff\./.test(prompt.user));
check('prompt: instructs paragraph-only editing, never the whole chapter', /paragraph by paragraph/i.test(prompt.system)
  && /never rewrite, return, or summarise the whole chapter/i.test(prompt.system));
check('prompt: rewrite asks for prose only', /Return only the rewritten paragraph/.test(prompt.user));
check('prompt: humanize carries the anti-slop guard', /# Anti-slop guard/.test(prompt.system));
const deslopPrompt = buildWritingPrompt({ action: 'deslop', paragraph: 'It is not just a room, it is a memory.', paragraphIndex: 0 });
check('prompt: deslop uses the two-stage review-then-refactor protocol',
  /# De-slop protocol/.test(deslopPrompt.system) && /Stage 1 — Review/.test(deslopPrompt.system)
  && /Stage 2 — Refactor/.test(deslopPrompt.system) && /Return only the rewritten paragraph/.test(deslopPrompt.user));
check('prompt: ordinary actions do not add the de-slop blocks',
  !/# Anti-slop guard/.test(buildWritingPrompt({ action: 'rephrase', paragraph: 'A line.' }).system));
const critiquePrompt = buildWritingPrompt({ action: 'critique', paragraph: 'A line.', paragraphIndex: 0 });
check('prompt: critique does not ask for a rewrite', /Do not rewrite the paragraph/.test(critiquePrompt.user));
check('prompt: custom ask carries the writer request', /tighten the dialogue/.test(buildWritingPrompt({
  action: 'custom', instruction: 'tighten the dialogue', paragraph: 'Hello.', paragraphIndex: 0
}).user));
check('prompt: empty custom ask invites a new paragraph', /current paragraph is empty/i.test(buildWritingPrompt({
  action: 'custom', instruction: 'Write the opening', paragraph: '', paragraphIndex: 0
}).user));
check('prompt: continue on a paragraph asks for the next one', /next paragraph/i.test(buildWritingPrompt({
  action: 'continue', paragraph: 'Last line.', paragraphIndex: 0
}).user));
check('prompt: critique system warns not to rewrite', /critique/i.test(WRITING_SYSTEM) && /do not rewrite/i.test(WRITING_SYSTEM));

check('action instruction: custom trims, named action maps', writingActionInstruction('custom', '  fix it  ') === 'fix it'
  && writingActionInstruction('dramatic') === WRITING_INSTRUCTIONS.dramatic);
check('dump action maps to stored Text Dump values', dumpActionFor('rephrase') === 'rephrase'
  && dumpActionFor('expand') === 'expand' && dumpActionFor('shrink') === 'shrink'
  && dumpActionFor('humanize') === 'edit' && dumpActionFor('deslop') === 'edit' && dumpActionFor('custom') === 'edit');

check('caret paragraph: start, blank-line gap and second paragraph map correctly',
  paragraphIndexAtCaret('First line.\nstill first.\n\nSecond.', 4) === 0
  && paragraphIndexAtCaret('First line.\n\nSecond.', 13) === 1
  && paragraphIndexAtCaret('First line.\n\nSecond.', 0) === 0);
check('caret paragraph: leading blank lines stay on the first paragraph',
  paragraphIndexAtCaret('\n\nOpening.', 2) === 0 && paragraphIndexAtCaret('One.\n\n\n\nTwo.', 10) === 1);

const bold = applyMarkdownFormat('Mira counted the lanterns.', 5, 12, 'bold');
check('markdown bold wraps the selection', bold.value === 'Mira **counted** the lanterns.'
  && bold.value.slice(bold.selectionStart, bold.selectionEnd) === 'counted');
const italic = applyMarkdownFormat('Hello', 0, 5, 'italic');
check('markdown italic wraps a whole selection', italic.value === '*Hello*');
const emptyBold = applyMarkdownFormat('', 0, 0, 'bold');
check('markdown bold with no selection inserts selected placeholder', emptyBold.value === '**bold text**'
  && emptyBold.value.slice(emptyBold.selectionStart, emptyBold.selectionEnd) === 'bold text');
const strike = applyMarkdownFormat('old', 0, 3, 'strike');
const code = applyMarkdownFormat('x = 1', 0, 5, 'code');
check('markdown strike and inline code wrap cleanly', strike.value === '~~old~~' && code.value === '`x = 1`');
const link = applyMarkdownFormat('Read this', 0, 9, 'link');
check('markdown link wraps the label and selects the url placeholder', link.value === '[Read this](url)'
  && link.value.slice(link.selectionStart, link.selectionEnd) === 'url');
const heading = applyMarkdownFormat('Low Tide\nNext line', 0, 0, 'heading');
check('markdown heading prefixes the current line only', heading.value === '## Low Tide\nNext line', heading.value);
const headingOff = applyMarkdownFormat('## Low Tide', 3, 3, 'heading');
check('markdown heading toggles off on a heading line', headingOff.value === 'Low Tide', headingOff.value);
const emptyHeading = applyMarkdownFormat('', 0, 0, 'heading');
check('markdown heading on an empty line leaves the caret after the marker', emptyHeading.value === '## '
  && emptyHeading.selectionStart === 3, emptyHeading.value);
const quote = applyMarkdownFormat('One.\nTwo.', 0, 8, 'quote');
check('markdown quote prefixes every selected line', quote.value === '> One.\n> Two.', quote.value);
const quoteOff = applyMarkdownFormat('> One.\n> Two.', 0, 12, 'quote');
check('markdown quote toggles off', quoteOff.value === 'One.\nTwo.', quoteOff.value);
const ul = applyMarkdownFormat('One.\nTwo.', 0, 8, 'ul');
check('markdown bullet list prefixes every selected line', ul.value === '- One.\n- Two.', ul.value);
const ol = applyMarkdownFormat('One.\nTwo.', 0, 8, 'ol');
check('markdown numbered list numbers each line', ol.value === '1. One.\n2. Two.', ol.value);
const hr = applyMarkdownFormat('BeforeAfter', 6, 6, 'hr');
check('markdown horizontal rule separates with blank lines', hr.value === 'Before\n\n---\n\nAfter', JSON.stringify(hr.value));

const failed = results.filter((r) => !r.ok).length;
console.log(`\n${failed === 0 ? `ALL WRITING DESK TESTS PASSED (${results.length})` : `${failed} CHECK(S) FAILED`}`);
process.exit(failed === 0 ? 0 : 1);
