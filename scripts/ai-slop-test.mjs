/**
 * AI Slop score tests (headless). Patterns follow the MIT-licensed
 * FeedHive/ai-slop-detector catalogue; see src/lib/aiSlop.ts.
 */
import { loadTs } from './lib/load-ts.mjs';

const {
  scoreAiSlop, AI_SLOP_REFERENCE, AI_SLOP_REFERENCES, AI_SLOP_RULES, AI_SLOP_EQ_WEIGHTS,
  AI_SLOP_WORDS, AI_SLOP_TRIGRAMS, countWords
} = await loadTs('src/lib/aiSlop.ts');

const results = [];
const check = (name, ok, extra = '') => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? ' — ' + extra : ''}`);
};

check('rules cover all nine categories from the reference repo', (() => {
  const cats = new Set(AI_SLOP_RULES.map((r) => r.category));
  return ['vocabulary', 'stock', 'sentence', 'structure', 'imagery', 'substance', 'formatting', 'chatbot', 'social'].every((c) => cats.has(c)) && AI_SLOP_RULES.length >= 60;
})());
check('reference URL points at FeedHive/ai-slop-detector', AI_SLOP_REFERENCE === 'https://github.com/FeedHive/ai-slop-detector');

const empty = scoreAiSlop('');
check('empty text scores zero with no hits', empty.score === 0 && empty.label === 'low' && empty.hits.length === 0);

const clean = scoreAiSlop('Mira counted the lanterns twice before she lit the first. The harbour was quiet. Too quiet for a working night.');
check('plain prose stays low', clean.label === 'low' && clean.score < 25 && clean.hits.length === 0, `${clean.score} / ${clean.hits.length}`);
check('word count ignores markdown punctuation', countWords('**One** *two* `three`') === 3);

const slop = scoreAiSlop(
  "Let's delve into the ever-evolving landscape of content. This is a testament to the team's dedication, and unlock the power of a seamless, robust solution. "
  + 'It is truly a game changer — this changes everything. In conclusion, experts agree it is worth noting that this marks a pivotal moment. '
  + 'Would you like me to make it shorter?'
);
check('heavy slop text scores high', slop.label === 'high' && slop.score >= 55, `${slop.score} (${slop.label})`);
check('heavy slop text names concrete pattern ids', slop.hits.some((h) => h.id === 'V-01') && slop.hits.some((h) => h.id === 'P-14') && slop.hits.some((h) => h.id === 'B-03'), slop.hits.slice(0, 6).map((h) => h.id).join(','));
check('hits include categories and counts', slop.hits.every((h) => h.id && h.category && h.name && h.count >= 1));

const indo = scoreAiSlop('Dalam era digital yang semakin maju, tidak dapat dipungkiri bahwa perlu dicatat bahwa pada intinya ini adalah solusi inovatif yang mengubah segalanya.');
check('Indonesian slop equivalents are detected', indo.hits.some((h) => h.id === 'ID-01') && indo.hits.some((h) => h.id === 'ID-02') && indo.score >= 25, `${indo.score} (${indo.label})`);

const structure = scoreAiSlop(
  'I quit my job.\n\nI built a product.\n\nNobody came.\n\nThen I learned this.\n\n'
  + 'It saves time. It saves money. It saves your sanity.'
);
check('structural checks find one-line stacks and repeated starters', structure.hits.some((h) => h.id === 'R-01') && structure.hits.some((h) => h.id === 'R-03'), structure.hits.map((h) => h.id).join(','));

const formatting = scoreAiSlop('## How To Grow Your Audience\n\n- **Speed:** fast.\n- **Price:** low.\n- **Support:** great.\n\n✅ Faster ✅ Cheaper ✅ Better');
check('formatting checks find title-case headings, colon labels and emoji bullets', formatting.hits.some((h) => h.id === 'F-04') && formatting.hits.some((h) => h.id === 'F-05') && formatting.hits.some((h) => h.id === 'F-03'));

const cleanLong = 'Mira counted the lanterns twice before she lit the first. The harbour was quiet, too quiet for a working night, and the gulls had gone to roost under the pier. She wrapped her coat tighter and listened to the rigging tick. Somewhere beyond the breakwater a bell buoy answered the swell. Her brother had promised to meet her at midnight; the clock above the customs house said five past. She checked the lanterns again, then lit the first one with careful hands.';
const scoreLonger = scoreAiSlop(cleanLong.repeat(3));
check('long varied prose does not invent slop hits', scoreLonger.score === 0 && scoreLonger.hits.length === 0, `${scoreLonger.score} / ${scoreLonger.hits.map((h) => h.id).join(',')}`);

// ---- official de-slop score system (EQ-Bench weights + extended patterns) ----
check('score returns the three EQ-Bench parts with 60/25/15 weights',
  AI_SLOP_EQ_WEIGHTS.words === 0.6 && AI_SLOP_EQ_WEIGHTS.contrast === 0.25 && AI_SLOP_EQ_WEIGHTS.trigrams === 0.15
  && slop.breakdown.words.weight === 0.6 && slop.breakdown.contrast.weight === 0.25 && slop.breakdown.trigrams.weight === 0.15);
check('empty text has a zeroed breakdown',
  empty.breakdown.words.score === 0 && empty.breakdown.contrast.score === 0 && empty.breakdown.trigrams.score === 0);

const contrast = scoreAiSlop("It's not just a tool, it's a partner. This is not just a delay, it's a workflow upgrade.");
check('not-X-but-Y contrasts feed the 25% contrast part',
  contrast.breakdown.contrast.count >= 2 && contrast.breakdown.contrast.score > 0
  && contrast.hits.some((h) => h.id === 'H-01' || h.id === 'S-02'), contrast.hits.map((h) => h.id).join(','));

const trigramText = scoreAiSlop('She took a deep breath. Her heart pounded in her chest. The room fell silent.');
check('EQ-Bench slop trigrams are detected across punctuation',
  trigramText.breakdown.trigrams.count >= 2 && trigramText.breakdown.trigrams.score > 0
  && trigramText.hits.some((h) => h.id === 'EQ-T'), `${trigramText.breakdown.trigrams.count}`);

const wordText = scoreAiSlop('He murmured softly, gazing at the intricate tapestry with a palpable, eerie stillness.');
check('EQ-Bench slop words feed the 60% word part',
  wordText.breakdown.words.count >= 3 && wordText.breakdown.words.score > 0
  && wordText.hits.some((h) => h.id === 'EQ-W'), `${wordText.breakdown.words.count}`);

check('Indonesian humanizer habits are detected', (() => {
  const res = scoreAiSlop('Diharapkan kegiatan ini dapat memberikan manfaat bagi kita semua. Ini bukan sekadar acara, tapi sebuah perjalanan.');
  return res.hits.some((h) => h.id === 'ID-10') && res.hits.some((h) => h.id === 'ID-14');
})());

check('word and trigram lists carry the EQ-Bench catalogue plus Indonesian entries',
  AI_SLOP_WORDS.length >= 120 && AI_SLOP_TRIGRAMS.length >= 100
  && AI_SLOP_TRIGRAMS.includes('tidak dapat dipungkiri') && AI_SLOP_WORDS.includes('delve'));
check('references name every source', AI_SLOP_REFERENCES.length === 4
  && AI_SLOP_REFERENCES.every((r) => /^https:\/\/github\.com\//.test(r.url))
  && AI_SLOP_REFERENCES.some((r) => r.label === 'sam-paech/slop-score') && AI_SLOP_REFERENCE === AI_SLOP_REFERENCES[0].url);

const failed = results.filter((r) => !r.ok).length;
console.log(`\n${failed === 0 ? `ALL AI SLOP TESTS PASSED (${results.length})` : `${failed} CHECK(S) FAILED`}`);
process.exit(failed === 0 ? 0 : 1);
