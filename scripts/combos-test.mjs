/**
 * v1.3.8 model combos tests: pure renderer helpers, DB CRUD and the main
 * process routing (fallback, round robin, partial-stream failure, no candidates).
 * Run: node scripts/combos-test.mjs  (requires `npm run build:electron`)
 */
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { loadTs } from './lib/load-ts.mjs';

const require = createRequire(import.meta.url);
const { initDb, closeDb, handleDb } = require('../dist-electron/db.js');
const { runComboGeneration, resetComboCursors } = require('../dist-electron/combos.js');

const results = [];
const check = (name, ok, extra = '') => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? ' — ' + extra : ''}`);
};

// ------------------------------------------------------- pure helpers ------
const lib = await loadTs('src/lib/combos.ts');
check('lib: combo model ids use the combo: prefix',
  lib.comboModelId('abc') === 'combo:abc' && lib.isComboModel('combo:abc')
  && !lib.isComboModel('gpt-4o') && lib.comboIdOf('combo:abc') === 'abc');
check('lib: normalizeComboModels drops empties and duplicates',
  JSON.stringify(lib.normalizeComboModels([
    { providerId: 'p1', model: ' m1 ' }, { providerId: 'p1', model: 'm1' },
    { providerId: '', model: 'x' }, null, { providerId: 'p2', model: 'm2' }
  ])) === JSON.stringify([{ providerId: 'p1', model: 'm1' }, { providerId: 'p2', model: 'm2' }]));
check('lib: fallback order is always entry order',
  JSON.stringify(lib.comboAttemptOrder('fallback', 3, 2)) === '[0,1,2]');
check('lib: round robin rotates from the cursor and wraps',
  JSON.stringify(lib.comboAttemptOrder('roundrobin', 3, 0)) === '[0,1,2]'
  && JSON.stringify(lib.comboAttemptOrder('roundrobin', 3, 1)) === '[1,2,0]'
  && JSON.stringify(lib.comboAttemptOrder('roundrobin', 3, 4)) === '[1,2,0]'
  && JSON.stringify(lib.comboAttemptOrder('roundrobin', 0, 1)) === '[]');

const providers = [
  { id: 'p1', name: 'One', baseUrl: 'https://a/v1', apiKey: '', enabled: true, models: ['m1'] },
  { id: 'p2', name: 'Two', baseUrl: 'https://b/v1', apiKey: '', enabled: true, models: ['m2'] },
  { id: 'p3', name: 'Off', baseUrl: 'https://c/v1', apiKey: '', enabled: false, models: ['m3'] }
];
const combos = [
  { id: 'c1', name: 'Chain', strategy: 'fallback', models: [{ providerId: 'p1', model: 'm1' }, { providerId: 'p2', model: 'm2' }, { providerId: 'p3', model: 'm3' }] },
  { id: 'c2', name: 'Dead', strategy: 'fallback', models: [{ providerId: 'p3', model: 'm3' }] }
];
check('lib: a combo is usable only while an entry points at an enabled provider',
  lib.comboUsable(combos[0], providers) && !lib.comboUsable(combos[1], providers));
check('lib: resolveModelSelection resolves a combo to its first usable provider',
  lib.resolveModelSelection('combo:c1', providers, combos).provider?.id === 'p1'
  && lib.resolveModelSelection('combo:c1', providers, combos).combo?.id === 'c1'
  && lib.resolveModelSelection('combo:c2', providers, combos).provider === null
  && lib.resolveModelSelection('combo:missing', providers, combos).combo === null);
check('lib: pickableModelIds appends usable combos after provider models',
  JSON.stringify(lib.pickableModelIds(providers, combos)) === JSON.stringify(['m1', 'm2', 'combo:c1']));

// -------------------------------------------------------------- DB CRUD ----
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'openplot-combos-'));
await initDb(tmp, 'combos-test.db');
const db = (op, payload = {}) => handleDb(op, payload);

const saved = db('saveCombo', {
  name: '  Coding  ', strategy: 'roundrobin',
  models: [{ providerId: 'p1', model: 'm1' }, { providerId: 'p1', model: 'm1' }, { providerId: 'p2', model: 'm2' }]
});
check('db: saveCombo trims the name, normalizes entries and returns a public row',
  saved.id && saved.name === 'Coding' && saved.strategy === 'roundrobin'
  && saved.models.length === 2 && typeof saved.models !== 'string', JSON.stringify(saved));
const updated = db('saveCombo', { id: saved.id, name: 'Coding fallback', strategy: 'fallback', models: saved.models });
check('db: saveCombo with an id updates in place',
  updated.id === saved.id && db('listCombos').length === 1
  && db('listCombos')[0].name === 'Coding fallback' && db('listCombos')[0].strategy === 'fallback');
const badStrategy = db('saveCombo', { name: 'Odd', strategy: 'fusion', models: [] });
check('db: unknown strategies fall back to fallback',
  badStrategy.strategy === 'fallback' && Array.isArray(badStrategy.models) && badStrategy.models.length === 0);
db('deleteCombo', { id: badStrategy.id });
db('deleteCombo', { id: saved.id });
check('db: deleteCombo removes the row', db('listCombos').length === 0);

// --------------------------------------------- main-process routing --------
const providerConfig = (id, name) => ({
  id, name, baseUrl: `https://${id}.example/v1`, apiKey: 'k', enabled: true, models: [], kind: 'openai'
});
const base = {
  messages: [{ role: 'user', content: 'hi' }],
  temperature: 1, maxTokens: 100, topP: 1,
  thinkingEnabled: false, toolsEnabled: false
};
const okResult = (model) => ({ text: `from ${model}`, thinking: '', usage: null, finishReason: 'stop' });
const chunk = { type: 'text', delta: 'x' };

