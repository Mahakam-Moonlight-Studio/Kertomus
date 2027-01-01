/**
 * Release screenshots (v1.3.8): boots Vite + Electron in an isolated profile,
 * seeds one realistic novel, and captures the real app at 1440x900 into
 * docs/screenshots/1.3.8/. Run: node scripts/release-shots.mjs
 */
import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const electronExe = require('electron');
const PROJ = path.resolve(import.meta.dirname, '..');
const OUT = path.join(PROJ, 'docs', 'screenshots', '1.3.8');
const VITE_PORT = 5271;
const W = 1440;
const H = 900;

let failures = 0;
const check = (name, cond, detail = '') => {
  if (cond) console.log('PASS: ' + name);
  else { failures++; console.log('FAIL: ' + name + (detail ? ' — ' + detail : '')); }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitUntil(fn, timeoutMs, label) {
  const t0 = Date.now();
  let last = '';
  while (Date.now() - t0 < timeoutMs) {
    try { const v = await fn(); if (v) return v; } catch (e) { last = String(e.message || e).slice(0, 180); }
    await sleep(250);
  }
  throw new Error('timeout: ' + label + (last ? ' (' + last + ')' : ''));
}

const server = http.createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/v1/models') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ data: [{ id: 'story-writer-8b' }] }));
    return;
  }
  res.writeHead(404); res.end('{}');
});

async function connectCdp(port) {
  let page = null;
  for (let i = 0; i < 200; i++) {
    try {
      const list = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
      page = list.find((t) => t.type === 'page' && new RegExp('^http://localhost:' + VITE_PORT).test(t.url));
      if (page) break;
    } catch { /* waiting */ }
    await sleep(250);
  }
  if (!page) throw new Error('no app page target');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('ws error')); });
  let id = 0;
  const pending = new Map();
  let dead = false;
  ws.onclose = () => { dead = true; for (const [, p] of pending) p.rej(new Error('CDP closed')); pending.clear(); };
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const p = pending.get(msg.id); pending.delete(msg.id);
      msg.error ? p.rej(new Error(JSON.stringify(msg.error).slice(0, 200))) : p.res(msg.result);
    }
  };
  const send = (method, params = {}) => new Promise((res, rej) => {
    if (dead) return rej(new Error('CDP closed'));
    const n = ++id;
    const timer = setTimeout(() => { pending.delete(n); rej(new Error('CDP timeout: ' + method)); }, 30000);
    pending.set(n, {
      res: (v) => { clearTimeout(timer); res(v); },
      rej: (e) => { clearTimeout(timer); rej(e); }
    });
    ws.send(JSON.stringify({ id: n, method, params }));
  });
  await send('Page.enable').catch(() => {});
  return {
    send,
    async evalJS(expr) {
      for (let i = 0; i < 4; i++) {
        const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, userGesture: true });
        if (r.exceptionDetails) {
          const text = String(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
          if (/Promise was collected|Execution context was destroyed/i.test(text)) { await sleep(350); continue; }
          throw new Error('page error: ' + text.slice(0, 260));
        }
        return r.result?.value;
      }
      throw new Error('eval retries exhausted');
    },
    async shot(file) {
      fs.mkdirSync(OUT, { recursive: true });
      await sleep(400);
      await this.evalJS("document.querySelectorAll('.toast').forEach((t) => t.click()); document.activeElement && document.activeElement.blur && document.activeElement.blur(); true");
      const r = await send('Page.captureScreenshot', {
        format: 'jpeg', quality: 92, captureBeyondViewport: true,
        clip: { x: 0, y: 0, width: W, height: H, scale: 1 }
      });
      fs.writeFileSync(path.join(OUT, file), Buffer.from(r.data, 'base64'));
      console.log('  shot ' + file + ' (' + Math.round(fs.statSync(path.join(OUT, file)).size / 1024) + ' KB)');
    },
    close: () => { try { ws.close(); } catch { /* closed */ } }
  };
}

