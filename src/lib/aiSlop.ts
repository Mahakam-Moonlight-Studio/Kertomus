/**
 * AI Slop score — a local, deterministic heuristic for Writing and Agent.
 *
 * Sources (all MIT):
 * - FeedHive/ai-slop-detector: the 9-category pattern catalogue.
 * - sam-paech/slop-score (EQ-Bench): weighted composite — 60% slop words,
 *   25% not-X-but-Y contrast patterns, 15% slop trigrams.
 * - farrashaykar/not-just-x: English and Indonesian habits.
 * - seyedehsanhadi/sloptrim: local linter patterns.
 * - blader/humanizer: 26 patterns from Wikipedia's Signs of AI writing.
 *
 * The score flags writing habits, not authorship: people write these patterns
 * too, and one hit is normal.
 */

export const AI_SLOP_REFERENCE = 'https://github.com/FeedHive/ai-slop-detector';

export const AI_SLOP_REFERENCES = [
  { id: 'feedhive', label: 'FeedHive/ai-slop-detector', url: 'https://github.com/FeedHive/ai-slop-detector', role: 'Pattern catalogue' },
  { id: 'slop-score', label: 'sam-paech/slop-score', url: 'https://github.com/sam-paech/slop-score', role: 'EQ-Bench composite weights' },
  { id: 'not-just-x', label: 'farrashaykar/not-just-x', url: 'https://github.com/farrashaykar/not-just-x', role: 'English and Indonesian habits' },
  { id: 'sloptrim', label: 'seyedehsanhadi/sloptrim', url: 'https://github.com/seyedehsanhadi/sloptrim', role: 'Local linter patterns' }
] as const;

/** EQ-Bench slop-score weights: words, contrast patterns, trigrams. */
export const AI_SLOP_EQ_WEIGHTS = { words: 0.6, contrast: 0.25, trigrams: 0.15 } as const;

export type SlopCategory =
  | 'vocabulary'
  | 'stock'
  | 'sentence'
  | 'structure'
  | 'imagery'
  | 'substance'
  | 'formatting'
  | 'chatbot'
  | 'social';

export type SlopLabel = 'low' | 'medium' | 'high';

export interface SlopRule {
  id: string;
  category: SlopCategory;
  name: string;
  weight: number;
  pattern: RegExp;
}

export interface SlopHit {
  id: string;
  category: SlopCategory;
  name: string;
  count: number;
}

export type SlopDimension = 'words' | 'contrast' | 'trigrams';

export interface SlopPart {
  weight: number;
  count: number;
  score: number;
}

export type SlopBreakdown = Record<SlopDimension, SlopPart>;

export interface AiSlopResult {
  score: number;
  label: SlopLabel;
  words: number;
  hits: SlopHit[];
  /** EQ-Bench composite parts (each 0–100) and their weights. */
  breakdown: SlopBreakdown;
}

