/**
 * Story Bible map layout tests (pure library, no DB / no GUI).
 * Run: node scripts/story-graph-test.mjs
 */
import { loadTs } from './lib/load-ts.mjs';

const { buildStoryGraph, fitGraphBounds, STORY_GRAPH_KINDS } = await loadTs('src/lib/storyGraph.ts');

const results = [];
const check = (name, ok, extra = '') => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? ' — ' + extra : ''}`);
};

const entry = (id, kind, title, links = []) => ({
  id, project_id: 'p1', kind, title, content: title + ' body', tags: '[]', links: JSON.stringify(links)
});

const entries = [
  entry('w1', 'world', 'Harbor City'),
  entry('l1', 'location', 'Pier 7', ['w1']),
  entry('c1', 'character', 'Sari Winata', ['l1', 'pier-title']),
  entry('c2', 'character', 'Ari Tan', ['c1']),
  entry('i1', 'item', 'Tide Ledger', ['c1', 'missing-id']),
  entry('o1', 'lore', 'The Ninth Fleet', ['w1']),
  entry('c3', 'character', 'Dewi', ['c1']),
  entry('c4', 'character', 'Bima', ['l1']),
  entry('c5', 'character', 'Rani', [])
];

const graph = buildStoryGraph(entries);
check('graph has one hub per kind', graph.hubs.length === STORY_GRAPH_KINDS.length && graph.hubs.every((h) => typeof h.count === 'number'));
check('graph counts entries per kind', graph.hubs.find((h) => h.kind === 'character').count === 5 && graph.hubs.find((h) => h.kind === 'location').count === 1);
check('graph nodes keep every entry', graph.nodes.length === entries.length && new Set(graph.nodes.map((n) => n.id)).size === entries.length);
check('graph root sits at the centre', graph.root.x === 0 && graph.root.y === 0);
check('kind hubs sit around the root, not on it', graph.hubs.every((h) => Math.hypot(h.x, h.y) > 100));
check('entries fan outward from their kind hub', graph.nodes.every((n) => Math.hypot(n.x, n.y) > 180), JSON.stringify(graph.nodes.map((n) => [n.id, Math.round(Math.hypot(n.x, n.y))])));
check('links become unique unordered edges', graph.edges.length === 7, JSON.stringify(graph.edges));
check('reciprocal links do not double an edge',
  buildStoryGraph([entry('a', 'character', 'A', ['b']), entry('b', 'character', 'B', ['a'])]).edges.length === 1);
check('self links and missing targets are ignored',
  buildStoryGraph([entry('a', 'world', 'A', ['a', 'ghost'])]).edges.length === 0);
check('degree follows the links', graph.nodes.find((n) => n.id === 'c1').degree === 4 && graph.nodes.find((n) => n.id === 'c2').degree === 1);
check('layout is deterministic',
  JSON.stringify(buildStoryGraph(entries).nodes) === JSON.stringify(graph.nodes));
const seedSpread = graph.nodes.filter((n) => n.kind === 'character').map((n) => [n.seedX, n.seedY]);
check('layout spreads crowded kinds across rows',
  seedSpread.length === 5 && new Set(seedSpread.map((p) => p.join(','))).size === 5
  && graph.nodes.filter((n) => n.kind === 'character').every((n) => n.seedX !== undefined));
const overlaps = [];
for (let i = 0; i < graph.nodes.length; i++) {
  for (let j = i + 1; j < graph.nodes.length; j++) {
    const a = graph.nodes[i];
    const b = graph.nodes[j];
    if (Math.abs(a.x - b.x) < 150 && Math.abs(a.y - b.y) < 34) overlaps.push(a.id + '/' + b.id);
  }
}
check('entry cards do not overlap in the automatic layout', overlaps.length === 0, overlaps.join(' '));
check('bounds contain every node and hub',
  graph.bounds.width > 0 && graph.bounds.height > 0
  && graph.nodes.every((n) => n.x >= graph.bounds.minX && n.x <= graph.bounds.maxX && n.y >= graph.bounds.minY && n.y <= graph.bounds.maxY)
  && graph.hubs.every((h) => h.x >= graph.bounds.minX && h.x <= graph.bounds.maxX && h.y >= graph.bounds.minY && h.y <= graph.bounds.maxY));

const dragged = buildStoryGraph(entries, { c1: { x: 640, y: -210 } });
const draggedNode = dragged.nodes.find((n) => n.id === 'c1');
check('saved positions override the automatic layout', draggedNode.x === 640 && draggedNode.y === -210);
check('invalid saved positions are ignored',
  buildStoryGraph(entries, { c1: { x: Number.NaN, y: 12 } }).nodes.find((n) => n.id === 'c1').x === graph.nodes.find((n) => n.id === 'c1').x);
check('dragging one node leaves the others in place',
  JSON.stringify(dragged.nodes.filter((n) => n.id !== 'c1')) === JSON.stringify(graph.nodes.filter((n) => n.id !== 'c1')));

const view = fitGraphBounds({ minX: -300, minY: -450, maxX: 500, maxY: 250, width: 800, height: 700 }, 1000, 700, 50);
check('fit view centres and scales the graph',
  view.zoom > 0.35 && view.zoom < 1 && Math.abs(view.x - (500 - 100 * view.zoom)) < 1 && Math.abs(view.y - (350 + 100 * view.zoom)) < 1,
  JSON.stringify(view));
const tiny = fitGraphBounds(graph.bounds, 420, 360, 70);
check('fit view stays usable in a small canvas', tiny.zoom >= 0.35 && Number.isFinite(tiny.x) && Number.isFinite(tiny.y), JSON.stringify(tiny));
check('fit view tolerates a zero-size container', fitGraphBounds(graph.bounds, 0, 0).zoom === 1);

const failed = results.filter((r) => !r.ok).length;
console.log(`\n${failed === 0 ? 'ALL STORY GRAPH TESTS PASSED' : failed + ' CHECK(S) FAILED'} (${results.length})`);
process.exit(failed === 0 ? 0 : 1);
