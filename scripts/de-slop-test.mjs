/**
 * De-slop engine tests (headless). Verifies the official anti-slop guard and
 * review-then-refactor prompts built from the MIT reference skills.
 *
 * Run: node scripts/de-slop-test.mjs
 */
import { loadTs } from './lib/load-ts.mjs';

const {
  DESLOP_REFERENCES, DESLOP_REFERENCE, DESLOP_MODES, isDeslopMode,
  buildDeslopGuardBlock, buildDeslopProtocolBlock, buildDeslopPrompt
} = await loadTs('src/lib/deSlop.ts');

const results = [];
const check = (name, ok, extra = '') => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? ' — ' + extra : ''}`);
};

check('references cover the seven official sources',
  DESLOP_REFERENCES.length === 7
  && ['humanizer', 'sepia', 'anti-ai-slop-writing', 'not-just-x', 'sloptrim', 'slop-score', 'story-skills']
    .every((id) => DESLOP_REFERENCES.some((r) => r.id === id && /^https:\/\/github\.com\//.test(r.url)))
  && DESLOP_REFERENCE === 'https://github.com/blader/humanizer');

const guard = buildDeslopGuardBlock();
check('guard states the core habits: false contrast, announced importance, -ing tails',
  /not X but Y/i.test(guard) && /bukan sekadar X, tapi Y/i.test(guard)
  && /plays a vital role/i.test(guard) && /highlighting/i.test(guard) && /delve/i.test(guard));
check('guard covers Indonesian habits and accuracy',
  /hope endings/i.test(guard) && /tidak dapat dipungkiri/i.test(guard) && /never invent specifics/i.test(guard));
check('guard protects facts and dialogue and asks for silent application',
  /never change facts, plot points, canon, names, dates, numbers or lines of dialogue/i.test(guard)
  && /never mention the rules/i.test(guard) && /Select 3 to 5 moves/i.test(guard));

const protocol = buildDeslopProtocolBlock();
check('protocol is two-stage: review then refactor', /Stage 1 — Review/i.test(protocol) && /Stage 2 — Refactor/i.test(protocol));
check('protocol names the narrative architecture tells',
  /theme explained by the narrator/i.test(protocol) && /single-track tidy causal chain/i.test(protocol)
  && /growth and acceptance/i.test(protocol));
check('protocol names the Humanizer surface patterns',
  /26 Humanizer patterns/i.test(protocol) && /not-X-but-Y/i.test(protocol)
  && /shallow -ing tails/i.test(protocol) && /curly quotes/i.test(protocol));
check('protocol enforces deletion over insertion and the output contract',
  /deletion beats replacement, replacement beats insertion/i.test(guard)
  && /deletion and replacement over insertion/i.test(protocol)
  && /returns only the final prose/i.test(protocol));

const refactor = buildDeslopPrompt({ text: 'It was not just a room, it was a memory. He delved into the tapestry.', mode: 'refactor' });
check('refactor prompt carries the protocol and the passage',
  /# De-slop protocol/.test(refactor.system) && /De-slop this passage/.test(refactor.user)
  && /not just a room/.test(refactor.user) && /Return only the final prose/.test(refactor.user));

const review = buildDeslopPrompt({ text: 'A line.', mode: 'review' });
check('review prompt diagnoses only and asks for no rewrite',
  /Do not rewrite it/.test(review.user) && /patterns by name/i.test(review.user) && /quote the line/i.test(review.user));

const recreate = buildDeslopPrompt({ text: 'A line.', mode: 'recreate' });
check('recreate prompt extracts facts before rewriting and forbids invention',
  /bare list/.test(recreate.user) && /nothing is invented/.test(recreate.user) && /Return only the final prose/.test(recreate.user));

const hemingway = buildDeslopPrompt({ text: 'A line.', mode: 'hemingway' });
check('hemingway mode applies the short declarative voice',
  /Hemingway voice/i.test(hemingway.system) && /short declarative sentences/i.test(hemingway.system)
  && /iceberg/i.test(hemingway.system));

const indo = buildDeslopPrompt({ text: 'Dalam era digital ini...', mode: 'refactor', lang: 'id' });
check('Indonesian ask adds the Indonesian language line', /passage is in Indonesian/i.test(indo.system)
  && /tidak dapat dipungkiri/i.test(indo.system));

check('unknown mode falls back to refactor', /De-slop this passage/.test(buildDeslopPrompt({ text: 'x', mode: 'nope' }).user));
check('empty passage still yields a safe prompt', /no passage supplied/.test(buildDeslopPrompt({ text: '   ' }).user));
check('mode guard accepts only the four modes',
  DESLOP_MODES.every(isDeslopMode) && !isDeslopMode('nope') && !isDeslopMode(null));

const failed = results.filter((r) => !r.ok).length;
console.log(`\n${failed === 0 ? `ALL DE-SLOP TESTS PASSED (${results.length})` : `${failed} CHECK(S) FAILED`}`);
process.exit(failed === 0 ? 0 : 1);