// Fallback: first throws before any chunk, second succeeds.
{
  resetComboCursors();
  const calls = [];
  const out = await runComboGeneration({
    combo: { id: 'c-fb', name: 'Fallback', strategy: 'fallback', models: [{ providerId: 'p1', model: 'm1' }, { providerId: 'p2', model: 'm2' }] },
    base,
    resolveProvider: (id) => providerConfig(id, id),
    generate: async (opts) => {
      calls.push(`${opts.provider.id}/${opts.model}`);
      if (opts.provider.id === 'p1') throw new Error('boom');
      return okResult(opts.model);
    },
    onChunk: () => {},
    aborted: () => false
  });
  check('routing: fallback retries the next model after a pre-stream failure',
    calls.join(',') === 'p1/m1,p2/m2' && out.model === 'm2' && out.provider.id === 'p2' && out.attempts === 2,
    `${calls.join(',')} attempts=${out.attempts}`);
}

// Fallback: a failure AFTER a chunk surfaced is not retried.
{
  const calls = [];
  let caught = '';
  const emitted = [];
  try {
    await runComboGeneration({
      combo: { id: 'c-part', name: 'Partial', strategy: 'fallback', models: [{ providerId: 'p1', model: 'm1' }, { providerId: 'p2', model: 'm2' }] },
      base,
      resolveProvider: (id) => providerConfig(id, id),
      generate: async (opts, onChunk) => {
        calls.push(`${opts.provider.id}/${opts.model}`);
        onChunk(chunk);
        throw new Error('mid-stream reset');
      },
      onChunk: (c) => emitted.push(c),
      aborted: () => false
    });
  } catch (err) {
    caught = err.message;
  }
  check('routing: a partial stream failure is surfaced without a second attempt',
    calls.join(',') === 'p1/m1' && emitted.length === 1 && /mid-stream reset/.test(caught),
    `${calls.join(',')} ${caught}`);
}

// Round robin: three requests rotate the starting model.
{
  resetComboCursors();
  const starts = [];
  for (let i = 0; i < 3; i++) {
    const out = await runComboGeneration({
      combo: { id: 'c-rr', name: 'Rotate', strategy: 'roundrobin', models: [{ providerId: 'p1', model: 'm1' }, { providerId: 'p2', model: 'm2' }] },
      base,
      resolveProvider: (id) => providerConfig(id, id),
      generate: async (opts) => { starts.push(opts.provider.id); return okResult(opts.model); },
      onChunk: () => {},
      aborted: () => false
    });
    check(`routing: round robin request ${i + 1} starts on the expected model`, out.attempts === 1);
  }
  check('routing: round robin rotates across requests', starts.join(',') === 'p1,p2,p1', starts.join(','));
}

// Disabled providers are skipped; none left -> clear error.
{
  resetComboCursors();
  let msg = '';
  try {
    await runComboGeneration({
      combo: { id: 'c-off', name: 'Off', strategy: 'fallback', models: [{ providerId: 'p3', model: 'm3' }] },
      base,
      resolveProvider: (id) => (id === 'p3' ? { ...providerConfig(id, id), enabled: false } : null),
      generate: async () => okResult('never'),
      onChunk: () => {},
      aborted: () => false
    });
  } catch (err) {
    msg = err.message;
  }
  check('routing: a combo with no enabled providers explains the recovery path',
    /no enabled models/.test(msg) && /AI Providers/.test(msg), msg);
}

closeDb();
fs.rmSync(tmp, { recursive: true, force: true });

const failed = results.filter((r) => !r.ok).length;
console.log(`\n${failed === 0 ? `ALL COMBO TESTS PASSED (${results.length})` : `${failed} CHECK(S) FAILED`}`);
process.exit(failed === 0 ? 0 : 1);