const tmpAppData = fs.mkdtempSync(path.join(os.tmpdir(), 'kertomus-shots-'));
let vite = null, electron = null, cdp = null;
try {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const mockPort = server.address().port;
  try {
    const out = execSync('netstat -ano | findstr :' + VITE_PORT + ' | findstr LISTENING', { shell: 'cmd.exe' }).toString();
    for (const pid of new Set(out.split('\n').map((l) => l.trim().split(/\s+/).pop()).filter((p) => /^\d+$/.test(p || '')))) {
      try { execSync('taskkill /F /PID ' + pid, { shell: 'cmd.exe' }); } catch { /* ignore */ }
    }
  } catch { /* free port */ }
  vite = spawn(process.execPath, [path.join(PROJ, 'node_modules', 'vite', 'bin', 'vite.js'), '--port', String(VITE_PORT), '--strictPort'], { stdio: 'ignore', cwd: PROJ });
  await waitUntil(async () => { try { return (await fetch('http://localhost:' + VITE_PORT + '/')).ok; } catch { return false; } }, 90000, 'vite ready');
  const cdpPort = 10300 + Math.floor(Math.random() * 300);
  electron = spawn(electronExe, ['--remote-debugging-port=' + cdpPort, '--user-data-dir=' + tmpAppData, '.'], {
    stdio: ['ignore', 'ignore', 'pipe'], cwd: PROJ,
    env: { ...process.env, INKWELL_DEV: '1', OPENPLOT_DEV_URL: 'http://localhost:' + VITE_PORT, APPDATA: tmpAppData, OPENPLOT_DATA_DIR: tmpAppData }
  });
  await waitUntil(async () => { try { return (await fetch('http://127.0.0.1:' + cdpPort + '/json/list')).ok; } catch { return false; } }, 60000, 'cdp');
  cdp = await connectCdp(cdpPort);
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1.5, mobile: false }).catch(() => {});
  await waitUntil(() => cdp.evalJS("!!document.querySelector('.app') && !!window.useSettings && !!window.useData"), 90000, 'app ready');
  await waitUntil(() => cdp.evalJS("!!window.useSettings.getState().version"), 30000, 'settings loaded');
  await cdp.evalJS("window.useSettings.getState().set('lastSeenVersion', window.useSettings.getState().version)");
  await cdp.evalJS("window.useSettings.getState().set('theme', 'scriptorium')");
  await cdp.evalJS("window.useSettings.getState().set('motion', 'reduced')");

  const seed = await cdp.evalJS(`(async () => {
    await window.inkwell.dbCall('resetAll');
    const call = async (op, payload) => {
      const r = await window.inkwell.dbCall(op, payload);
      if (r && r.error) throw new Error(op + ': ' + r.error);
      return r && r.data !== undefined ? r.data : r;
    };
    const local = await call('createProvider', {
      name: 'Kestrel Local', baseUrl: 'http://127.0.0.1:${mockPort}/v1', apiKey: 'sk-local-demo',
      enabled: true, models: ['story-writer-8b'], kind: 'openai', local: true
    });
    const router = await call('createProvider', {
      name: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', apiKey: 'sk-or-demo',
      enabled: true, models: ['deepseek/deepseek-v3.2', 'anthropic/claude-sonnet-4.5'], kind: 'openai'
    });
    await call('setSetting', { key: 'defaultModel', value: JSON.stringify('story-writer-8b') });

    const project = await call('createProject', {
      name: 'The Lantern Keeper',
      description: 'A harbour mystery about a lantern-keeper whose exact count is the only honest ledger in a city that trades in borrowed names.',
      context: 'Cold sea-margin fantasy. Quiet dread over gore. Past tense default.',
      format: 'novel', rating: 'teen', genre: 'Fantasy', target_chapters: 18, target_words: 80000
    });

    const mk = async (kind, title, content, tags) => call('createStory', { projectId: project.id, kind, title, content, tags });
    const mira = await mk('character', 'Mira Calloway', '**Lantern-keeper** of Pale Harbours for fifteen years.\\n\\n## Wants\\n- To keep the count exact.\\n- To learn who lit the seventh lantern.\\n\\n## Secret\\nShe has seen the seventh lantern answer in her own handwriting.', ['lead', 'keeper']);
    const brother = await mk('character', 'Elias Calloway', 'Mira\\'s older brother. He promised to meet her at midnight and never came back.', ['family']);
    const pale = await mk('location', 'Pale Harbours', 'Grey water, crowstep roofs, and fourteen keeper lanterns along the south mole.', ['setting']);
    const customs = await mk('location', 'The Customs House', 'A stone counting-house at the end of the mole. Its clock has said five past for a year.', ['harbour']);
    const seventh = await mk('item', 'The Seventh Lantern', 'Kept dark by rule. Its wick is shaped like a strip of ledger paper.', ['mystery']);
    const ledger = await mk('item', 'The Tide Ledger', 'Every debt the harbour forgets is written here in water.', ['clue']);
    const tide = await mk('lore', 'The Tide of Names', 'Names arrive on the morning tide and must be paid for, in work or memory.', ['canon']);
    const reach = await mk('world', 'The Ashen Reach', 'A cold sea-margin province where names are currency and the fog keeps the receipts.', ['worldbuilding']);

    const link = async (entry, targets) => call('updateStory', {
      id: entry.id, title: entry.title, content: entry.content, tags: entry.tags, links: targets.map((t) => t.id)
    });
    await link(mira, [pale, seventh, brother, ledger]);
    await link(seventh, [mira, tide]);
    await link(ledger, [customs, tide]);
    await link(customs, [pale]);
    await link(tide, [reach, mira]);
    await link(brother, [mira, pale]);

    const ch1 = await call('createChapter', {
      projectId: project.id, title: 'Chapter 1 — Low Tide', status: 'done',
      content: [
        'The tide went out at Pale Harbours the way it always did: reluctantly, and taking something with it.',
        'Mira Calloway counted the lanterns twice before she lit the first. Fourteen along the south mole, six on the roofs of the customs house, and the great harbour light above them all.',
        '"You are early," said the harbour master, without looking up from his ledger.',
        '"The count changed," she said. "One of them was burning before I touched the wick."',
        'He turned a page that had not been there the night before. Outside, the fog pressed against the glass like a patient visitor.'
      ].join('\\n\\n')
    });
    const ch2 = await call('createChapter', {
      projectId: project.id, title: 'Chapter 2 — Pale Lanterns', status: 'draft',
      content: [
        "The harbour woke beneath a seamless veil of fog. It's not just a place; it's a promise. Mira took a deep breath as the seventh lantern flickered against the pale sky. She checked the tally twice, then walked toward the customs house.",
        'Customs opens at eight, which at Pale Harbours is a suggestion. Mira was there at seven, with her book and her key and the patience of someone who has decided to be a problem.'
      ].join('\\n\\n')
    });
    const ch3 = await call('createChapter', {
      projectId: project.id, title: 'Chapter 3 — The Seventh Lantern', status: 'draft',
      content: 'By noon the fog had lifted enough to show the empty seventh bracket on the south mole. Mira stood beneath it with her coat pulled tight and listened to the rigging tick.'
    });

    const chats = [];
    for (const c of [
      ['Plotting the ledger twist', 'chat', 'user', 'What if the ledger numbers are coordinates?'],
      ['Plotting the ledger twist', 'chat', 'assistant', 'Then the harbour itself becomes a cipher. Every manifest is a map, and every unpaid name is a destination. **Nice.**']
    ]) {
      let chat = chats.find((x) => x.title === c[0]);
      if (!chat) {
        chat = await call('createChat', { title: c[0], project_id: project.id, workspace: c[1] });
        chats.push(chat);
      }
      await call('addMessage', { chatId: chat.id, role: c[2], content: c[3], model: c[2] === 'assistant' ? 'story-writer-8b' : undefined });
    }
    const agentChat = await call('createChat', { title: 'Outline the seventh lantern beat', project_id: project.id, workspace: 'agent' });
    await call('addMessage', { chatId: agentChat.id, role: 'user', content: 'Read the story bible and outline the next beat on the seventh lantern. Keep De-slop on.' });
    await call('addMessage', {
      chatId: agentChat.id, role: 'assistant', model: 'story-writer-8b',
      content: "I read the bible and Chapter 2. Here is the next beat:\\n\\nMira returns to the south mole before dawn and finds the seventh bracket warm to the touch. The ledger lists a name in her own hand that she does not remember writing. It's not just a clue; it's a warning.\\n\\n**Next:** draft the scene at the customs house, where Elias's last entry waits in the tide ledger.",
      toolSteps: [
        { name: 'read_story_bible', kind: 'entry', detail: '8 entries · The Lantern Keeper', ok: true },
        { name: 'read_chapter', kind: 'chapter', detail: 'Chapter 2 — The Harbour of Pale Lanterns', ok: true },
        { name: 'search_story', kind: 'entry', detail: 'seventh lantern · 3 matches', ok: true }
      ]
    });

    await call('addTextDump', {
      projectId: project.id, chapterId: ch2.id, chapterTitle: 'Chapter 2 — The Harbour of Pale Lanterns',
      source: 'writing', action: 'rephrase', scope: 'passage',
      original: 'The harbor was quiet and foggy. Mira looked at the letter and felt afraid.',
      replacement: 'The harbour woke beneath a seamless veil of fog.', startOffset: 0, endOffset: 68
    });
    await call('addTextDump', {
      projectId: project.id, chapterId: ch1.id, chapterTitle: 'Chapter 1 — Low Tide',
      source: 'agent', action: 'delete', scope: 'chapter',
      original: 'A paragraph the agent cut: the customs house smelled of wet rope and old tobacco, and nobody there remembered the last honest manifest.',
      replacement: ''
    });
    for (const [act, title, summary] of [
      [1, 'The Body at Pier 7', 'A customs officer finds a ledger with impossible numbers.'],
      [2, 'River Bargains', 'Mira trades silence for access; the city watches.'],
      [3, 'High Water', 'The flood forces every secret into the open.']
    ]) {
      await call('createFlowBeat', { projectId: project.id, act, title, summary });
    }
    const comboRes = await call('saveCombo', {
      name: 'Long Draft Ladder', strategy: 'fallback',
      models: [{ providerId: local.id, model: 'story-writer-8b' }, { providerId: router.id, model: 'deepseek/deepseek-v3.2' }]
    });
    await call('saveCombo', {
      name: 'Scene Rotation', strategy: 'roundrobin',
      models: [{ providerId: router.id, model: 'anthropic/claude-sonnet-4.5' }, { providerId: local.id, model: 'story-writer-8b' }]
    });
    await call('addMemory', { content: 'Prefers terse chapter endings and exact numbers.', source: 'manual' });

    await window.useSettings.getState().load();
    await window.useData.getState().load();
    window.useData.getState().setActiveProject(project.id);
    return {
      projectId: project.id, chapterId: ch1.id, chapter2Id: ch2.id, chapter3Id: ch3.id,
      chatId: chats[0].id, agentChatId: agentChat.id, comboId: comboRes?.id || null
    };
  })()`);
  check('seed: novel, bible, chapters, chat, agent chat, combos', !!seed.projectId && !!seed.agentChatId);
  await cdp.evalJS(`(() => { const b = [...document.querySelectorAll('button')].find((x) => /start writing|mulai menulis/i.test(x.textContent || '')); if (b) b.click(); })()`);
  await sleep(400);

  // 1. Writing board — paragraph blocks, chapter rail, AI chat.
  await cdp.evalJS(`(() => {
    const st = window.useData.getState();
    st.setActiveProject(${JSON.stringify(seed.projectId)});
    st.openWritingChapter(${JSON.stringify(seed.projectId)}, ${JSON.stringify(seed.chapterId)});
    st.navigate('write');
  })()`);
  await waitUntil(() => cdp.evalJS("!!document.querySelector('.write-text')"), 20000, 'writing board');
  await waitUntil(() => cdp.evalJS("document.querySelectorAll('.write-para').length >= 3"), 10000, 'paragraph blocks');
  await cdp.evalJS("document.querySelector('.write-para .write-para-text, .write-para')?.click(); document.activeElement?.blur?.(); true");
  await sleep(500);
  await cdp.shot('01-writing.jpg');

  // 2. Writing Preview — AI Slop breakdown on the draft chapter.
  await cdp.evalJS(`(() => {
    const row = [...document.querySelectorAll('.write-chapter')].find((b) => /Chapter 2/.test(b.textContent || ''));
    if (row) row.click();
  })()`);
  await waitUntil(() => cdp.evalJS("!!document.querySelector('.write-canvas-tab[data-canvas-tab=\"preview\"]')"), 10000, 'chapter 2');
  await sleep(500);
  await cdp.evalJS("document.querySelector('.write-canvas-tab[data-canvas-tab=\"preview\"]').click()");
  await waitUntil(() => cdp.evalJS("!!document.querySelector('.wp-slop-breakdown')"), 10000, 'slop breakdown');
  await sleep(500);
  await cdp.evalJS("document.querySelector('.write-paper-scroll').scrollTop = 250; true");
  await sleep(350);
  await cdp.shot('02-writing-preview.jpg');

  // 3. Story Bible Map with inspector open.
  await cdp.evalJS("window.useData.getState().navigate('story')");
  await waitUntil(() => cdp.evalJS("!!document.querySelector('.bible-view-switch')"), 15000, 'story view');
  await sleep(350);
  await cdp.evalJS("document.querySelectorAll('.bible-view-switch button')[1].click()");
  await waitUntil(() => cdp.evalJS("document.querySelectorAll('.bible-node').length >= 6"), 15000, 'map nodes');
  await sleep(600);
  await cdp.evalJS(`(() => {
    const node = [...document.querySelectorAll('.bible-node')].find((b) => /Mira Calloway/.test(b.textContent || ''));
    if (node) node.click();
  })()`);
  await waitUntil(() => cdp.evalJS("!!document.querySelector('.bible-inspector')"), 10000, 'map inspector');
  await sleep(500);
  await cdp.evalJS("document.querySelectorAll('.bible-map-controls .bible-icon-btn')[2]?.click(); true");
  await sleep(600);
  await cdp.shot('03-story-map.jpg');

  // 4. Agent chat with tools, reply slop chip and De-slop composer toggle on.
  await cdp.evalJS(`(() => {
    window.useData.getState().setActiveChat(${JSON.stringify(seed.agentChatId)});
    window.useData.getState().navigate('agent');
  })()`);
  await waitUntil(() => cdp.evalJS("!!document.querySelector('[data-agent-deslop]')"), 15000, 'agent composer');
  if ((await cdp.evalJS("document.querySelector('[data-agent-deslop]').getAttribute('aria-pressed')")) !== 'true') {
    await cdp.evalJS("document.querySelector('[data-agent-deslop]').click()");
  }
  await waitUntil(() => cdp.evalJS("!!document.querySelector('.msg-slop')"), 10000, 'agent slop chip');
  await cdp.evalJS(`(() => { const h = document.querySelector('.tool-log .tl-head'); if (h && h.getAttribute('aria-expanded') === 'false') h.click(); })()`);
  await sleep(600);
  await cdp.shot('04-agent.jpg');

  // 5. Settings — AI Providers gallery desk.
  await cdp.evalJS("window.useData.getState().navigate('settings')");
  await waitUntil(() => cdp.evalJS("!!document.querySelector('.settings-nav')"), 15000, 'settings');
  const providersClicked = await cdp.evalJS(`(() => {
    const b = [...document.querySelectorAll('.settings-nav button')].find((x) => /providers/i.test(x.textContent || ''));
    if (b) b.click(); return !!b;
  })()`);
  check('settings: providers nav found', providersClicked === true);
  await waitUntil(() => cdp.evalJS("!!document.querySelector('.providers-page, .providers-desk, .provider-gallery')"), 15000, 'providers desk');
  await cdp.evalJS("document.querySelector('.sidebar-collapse')?.click(); true");
  await sleep(700);
  await cdp.shot('05-providers.jpg');

  // 6. Settings — Model Combos desk.
  const combosClicked = await cdp.evalJS(`(() => {
    const b = [...document.querySelectorAll('.settings-nav button')].find((x) => /combos/i.test(x.textContent || ''));
    if (b) b.click(); return !!b;
  })()`);
  check('settings: combos nav found', combosClicked === true);
  await waitUntil(() => cdp.evalJS("!!document.querySelector('.combos-page')"), 15000, 'combos desk');
  await sleep(600);
  await cdp.shot('06-combos.jpg');

  // 7. Chat home in the calm Simple default (welcome starters + composer).
  await cdp.evalJS("window.useData.getState().setActiveChat(null); window.useData.getState().navigate('home');");
  await waitUntil(() => cdp.evalJS("!!document.querySelector('.welcome-hero')"), 15000, 'welcome home');
  await sleep(900);
  await cdp.shot('07-home.jpg');

  const consoleText = await cdp.evalJS("(document.querySelector('.toast.error')?.textContent || '')");
  check('no error toast left open', !consoleText, consoleText);
} catch (e) {
  failures++;
  console.log('FAIL: script threw — ' + String(e.message || e).slice(0, 500));
} finally {
  try { cdp?.close(); } catch { /* ignore */ }
  try { electron?.kill(); } catch { /* ignore */ }
  try { vite?.kill(); } catch { /* ignore */ }
  try { server.close(); } catch { /* ignore */ }
  await sleep(350);
  try { fs.rmSync(tmpAppData, { recursive: true, force: true }); } catch { /* ignore */ }
}
console.log(`\n${failures === 0 ? 'ALL RELEASE SHOTS CAPTURED' : failures + ' SHOT CHECK(S) FAILED'}`);
process.exit(failures === 0 ? 0 : 1);