const rules: SlopRule[] = [
  // ---- Vocabulary (V-01 … V-20) ----
  { id: 'V-01', category: 'vocabulary', name: 'Delve and friends', weight: 0.9, pattern: /\b(?:delve(?:s|d|ing)?|deep dive|dive into|unpack(?:s|ed|ing)?)\b/gi },
  { id: 'V-02', category: 'vocabulary', name: 'Tapestry words', weight: 0.9, pattern: /\b(?:tapestry|landscape|realm|sphere|ecosystem|fabric)\b/gi },
  { id: 'V-03', category: 'vocabulary', name: 'Testament and beacon', weight: 1.2, pattern: /\b(?:testament to|beacon of|embodiment of|hallmark of)\b/gi },
  { id: 'V-04', category: 'vocabulary', name: 'Pivotal and crucial', weight: 0.8, pattern: /\b(?:pivotal|crucial|paramount|vital)\b/gi },
  { id: 'V-05', category: 'vocabulary', name: 'Showcase verbs', weight: 0.8, pattern: /\b(?:showcas(?:e|es|ed|ing)|underscor(?:e|es|ed|ing)|emphasiz(?:e|es|ed|ing)|spotlight(?:s|ed|ing)?)\b/gi },
  { id: 'V-06', category: 'vocabulary', name: 'Foster and cultivate', weight: 0.8, pattern: /\b(?:foster(?:s|ed|ing)?|cultivat(?:e|es|ed|ing)|nurtur(?:e|es|ed|ing))\b/gi },
  { id: 'V-07', category: 'vocabulary', name: 'Leverage and utilize', weight: 1, pattern: /\b(?:leverag(?:e|es|ed|ing)|utiliz(?:e|es|ed|ing)|harness(?:es|ed|ing)?|capitaliz(?:e|es|ed|ing) on)\b/gi },
  { id: 'V-08', category: 'vocabulary', name: 'Elevate and enhance', weight: 0.9, pattern: /\b(?:elevat(?:e|es|ed|ing)|enhanc(?:e|es|ed|ing)|empower(?:s|ed|ing)?|supercharg(?:e|es|ed|ing)|unlock(?:s|ed|ing)?|amplif(?:y|ies|ied|ying))\b/gi },
  { id: 'V-09', category: 'vocabulary', name: 'Seamless and robust', weight: 1.1, pattern: /\b(?:seamless(?:ly)?|robust|cutting-edge|state-of-the-art|best-in-class|world-class)\b/gi },
  { id: 'V-10', category: 'vocabulary', name: 'Intricate and multifaceted', weight: 0.8, pattern: /\b(?:intricate|multifaceted|interplay)\b/gi },
  { id: 'V-11', category: 'vocabulary', name: 'Meticulous', weight: 1, pattern: /\b(?:meticulous(?:ly)?|painstakingly|carefully crafted)\b/gi },
  { id: 'V-12', category: 'vocabulary', name: 'Vibrant and rich', weight: 0.8, pattern: /\b(?:vibrant|bustling|thriving|dynamic)\b/gi },
  { id: 'V-13', category: 'vocabulary', name: 'Journey and embark', weight: 0.7, pattern: /\b(?:journey|embark(?:s|ed|ing)?|navigat(?:e|es|ed|ing)|voyage)\b/gi },
  { id: 'V-14', category: 'vocabulary', name: 'Game changer', weight: 1.2, pattern: /\b(?:game[ -]changer|revolutionary|groundbreaking|transformative|paradigm shift)\b/gi },
  { id: 'V-15', category: 'vocabulary', name: 'Transition adverbs', weight: 0.9, pattern: /(?:^|[.!?]\s+)(?:Additionally|Furthermore|Moreover|Notably|Importantly)\b/g },
  { id: 'V-16', category: 'vocabulary', name: 'Empty intensifiers', weight: 0.7, pattern: /\b(?:truly|incredibly|deeply|profoundly|remarkably|fundamentally)\b/gi },
  { id: 'V-17', category: 'vocabulary', name: 'Quietly', weight: 0.45, pattern: /\b(?:quietly|silently|subtly)\b/gi },
  { id: 'V-18', category: 'vocabulary', name: 'Align and resonate', weight: 0.9, pattern: /\b(?:aligns? with|resonates? with|speaks? to|in line with)\b/gi },
  { id: 'V-19', category: 'vocabulary', name: 'Key as an adjective', weight: 0.8, pattern: /\bkey (?:insight|takeaway|factor|role|point|element|benefit)\b/gi },
  { id: 'V-20', category: 'vocabulary', name: 'Era words', weight: 1.2, pattern: /\b(?:in today'?s fast-paced|in the digital age|in an era of|now more than ever)\b/gi },

  // ---- Stock phrases (P-01 … P-15) ----
  { id: 'P-01', category: 'stock', name: 'Worth noting', weight: 1.1, pattern: /\b(?:it'?s worth noting|it is worth noting|it'?s important to note|it should be noted)\b/gi },
  { id: 'P-02', category: 'stock', name: 'At its core', weight: 0.9, pattern: /\b(?:at its core|at the end of the day|when all is said and done|ultimately)\b/gi },
  { id: 'P-03', category: 'stock', name: 'When it comes to', weight: 0.8, pattern: /\b(?:when it comes to|in terms of|with regard to|in the world of)\b/gi },
  { id: 'P-04', category: 'stock', name: "Let's dive in", weight: 1.3, pattern: /\b(?:let'?s dive in|let'?s get started|buckle up|without further ado)\b/gi },
  { id: 'P-05', category: 'stock', name: 'Plays a role', weight: 0.9, pattern: /\b(?:plays? a role in|contributes? to|is a factor in)\b/gi },
  { id: 'P-06', category: 'stock', name: 'Stands as', weight: 0.9, pattern: /\b(?:stands|serves|functions|acts) as\b/gi },
  { id: 'P-07', category: 'stock', name: 'Navigate the complexities', weight: 1.2, pattern: /\b(?:navigate the complexities of|the ins and outs of|the nuances of)\b/gi },
  { id: 'P-08', category: 'stock', name: "Whether you're X or Y", weight: 1.1, pattern: /\bwhether you'?re (?:a|an) [^.!?\n]{1,40} or (?:a|an)\b/gi },
  { id: 'P-09', category: 'stock', name: 'Look no further', weight: 1.3, pattern: /\b(?:look no further|you'?ve come to the right place|this is your ultimate guide)\b/gi },
  { id: 'P-10', category: 'stock', name: 'Unlock the power', weight: 1.2, pattern: /\b(?:unlock the (?:full )?power of|harness the potential of|take it to the next level)\b/gi },
  { id: 'P-11', category: 'stock', name: "Here's the thing", weight: 1, pattern: /\b(?:here'?s the thing|here'?s the deal|let me be clear|i'?ll be honest|i'?ll be straight with you)\b/gi },
  { id: 'P-12', category: 'stock', name: 'The truth is', weight: 0.8, pattern: /\b(?:the truth is|the reality is|the uncomfortable truth|the hard truth)\b/gi },
  { id: 'P-13', category: 'stock', name: 'Sign-off clichés', weight: 1.2, pattern: /\b(?:i hope this helps|happy writing|feel free to reach out|let me know if you have any questions)\b/gi },
  { id: 'P-14', category: 'stock', name: 'Summary openers', weight: 1.2, pattern: /\b(?:in conclusion|in summary|to sum up|all in all)\b/gi },
  { id: 'P-15', category: 'stock', name: 'Vague future', weight: 1.2, pattern: /\b(?:the future is bright|possibilities are endless|only time will tell|sky'?s the limit)\b/gi },

  // ---- Sentence patterns (S-01 … S-22) ----
  { id: 'S-01', category: 'sentence', name: 'Not X, but Y', weight: 1.1, pattern: /\b(?:it'?s not|it is not|this isn'?t|this is not) [^.!?\n]{2,50}[.;,]\s*(?:it'?s|it is|this is)\b/gi },
  { id: 'S-02', category: 'sentence', name: 'Not just X, but also Y', weight: 1, pattern: /\bnot just [^.!?\n]{1,45},? but (?:also )?\b/gi },
  { id: 'S-03', category: 'sentence', name: "The question isn't X", weight: 1.1, pattern: /\b(?:the question|the problem) isn'?t\b/gi },
  { id: 'S-04', category: 'sentence', name: 'Negative listing', weight: 1.2, pattern: /(?:^|[.!?]\s+)not (?:a|an) [^.!?\n]{1,30}[.!]\s*not (?:a|an) /gi },
  { id: 'S-05', category: 'sentence', name: 'Rhetorical Q and A', weight: 1.1, pattern: /\?\s+(?:Because|It'?s because|The answer is|A:)\b/g },
  { id: 'S-06', category: 'sentence', name: 'The obvious question', weight: 1, pattern: /\b(?:the obvious question is|you might be wondering)\b/gi },
  { id: 'S-07', category: 'sentence', name: 'Colon reveal', weight: 0.8, pattern: /\b(?:the best part|the real secret|the catch|the twist):\s/gi },
  { id: 'S-08', category: 'sentence', name: 'Faux insight', weight: 1.2, pattern: /\b(?:what nobody tells you|the part most people miss|here'?s what most get wrong)\b/gi },
  { id: 'S-09', category: 'sentence', name: 'This is where it gets interesting', weight: 1.2, pattern: /\b(?:this is where it gets interesting|this changes everything|where things get wild)\b/gi },
  { id: 'S-10', category: 'sentence', name: 'The useful part is', weight: 0.9, pattern: /\b(?:the useful part|the part where|the exciting part|the part that stuck with me)\b/gi },
  { id: 'S-11', category: 'sentence', name: 'X is just Y', weight: 0.7, pattern: /\b(?:is|are) just (?:gambling|a fancy|another name|a glorified)\b/gi },
  { id: 'S-12', category: 'sentence', name: 'Trailing -ing analysis', weight: 0.9, pattern: /[^.!?\n]+,\s+\w+ing\b[^.!?\n]*\./gi },
  { id: 'S-13', category: 'sentence', name: 'Rule of three', weight: 0.4, pattern: /\b[a-z]+,\s+[a-z]+,\s+and\s+[a-z]+\b/gi },
  { id: 'S-15', category: 'sentence', name: 'Arbitrary "one"', weight: 0.6, pattern: /\b(?:start|begin|focus on|pick) (?:with )?one \w+\b/gi },
  { id: 'S-16', category: 'sentence', name: 'Fake-strong verbs', weight: 0.5, pattern: /\b(?:boasts?|boasting|features?|offers?)\b/gi },
  { id: 'S-17', category: 'sentence', name: 'Imagine a world', weight: 1.3, pattern: /\b(?:imagine a world|picture this|what if i told you)\b/gi },
  { id: 'S-18', category: 'sentence', name: 'Hedge stacking', weight: 1, pattern: /\b(?:may potentially|could possibly|might help to|can sometimes|might potentially)\b/gi },
  { id: 'S-19', category: 'sentence', name: 'Both-sides filler', weight: 1, pattern: /\bwhile [^.!?\n]{2,60}, it (?:also )?(?:has|is|can|comes) [^.!?\n]{1,40}\b/gi },
  { id: 'S-20', category: 'sentence', name: 'From X to Y range', weight: 0.8, pattern: /\bfrom (?:ideation|strategy|startups|beginners|concept|strategy to execution) to\b/gi },
  { id: 'S-21', category: 'sentence', name: 'Interpretive asides', weight: 1, pattern: /\b(?:that last point (?:matters|is important)|which brings me to|this matters more than it sounds)\b/gi },
  { id: 'S-22', category: 'sentence', name: 'Rhetorical self-correction', weight: 1.1, pattern: /\b(?:or rather,|let me rephrase that|actually, let me)\b/gi },

  // ---- Imagery and metaphor (M-01 … M-06) ----
  { id: 'M-01', category: 'imagery', name: 'Cute metaphors', weight: 0.9, pattern: /\b(?:whisper(?:s|ed|ing)?|shout(?:s|ed|ing)?|dance(?:s|d|ing)?|breathe(?:s|d|ing)?) (?:insights|secrets|stories|answers|promises)\b/gi },
  { id: 'M-02', category: 'imagery', name: 'Things that live or sit', weight: 0.9, pattern: /\b(?:data|product|agent|brand|content) (?:lives|sits|dwells)\b/gi },
  { id: 'M-03', category: 'imagery', name: 'Honest dashboards', weight: 1, pattern: /\b(?:analytics|dashboard|data) (?:finally )?(?:gets? honest|tells? the truth|reveals? the truth)\b/gi },
  { id: 'M-04', category: 'imagery', name: 'Mixed and stacked metaphors', weight: 1.2, pattern: /\b(?:north star|engine|fuel|rocket|catalyst|springboard|flywheel|beacon|tapestry|landscape)\b[^.!?\n]{0,80}\b(?:north star|engine|fuel|rocket|catalyst|springboard|flywheel|beacon|tapestry|landscape)\b/gi },
  { id: 'M-05', category: 'imagery', name: 'Fuel and engine', weight: 0.9, pattern: /\b(?:fuel(?:s|ing|ed)? (?:your|the) (?:growth|success|content)|growth engine|content engine)\b/gi },
  { id: 'M-06', category: 'imagery', name: 'Secret sauce', weight: 1.1, pattern: /\b(?:secret sauce|magic bullet|silver bullet|holy grail)\b/gi },

  // ---- Substance (C-01 … C-12) ----
  { id: 'C-01', category: 'substance', name: 'Importance puffery', weight: 1.2, pattern: /\b(?:marks? a (?:pivotal|historic) moment|a (?:significant|major) shift|ushers in a new era)\b/gi },
  { id: 'C-02', category: 'substance', name: 'Vague attribution', weight: 1.1, pattern: /\b(?:experts agree|studies show|many believe|it is widely regarded|research shows)\b/gi },
  { id: 'C-03', category: 'substance', name: 'Generic claims without receipts', weight: 1, pattern: /\b(?:can transform your|revolutionize your|change the way you|take your [a-z ]{1,25} to the next level)\b/gi },
  { id: 'C-04', category: 'substance', name: 'The portability test', weight: 1.1, pattern: /\b(?:committed to delivering value|dedicated to excellence|customer-centric|best-in-class service)\b/gi },
  { id: 'C-05', category: 'substance', name: 'Fake-profound wisdom', weight: 1.2, pattern: /\b(?:is a mindset, not a metric|success is a journey|growth is a mindset|about the journey, not the destination)\b/gi },
  { id: 'C-06', category: 'substance', name: 'Smoothing the specific', weight: 1, pattern: /\b(?:a leading expert in the field|a renowned expert|a top-tier professional)\b/gi },
  { id: 'C-08', category: 'substance', name: 'Telling instead of showing', weight: 0.8, pattern: /(?:^|[.!?]\s+)(?:Surprisingly|Interestingly|Remarkably|Notably),/g },
  { id: 'C-09', category: 'substance', name: 'Canned notability', weight: 1.1, pattern: /\b(?:featured in (?:numerous|top|leading) (?:outlets|publications)|widely recognized|active social media presence)\b/gi },
  { id: 'C-10', category: 'substance', name: 'Superficial balance', weight: 1, pattern: /\bhowever, (?:it|they|this) (?:also )?(?:has|have|is|are) (?:limitations|drawbacks|challenges)\b/gi },
  { id: 'C-11', category: 'substance', name: 'Advice with no steps', weight: 0.7, pattern: /\b(?:optimize your|be strategic about|stay consistent with)\b/gi },
  { id: 'C-12', category: 'substance', name: 'Hollow promises', weight: 1.2, pattern: /\b(?:everything you need to know|ultimate guide|master \w+ in minutes)\b/gi },

  // ---- Structure and rhythm (R-01 … R-12) ----
  { id: 'R-02', category: 'structure', name: 'Fragment drumbeat', weight: 0.9, pattern: /(?:^|[.!?]\s+)(?:[A-Z][a-z']{1,14}\.\s*){3,}/g },

  // ---- Formatting and punctuation (F-01 … F-10) ----
  { id: 'F-01', category: 'formatting', name: 'Em dash habit', weight: 0.3, pattern: /—/g },
  { id: 'F-02', category: 'formatting', name: 'Bold sprinkled mid-sentence', weight: 0.55, pattern: /\*\*[^*\n]{2,}\*\*/g },
  { id: 'F-03', category: 'formatting', name: 'Emoji as bullets', weight: 1.2, pattern: /[\u2705\u{1F680}\u{1F4A1}\u{1F449}]/gu },
  { id: 'F-04', category: 'formatting', name: 'Title Case Headings', weight: 1, pattern: /(?:^|\n)#{1,6}\s+(?:[A-Z][a-z]+\s+){2,}[A-Z][a-z]+/g },
  { id: 'F-05', category: 'formatting', name: 'Colon-label lines', weight: 1.1, pattern: /(?:^|\n)\s*(?:[-*]\s*)?\*\*[^*\n]+:\*\*\s|\*\*[^*\n]+\*\*:\s/g },
  { id: 'F-07', category: 'formatting', name: 'Curly-quote and character mix', weight: 0.5, pattern: /["“”]/g },
  { id: 'F-08', category: 'formatting', name: 'Exclamation inflation', weight: 0.35, pattern: /!/g },
  { id: 'F-09', category: 'formatting', name: 'Unicode bold and fancy fonts', weight: 1.5, pattern: /[\u{1D400}-\u{1D7FF}]/gu },
  { id: 'F-10', category: 'formatting', name: 'Tables for two facts', weight: 1.1, pattern: /(?:^\|.*\|\s*$\n?){3,}/gm },

  // ---- Chatbot residue (B-01 … B-08) ----
  { id: 'B-01', category: 'chatbot', name: 'Assistant openers', weight: 1.8, pattern: /^\s*(?:Certainly|Absolutely|Great question|Of course)[!,.]/gim },
  { id: 'B-02', category: 'chatbot', name: 'Sycophancy', weight: 1.8, pattern: /\b(?:you'?re absolutely right|what a great idea|i love this idea)\b/gi },
  { id: 'B-03', category: 'chatbot', name: 'Offer to do more', weight: 1.8, pattern: /\b(?:would you like me to|let me know if you'?d like|shall i (?:adjust|shorten|expand))\b/gi },
  { id: 'B-04', category: 'chatbot', name: 'Here is a...', weight: 1.6, pattern: /^(?:here is|here'?s) (?:a |the )?(?:polished|revised|rewritten|draft|final) (?:version|paragraph|text)\b/gim },
  { id: 'B-05', category: 'chatbot', name: 'Placeholder text', weight: 1.5, pattern: /\[(?:your name|company|insert [^\]]+|name|date)\]|\bXX%/gi },
  { id: 'B-06', category: 'chatbot', name: 'AI disclaimers', weight: 2, pattern: /\bas an ai\b|\bi don'?t have personal (?:opinions|feelings)|\bmy knowledge is limited\b/gi },
  { id: 'B-07', category: 'chatbot', name: 'Source hedging', weight: 1.4, pattern: /\b(?:based on available information|specific details are limited|while specific figures are not widely available)\b/gi },
  { id: 'B-08', category: 'chatbot', name: 'Citation debris', weight: 0.8, pattern: /\[\d{1,2}\]|contentReference|oaicite|turn\d+search\d+/g },

  // ---- Social media and LinkedIn (L-01 … L-15) ----
  { id: 'L-02', category: 'social', name: 'Hook formulas', weight: 1.3, pattern: /\b(?:unpopular opinion:|stop doing [a-z]+|i was fired\. best thing)\b/gi },
  { id: 'L-03', category: 'social', name: 'Thrilled to announce', weight: 1.4, pattern: /\b(?:i'?m (?:thrilled|excited|humbled|proud) to announce|proud to share)\b/gi },
  { id: 'L-04', category: 'social', name: 'Read that again', weight: 1.4, pattern: /\b(?:read that again|let that sink in|i'?ll say it louder)\b/gi },
  { id: 'L-05', category: 'social', name: 'Agree? / Thoughts?', weight: 0.7, pattern: /\b(?:agree\?|thoughts\?)\s*$/gim },
  { id: 'L-06', category: 'social', name: 'The lesson list', weight: 1.3, pattern: /\bhere are \d+ lessons i learned\b/gi },
  { id: 'L-07', category: 'social', name: 'Humblebrag setup', weight: 1.2, pattern: /\b(?:i don'?t usually post this|this might be (?:controversial|unpopular), but)\b/gi },
  { id: 'L-08', category: 'social', name: 'Thread markers', weight: 1.3, pattern: /🧵|(?:^|\n)\s*1\/\s/gu },
  { id: 'L-09', category: 'social', name: 'Hashtag walls', weight: 1.3, pattern: /(?:#\w+\s*){10,}/g },
  { id: 'L-10', category: 'social', name: "That's it. That's the post", weight: 1.3, pattern: /\bthat'?s it\. that'?s the (?:post|tweet)\b/gi },
  { id: 'L-11', category: 'social', name: 'P.S. engagement', weight: 1.2, pattern: /\b(?:repost|share) (?:this|if this helped)\b/gi },
  { id: 'L-12', category: 'social', name: 'No fluff, just value', weight: 1.2, pattern: /\b(?:no fluff,? just value|straight to the point|real talk)\b/gi },
  { id: 'L-13', category: 'social', name: 'Comment slop', weight: 1.2, pattern: /\b(?:great insights!|so true!|thanks for sharing,? this is gold)\b/gi },
  { id: 'L-14', category: 'social', name: 'Fake vulnerability arc', weight: 1.2, pattern: /\bi failed\. i was broke\. then i (?:discovered|found)\b/gi },
  { id: 'L-15', category: 'social', name: 'Contrarian template', weight: 1.1, pattern: /\beveryone says [^.!?\n]{1,35}\. they'?re wrong\b/gi },

  // ---- Local Indonesian equivalents ----
  { id: 'ID-01', category: 'vocabulary', name: 'Era digital', weight: 1.2, pattern: /\b(?:dalam era digital|di era digital|di era yang semakin|di tengah era)\b/gi },
  { id: 'ID-02', category: 'stock', name: 'Tidak dapat dipungkiri', weight: 1.2, pattern: /\b(?:tidak dapat dipungkiri|tak dapat disangkal)\b/gi },
  { id: 'ID-03', category: 'stock', name: 'Perlu dicatat bahwa', weight: 1.1, pattern: /\b(?:perlu dicatat bahwa|penting untuk dicatat bahwa)\b/gi },
  { id: 'ID-04', category: 'stock', name: 'Pada intinya', weight: 0.9, pattern: /\b(?:pada intinya|pada akhirnya|pada dasarnya)\b/gi },
  { id: 'ID-05', category: 'stock', name: 'Mari kita selami', weight: 1.2, pattern: /\b(?:mari kita selami|mari kita telusuri|mari kita bahas)\b/gi },
  { id: 'ID-06', category: 'sentence', name: 'Lebih dari sekadar', weight: 1, pattern: /\b(?:lebih dari sekadar|bukan sekadar)\b/gi },
  { id: 'ID-07', category: 'vocabulary', name: 'Solusi inovatif', weight: 1.2, pattern: /\b(?:solusi inovatif|terobosan revolusioner|mengubah segalanya|game changer)\b/gi },
  { id: 'ID-08', category: 'vocabulary', name: 'Lanskap dan ekosistem', weight: 0.6, pattern: /\b(?:lanskap|ranah|ekosistem)\b/gi },
  { id: 'ID-09', category: 'stock', name: 'Kesimpulan formal', weight: 1.2, pattern: /\b(?:dengan demikian|oleh karena itu|sebagai kesimpulan|kesimpulannya)\b/gi },
  { id: 'ID-10', category: 'substance', name: 'Harapan penutup', weight: 1.2, pattern: /\b(?:diharapkan|semoga)\b[^.!?\n]{0,80}\b(?:dapat memberikan manfaat|bermanfaat bagi|berguna bagi)\b/gi },
  { id: 'ID-11', category: 'stock', name: 'Sangat penting dan peran penting', weight: 1, pattern: /\b(?:sangat penting|memainkan peran (?:yang )?penting|berperan penting)\b/gi },
  { id: 'ID-12', category: 'substance', name: 'Kosakata laporan', weight: 0.8, pattern: /\b(?:upaya meningkatkan kualitas|dampak positif|berkelanjutan|komitmen|memberikan dampak yang signifikan)\b/gi },
  { id: 'ID-13', category: 'vocabulary', name: 'Pembuka era', weight: 1.2, pattern: /\b(?:di era digital yang serba cepat|seiring berkembangnya teknologi|di tengah perkembangan)\b/gi },
  { id: 'ID-14', category: 'sentence', name: 'Kontras palsu Indonesia', weight: 1.1, pattern: /\b(?:ini bukan soal [^.!?\n]{1,40}\.\s*ini soal|bukan (?:cuma|hanya|sekadar) [^.!?\n]{1,40},? (?:tapi|melainkan|namun)\b)/gi },
  { id: 'ID-15', category: 'sentence', name: 'Pasangan kata klise', weight: 0.9, pattern: /\b(?:aman dan nyaman|cepat dan tepat|hangat dan ramah|lebih baik dan lebih luas)\b/gi },
  { id: 'ID-16', category: 'sentence', name: 'Tanya dijawab sendiri', weight: 1, pattern: /\?\s+(?:Luar biasa|Tentu saja|Jawabannya|Hasilnya)[.!]/g },
  { id: 'ID-17', category: 'stock', name: 'Frasa template', weight: 1.1, pattern: /\b(?:melalui surat ini|merupakan salah satu alternatif|selamat menikmati)\b/gi },

  // ---- Humanizer / not-just-x / sloptrim additions ----
  { id: 'H-01', category: 'sentence', name: "It's not just X, it's Y", weight: 1.2, pattern: /\b(?:it'?s|this is|that'?s|they'?re|he'?s|she'?s) (?:not|isn'?t|is not) (?:just|only|merely) [^.!?\n]{1,60},? (?:it'?s|it is|but)\b/gi },
  { id: 'H-02', category: 'sentence', name: 'Less X, more Y', weight: 0.8, pattern: /\b(?:less|more) [a-z][^.!?\n]{0,25},\s*(?:less|more) [a-z]/gi },
  { id: 'H-03', category: 'sentence', name: 'Dramatic fragment closer', weight: 1.1, pattern: /(?:^|[.!?]\s+)(?:No \w+\.\s*){1,2}(?:That'?s the real \w+|That is the real \w+|That'?s the power of \w+)/g },
  { id: 'H-04', category: 'stock', name: 'Staged run-up', weight: 1.1, pattern: /\b(?:here'?s what you need to know|but that'?s only half the story|the result\?|the lesson\?|the part worth sharing)\b/gi },
  { id: 'H-05', category: 'sentence', name: 'Shallow -ing tail', weight: 0.9, pattern: /[^.!?\n]+,\s+(?:highlighting|underscoring|reflecting|symbolizing|showcasing|fostering|signaling|demonstrating|illustrating|suggesting|indicating|reinforcing|leveraging|aligning|embodying|ensuring|creating)\b[^.!?\n]*[.!?]/gi },
  { id: 'H-06', category: 'stock', name: 'Simple yet X', weight: 0.9, pattern: /\b(?:simple|clean|elegant|powerful) yet (?:effective|powerful|profound|elegant|transformative)\b/gi },
  { id: 'H-07', category: 'sentence', name: 'Not only X, but also Y', weight: 0.9, pattern: /\bnot only [^.!?\n]{1,45},? but (?:also )?\b/gi },
  { id: 'H-08', category: 'substance', name: 'Announced importance', weight: 1.1, pattern: /\b(?:this matters because|plays? a vital role|marks? a turning point|is a testament to)\b/gi },
  { id: 'H-09', category: 'structure', name: 'Wise ending', weight: 1.1, pattern: /\b(?:ultimately, it comes down to|what comes next is up to us|the real work starts when)\b/gi },
  { id: 'H-10', category: 'sentence', name: 'Self-answered question', weight: 0.9, pattern: /\?\s+(?:Yes|No|Absolutely|Not quite)\.\s+[A-Z]/g }
];

export const AI_SLOP_RULES: readonly SlopRule[] = rules;

/** EQ-Bench slop words (sam-paech/slop-score, MIT), curated to avoid common prose. */
export const AI_SLOP_WORDS: readonly string[] = [
  'absently', 'acrid', 'agonizing', 'animatedly', 'arcane', 'audible', 'bated', 'beckoned',
  'bewildered', 'bewilderment', 'billowed', 'billowing', 'bioluminescent', 'blankly', 'blurted',
  'cacophony', 'calloused', 'cascaded', 'cavernous', 'chattered', 'chillingly', 'clattered',
  'clattering', 'cloying', 'coalesced', 'coalescing', 'conspiratorial', 'conspiratorially',
  'contorted', 'contorting', 'coursed', 'coursing', 'crackled', 'crackling', 'cradled', 'cradling',
  'crescendoed', 'crimson', 'crinkled', 'crinkling', 'crookedly', 'crumpled', 'crumpling', 'dappling',
  'darting', 'deafening', 'delved', 'delving', 'desolate', 'dimly', 'dimmed', 'dimness', 'disbelief',
  'disconcertingly', 'discordant', 'disheveled', 'dismissively', 'disorientation', 'disoriented',
  'disorienting', 'dizzying', 'drawled', 'droned', 'drumbeat', 'eerie', 'eerily', 'echoed', 'echoes',
  'echoing', 'faltered', 'festered', 'fidgeted', 'fleeting', 'flickered', 'flickering', 'flinched',
  'flitted', 'fluttered', 'frantic', 'frayed', 'fraying', 'furrowed', 'furrowing', 'gaped', 'gasped',
  'gaze', 'gazed', 'gazes', 'gestured', 'gesturing', 'glanced', 'glancing', 'glared', 'gleamed',
  'gleaming', 'glided', 'glimmer', 'glimmered', 'glimmering', 'glint', 'glinted', 'glinting',
  'glistened', 'glistening', 'gnawed', 'gnawing', 'gravelly', 'grimly', 'grinned', 'gulped', 'hushed',
  'illuminated', 'intricate', 'intricately', 'lingered', 'lingering', 'meticulous', 'meticulously',
  'meticulousness', 'mingling', 'mirroring', 'mirthless', 'mournful', 'muffled', 'mumbled', 'murmured',
  'murmurs', 'mused', 'mutely', 'muttered', 'narrowed', 'narrowing', 'nestled', 'newfound', 'numbly',
  'nuzzled', 'oblivious', 'obsidian', 'ominously', 'otherworldly', 'outmaneuver', 'outmatched',
  'outthink', 'palpable', 'pang', 'panted', 'pattered', 'peered', 'perpetually', 'piqued', 'pixelated',
  'placating', 'plasteel', 'pored', 'poring', 'pounding', 'precariously', 'precipice', 'prickle',
  'prickled', 'prickling', 'pulsated', 'pulsating', 'pulsed', 'pulsing', 'punctuated', 'purred',
  'quaked', 'quickened', 'quickening', 'quietude', 'quirked', 'quivered', 'radiating', 'raged', 'rasp',
  'rasped', 'rasping', 'raspy', 'recoiled', 'recoiling', 'reeked', 'reeled', 'reeling', 'relentless',
  'resonant', 'resonated', 'resonating', 'reverberate', 'reverberated', 'reverberating', 'reverie',
  'rhythmic', 'rippled', 'rippling', 'roared', 'rumbled', 'rumbling', 'rummaged', 'rustled', 'rustling',
  'savoring', 'scavenged', 'scoffed', 'scowled', 'scrawled', 'screeched', 'scribbled', 'scurried',
  'searing', 'seep', 'seeped', 'seeping', 'shimmer', 'shimmered', 'shimmering', 'shiver', 'shivered',
  'shivers', 'shockwaves', 'shrieked', 'shrouded', 'shuddered', 'sickly', 'sidestepped', 'sighed',
  'sigil', 'sigils', 'stillness', 'streaked', 'strode', 'stumbled', 'suffocating', 'sulfurous', 'surged',
  'swirled', 'swirling', 'swiveled', 'tattered', 'teemed', 'teetered', 'tendril', 'tendrils',
  'tenebrous', 'terrifyingly', 'threadbare', 'throbbed', 'throngs', 'thrum', 'thrummed', 'thrumming',
  'thud', 'thudded', 'thudding', 'thunderous', 'ticked', 'tightened', 'tinged', 'tingled', 'tomes',
  'torchlight', 'tousled', 'tousling', 'towering', 'transcended', 'transfixed', 'trembling', 'tremor',
  'trepidation', 'trudged', 'twinge', 'twinkled', 'twinkling', 'twitched', 'unassuming', 'unbidden',
  'unblinking', 'unburdened', 'unclenching', 'uncurled', 'undercurrent', 'unease', 'unfazed', 'unfurling',
  'unmarred', 'unmoving', 'unnerving', 'unnervingly', 'unravel', 'unraveling', 'unreadable',
  'unremarkable', 'unseeing', 'unsettling', 'unsettlingly', 'unshaken', 'unshed', 'unspoken', 'unspooled',
  'unwavering', 'unyielding', 'vastness', 'verdant', 'vibrant', 'vibrated', 'delve', 'tapestry',
  'landscape', 'realm', 'testament', 'pivotal', 'crucial', 'vibrant', 'seamless', 'robust', 'foster',
  'cultivate', 'leverage', 'utilize', 'harness', 'elevate', 'enhance', 'empower', 'unlock', 'amplify',
  'showcase', 'underscore', 'emphasize', 'navigate', 'journey', 'embark', 'voyage', 'paramount',
  'multifaceted', 'interplay', 'bustling', 'thriving', 'dynamic', 'transformative', 'groundbreaking',
  'revolutionary', 'quietly', 'silently', 'subtly', 'truly', 'incredibly', 'deeply', 'profoundly',
  'remarkably', 'fundamentally'
];

/** EQ-Bench slop trigrams (sam-paech/slop-score, MIT) plus Indonesian equivalents. */
export const AI_SLOP_TRIGRAMS: readonly string[] = [
  'voice barely whisper', 'took deep breath', 'could help feel', 'heart pounding chest', 'said voice barely',
  'help feel sense', 'said voice low', 'voice barely audible', 'asked voice barely', 'could shake feeling',
  'casting long shadows', 'could help wonder', 'said voice steady', 'air thick scent', 'long shadows across',
  'sun dipped horizon', 'smile playing lips', 'days turned weeks', 'chill run spine', 'felt chill run',
  'felt like eternity', 'shiver run spine', 'spreading across face', 'leaned back chair', 'unlike anything ever',
  'taking deep breath', 'breath caught throat', 'room fell silent', 'trying make sense', 'words hung air',
  'challenges lay ahead', 'something else entirely', 'heart skipped beat', 'door creaked open', 'air hung thick',
  'made way back', 'took step back', 'sun hung low', 'one thing certain', 'mind racing possibilities',
  'heart hammered ribs', 'eyes locked onto', 'dust motes danced', 'dimly lit room', 'first time long',
  'spent countless hours', 'blood ran cold', 'knuckles turning white', 'tears streaming face', 'double edged sword',
  'plays crucial role', 'plays pivotal role', 'play crucial role', 'play pivotal role', 'plays vital role',
  'played crucial role', 'played pivotal role', 'plays critical role', 'play critical role', 'plays significant role',
  'provide valuable insights', 'informed decision making', 'data driven approach', 'long term success',
  'long term sustainability', 'long term viability', 'long term growth', 'long term value', 'long term benefits',
  'long term goals', 'long term impact', 'long term commitment', 'long term vision', 'increasingly interconnected world',
  'rapidly evolving landscape', 'ever evolving landscape', 'today fast paced', 'rapid technological advancements',
  'landscape continues evolve', 'navigate complexities modern', 'unlock full potential', 'marked pivotal moment',
  'marked turning point', 'tapestry woven threads', 'complex tapestry woven', 'crucial role shaping',
  'pivotal role shaping', 'meticulous attention detail', 'far reaching consequences', 'far reaching implications',
  'profound far reaching', 'serves stark reminder', 'serves cautionary tale', 'only time will tell',
  'something for everyone', 'key takeaway', 'seamlessly integrate', 'take next level', 'working smarter harder',
  'more important than ever', 'drive meaningful impact', 'turns challenges opportunities', 'stay ahead curve',
  'future full possibilities', 'whether beginner pro', 'navigate complexities', 'road ahead would', 'whatever lay ahead',
  'newfound sense purpose', 'renewed sense purpose', 'growing sense unease', 'growing sense dread',
  'mind racing questions', 'mind racing implications', 'eyes wide fear', 'eyes wide wonder', 'brow furrowed concentration',
  'in today fast paced', 'tidak dapat dipungkiri', 'perlu dicatat bahwa', 'pada intinya', 'dalam era digital',
  'lebih dari sekadar', 'peran penting dalam', 'berperan penting dalam', 'sangat penting untuk', 'memberikan dampak yang',
  'solusi inovatif yang', 'seiring berkembangnya teknologi', 'di era digital yang', 'pada akhirnya', 'tidak hanya tetapi'
];

function countMatches(text: string, pattern: RegExp): number {
  const flags = pattern.flags.includes('g') ? pattern.flags : pattern.flags + 'g';
  const matches = text.match(new RegExp(pattern.source, flags));
  return matches ? matches.length : 0;
}

export function countWords(text: string): number {
  const plain = String(text || '').replace(/[#*_>`~[\]()]/g, ' ').trim();
  return plain ? plain.split(/\s+/).length : 0;
}

function sentences(text: string): string[] {
  return String(text || '')
    .replace(/\n+/g, ' ')
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s && countWords(s) > 0);
}

function firstTwoWords(sentence: string): string {
  return sentence.toLowerCase().replace(/[^a-z0-9\s']/g, '').split(/\s+/).slice(0, 2).join(' ');
}

/** Structural patterns that need counting across sentences and paragraphs. */
function structuralHits(text: string): SlopHit[] {
  const out: SlopHit[] = [];
  const paragraphs = String(text || '')
    .split(/\n[ \t]*\n+/)
    .map((p) => p.trim())
    .filter(Boolean);

  // R-01 One-line paragraph stacks: four or more short paragraphs in a row.
  let shortRun = 0;
  let maxShortRun = 0;
  for (const p of paragraphs) {
    const lines = p.split(/\n+/).map((l) => l.trim()).filter(Boolean);
    const oneLine = lines.length === 1;
    const short = countWords(p) <= 9 && (p.match(/[.!?]/g) || []).length <= 1;
    shortRun = oneLine && short ? shortRun + 1 : 0;
    maxShortRun = Math.max(maxShortRun, shortRun);
  }
  if (maxShortRun >= 4) out.push({ id: 'R-01', category: 'structure', name: 'One-line paragraph stacks', count: 1 });

  const list = sentences(text);

  // R-03 Repeated starters: three or more sentences open with the same two words.
  let startRun = 0;
  let maxStartRun = 0;
  let prevStart = '';
  for (const s of list) {
    const start = firstTwoWords(s);
    if (start && start === prevStart) startRun += 1;
    else { prevStart = start; startRun = 1; }
    maxStartRun = Math.max(maxStartRun, startRun);
  }
  if (maxStartRun >= 3) out.push({ id: 'R-03', category: 'structure', name: 'Repeated starters', count: 1 });

  // R-04 Identical sentence shapes: many sentences with almost the same length.
  const lengths = list.map((s) => countWords(s)).filter((n) => n > 0);
  if (lengths.length >= 6) {
    const mean = lengths.reduce((a, b) => a + b, 0) / lengths.length;
    const variance = lengths.reduce((a, b) => a + (b - mean) ** 2, 0) / lengths.length;
    const cv = mean > 0 ? Math.sqrt(variance) / mean : 0;
    if (cv < 0.16 && mean >= 7 && mean <= 22) {
      out.push({ id: 'R-04', category: 'structure', name: 'Identical sentence shapes', count: 1 });
    }
  }

  // R-05 List dumps: seven or more comma-separated items in one breath.
  const dumps = text.match(/\b\w+,\s+\w+,\s+\w+,\s+\w+,\s+\w+,\s+\w+,\s+\w+\b/g) || [];
  if (dumps.length) out.push({ id: 'R-05', category: 'structure', name: 'List dumps', count: dumps.length });

  // R-06 Bullets for everything: a cluster of short bullets.
  const bullets = text.match(/(?:^|\n)\s*[-*•]\s+\S/g) || [];
  if (bullets.length >= 3) out.push({ id: 'R-06', category: 'structure', name: 'Bullets for everything', count: 1 });

  // R-07 Headings on tiny sections: a heading followed by a single short line.
  const tinyHeads = text.match(/^#{2,6} .+\n(?:\s*\n)*[^\n#].{0,90}$/gm) || [];
  if (tinyHeads.length) out.push({ id: 'R-07', category: 'structure', name: 'Headings on tiny sections', count: tinyHeads.length });

  // R-10 Formulaic outlook closer.
  const outlooks = countMatches(text, /\b(?:despite (?:these|the) challenges|the future looks (?:bright|promising)|outlook remains (?:positive|strong))\b/gi);
  if (outlooks) out.push({ id: 'R-10', category: 'structure', name: 'Challenges and future outlook', count: outlooks });

  // R-11 Fake-unscripted scaffolding.
  const scaffolding = countMatches(text, /(?:^|[.!?]\s+)(?:and honestly|and look|so yeah)[,?.!]?\s/gi);
  if (scaffolding) out.push({ id: 'R-11', category: 'structure', name: 'Fake-unscripted scaffolding', count: scaffolding });

  return out;
}

function scoreLabel(score: number): SlopLabel {
  if (score >= 55) return 'high';
  if (score >= 25) return 'medium';
  return 'low';
}

const SLOP_WORD_SET = new Set(AI_SLOP_WORDS);
const SLOP_TRIGRAM_SET = new Set(AI_SLOP_TRIGRAMS);
const CONTRAST_IDS = new Set(['S-01', 'S-02', 'S-03', 'S-04', 'H-01', 'H-02', 'H-07', 'ID-06', 'ID-14']);

function textSegments(text: string): string[] {
  return String(text || '')
    .toLowerCase()
    .split(/[.!?\n]+/)
    .map((s) => s.replace(/[^a-z0-9\s]+/g, ' ').trim())
    .filter(Boolean);
}

function countSlopWords(text: string): number {
  let count = 0;
  for (const segment of textSegments(text)) {
    for (const token of segment.split(/\s+/)) {
      if (SLOP_WORD_SET.has(token)) count++;
    }
  }
  return count;
}

const TRIGRAM_STOP = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'of', 'to', 'in', 'on', 'at', 'for', 'with', 'from', 'by',
  'as', 'is', 'are', 'was', 'were', 'be', 'been', 'being', 'had', 'has', 'have', 'her', 'his', 'their',
  'its', 'my', 'your', 'our', 'she', 'he', 'they', 'it', 'i', 'you', 'we', 'him', 'them', 'me', 'us',
  'that', 'this', 'these', 'those', 'then', 'so', 'into', 'over', 'under', 'about'
]);

function countSlopTrigrams(text: string): number {
  let count = 0;
  for (const segment of textSegments(text)) {
    const tokens = segment.split(/\s+/).filter((t) => t && !TRIGRAM_STOP.has(t));
    for (let i = 0; i + 2 < tokens.length; i++) {
      if (SLOP_TRIGRAM_SET.has(`${tokens[i]} ${tokens[i + 1]} ${tokens[i + 2]}`)) count++;
    }
  }
  return count;
}

function emptyBreakdown(): SlopBreakdown {
  return {
    words: { weight: AI_SLOP_EQ_WEIGHTS.words, count: 0, score: 0 },
    contrast: { weight: AI_SLOP_EQ_WEIGHTS.contrast, count: 0, score: 0 },
    trigrams: { weight: AI_SLOP_EQ_WEIGHTS.trigrams, count: 0, score: 0 }
  };
}

export function scoreAiSlop(text: string): AiSlopResult {
  const raw = String(text || '');
  const words = countWords(raw);
  if (!words) return { score: 0, label: 'low', words: 0, hits: [], breakdown: emptyBreakdown() };

  const byId = new Map<string, SlopHit>();
  for (const rule of rules) {
    const count = countMatches(raw, rule.pattern);
    if (!count) continue;
    const prev = byId.get(rule.id);
    if (prev) prev.count += count;
    else byId.set(rule.id, { id: rule.id, category: rule.category, name: rule.name, count });
  }
  for (const hit of structuralHits(raw)) {
    const prev = byId.get(hit.id);
    if (prev) prev.count += hit.count;
    else byId.set(hit.id, hit);
  }

  const slopWordCount = countSlopWords(raw);
  const trigramCount = countSlopTrigrams(raw);
  if (slopWordCount) byId.set('EQ-W', { id: 'EQ-W', category: 'vocabulary', name: 'EQ-Bench slop words', count: slopWordCount });
  if (trigramCount) byId.set('EQ-T', { id: 'EQ-T', category: 'stock', name: 'EQ-Bench slop trigrams', count: trigramCount });

  const weights = new Map(rules.map((r) => [r.id, r.weight]));
  const structuralWeights: Record<string, number> = {
    'R-01': 1.6, 'R-03': 1.2, 'R-04': 1.1, 'R-05': 1.2, 'R-06': 1.1, 'R-07': 1, 'R-10': 1.2, 'R-11': 1,
    'EQ-W': 0.35, 'EQ-T': 0.5
  };
  const hits = [...byId.values()];
  const weighted = hits.reduce((sum, hit) => {
    const w = weights.get(hit.id) ?? structuralWeights[hit.id] ?? 1;
    return sum + w * Math.min(hit.count, 3);
  }, 0);

  // Density per 100 words, with a 60-word floor so a short fragment does not
  // explode the score from one or two patterns.
  const per100 = Math.max(60, words) / 100;
  const density = weighted / per100;
  const ruleScore = Math.max(0, Math.min(100, Math.round((100 * density) / (density + 8))));

  // EQ-Bench composite (60% slop words, 25% contrast patterns, 15% trigrams).
  const contrastCount = hits
    .filter((h) => CONTRAST_IDS.has(h.id))
    .reduce((n, h) => n + h.count, 0);
  const part = (count: number, gain: number): SlopPart => ({
    weight: 0,
    count,
    score: Math.max(0, Math.min(100, Math.round((count / per100) * gain)))
  });
  const wordPart = part(slopWordCount, 14);
  const contrastPart = part(contrastCount, 45);
  const trigramPart = part(trigramCount, 35);
  const breakdown: SlopBreakdown = {
    words: { ...wordPart, weight: AI_SLOP_EQ_WEIGHTS.words },
    contrast: { ...contrastPart, weight: AI_SLOP_EQ_WEIGHTS.contrast },
    trigrams: { ...trigramPart, weight: AI_SLOP_EQ_WEIGHTS.trigrams }
  };
  const eqScore = Math.round(
    AI_SLOP_EQ_WEIGHTS.words * breakdown.words.score
    + AI_SLOP_EQ_WEIGHTS.contrast * breakdown.contrast.score
    + AI_SLOP_EQ_WEIGHTS.trigrams * breakdown.trigrams.score
  );
  const score = Math.max(ruleScore, Math.min(100, eqScore));
  hits.sort((a, b) => {
    const wa = (weights.get(a.id) ?? structuralWeights[a.id] ?? 1) * Math.min(a.count, 3);
    const wb = (weights.get(b.id) ?? structuralWeights[b.id] ?? 1) * Math.min(b.count, 3);
    return wb - wa;
  });
  return { score, label: scoreLabel(score), words, hits, breakdown };
}
